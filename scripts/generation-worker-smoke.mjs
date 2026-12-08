// Executed in the worker container with node --input-type=module.
import assert from "node:assert/strict";
import pg from "pg";
import { enqueueDueSchedules, processGeneration } from "./worker/generation.mjs";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const { rows: [dst] } = await pool.query(`
    SELECT next_generation_slot('2026-03-29 00:00Z', '02:30', 'Europe/Berlin') AS spring,
      next_generation_slot('2026-10-25 00:00Z', '02:30', 'Europe/Berlin') AS autumn,
      next_generation_slot('2026-10-25 01:30Z', '02:30', 'Europe/Berlin') AS following
  `);
  assert.equal(dst.spring.toISOString(), "2026-03-30T00:30:00.000Z");
  assert.equal(dst.autumn.toISOString(), "2026-10-25T01:30:00.000Z");
  assert.equal(dst.following.toISOString(), "2026-10-26T01:30:00.000Z");

  await pool.query("UPDATE generation_schedule SET next_slot = now() + interval '2 minutes'");
  await Promise.all([enqueueDueSchedules(pool), enqueueDueSchedules(pool)]);
  const scheduled = await pool.query("SELECT 1 FROM generation_job WHERE schedule_id IS NOT NULL");
  assert.equal(scheduled.rowCount, 1);

  const options = {
    apiKey: "mocked",
    model: "gpt-5-mini",
    fetcher: async () => Response.json({ status: "completed", output: [{
      type: "message", content: [{ type: "output_text", text: '{"text":"Generated smoke draft"}' }],
    }] }),
  };
  assert.ok((await Promise.all([processGeneration(pool, options), processGeneration(pool, options)])).every(Boolean));
  assert.equal(await processGeneration(pool, options), false);

  const { rows } = await pool.query(`
    SELECT job.status, job.attempts, job.post_id, revision.body
    FROM generation_job job JOIN editorial_revision revision
      ON (revision.workspace_id, revision.post_id) = (job.workspace_id, job.post_id)
  `);
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map(({ post_id }) => post_id)).size, 2);
  assert.ok(rows.every(({ status, attempts, body }) => status === "done" &&
    attempts === 1 && body === "Generated smoke draft"));
} finally {
  await pool.end();
}
