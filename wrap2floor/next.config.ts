import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const dev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${dev ? "'unsafe-eval'" : ""} https://challenges.cloudflare.com https://www.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https:", "font-src 'self'", "media-src 'self' blob: https:", "worker-src 'self' blob:",
  "connect-src 'self' blob: data: https://*.supabase.co https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com" + (dev ? " ws: http://localhost:*" : ""),
  "frame-src https://challenges.cloudflare.com", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join("; ");
const config: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1"],
  pageExtensions: dev ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"].map((e) => e),
  images: { unoptimized: true },
  turbopack: { rules: { "*.css": { condition: { not: "foreign" }, loaders: ["@tailwindcss/turbopack"] } } },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] },
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};
export default config;
if (dev) void initOpenNextCloudflareForDev();
