import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
