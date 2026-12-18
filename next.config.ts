import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    '/api/health': ['./amplify_outputs.json'],
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
