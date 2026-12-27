import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // No script-src: Next.js inline scripts would need per-request nonces, which disables static pages.
          { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'" },
        ],
      },
    ];
  },
  // Ensure data files are included in Vercel serverless function bundles.
  // Next.js output file tracing cannot detect dynamic readFileSync paths.
  outputFileTracingIncludes: {
    "/**": ["./data/caib/*.json"],
  },
};

export default nextConfig;
