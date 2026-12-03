import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The pm-AMM SDK and Anchor are CJS/ESM hybrids; let Next bundle them for the browser.
  transpilePackages: ["@pm-amm/sdk"],
  // The Exposure page was merged into Trade (positions, manual positions, stress scenarios).
  async redirects() {
    return [{ source: "/app/exposure", destination: "/app/trade", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
