import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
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

export interface SharedBucketConsumeResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

export type SharedRateLimitExecutor = (
  bucketKey: string,
  windowMs: number,
  maxRequests: number
) => Promise<SharedBucketConsumeResult | null>;

interface CounterWindow {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 5000;
const SHARED_RPC_TIMEOUT_MS = 1500;
const publicApiStore = new Map<string, CounterWindow>();
const bedrockIpStore = new Map<string, CounterWindow>();
const bedrockUserStore = new Map<string, CounterWindow>();
const bedrockGlobalStore = new Map<string, CounterWindow>();
const gen3SignUpStore = new Map<string, CounterWindow>();
const gen3ResendStore = new Map<string, CounterWindow>();
const gen3SignInStore = new Map<string, CounterWindow>();
const coeDispatchStore = new Map<string, CounterWindow>();

let sharedExecutorOverride: SharedRateLimitExecutor | null = null;
let cachedBackendUrl = '';
let cachedAdminClient: ReturnType<typeof createClient> | null = null;

export type Gen3AuthRateAction = 'signUp' | 'resendVerification' | 'signIn';

export function setSharedRateLimitExecutor(executor: SharedRateLimitExecutor | null): void {
  sharedExecutorOverride = executor;
}

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    Promise.resolve(promise).then(
      (val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getSharedBackendUrl(): string | null {
  if (process.env.OPSTRACE_DISABLE_SHARED_RATELIMIT === 'true') return null;
  const raw = (
    process.env.AMPLIFY_BACKEND_URL ||
    process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  return raw || null;
}

function hasAmbientAwsCredentials(): boolean {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID ||
      process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
      process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI ||
      process.env.AWS_WEB_IDENTITY_TOKEN_FILE ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AMPLIFY_BACKEND_BRANCH_ARN
  );
}

export function isRateLimitSharedStoreConfigured(): boolean {
  if (sharedExecutorOverride) return true;
  return Boolean(getSharedBackendUrl() && hasAmbientAwsCredentials());
}

export function getRateLimitBackendMode(): 'shared-postgres' | 'in-memory' {
  return isRateLimitSharedStoreConfigured() ? 'shared-postgres' : 'in-memory';
}

function getSharedAdminClient(backendUrl: string): ReturnType<typeof createClient> {
  if (cachedAdminClient && cachedBackendUrl === backendUrl) {
    return cachedAdminClient;
  }
  cachedBackendUrl = backendUrl;
  cachedAdminClient = createClient(backendUrl, {
    awsCredentialsProvider: fromNodeProviderChain(),
  });
  return cachedAdminClient;
}

async function tryConsumeSharedBucket(
  namespacedKey: string,
  config: RateLimitBucketConfig
): Promise<SharedBucketConsumeResult | null> {
  if (sharedExecutorOverride) {
    return withTimeout(
      sharedExecutorOverride(namespacedKey, config.windowMs, config.maxRequests),
      SHARED_RPC_TIMEOUT_MS,
      'Shared rate-limit executor'
    );
  }

  const backendUrl = getSharedBackendUrl();
  if (!backendUrl || !hasAmbientAwsCredentials()) {
    return null;
  }

  const client = getSharedAdminClient(backendUrl);
  const { data, error } = await withTimeout(
    client.rpc('consume_rate_limit', {
      p_bucket_key: namespacedKey,
      p_window_ms: config.windowMs,
      p_max_requests: config.maxRequests,
    }),
    SHARED_RPC_TIMEOUT_MS,
    'Shared PostgreSQL rate-limit RPC'
  );

  if (error || !data) {
    throw new Error(error?.message || 'Shared PostgreSQL rate-limit RPC failed.');
  }

  const row = (Array.isArray(data) ? data[0] : data) as {
    allowed?: boolean;
    remaining?: number;
    reset_at_ms?: number | string;
    retry_after_sec?: number;
  } | null;

  if (!row || typeof row.allowed !== 'boolean') {
    throw new Error('Shared PostgreSQL rate-limit RPC returned invalid shape.');
  }

  const resetAtMs = Number(row.reset_at_ms);
  return {
    allowed: row.allowed,
    remaining: Math.max(0, Number(row.remaining ?? 0)),
    resetAtMs: Number.isFinite(resetAtMs) ? resetAtMs : Date.now() + config.windowMs,
    retryAfterSec: Math.max(1, Number(row.retry_after_sec ?? 1)),
  };
}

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

async function evaluateDualKeysAsync(
  namespace: string,
  store: Map<string, CounterWindow>,
  keys: ClientRateKeys,
  config: RateLimitBucketConfig,
  now = Date.now()
): Promise<RateLimitDecision> {
  if (isRateLimitSharedStoreConfigured()) {
    try {
      const ipShared = await tryConsumeSharedBucket(`${namespace}:${keys.ipKey}`, config);
      if (ipShared) {
        if (!ipShared.allowed) {
          return {
            allowed: false,
            limit: config.maxRequests,
            remaining: 0,
            resetAt: ipShared.resetAtMs,
            retryAfterSec: ipShared.retryAfterSec,
            scope: 'ip',
          };
        }

        if (keys.sessionKey) {
          const sessionShared = await tryConsumeSharedBucket(
            `${namespace}:${keys.sessionKey}`,
            config
          );
          if (sessionShared) {
            if (!sessionShared.allowed) {
              return {
                allowed: false,
                limit: config.maxRequests,
                remaining: 0,
                resetAt: sessionShared.resetAtMs,
                retryAfterSec: sessionShared.retryAfterSec,
                scope: 'session',
              };
            }
            return {
              allowed: true,
              limit: config.maxRequests,
              remaining: Math.min(ipShared.remaining, sessionShared.remaining),
              resetAt: Math.min(ipShared.resetAtMs, sessionShared.resetAtMs),
            };
          }
        }

        return {
          allowed: true,
          limit: config.maxRequests,
          remaining: ipShared.remaining,
          resetAt: ipShared.resetAtMs,
        };
      }
    } catch {
      // Transient backend wake/connectivity fallback for non-billing endpoints: keep in-memory limit active
    }
  }

  return evaluateDualKeys(store, keys, config, now);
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

export async function checkPublicAnalyzeRateLimitAsync(
  keys: ClientRateKeys,
  config = getPublicAnalyzeLimitConfig(),
  now = Date.now()
): Promise<RateLimitDecision> {
  return evaluateDualKeysAsync('public-analyze', publicApiStore, keys, config, now);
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
 * Durable shared Bedrock quota check.
 * When a shared store IS configured and errors, fails closed so Bedrock budget cannot be breached across cold starts.
 */
export async function checkBedrockQuotaAsync(
  keys: ClientRateKeys,
  configs = getBedrockQuotaConfigs(),
  now = Date.now()
): Promise<RateLimitDecision> {
  if (!isRateLimitSharedStoreConfigured()) {
    return checkBedrockQuota(keys, configs, now);
  }

  try {
    const globalResult = await tryConsumeSharedBucket(
      'bedrock-global:daily',
      configs.globalDaily
    );
    const ipResult = await tryConsumeSharedBucket(
      `bedrock-ip:${keys.ipKey}`,
      configs.perIpHourly
    );
    const userBucketKey = keys.sessionKey || `anon:${keys.ipKey}`;
    const userResult = await tryConsumeSharedBucket(
      `bedrock-user:${userBucketKey}`,
      configs.perUserDaily
    );

    if (!globalResult || !ipResult || !userResult) {
      return checkBedrockQuota(keys, configs, now);
    }

    if (!globalResult.allowed) {
      return {
        allowed: false,
        limit: configs.globalDaily.maxRequests,
        remaining: 0,
        resetAt: globalResult.resetAtMs,
        retryAfterSec: globalResult.retryAfterSec,
        scope: 'global',
      };
    }

    if (!ipResult.allowed) {
      return {
        allowed: false,
        limit: configs.perIpHourly.maxRequests,
        remaining: 0,
        resetAt: ipResult.resetAtMs,
        retryAfterSec: ipResult.retryAfterSec,
        scope: 'ip',
      };
    }

    if (!userResult.allowed) {
      return {
        allowed: false,
        limit: configs.perUserDaily.maxRequests,
        remaining: 0,
        resetAt: userResult.resetAtMs,
        retryAfterSec: userResult.retryAfterSec,
        scope: 'session',
      };
    }

    return {
      allowed: true,
      limit: configs.perIpHourly.maxRequests,
      remaining: Math.min(ipResult.remaining, userResult.remaining, globalResult.remaining),
      resetAt: Math.min(ipResult.resetAtMs, userResult.resetAtMs, globalResult.resetAtMs),
    };
  } catch {
    // Fail closed for paid LLM quota when shared store is configured but unavailable -> caller falls back to local engine
    return {
      allowed: false,
      limit: configs.globalDaily.maxRequests,
      remaining: 0,
      resetAt: now + 60_000,
      retryAfterSec: 60,
      scope: 'global',
    };
  }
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

export async function checkGen3AuthRateLimitAsync(
  keys: ClientRateKeys,
  action: Gen3AuthRateAction,
  config = getGen3AuthRateLimitConfig(action),
  now = Date.now()
): Promise<RateLimitDecision> {
  const store =
    action === 'signUp'
      ? gen3SignUpStore
      : action === 'resendVerification'
        ? gen3ResendStore
        : gen3SignInStore;
  const ipOnlyKeys: ClientRateKeys = { ipKey: keys.ipKey, sessionKey: null };
  return evaluateDualKeysAsync(`gen3-auth:${action}`, store, ipOnlyKeys, config, now);
}

export function getCoeDispatchRateLimitConfig(): RateLimitBucketConfig {
  return {
    windowMs: parsePositiveIntEnv('OPSTRACE_COE_DISPATCH_WINDOW_MS', 60_000),
    maxRequests: parsePositiveIntEnv('OPSTRACE_COE_DISPATCH_RATE_LIMIT', 5),
  };
}

/**
 * Lightweight in-memory per-IP / per-user rate limit protecting live/sandbox Brevo COE sends.
 */
export function checkCoeDispatchRateLimit(
  keys: ClientRateKeys,
  config = getCoeDispatchRateLimitConfig(),
  now = Date.now()
): RateLimitDecision {
  return evaluateDualKeys(coeDispatchStore, keys, config, now);
}

export function resetRateLimitStores(): void {
  publicApiStore.clear();
  bedrockIpStore.clear();
  bedrockUserStore.clear();
  bedrockGlobalStore.clear();
  gen3SignUpStore.clear();
  gen3ResendStore.clear();
  gen3SignInStore.clear();
  coeDispatchStore.clear();
  sharedExecutorOverride = null;
}
