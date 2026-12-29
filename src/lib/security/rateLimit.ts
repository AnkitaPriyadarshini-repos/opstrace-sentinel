import { NextRequest } from 'next/server';

export interface RateLimitBucketConfig {
  windowMs: number;
  maxRequests: number;
}

export type RateLimitDecision =
  | {
      allowed: true;
      limit: number;
      remaining: number;
      resetAt: number;
    }
  | {
      allowed: false;
      limit: number;
      remaining: 0;
      resetAt: number;
      retryAfterSec: number;
      scope: 'ip' | 'session' | 'global';
    };

interface CounterWindow {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 5000;
const publicApiStore = new Map<string, CounterWindow>();
const bedrockIpStore = new Map<string, CounterWindow>();
const bedrockUserStore = new Map<string, CounterWindow>();
const bedrockGlobalStore = new Map<string, CounterWindow>();
const gen3SignUpStore = new Map<string, CounterWindow>();
const gen3ResendStore = new Map<string, CounterWindow>();
const gen3SignInStore = new Map<string, CounterWindow>();

export type Gen3AuthRateAction = 'signUp' | 'resendVerification' | 'signIn';

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getPublicAnalyzeLimitConfig(): RateLimitBucketConfig {
  return {
    windowMs: parsePositiveIntEnv('OPSTRACE_RATE_LIMIT_WINDOW_MS', 60_000),
    maxRequests: parsePositiveIntEnv('OPSTRACE_ANALYZE_RATE_LIMIT', 30),
  };
}

export function getBedrockQuotaConfigs(): {
  perIpHourly: RateLimitBucketConfig;
  perUserDaily: RateLimitBucketConfig;
  globalDaily: RateLimitBucketConfig;
} {
  const hourlyRaw =
    process.env.OPSTRACE_BEDROCK_IP_HOURLY_LIMIT || process.env.OPSTRACE_BEDROCK_RATE_LIMIT;
  const parsedHourly = hourlyRaw ? Number.parseInt(hourlyRaw, 10) : 5;
  return {
    perIpHourly: {
      windowMs: parsePositiveIntEnv('OPSTRACE_BEDROCK_IP_WINDOW_MS', 3_600_000),
      maxRequests: Number.isFinite(parsedHourly) && parsedHourly > 0 ? parsedHourly : 5,
    },
    perUserDaily: {
      windowMs: parsePositiveIntEnv('OPSTRACE_BEDROCK_USER_WINDOW_MS', 86_400_000),
      maxRequests: parsePositiveIntEnv('OPSTRACE_BEDROCK_USER_DAILY_LIMIT', 20),
    },
    globalDaily: {
      windowMs: parsePositiveIntEnv('OPSTRACE_BEDROCK_GLOBAL_WINDOW_MS', 86_400_000),
      maxRequests: parsePositiveIntEnv('OPSTRACE_BEDROCK_GLOBAL_DAILY_LIMIT', 200),
    },
  };
}

export function getBedrockQuotaConfig(): RateLimitBucketConfig {
  return getBedrockQuotaConfigs().perIpHourly;
}

export function getGen3AuthRateLimitConfig(action: Gen3AuthRateAction): RateLimitBucketConfig {
  const windowMs = parsePositiveIntEnv('OPSTRACE_AUTH_WINDOW_MS', 15 * 60_000);
  switch (action) {
    case 'signUp':
      return {
        windowMs,
        maxRequests: parsePositiveIntEnv('OPSTRACE_SIGNUP_RATE_LIMIT', 5),
      };
    case 'resendVerification':
      return {
        windowMs,
        maxRequests: parsePositiveIntEnv('OPSTRACE_RESEND_RATE_LIMIT', 3),
      };
    case 'signIn':
      return {
        windowMs,
        maxRequests: parsePositiveIntEnv('OPSTRACE_SIGNIN_RATE_LIMIT', 20),
      };
  }
}

export interface ClientRateKeys {
  ipKey: string;
  sessionKey: string | null;
}

export function extractClientKeys(
  request: NextRequest,
  options?: { sessionSubject?: string; workspaceId?: string }
): ClientRateKeys {
  const forwardedFor = request.headers.get('x-forwarded-for');
  const firstForwardedIp = forwardedFor?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  const ip = firstForwardedIp || realIp || 'local';

  const headerSession = request.headers.get('x-opstrace-session')?.trim();
  const cookieSession = request.cookies.get('opstrace_session')?.value?.trim();
  const sessionToken = options?.sessionSubject || headerSession || cookieSession || null;

  return {
    ipKey: `ip:${ip}`,
    sessionKey: sessionToken ? `session:${sessionToken.slice(0, 128)}` : null,
  };
}

function pruneStoreIfNeeded(store: Map<string, CounterWindow>, now: number): void {
  if (store.size < MAX_STORE_ENTRIES) return;
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
  while (store.size >= MAX_STORE_ENTRIES) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

function consumeBucket(
  store: Map<string, CounterWindow>,
  key: string,
  config: RateLimitBucketConfig,
  now: number
): { allowed: boolean; remaining: number; resetAt: number; retryAfterSec: number } {
  pruneStoreIfNeeded(store, now);

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + config.windowMs;
    store.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: Math.max(0, config.maxRequests - 1),
      resetAt,
      retryAfterSec: Math.ceil(config.windowMs / 1000),
    };
  }

