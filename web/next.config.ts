import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@quotagate/sdk"],
  outputFileTracingRoot: path.join(__dirname, ".."),
  async redirects() {
    return [
      {
        source: "/playground",
        destination: "/app",
        permanent: false,
      },
      {
        source: "/proofs",
        destination: "/proof",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
