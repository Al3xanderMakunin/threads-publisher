import { readFile } from "node:fs/promises";
import pg from "pg";

const database = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await database.connect();
  const schema = await readFile(new URL("./migrations/001-editorial.sql", import.meta.url), "utf8");
  await database.query("BEGIN");
  await database.query("SELECT pg_advisory_xact_lock(162846301)");
  await database.query(schema);
  await database.query("COMMIT");
} finally {
  await database.end();
}
