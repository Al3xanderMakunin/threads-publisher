import { setTimeout } from "node:timers/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  query_timeout: 5000,
});
const shutdown = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => shutdown.abort());
}
pool.on("error", () => {
  process.exitCode = 1;
  shutdown.abort();
});

try {
  while (!shutdown.signal.aborted) {
    await pool.query("SELECT 1");
    await setTimeout(10_000, undefined, { signal: shutdown.signal });
  }
} catch (error) {
  if (error.name !== "AbortError") {
    console.error("Worker database check failed");
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
