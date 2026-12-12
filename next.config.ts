import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js would otherwise write its own rules into AGENTS.md on every
  // `next dev`. That file is the owner's, so both writers are off.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
