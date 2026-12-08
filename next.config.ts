import type { NextConfig } from "next";

// cacheComponents is intentionally off: the spec requires `export const runtime = "nodejs"` on
// /api/generate, which Cache Components does not allow. Pages that read Redis opt into dynamic rendering.
const nextConfig: NextConfig = {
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