  if (existing.count >= config.maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - existing.count),
    resetAt: existing.resetAt,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

function evaluateDualKeys(
  store: Map<string, CounterWindow>,
  keys: ClientRateKeys,
  config: RateLimitBucketConfig,
  now: number
): RateLimitDecision {
  const ipResult = consumeBucket(store, keys.ipKey, config, now);
  if (!ipResult.allowed) {
    return {
      allowed: false,
      limit: config.maxRequests,
      remaining: 0,
      resetAt: ipResult.resetAt,
      retryAfterSec: ipResult.retryAfterSec,
      scope: 'ip',
    };
  }

  if (keys.sessionKey) {
    const sessionResult = consumeBucket(store, keys.sessionKey, config, now);
    if (!sessionResult.allowed) {
      return {
        allowed: false,
        limit: config.maxRequests,
        remaining: 0,
        resetAt: sessionResult.resetAt,
        retryAfterSec: sessionResult.retryAfterSec,
        scope: 'session',
      };
    }

    return {
      allowed: true,
      limit: config.maxRequests,
      remaining: Math.min(ipResult.remaining, sessionResult.remaining),
      resetAt: Math.min(ipResult.resetAt, sessionResult.resetAt),
    };
  }

  return {
    allowed: true,
    limit: config.maxRequests,
    remaining: ipResult.remaining,
    resetAt: ipResult.resetAt,
  };
}

/**
 * Per-IP / per-session rate limit protecting the public /api/analyze endpoint.
 */
export function checkPublicAnalyzeRateLimit(
  keys: ClientRateKeys,
  config = getPublicAnalyzeLimitConfig(),
  now = Date.now()
): RateLimitDecision {
  return evaluateDualKeys(publicApiStore, keys, config, now);
}

/**
 * Enforces Bedrock cost & abuse caps matching the $5/month budget:
 * - Global daily cap: 200/day
 * - Per-IP hourly cap: 5/hour
 * - Per-user daily cap: 20/day
 */
export function checkBedrockQuota(
  keys: ClientRateKeys,
  configs = getBedrockQuotaConfigs(),
  now = Date.now()
): RateLimitDecision {
  const globalResult = consumeBucket(
    bedrockGlobalStore,
    'global:bedrock-daily',
    configs.globalDaily,
    now
  );
  if (!globalResult.allowed) {
    return {
      allowed: false,
      limit: configs.globalDaily.maxRequests,
      remaining: 0,
      resetAt: globalResult.resetAt,
      retryAfterSec: globalResult.retryAfterSec,
      scope: 'global',
    };
  }

  const ipResult = consumeBucket(bedrockIpStore, keys.ipKey, configs.perIpHourly, now);
  if (!ipResult.allowed) {
    return {
      allowed: false,
      limit: configs.perIpHourly.maxRequests,
      remaining: 0,
      resetAt: ipResult.resetAt,
      retryAfterSec: ipResult.retryAfterSec,
      scope: 'ip',
    };
  }

  const userBucketKey = keys.sessionKey || `anon:${keys.ipKey}`;
  const userResult = consumeBucket(bedrockUserStore, userBucketKey, configs.perUserDaily, now);
  if (!userResult.allowed) {
    return {
      allowed: false,
      limit: configs.perUserDaily.maxRequests,
      remaining: 0,
      resetAt: userResult.resetAt,
      retryAfterSec: userResult.retryAfterSec,
      scope: 'session',
    };
  }

  return {
    allowed: true,
    limit: configs.perIpHourly.maxRequests,
    remaining: Math.min(ipResult.remaining, userResult.remaining, globalResult.remaining),
    resetAt: Math.min(ipResult.resetAt, userResult.resetAt, globalResult.resetAt),
  };
}

/**
 * Per-IP rate limits protecting Amplify Gen 3 sign-up, resend verification, and sign-in routes.
 */
export function checkGen3AuthRateLimit(
  keys: ClientRateKeys,
  action: Gen3AuthRateAction,
  config = getGen3AuthRateLimitConfig(action),
  now = Date.now()
): RateLimitDecision {
  const store =
    action === 'signUp'
      ? gen3SignUpStore
      : action === 'resendVerification'
        ? gen3ResendStore
        : gen3SignInStore;
  // Intentionally key auth rate limits strictly by IP to block mass account creation / email abuse.
  const ipOnlyKeys: ClientRateKeys = { ipKey: keys.ipKey, sessionKey: null };
  return evaluateDualKeys(store, ipOnlyKeys, config, now);
}

export function resetRateLimitStores(): void {
  publicApiStore.clear();
  bedrockIpStore.clear();
  bedrockUserStore.clear();
  bedrockGlobalStore.clear();
  gen3SignUpStore.clear();
  gen3ResendStore.clear();
  gen3SignInStore.clear();
}
