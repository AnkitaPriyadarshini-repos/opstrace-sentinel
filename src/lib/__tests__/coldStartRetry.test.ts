import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getGen3Auth } from '@/app/api/gen3/auth/route';
import {
  BackendWakingError,
  COLD_START_RETRY_LIMIT,
  COLD_START_WAKING_MESSAGE,
  retryWhileWaking,
} from '@/lib/amplify/keepAlive';

describe('Task 3: Bounded cold-start waking retries without silent local fallback', () => {
  it('retries bounded times on waking errors and succeeds if backend wakes before limit', async () => {
    const attempts: number[] = [];
    const onWakingAttempt = vi.fn();
    let call = 0;

    const result = await retryWhileWaking(
      async (attempt) => {
        attempts.push(attempt);
        call++;
        if (call < 3) {
          throw new BackendWakingError(COLD_START_WAKING_MESSAGE);
        }
        return 'ok';
      },
      {
        maxAttempts: COLD_START_RETRY_LIMIT,
        delayMs: 1,
        onWakingAttempt,
        sleepFn: async () => undefined,
      }
    );

    expect(result).toBe('ok');
    expect(attempts).toEqual([1, 2, 3]);
    expect(onWakingAttempt).toHaveBeenCalledTimes(2);
  });

  it('stops after maxAttempts and throws a clear waking error instead of retrying forever', async () => {
    const sleepFn = vi.fn(async () => undefined);
    const op = vi.fn(async () => {
      throw new BackendWakingError(COLD_START_WAKING_MESSAGE);
    });

    await expect(
      retryWhileWaking(op, {
        maxAttempts: 4,
        delayMs: 10,
        sleepFn,
      })
    ).rejects.toThrow(/after 4 attempts/i);

    expect(op).toHaveBeenCalledTimes(4);
    expect(sleepFn).toHaveBeenCalledTimes(3);
  });

  it('keeps dashboard cold-start errors in AWS mode with Retry UX and zero silent local fallback', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/dashboard/OpsTraceDashboard.tsx'),
      'utf8'
    );
    expect(src).toContain('COLD_START_WAKING_MESSAGE');
    expect(src).toContain('retryWhileWaking');
    expect(src).toContain('Retry');
    // Must not silently fall back to local DEMO_WORKSPACE inside catch when targetMode === aws
    expect(src).not.toMatch(/if\s*\(\s*targetMode\s*===\s*'aws'\s*&&\s*isBackendWakingError\(err\)\s*\)\s*\{\s*setAwsBackendState\('waking'\);\s*setMode\('local'\)/);
  });

  it('preserves session cookie and returns HTTP 503 BACKEND_WAKING on GET /api/gen3/auth when backend is waking', async () => {
    const origUrl = process.env.AMPLIFY_BACKEND_URL;
    const origKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    process.env.AMPLIFY_BACKEND_URL = 'https://abc123.backend.amplify.app';
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.test_key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('PAUSED', { status: 503 }))
    );

    try {
      const cookieVal = Buffer.from('better-auth.session_token=tok123', 'utf8').toString('base64url');
      const req = new NextRequest('https://opstrace-sentinel.amplify.app/api/gen3/auth', {
        headers: {
          host: 'opstrace-sentinel.amplify.app',
          cookie: `opstrace_gen3_session=${cookieVal}`,
        },
      });
      const res = await getGen3Auth(req);
      expect(res.status).toBe(503);
      const json = (await res.json()) as { code?: string; error?: string };
      expect(json.code).toBe('BACKEND_WAKING');
      expect(json.error).toContain('Waking the database, a few seconds');
      // Session cookie must NOT be cleared on transient 503 waking
      expect(res.headers.get('set-cookie')).toBeNull();
    } finally {
      vi.restoreAllMocks();
      if (origUrl === undefined) delete process.env.AMPLIFY_BACKEND_URL;
      else process.env.AMPLIFY_BACKEND_URL = origUrl;
      if (origKey === undefined) delete process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
      else process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = origKey;
    }
  });
});
