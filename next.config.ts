import path from 'node:path';
import type { NextConfig } from 'next';
import { getSecurityHeadersList } from './src/lib/security/csp';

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
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: getSecurityHeadersList(),
      },
    ];
  },
};

export default nextConfig;
