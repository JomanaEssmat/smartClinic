import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["localhost", "127.0.0.1", "*.space-z.ai"],
  // PGlite loads its WebAssembly build from its own package folder at runtime,
  // so it must be required by Node rather than bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
