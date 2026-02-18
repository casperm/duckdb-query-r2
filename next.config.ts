
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Exclude backend packages from client/server bundling
  serverExternalPackages: ['wrangler', 'avsc', '@cloudflare/workerd-darwin-arm64'],

  // Turbopack config (Next.js 16 default)
  turbopack: {
    resolveAlias: {
      fs: { browser: './empty-module.js' },
      path: { browser: './empty-module.js' },
      crypto: { browser: './empty-module.js' },
      perf_hooks: { browser: './empty-module.js' },
    },
  },
  webpack: (config, { isServer }) => {
    // Fallback for webpack builds (production)
    if (!isServer) {
      config.resolve = config.resolve || {};
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
        perf_hooks: false,
      };
    }

    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
    };

    return config;
  },
  // CORS headers for DuckDB WASM files served from R2
  async headers() {
    return [
      {
        source: '/api/r2/asset',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
    ];
  },
};

export default nextConfig;
