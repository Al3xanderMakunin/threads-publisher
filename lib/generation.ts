import { randomUUID } from "node:crypto";
import { EditorialError, inWorkspace } from "./editorial";

const clock = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function listGeneration(headers: Headers, workspace: string) {
  return inWorkspace(headers, workspace, async (client, _user, role) => {
    const schedules = await client.query(`
      SELECT id, brief, to_char(local_time, 'HH24:MI') AS "localTime", time_zone AS "timeZone",
        lead_minutes AS "leadMinutes", next_slot AS "nextSlot"
      FROM generation_schedule WHERE workspace_id = $1 AND enabled ORDER BY next_slot
    `, [workspace]);
    const jobs = await client.query(`
      SELECT id, status, attempts, error_code AS "errorCode", publish_at AS "publishAt",
        post_id AS "postId", created_at AS "createdAt"
      FROM generation_job WHERE workspace_id = $1 ORDER BY created_at DESC, id LIMIT 30
    `, [workspace]);
    return { schedules: schedules.rows, jobs: jobs.rows, canManage: role !== "member" };
  });
}

export function changeGeneration(headers: Headers, workspace: string, input: unknown) {
  const data = input as Record<string, unknown> | null;
  return inWorkspace(headers, workspace, async (client, user, role) => {
    const action = data?.action;
    if (action !== "generate" && action !== "create-schedule" && action !== "disable-schedule") {
      throw new EditorialError(400, "Некорректный запрос.");
    }
    if (action !== "generate" && role === "member") {
      throw new EditorialError(403, "Расписанием управляет администратор.");
    }

    if (action === "disable-schedule") {
      if (typeof data?.id !== "string" || !uuid.test(data.id)) throw new EditorialError(400, "Некорректное расписание.");
      const removed = await client.query(
        "UPDATE generation_schedule SET enabled = false WHERE (workspace_id, id) = ($1, $2)",
        [workspace, data.id],
      );
      if (!removed.rowCount) throw new EditorialError(404, "Расписание не найдено.");
      return { id: data.id };
    }

    const brief = typeof data?.brief === "string" ? data.brief.trim().toWellFormed() : "";
    if (!brief || brief.includes("\0") || [...brief].length > 4000) {
      throw new EditorialError(400, "Введите задание длиной от 1 до 4000 символов.");
    }
    await client.query('SELECT id FROM "organization" WHERE id = $1 FOR NO KEY UPDATE', [workspace]);
    const id = randomUUID();
    if (action === "generate") {
      const queued = await client.query(`
        INSERT INTO generation_job (id, workspace_id, brief, created_by)
        SELECT $1, $2, $3, $4 WHERE (
          SELECT count(*) FROM generation_job
          WHERE workspace_id = $2 AND status IN ('queued', 'running') AND schedule_id IS NULL
        ) < 20
      `, [id, workspace, brief, user]);
      if (!queued.rowCount) throw new EditorialError(429, "В очереди уже 20 ручных заданий.");
      return { id };
    }

    const time = data?.localTime;
    const zone = data?.timeZone;
    const lead = data?.leadMinutes;
    if (typeof time !== "string" || !clock.test(time) ||
        typeof zone !== "string" || !/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(zone) || zone.length > 100 ||
        typeof lead !== "number" || !Number.isInteger(lead) || lead < 1 || lead > 720) {
      throw new EditorialError(400, "Укажите время, часовой пояс IANA и интервал от 1 до 720 минут.");
    }
    const validZone = await client.query("SELECT 1 FROM pg_timezone_names WHERE name = $1", [zone]);
    if (!validZone.rowCount) throw new EditorialError(400, "Часовой пояс не найден.");
    const created = await client.query(`
      INSERT INTO generation_schedule
        (workspace_id, id, brief, created_by, local_time, time_zone, lead_minutes, next_slot)
      SELECT $1, $2, $3, $4, $5::time, $6, $7::integer,
        next_generation_slot(now() + $7::integer * interval '1 minute', $5::time, $6)
      WHERE (SELECT count(*) FROM generation_schedule WHERE workspace_id = $1 AND enabled) < 10
      ON CONFLICT DO NOTHING
    `, [workspace, id, brief, user, time, zone, lead]);
    if (!created.rowCount) throw new EditorialError(409, "Это время уже занято или достигнут лимит в 10 расписаний.");
    return { id };
  });
}
