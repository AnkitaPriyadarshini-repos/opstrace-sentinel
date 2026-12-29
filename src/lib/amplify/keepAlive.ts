export type Gen3BackendHealthState = 'ready' | 'waking' | 'unconfigured';

export class BackendWakingError extends Error {
  readonly code = 'BACKEND_WAKING';

  constructor(
    message = 'AWS backend database is waking up from an idle pause (~15–60s). Guest / Local mode works immediately.'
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
  return /\b(waking up|paused|pausing|resuming|HTTP 503|HTTP 504|BACKEND_WAKING)\b/i.test(
    err.message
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
