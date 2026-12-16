/**
 * Replaces ALL data with a fresh synthetic demo dataset (after applying migrations).
 *   npm run db:seed              local PGlite database
 *   npm run db:seed -- --yes     a PostgreSQL database (asks for --yes first)
 *
 * With local PGlite, stop `npm run dev` first: only one process may open the folder.
 */
import "./env";
import { describeDatabaseUrl, openDatabase, runMigrations } from "../lib/db";
import { seedDatabase } from "../lib/seed";

async function main() {
  const info = describeDatabaseUrl();
  if (info.kind === "postgres" && !process.argv.includes("--yes")) {
    console.error(
      `This deletes ALL data in ${info.host} and replaces it with demo data.\n` +
        "If that is what you want, run: npm run db:seed -- --yes"
    );
    process.exit(1);
  }

  const { db, close } = await openDatabase();
  try {
    await runMigrations(db);
    await seedDatabase(db);
    console.log(`✓ Demo data loaded into ${info.kind === "postgres" ? info.host : info.dir}`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
