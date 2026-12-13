import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // libsql loads a native binary: keep it out of the bundle (Vercel installs it as a normal dependency).
  serverExternalPackages: ["libsql"],
  partialPrefetching: true,
  // Let phones on the same Wi-Fi open the dev server by its LAN address.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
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
