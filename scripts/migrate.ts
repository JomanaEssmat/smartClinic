/**
 * Applies pending database migrations.
 *   npm run db:migrate
 */
import "./env";
import { describeDatabaseUrl, openDatabase, runMigrations } from "../lib/db";

async function main() {
  const info = describeDatabaseUrl();
  const { db, close } = await openDatabase();
  try {
    await runMigrations(db);
    console.log(`✓ Migrations applied to ${info.kind === "postgres" ? info.host : info.dir}`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
