import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Serve the original HTML directly: no React wrapper or hydration changes.
    return [
      { source: "/", destination: "/index.html" },
      { source: "/studio", destination: "/studio.html" },
      { source: "/s/:id", destination: "/shopper.html" },
    ];
  },
};

export default nextConfig;
