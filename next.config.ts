import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // CommonJS packages used only on the server: load with Node require instead of bundling.
  serverExternalPackages: ["web-push", "sharp"],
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
