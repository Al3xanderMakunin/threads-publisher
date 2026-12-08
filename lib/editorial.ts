import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getAuth } from "./auth";

type Decision = "approved" | "rejected";
type Command =
  | { action: "create"; text: string }
  | { action: "edit"; postId: string; revision: number; text: string }
  | { action: "review"; postId: string; revision: number; decision: Decision }
  | { action: "share"; postId: string; revision: number }
  | { action: "revoke"; postId: string; previewId: string };

export class EditorialError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function parseCommand(input: unknown): Command {
  const data = input as Record<string, unknown> | null;
  const action = data?.action;
  const text = typeof data?.text === "string" ? data.text.trim().toWellFormed() : "";
  if ((action === "create" || action === "edit") &&
      (!text || text.includes("\0") || [...text].length > 500)) {
    throw new EditorialError(400, "Введите от 1 до 500 символов.");
  }
  if (action === "create") return { action, text };

  const postId = data?.postId;
  if (typeof postId === "string" && uuid.test(postId)) {
    const previewId = data?.previewId;
    if (action === "revoke" && typeof previewId === "string" && uuid.test(previewId)) {
      return { action, postId, previewId };
    }
    const revision = data?.revision;
    if (typeof revision === "number" && Number.isInteger(revision) && revision > 0 && revision <= 2147483647) {
      if (action === "edit") return { action, postId, revision, text };
      if (action === "share") return { action, postId, revision };
      const decision = data?.decision;
      if (action === "review" && (decision === "approved" || decision === "rejected")) {
        return { action, postId, revision, decision };
      }
    }
  }
  throw new EditorialError(400, "Некорректный запрос.");
}

export async function inWorkspace<T>(
  headers: Headers,
  workspace: string,
  operation: (client: PoolClient, user: string, role: string) => Promise<T>,
): Promise<T> {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers });
  if (!session?.user.emailVerified) throw new EditorialError(401, "Войдите в учётную запись.");
  const user = session.user.id;
  const client = await auth.options.database.connect();
  try {
    await client.query("BEGIN");
    const membership = await client.query<{ role: string }>(
      `SELECT role FROM "member" WHERE "organizationId" = $1 AND "userId" = $2
       AND role IN ('owner', 'admin', 'member') FOR SHARE`,
      [workspace, user],
    );
    if (!membership.rowCount) throw new EditorialError(404, "Пространство не найдено.");
    const result = await operation(client, user, membership.rows[0].role);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function listPosts(headers: Headers, workspace: string) {
  return inWorkspace(headers, workspace, async (client) => {
    const result = await client.query(
      `SELECT p.id AS "postId", p.current_revision AS "currentRevision",
        (SELECT json_agg(json_build_object(
            'revision', r.revision, 'text', r.body, 'createdAt', r.created_at,
            'decision', review.decision, 'reviewedAt', review.created_at
          ) ORDER BY r.revision DESC)
         FROM editorial_revision r
         LEFT JOIN LATERAL (
           SELECT decision, created_at FROM editorial_review
           WHERE (workspace_id, post_id, revision) = (r.workspace_id, r.post_id, r.revision)
           ORDER BY id DESC LIMIT 1
         ) review ON true
         WHERE (r.workspace_id, r.post_id) = (p.workspace_id, p.id)
        ) AS revisions,
        COALESCE((SELECT json_agg(json_build_object(
          'id', link.id, 'revision', link.revision, 'expiresAt', link.expires_at
        ) ORDER BY link.expires_at DESC)
        FROM editorial_preview link
        WHERE (link.workspace_id, link.post_id) = (p.workspace_id, p.id)
          AND link.revoked_at IS NULL AND link.expires_at > now()), '[]') AS previews
       FROM editorial_post p WHERE p.workspace_id = $1 ORDER BY p.updated_at DESC, p.id`,
      [workspace],
    );
    return result.rows;
  });
}

async function insertRevision(client: PoolClient, workspace: string, postId: string, revision: number, text: string, user: string) {
  await client.query(
    "INSERT INTO editorial_revision (workspace_id, post_id, revision, body, author_id) VALUES ($1, $2, $3, $4, $5)",
    [workspace, postId, revision, text, user],
  );
}

export function changePost(headers: Headers, workspace: string, command: Command) {
  return inWorkspace(headers, workspace, async (client, user) => {
    if (command.action === "create") {
      const postId = randomUUID();
      await client.query("INSERT INTO editorial_post (workspace_id, id) VALUES ($1, $2)", [workspace, postId]);
      await insertRevision(client, workspace, postId, 1, command.text, user);
      return { status: 201, body: { postId } };
    }

    const post = [workspace, command.postId];
    const result = await client.query<{ current_revision: number }>(
      "SELECT current_revision FROM editorial_post WHERE workspace_id = $1 AND id = $2 FOR UPDATE", post,
    );
    const current = result.rows[0]?.current_revision;
    if (!current) throw new EditorialError(404, "Пост не найден.");

    switch (command.action) {
      case "edit": {
        if (command.revision !== current) throw new EditorialError(409, "Пост уже изменён. Обновите страницу.");
        await insertRevision(client, workspace, command.postId, current + 1, command.text, user);
        await client.query(
          "UPDATE editorial_post SET current_revision = $3, updated_at = now() WHERE workspace_id = $1 AND id = $2",
          [...post, current + 1],
        );
        return { status: 201, body: { revision: current + 1 } };
      }
      case "review": {
        if (command.revision !== current) throw new EditorialError(409, "На проверку поступила новая версия.");
        await client.query(
          "INSERT INTO editorial_review (workspace_id, post_id, revision, decision, reviewer_id) VALUES ($1, $2, $3, $4, $5)",
          [...post, current, command.decision, user],
        );
        return { status: 200, body: { decision: command.decision } };
      }
      case "share": {
        const token = randomBytes(32).toString("base64url");
        const previewId = randomUUID();
        const created = await client.query(
          `INSERT INTO editorial_preview (workspace_id, post_id, revision, id, token_hash)
           SELECT workspace_id, post_id, revision, $4, $5 FROM editorial_revision
           WHERE workspace_id = $1 AND post_id = $2 AND revision = $3`,
          [...post, command.revision, previewId, hashToken(token)],
        );
        if (!created.rowCount) throw new EditorialError(404, "Версия не найдена.");
        return { status: 201, body: { previewId, path: `/preview/${token}` } };
      }
      case "revoke": {
        const revoked = await client.query(
          `UPDATE editorial_preview SET revoked_at = COALESCE(revoked_at, now())
           WHERE workspace_id = $1 AND post_id = $2 AND id = $3`,
          [...post, command.previewId],
        );
        if (!revoked.rowCount) throw new EditorialError(404, "Ссылка не найдена.");
        return { status: 200, body: { revoked: true } };
      }
    }
  });
}

function hashToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export async function readPreview(token: string): Promise<string | undefined> {
  if (!tokenPattern.test(token)) return undefined;
  const { rows } = await getAuth().options.database.query<{ body: string }>(
    `SELECT revision.body FROM editorial_preview link
     JOIN editorial_revision revision USING (workspace_id, post_id, revision)
     WHERE link.token_hash = $1 AND link.revoked_at IS NULL AND link.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0]?.body;
}
