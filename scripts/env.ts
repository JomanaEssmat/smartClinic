import { loadEnvConfig } from "@next/env";

// Load .env, .env.local, ... with the same rules as Next.js.
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
