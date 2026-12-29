import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postGen3Auth } from '@/app/api/gen3/auth/route';
import { GET as getKeepalive } from '@/app/api/keepalive/route';
import {
  AmplifyGen3BackendAdapter,
  GEN3_USER_QUOTAS,
} from '@/lib/amplify/gen3Adapter';
import { BackendWakingError, probeGen3Backend } from '@/lib/amplify/keepAlive';
import { MAX_PASTED_LOG_BYTES, MAX_UPLOADED_DOC_BYTES } from '@/lib/security/limits';
import {
  checkBedrockQuotaAsync,
  checkGen3AuthRateLimitAsync,
  checkPublicAnalyzeRateLimitAsync,
  getRateLimitBackendMode,
  resetRateLimitStores,
  setSharedRateLimitExecutor,
} from '@/lib/security/rateLimit';
import { validateAnalyzePayload } from '@/lib/security/validation';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  resetRateLimitStores();
  vi.restoreAllMocks();
});

describe('Per-User Quotas, Max Log Size & Gen 3 Auth Rate Limits', () => {
  it('rejects pasted/uploaded logs larger than 64 KB with HTTP 413 in validateAnalyzePayload', () => {
    expect(MAX_PASTED_LOG_BYTES).toBe(64 * 1024);
    expect(MAX_UPLOADED_DOC_BYTES).toBe(64 * 1024);

    const oversized = 'x'.repeat(MAX_UPLOADED_DOC_BYTES + 1);
    const result = validateAnalyzePayload({
      query: 'Check log',
      documents: [
        {
          id: 'doc_big',
          fileName: 'oversized.log',
          fileType: 'log',
          category: 'log',
          content: oversized,
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(413);
      expect(result.error).toContain('64 KB');
    }
  });

  it('rejects uploads exceeding 64 KB in AmplifyGen3BackendAdapter before hitting PostgREST', async () => {
    process.env.AMPLIFY_GEN3_API_URL = 'https://gen3-data.example.com/rest/v1';
    process.env.AMPLIFY_GEN3_API_KEY = 'test-gen3-key';

    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const adapter = new AmplifyGen3BackendAdapter();
    await expect(
      adapter.uploadDocument({
        workspaceId: 'ws_1',
        title: 'huge',
        fileName: 'huge.log',
        fileType: 'log',
        category: 'log',
        content: 'a'.repeat(GEN3_USER_QUOTAS.maxDocBytes + 10),
        summary: 'huge file',
      })
    ).rejects.toThrow(/64 KB per-artifact quota/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('surfaces clean PostgreSQL quota violation errors from Data API responses', async () => {
    process.env.AMPLIFY_GEN3_API_URL = 'https://gen3-data.example.com/rest/v1';
    process.env.AMPLIFY_GEN3_API_KEY = 'test-gen3-key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            code: '23514',
            message: 'Quota exceeded: max 50 documents per user.',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const adapter = new AmplifyGen3BackendAdapter();
    await expect(
      adapter.uploadDocument({
        workspaceId: 'ws_1',
        title: 'ok',
        fileName: 'ok.log',
        fileType: 'log',
        category: 'log',
        content: 'ERROR sample line',
        summary: '1 line',
      })
    ).rejects.toThrow(/Quota exceeded: max 50 documents per user\./);
  });

  it('enforces per-IP 429 rate limits on /api/gen3/auth signUp and resendVerification', async () => {
    resetRateLimitStores();
    process.env.AMPLIFY_BACKEND_URL = 'https://abc123.backend.amplify.app';
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.test';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ token: null, user: { id: 'u1', emailVerified: false } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    // Sign-up limit defaults to 5 per 15 min per IP; 6th attempt must return 429
    for (let i = 0; i < 5; i++) {
      const res = await postGen3Auth(
        new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.42',
            origin: 'https://preview-k4lg--opstrace-sentinel.amplify.app',
            host: 'preview-k4lg--opstrace-sentinel.amplify.app',
          },
          body: JSON.stringify({
            action: 'signUp',
            email: `user${i}@example.org`,
            password: 'StrongPassword123!',
          }),
        })
      );
      expect(res.status).toBe(200);
    }

    const blockedSignUp = await postGen3Auth(
      new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.42',
          origin: 'https://preview-k4lg--opstrace-sentinel.amplify.app',
          host: 'preview-k4lg--opstrace-sentinel.amplify.app',
        },
        body: JSON.stringify({
          action: 'signUp',
          email: 'user6@example.org',
          password: 'StrongPassword123!',
        }),
      })
    );
    expect(blockedSignUp.status).toBe(429);
    expect(blockedSignUp.headers.get('retry-after')).toBeTruthy();

    // Different IP can resend up to 3 times; 4th resend returns 429
    for (let i = 0; i < 3; i++) {
      const res = await postGen3Auth(
        new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.99',
            origin: 'https://preview-k4lg--opstrace-sentinel.amplify.app',
            host: 'preview-k4lg--opstrace-sentinel.amplify.app',
          },
          body: JSON.stringify({
            action: 'resendVerification',
            email: 'user@example.org',
          }),
        })
      );
      expect(res.status).toBe(200);
    }

    const blockedResend = await postGen3Auth(
      new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.99',
          origin: 'https://preview-k4lg--opstrace-sentinel.amplify.app',
          host: 'preview-k4lg--opstrace-sentinel.amplify.app',
        },
        body: JSON.stringify({
          action: 'resendVerification',
          email: 'user@example.org',
        }),
      })
    );
    expect(blockedResend.status).toBe(429);
  });

  it('defines PostgreSQL quota CHECK and SECURITY INVOKER triggers in the quota migration without disabling RLS', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'migrations/20261229065110_enforce_per_user_quotas.sql'),
      'utf8'
    );

    expect(sql).toContain('octet_length(content) <= 65536');
    expect(sql).toContain('ws_count >= 10');
    expect(sql).toContain('user_doc_count >= 50');
    expect(sql).toContain('ws_doc_count >= 20');
    expect(sql).toContain('2097152');
    expect(sql).toContain('sess_count >= 30');
    expect(sql).toContain('SECURITY INVOKER');
    expect(sql).toContain("SET search_path = ''");
    expect(sql).not.toMatch(/SECURITY DEFINER|DISABLE ROW LEVEL SECURITY|USING\s*\(\s*true\s*\)/i);
  });

  it('serializes quota triggers with pg_advisory_xact_lock in the follow-up migration', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'migrations/20261229071213_serialize_quota_triggers.sql'),
      'utf8'
    );
    expect(sql).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(sql).toContain('opstrace_ws_quota:');
    expect(sql).toContain('opstrace_doc_quota:');
    expect(sql).toContain('opstrace_sess_quota:');
    expect(sql).not.toMatch(/SECURITY DEFINER|DISABLE ROW LEVEL SECURITY/i);
  });

  it('detects cold/paused Gen 3 backends as "waking" in probeGen3Backend and /api/keepalive', async () => {
    const sleepingProbe = await probeGen3Backend(
      { url: 'https://abc123.backend.amplify.app', publishableKey: 'hpk_v1.test' },
      {
        touchDatabase: true,
        fetchImpl: vi.fn(async () => new Response('PAUSED', { status: 503 })) as unknown as typeof fetch,
      }
    );
    expect(sleepingProbe.backendStatus).toBe('waking');

    const readyProbe = await probeGen3Backend(
      { url: 'https://abc123.backend.amplify.app', publishableKey: 'hpk_v1.test' },
      {
        touchDatabase: true,
        fetchImpl: vi.fn(async (url) => {
          if (String(url).endsWith('/health')) return new Response('ok', { status: 200 });
          return new Response(JSON.stringify({ code: '42501' }), { status: 401 });
        }) as unknown as typeof fetch,
      }
    );
    expect(readyProbe.backendStatus).toBe('ready');

    process.env.AMPLIFY_BACKEND_URL = 'https://abc123.backend.amplify.app';
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('pausing', { status: 503 }))
    );

    const keepaliveRes = await getKeepalive(new NextRequest('http://localhost/api/keepalive'));
    expect(keepaliveRes.status).toBe(200);
    const keepaliveJson = (await keepaliveRes.json()) as { ok: boolean; backendStatus: string };
    expect(keepaliveJson.ok).toBe(false);
    expect(keepaliveJson.backendStatus).toBe('waking');
  });

  it('surfaces BackendWakingError in adapter and HTTP 503 BACKEND_WAKING from /api/gen3/auth when backend is paused', async () => {
    process.env.AMPLIFY_GEN3_API_URL = 'https://gen3-data.example.com/rest/v1';
    process.env.AMPLIFY_GEN3_API_KEY = 'test-gen3-key';
    process.env.AMPLIFY_BACKEND_URL = 'https://abc123.backend.amplify.app';
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.test';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Backend database is paused', { status: 503 }))
    );

    const adapter = new AmplifyGen3BackendAdapter();
    await expect(adapter.listWorkspaces()).rejects.toBeInstanceOf(BackendWakingError);

    const authRes = await postGen3Auth(
      new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.77',
          origin: 'https://preview-k4lg--opstrace-sentinel.amplify.app',
          host: 'preview-k4lg--opstrace-sentinel.amplify.app',
        },
        body: JSON.stringify({
          action: 'signIn',
          email: 'user@example.org',
          password: 'StrongPassword123!',
        }),
      })
    );
    expect(authRes.status).toBe(503);
    const authJson = (await authRes.json()) as { code?: string };
    expect(authJson.code).toBe('BACKEND_WAKING');
  });

  it('persists rate-limit and Bedrock budget counters across serverless instances via shared PostgreSQL RPC and fails closed on Bedrock quota DB errors', async () => {
    expect(getRateLimitBackendMode()).toBe('in-memory');

    // Simulate a single shared Postgres rate_limit_counters table across two isolated cold-started serverless instances
    const pgTable = new Map<string, { count: number; resetAtMs: number }>();
    const makeExecutor =
      () => async (bucketKey: string, windowMs: number, maxRequests: number) => {
        const now = Date.now();
        const prev = pgTable.get(bucketKey);
        if (!prev || prev.resetAtMs <= now) {
          const resetAtMs = now + windowMs;
          pgTable.set(bucketKey, { count: 1, resetAtMs });
          return { allowed: true, remaining: maxRequests - 1, resetAtMs, retryAfterSec: Math.ceil(windowMs / 1000) };
        }
        const nextCount = Math.min(prev.count + 1, maxRequests + 1);
        prev.count = nextCount;
        return {
          allowed: nextCount <= maxRequests,
          remaining: Math.max(0, maxRequests - nextCount),
          resetAtMs: prev.resetAtMs,
          retryAfterSec: Math.max(1, Math.ceil((prev.resetAtMs - now) / 1000)),
        };
      };

    const sharedExecutor = makeExecutor();
    setSharedRateLimitExecutor(sharedExecutor);
    expect(getRateLimitBackendMode()).toBe('shared-postgres');

    // Instance A consumes 4 of 5 signUp slots and 1 Bedrock call
    for (let i = 0; i < 4; i++) {
      const d = await checkGen3AuthRateLimitAsync(
        { ipKey: 'ip:198.51.100.55', sessionKey: null },
        'signUp'
      );
      expect(d.allowed).toBe(true);
    }
    const br1 = await checkBedrockQuotaAsync(
      { ipKey: 'ip:198.51.100.55', sessionKey: 'session:user_a' },
      {
        perIpHourly: { windowMs: 3_600_000, maxRequests: 2 },
        perUserDaily: { windowMs: 86_400_000, maxRequests: 20 },
        globalDaily: { windowMs: 86_400_000, maxRequests: 200 },
      }
    );
    expect(br1.allowed).toBe(true);

    // Cold start / route hits Instance B: clear all per-instance in-memory Maps, re-bind shared PG table
    resetRateLimitStores();
    setSharedRateLimitExecutor(sharedExecutor);

    const fifthSignUp = await checkGen3AuthRateLimitAsync(
      { ipKey: 'ip:198.51.100.55', sessionKey: null },
      'signUp'
    );
    expect(fifthSignUp.allowed).toBe(true);
    const sixthSignUp = await checkGen3AuthRateLimitAsync(
      { ipKey: 'ip:198.51.100.55', sessionKey: null },
      'signUp'
    );
    expect(sixthSignUp.allowed).toBe(false);

    const br2 = await checkBedrockQuotaAsync(
      { ipKey: 'ip:198.51.100.55', sessionKey: 'session:user_a' },
      {
        perIpHourly: { windowMs: 3_600_000, maxRequests: 2 },
        perUserDaily: { windowMs: 86_400_000, maxRequests: 20 },
        globalDaily: { windowMs: 86_400_000, maxRequests: 200 },
      }
    );
    expect(br2.allowed).toBe(true);
    const br3BlockedAcrossInstances = await checkBedrockQuotaAsync(
      { ipKey: 'ip:198.51.100.55', sessionKey: 'session:user_a' },
      {
        perIpHourly: { windowMs: 3_600_000, maxRequests: 2 },
        perUserDaily: { windowMs: 86_400_000, maxRequests: 20 },
        globalDaily: { windowMs: 86_400_000, maxRequests: 200 },
      }
    );
    expect(br3BlockedAcrossInstances.allowed).toBe(false);

    // Shared DB failure must FAIL CLOSED for Bedrock quota so budget cannot be exceeded
    setSharedRateLimitExecutor(async () => {
      throw new Error('PG connection timeout');
    });
    const failedClosed = await checkBedrockQuotaAsync({
      ipKey: 'ip:198.51.100.99',
      sessionKey: null,
    });
    expect(failedClosed.allowed).toBe(false);
    if (!failedClosed.allowed) {
      expect(failedClosed.scope).toBe('global');
    }

    // Shared DB failure must FAIL OPEN to in-memory limiter for public /api/analyze so guest mode never breaks
    const guestFailOpen1 = await checkPublicAnalyzeRateLimitAsync(
      { ipKey: 'ip:198.51.100.88', sessionKey: null },
      { windowMs: 60_000, maxRequests: 2 }
    );
    const guestFailOpen2 = await checkPublicAnalyzeRateLimitAsync(
      { ipKey: 'ip:198.51.100.88', sessionKey: null },
      { windowMs: 60_000, maxRequests: 2 }
    );
    const guestFailOpen3BlockedByMemory = await checkPublicAnalyzeRateLimitAsync(
      { ipKey: 'ip:198.51.100.88', sessionKey: null },
      { windowMs: 60_000, maxRequests: 2 }
    );
    expect(guestFailOpen1.allowed).toBe(true);
    expect(guestFailOpen2.allowed).toBe(true);
    expect(guestFailOpen3BlockedByMemory.allowed).toBe(false);

    const sql = fs.readFileSync(
      path.join(process.cwd(), 'migrations/20261229091000_create_rate_limits_table.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE public.rate_limit_counters');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON TABLE public.rate_limit_counters FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.consume_rate_limit');
    expect(sql).toContain('DELETE FROM public.rate_limit_counters');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, BIGINT, INTEGER) FROM PUBLIC, anon, authenticated');
  });
});
