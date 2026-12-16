import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// Same .env / .env.local loading rules as Next.js.
loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL?.trim();
const isPostgres = !!url && /^postgres(ql)?:\/\//i.test(url);

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  // drizzle-kit commands that talk to a database (studio, push) need a real server URL.
  ...(isPostgres ? { dbCredentials: { url: url! } } : {}),
  strict: true,
  verbose: true,
});
