import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js would otherwise write its own rules into AGENTS.md on every
  // `next dev`. That file is the owner's, so both writers are off.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // A note of 500,000 characters is up to 2MB, more than the 1MB a server
    // action takes by default, and the import and the inbox send one whole.
    // Under the 4.5MB a request to a Vercel function may carry.
    serverActions: { bodySizeLimit: "4mb" },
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
