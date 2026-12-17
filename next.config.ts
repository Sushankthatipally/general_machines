import type { NextConfig } from "next";

// The AR view needs the camera and motion sensors, the on-site view needs GPS. Nothing else.
const permissionsPolicy = [
  "camera=(self)",
  "geolocation=(self)",
  "xr-spatial-tracking=(self)",
  "accelerometer=(self)",
  "gyroscope=(self)",
  "magnetometer=(self)",
  "microphone=()",
].join(", ");

// Only directives that cannot break maps, tiles, workers or the AI routes. A full script and
// connect policy needs a report-only trial first.
const contentSecurityPolicy = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  poweredByHeader: false,
  // nginx compresses in production (deploy/nginx.conf), so Node does not spend CPU on it.
  compress: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Permissions-Policy", value: permissionsPolicy },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        // Map layers: fresh for a day, then served stale while the browser revalidates by ETag.
        source: "/data/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
