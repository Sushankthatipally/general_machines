import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // nginx compresses in production (deploy/nginx.conf), so Node does not spend CPU on it.
  compress: false,
  async headers() {
    return [
      {
        // Map layers: fresh for a day, then served stale while the browser revalidates by ETag.
        source: "/data/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
