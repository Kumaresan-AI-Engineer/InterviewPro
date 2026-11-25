import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app is a client-rendered SPA-style shell behind authentication; Cache Components / partial prefetching
  // (scaffold defaults) add build-time static-shell validation that doesn't apply here.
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
