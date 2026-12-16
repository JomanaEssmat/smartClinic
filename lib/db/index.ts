/**
 * Database connection.
 *
 * - DATABASE_URL=postgres://...  -> real PostgreSQL through `pg` (Neon in production).
 * - DATABASE_URL unset or pglite:<dir> -> PGlite, a full PostgreSQL engine that runs
 *   inside Node and stores its files in a local folder. Zero setup for local
 *   development. It is migrated and seeded with demo data on first use.
 *
 * Both drivers speak the same SQL, so the rest of the app does not know which
 * one it is talking to.
 */
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { NodePgDatabase, NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { todayStr } from "../time";

export type Database = NodePgDatabase<typeof schema>;
/** A database or an open transaction: both accept the same queries. */
export type Conn = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");
export const DEFAULT_PGLITE_DIR = "./.data/pglite";

type DriverInfo = { kind: "postgres"; host: string } | { kind: "pglite"; dir: string };

export function describeDatabaseUrl(url = process.env.DATABASE_URL?.trim()): DriverInfo {
  if (url && /^postgres(ql)?:\/\//i.test(url)) {
    return { kind: "postgres", host: new URL(url).host };
  }
  if (url && !/^pglite:/i.test(url)) {
    throw new Error(
      `Unsupported DATABASE_URL "${url.split(":")[0]}:...". Use postgres://... for PostgreSQL, ` +
        `pglite:<folder> for a local database, or leave it unset (local database in ${DEFAULT_PGLITE_DIR}).`
    );
  }
  const dir = url ? url.replace(/^pglite:/i, "") : DEFAULT_PGLITE_DIR;
  // Local-only folder: keep it out of the deployment file tracing.
  return { kind: "pglite", dir: path.resolve(/*turbopackIgnore: true*/ process.cwd(), dir) };
}

// Cached on globalThis so dev hot-reloads and Next's separate module graphs
// (pages vs route handlers) share one connection instead of opening several.
const g = globalThis as unknown as {
  __scDb?: Promise<Database>;
  __scDemoDay?: string;
  __scDemoRefresh?: Promise<void>;
};

export async function getDb(): Promise<Database> {
  if (!g.__scDb) {
    g.__scDb = connect().catch((err) => {
      g.__scDb = undefined;
      throw err;
    });
  }
  const db = await g.__scDb;
  if (process.env.DEMO_MODE === "true") await keepDemoFresh(db);
  return db;
}

/** Opens a connection without any startup work. Used by the CLI scripts. */
export async function openDatabase(): Promise<{ db: Database; close: () => Promise<void> }> {
  const info = describeDatabaseUrl();
  if (info.kind === "postgres") {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    });
    return { db: drizzle(pool, { schema }), close: () => pool.end() };
  }

  if (process.env.VERCEL) {
    throw new Error(
      "DATABASE_URL must point to a PostgreSQL database in production (for example a Neon connection string)."
    );
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { drizzle } = await import("drizzle-orm/pglite");
  fs.mkdirSync(path.dirname(info.dir), { recursive: true });
  const client = await PGlite.create(info.dir, { extensions: { btree_gist } });
  const db = drizzle(client, { schema }) as unknown as Database;
  return { db, close: () => client.close() };
}

/** Applies any pending migrations from ./drizzle. Safe to run repeatedly. */
export async function runMigrations(db: Database): Promise<void> {
  if (describeDatabaseUrl().kind === "postgres") {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
  }
}

async function connect(): Promise<Database> {
  const info = describeDatabaseUrl();
  const { db } = await openDatabase();

  if (info.kind === "pglite") {
    // Local development: bring the schema up to date and add demo data if empty.
    await runMigrations(db);
    const { seedIfEmpty } = await import("../seed");
    await seedIfEmpty(db);
    return db;
  }

  // Real PostgreSQL: migrations are applied by `npm run db:migrate`, never at runtime.
  const res = await db.execute(sql`SELECT to_regclass('public.users') IS NOT NULL AS ready`);
  if (!(res.rows[0] as { ready?: boolean } | undefined)?.ready) {
    throw new Error("The database has no tables yet. Run `npm run db:migrate` (and `npm run db:seed` for demo data).");
  }
  return db;
}

/**
 * DEMO_MODE=true (public demo only): regenerate the synthetic appointments once
 * per clinic day so the boards always show a realistic "today". Real deployments
 * leave it unset and their data is never touched.
 */
async function keepDemoFresh(db: Database): Promise<void> {
  const today = todayStr();
  if (g.__scDemoDay === today) return;
  if (!g.__scDemoRefresh) {
    g.__scDemoRefresh = (async () => {
      const { refreshDemoIfStale } = await import("../seed");
      await refreshDemoIfStale(db, today);
      g.__scDemoDay = today;
    })().finally(() => {
      g.__scDemoRefresh = undefined;
    });
  }
  await g.__scDemoRefresh;
}

export { schema };
