import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(process.cwd(), "../"),
  transpilePackages: [],
  allowedDevOrigins: ["127.0.0.1"],
  async rewrites() {
    const backendUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    return [{
      source: "/backend-api/:path*",
      destination: `${backendUrl}/api/:path*`
    }];
  }
};

export default nextConfig;
