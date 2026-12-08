import { randomUUID } from "node:crypto";
import { generateDraft } from "./openai.mjs";

const dailyBudget = 20;
const maxAttempts = 3;

async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function enqueueDueSchedules(pool) {
  await pool.query(`
    WITH due AS (
      SELECT * FROM generation_schedule
      WHERE enabled AND next_slot - lead_minutes * interval '1 minute' <= now()
      ORDER BY next_slot LIMIT 50 FOR UPDATE SKIP LOCKED
    ), inserted AS (
      INSERT INTO generation_job (id, workspace_id, schedule_id, publish_at, brief, created_by)
      SELECT gen_random_uuid(), workspace_id, id, next_slot, brief, created_by
      FROM due WHERE next_slot > now()
      ON CONFLICT (workspace_id, schedule_id, publish_at) DO NOTHING
    )
    UPDATE generation_schedule schedule
    SET next_slot = next_generation_slot(greatest(now(), due.next_slot), due.local_time, due.time_zone)
    FROM due WHERE (schedule.workspace_id, schedule.id) = (due.workspace_id, due.id)
  `);
}

async function claimJob(pool) {
  return transaction(pool, async (client) => {
    await client.query(`
      UPDATE generation_job SET status = 'failed', error_code = 'attempts_exhausted'
      WHERE status = 'running' AND available_at <= now() AND attempts >= $1
    `, [maxAttempts]);
    const { rows: [job] } = await client.query(`
      SELECT job.* FROM generation_job job
      WHERE status IN ('queued', 'running') AND available_at <= now() AND attempts < $1
        AND NOT EXISTS (
          SELECT 1 FROM generation_budget budget WHERE budget.workspace_id = job.workspace_id
          AND budget.utc_day = (now() AT TIME ZONE 'UTC')::date AND budget.attempts >= $2
        )
      ORDER BY available_at, id LIMIT 1 FOR UPDATE OF job SKIP LOCKED
    `, [maxAttempts, dailyBudget]);
    if (!job) return undefined;

    const reserved = await client.query(`
      INSERT INTO generation_budget (workspace_id, utc_day, attempts)
      VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
      ON CONFLICT (workspace_id, utc_day) DO UPDATE SET attempts = generation_budget.attempts + 1
      WHERE generation_budget.attempts < $2
    `, [job.workspace_id, dailyBudget]);
    if (!reserved.rowCount) return undefined;

    await client.query(`
      UPDATE generation_job SET status = 'running', attempts = attempts + 1,
      available_at = now() + interval '2 minutes', error_code = NULL WHERE id = $1
    `, [job.id]);
    return { ...job, attempts: job.attempts + 1 };
  });
}

export async function processGeneration(pool, options) {
  const job = await claimJob(pool);
  if (!job) return false;
  let draft;
  try {
    draft = await generateDraft({ ...options, brief: job.brief });
  } catch (error) {
    const retry = error.retryable && job.attempts < maxAttempts && error.retryAfter <= 86400;
    const delay = retry ? Math.max(error.retryAfter, 15 * 2 ** job.attempts) : 0;
    await pool.query(`
      UPDATE generation_job SET status = $3, error_code = $4,
      available_at = now() + $5 * interval '1 second'
      WHERE id = $1 AND attempts = $2 AND status = 'running'
    `, [job.id, job.attempts, retry ? "queued" : "failed", error.message, delay]);
    return true;
  }

  await transaction(pool, async (client) => {
    const lease = await client.query(`
      SELECT 1 FROM generation_job WHERE id = $1 AND attempts = $2 AND status = 'running' FOR UPDATE
    `, [job.id, job.attempts]);
    if (!lease.rowCount) return;
    const post = randomUUID();
    await client.query("INSERT INTO editorial_post (workspace_id, id) VALUES ($1, $2)", [job.workspace_id, post]);
    await client.query(`
      INSERT INTO editorial_revision (workspace_id, post_id, revision, body, author_id)
      VALUES ($1, $2, 1, $3, $4)
    `, [job.workspace_id, post, draft, job.created_by]);
    await client.query("UPDATE generation_job SET status = 'done', post_id = $2 WHERE id = $1", [job.id, post]);
  });
  return true;
}
