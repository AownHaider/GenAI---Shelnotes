import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Serve the original HTML directly: no React wrapper or hydration changes.
    return [
      // The research studio is the product; the original v1 landing stays at /index.html.
      { source: "/", destination: "/studio.html" },
      { source: "/studio", destination: "/studio.html" },
      { source: "/s/:id", destination: "/shopper.html" },
    ];
  },
};

export default nextConfig;
