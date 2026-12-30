export type Gen3BackendHealthState = 'ready' | 'waking' | 'unconfigured';

export const COLD_START_WAKING_MESSAGE = 'Waking the database, a few seconds';
export const COLD_START_RETRY_LIMIT = 4;

export class BackendWakingError extends Error {
  readonly code = 'BACKEND_WAKING';

  constructor(
    message = `${COLD_START_WAKING_MESSAGE}.`
  ) {
    super(message);
    this.name = 'BackendWakingError';
  }
}

export function isBackendWakingSignal(status: number, bodyText = ''): boolean {
  if (status === 503 || status === 504 || status === 429) return true;
  return /\b(pausing|paused|resuming|waking|starting|cold_start|database was not answering)\b/i.test(
    bodyText
  );
}

export function isBackendWakingError(err: unknown): boolean {
  if (err instanceof BackendWakingError) return true;
  if (!(err instanceof Error)) return false;
  return /\b(waking the database|waking up|paused|pausing|resuming|HTTP 503|HTTP 504|BACKEND_WAKING)\b/i.test(
    err.message
  );
}

export interface RetryWakingOptions {
  maxAttempts?: number;
  delayMs?: number;
  onWakingAttempt?: (attempt: number, maxAttempts: number) => void;
  sleepFn?: (ms: number) => Promise<void>;
}

export async function retryWhileWaking<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryWakingOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? COLD_START_RETRY_LIMIT);
  const delayMs = options.delayMs ?? 2500;
  const sleepFn =
    options.sleepFn ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (err) {
      if (!isBackendWakingError(err)) {
        throw err;
      }
      lastErr = err;
      options.onWakingAttempt?.(attempt, maxAttempts);
      if (attempt < maxAttempts) {
        await sleepFn(delayMs);
      }
    }
  }

  const detail =
    lastErr instanceof Error && lastErr.message
      ? ` (${lastErr.message})`
      : '';
  throw new BackendWakingError(
    `Could not reach the AWS database after ${maxAttempts} attempts${detail}. Click Retry to try again.`
  );
}

export interface ProbeGen3Options {
  touchDatabase?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ProbeGen3Result {
  backendStatus: Gen3BackendHealthState;
  latencyMs: number;
  detail?: string;
}

/**
 * Lightweight probe for Amplify Gen 3 backend liveness and idle keep-alive.
 * Cold/paused backends (503/504/timeout/PAUSED) map cleanly to 'waking' rather than crashing callers.
 */
export async function probeGen3Backend(
  config: { url: string; publishableKey?: string } | null,
  options: ProbeGen3Options = {}
): Promise<ProbeGen3Result> {
  if (!config?.url) {
    return { backendStatus: 'unconfigured', latencyMs: 0 };
  }

  const started = Date.now();
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 2500;
  const baseUrl = config.url.replace(/\/+$/, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const healthRes = await fetchFn(`${baseUrl}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const healthText = await healthRes.text().catch(() => '');

    if (!healthRes.ok || isBackendWakingSignal(healthRes.status, healthText)) {
      return {
        backendStatus: 'waking',
        latencyMs: Date.now() - started,
        detail: `Health HTTP ${healthRes.status}`,
      };
    }

    if (options.touchDatabase && config.publishableKey) {
      // Lightweight PostgREST read with apikey only (returns 401/42501 without exposing private data)
      // so managed PostgreSQL records activity and avoids 7-day free-tier idle auto-pause.
      const dbRes = await fetchFn(`${baseUrl}/rest/workspaces?select=id&limit=1`, {
        method: 'GET',
        headers: { apikey: config.publishableKey },
        cache: 'no-store',
        signal: controller.signal,
      });
      const dbText = await dbRes.text().catch(() => '');
      if (isBackendWakingSignal(dbRes.status, dbText) || dbRes.status >= 500) {
        return {
          backendStatus: 'waking',
          latencyMs: Date.now() - started,
          detail: `Data API HTTP ${dbRes.status}`,
        };
      }
    }

    return {
      backendStatus: 'ready',
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      backendStatus: 'waking',
      latencyMs: Date.now() - started,
      detail: err instanceof Error ? err.message : 'Backend probe failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
