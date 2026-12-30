import type { NextConfig } from 'next';

/**
 * The site is exported as plain static files: every page is pre-rendered at
 * build time and served by nginx or a CDN with no Node process at run time.
 * That is what lets a small cluster serve very large read traffic.
 */
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // Workspace packages ship TypeScript source; Next compiles them with the app.
  transpilePackages: ['@nexora/visualization-engine', '@nexora/curriculum-schema', '@nexora/runtime-contracts'],
  experimental: {
    optimizePackageImports: ['@nexora/visualization-engine'],
    // Each build worker holds the parsed curriculum in memory, so more workers means more
    // memory, not just more speed. NEXORA_BUILD_WORKERS lowers it where memory is tight
    // (the Docker build sets 2); 4 is a good default on a developer machine or CI runner.
    cpus: Math.max(1, Number(process.env.NEXORA_BUILD_WORKERS) || 4),
  },
};

export default config;
