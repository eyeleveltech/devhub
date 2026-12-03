import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["node:sqlite"],
  experimental: { optimizePackageImports: ["lucide-react"] },
};

export default config;
