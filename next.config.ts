import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  agentRules: false,
  ...(process.env.KIDO_PLAYWRIGHT_ISOLATED === "1" && { distDir: ".next/playwright" }),
  async rewrites() {
    const configured = process.env.ICHI_IOT_BACKEND_URL;
    if (!configured) return [];
    const backend = new URL(configured);
    if (!["http:", "https:"].includes(backend.protocol) || backend.username || backend.password || backend.pathname !== "/" || backend.search || backend.hash) {
      throw new Error("ICHI_IOT_BACKEND_URL must be an HTTP(S) origin without credentials.");
    }
    return [
      { source: "/api/ichi-iot/socket.io", destination: backend.origin + "/api/v1/iot/socket.io/" },
      { source: "/api/ichi-iot/:path*", destination: backend.origin + "/api/v1/iot/:path*" },
    ];
  },
};

export default nextConfig;
