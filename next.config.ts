import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Serve the original HTML directly: no React wrapper or hydration changes.
    return {
      // The research studio is the product; the original v1 landing stays at /index.html.
      // "/" must run before static files, or public/index.html (v1) answers it first.
      beforeFiles: [{ source: "/", destination: "/studio.html" }],
      afterFiles: [
        { source: "/studio", destination: "/studio.html" },
        { source: "/s/:id", destination: "/shopper.html" },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
