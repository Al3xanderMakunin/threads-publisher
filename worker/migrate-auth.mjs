import { getMigrations } from "better-auth/db/migration";
import { getAuth } from "../lib/auth.ts";

const auth = getAuth();
try {
  const migration = await getMigrations(auth.options);
  await migration.runMigrations();
} finally {
  await auth.options.database.end();
}
