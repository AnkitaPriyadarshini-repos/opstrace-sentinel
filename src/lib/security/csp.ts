export function resolveExactConnectOrigins(
  env: Record<string, string | undefined> = process.env
): string[] {
  const candidates = [
    env.AMPLIFY_BACKEND_URL,
    env.AMPLIFY_BACKEND_PUBLIC_URL,
    env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL,
    env.AMPLIFY_GEN3_API_URL,
    env.NEXT_PUBLIC_AMPLIFY_GEN3_API_URL,
    env.AMPLIFY_GEN3_AUTH_URL,
    env.NEXT_PUBLIC_AMPLIFY_GEN3_AUTH_URL,
  ];

  const origins = new Set<string>();
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === 'https:' ||
        (env.NODE_ENV !== 'production' && parsed.protocol === 'http:')
      ) {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed URLs cleanly
    }
  }

  return Array.from(origins);
}

export function resolveExactBackendOrigin(
  env: Record<string, string | undefined> = process.env
): string | null {
  return resolveExactConnectOrigins(env)[0] ?? null;
}

export function buildContentSecurityPolicy(options?: {
  isProd?: boolean;
  env?: Record<string, string | undefined>;
}): string {
  const isProd = options?.isProd ?? process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const exactConnectOrigins = resolveExactConnectOrigins(options?.env);
  const connectSources = ["'self'", ...exactConnectOrigins].join(' ');

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function getSecurityHeadersList(options?: {
  isProd?: boolean;
  env?: Record<string, string | undefined>;
}) {
  return [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(options) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  ];
}
