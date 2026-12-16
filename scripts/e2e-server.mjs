// Starts the production build on a fresh, migrated and seeded demo database
// for the Playwright tests (run `npm run build` first).
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const port = process.argv[2] ?? "3200";
const dir = path.resolve(".data/e2e");
rmSync(dir, { recursive: true, force: true });
const env = { ...process.env, DATABASE_URL: `pglite:${dir}`, DEMO_MODE: "true" };

const tsx = path.resolve("node_modules/tsx/dist/cli.mjs");
for (const script of ["scripts/migrate.ts", "scripts/seed.ts"]) {
  const r = spawnSync(process.execPath, [tsx, script], { stdio: "inherit", env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { stdio: "inherit", env });
const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));
