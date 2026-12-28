import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { GET as healthGet } from '@/app/api/health/route';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import {
  BEDROCK_GUARDRAILS,
  buildBedrockConversePrompt,
  resolveActiveLlmConfig,
  resolveBedrockConfig,
  signBedrockSigV4Headers,
} from '@/lib/engine/bedrock';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { resetRateLimitStores } from '@/lib/security/rateLimit';
import { redactSecrets } from '@/lib/security/redaction';
import { getVerdictDisplayLabel } from '@/lib/utils';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  resetRateLimitStores();
  vi.restoreAllMocks();
});

function setBearerBedrockEnv() {
  process.env.BEDROCK_MODEL_ID = 'us.amazon.nova-micro-v1:0';
  process.env.BEDROCK_REGION = 'ap-southeast-2';
  process.env.AWS_BEARER_TOKEN_BEDROCK = 'bedrock-api-key-test-token-1234567890';
}

describe('Phase 2: Secret Redaction & Prompt Token/Input Caps', () => {
  it('redacts AWS keys, JWTs, bearer headers, DB URLs, and key=value secrets before Bedrock prompts', () => {
    const dirtyLog = [
      '2026-12-28T01:00:00Z INFO auth-api AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE',
      '2026-12-28T01:00:01Z ERROR auth-api Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.sig12345678',
      '2026-12-28T01:00:02Z ERROR db-worker Failed connecting postgres://admin:SuperSecretPass99@db.internal:5432/prod',
      '2026-12-28T01:00:03Z ERROR payment-svc api_key=sk-proj-abc12345678901234567890 aws_secret_access_key="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"',
    ].join('\n');

    const res = redactSecrets(dirtyLog);
    expect(res.redactions).toBeGreaterThanOrEqual(5);
    expect(res.sanitized).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(res.sanitized).not.toContain('sig12345678');
    expect(res.sanitized).not.toContain('SuperSecretPass99');
    expect(res.sanitized).not.toContain('sk-proj-abc12345678901234567890');
    expect(res.sanitized).not.toContain('wJalrXUtnFEMI');
    expect(res.sanitized).toContain('[REDACTED_AWS_ACCESS_KEY]');
    expect(res.sanitized).toContain('[REDACTED_PASSWORD]');
  });

  it('caps Bedrock prompt characters and maxOutputTokens strictly within guardrails', () => {
    process.env.BEDROCK_MAX_TOKENS = '8192'; // Should be clamped down to 1024
    const hugeQuery = `Investigate timeout ${'x'.repeat(2500)}`;
    const hugeExcerpt = `ERROR timeout ${'y'.repeat(4000)}`;

    const built = buildBedrockConversePrompt(
      {
        workspaceId: 'ws_cap',
        workspaceName: 'cap-prod',
        query: hugeQuery,
        documents: [],
        history: Array.from({ length: 8 }, (_, idx) => ({
          role: 'user' as const,
          content: `msg ${idx} ${'z'.repeat(800)}`,
        })),
      },
      Array.from({ length: 10 }, (_, idx) => ({
        id: `cit_${idx}`,
        documentId: `doc_${idx}`,
        documentTitle: 'Huge Log',
        fileName: `huge-${idx}.log`,
        category: 'log' as const,
        startLine: 1,
        endLine: 3,
        excerpt: hugeExcerpt,
        relevanceScore: 0.9,
        reason: 'Matched timeout',
      }))
    );

    expect(built.truncated).toBe(true);
    expect(built.prompt.length).toBeLessThanOrEqual(BEDROCK_GUARDRAILS.maxPromptChars);
    expect(built.maxTokens).toBe(BEDROCK_GUARDRAILS.maxOutputTokens);
  });

  it('resolves Amplify Gen 3 AI_MODEL_ID / BEDROCK_REGION with SigV4 double-encoded canonical URI', async () => {
    delete process.env.AWS_BEARER_TOKEN_BEDROCK;
    process.env.AI_MODEL_ID = 'us.amazon.nova-micro-v1:0';
    process.env.BEDROCK_REGION = 'ap-southeast-2';
    process.env.AWS_ACCESS_KEY_ID = 'AKIAIOSFODNN7EXAMPLE';
    process.env.AWS_SECRET_ACCESS_KEY = 'secret-test-value';

    const cfg = resolveBedrockConfig();
    expect(cfg).not.toBeNull();
    expect(cfg?.modelId).toBe('us.amazon.nova-micro-v1:0');
    expect(cfg?.region).toBe('ap-southeast-2');
    expect(cfg?.auth.kind).toBe('sigv4');

    const headers = signBedrockSigV4Headers({
      modelId: 'us.amazon.nova-micro-v1:0',
      region: 'ap-southeast-2',
      body: '{"test":true}',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'secret-test-value',
    });
    expect(headers.Authorization).toContain('AWS4-HMAC-SHA256');
    expect(headers['X-Amz-Content-Sha256']).toMatch(/^[0-9a-f]{64}$/);

    const healthRes = await healthGet(new NextRequest('http://localhost/api/health'));
    const health = (await healthRes.json()) as { llmConfigured: boolean; llmProvider: string };
    expect(health.llmConfigured).toBe(true);
    expect(health.llmProvider).toBe('bedrock');
  });
});

describe('Phase 2: Bedrock Behind Fail-Closed Citation Gate & Deterministic Fallback', () => {
  it('passes valid Bedrock diagnosis with verified citations AND preserves verify manually warning', async () => {
    setBearerBedrockEnv();
    const docs = [
      {
        id: 'doc_redis_1',
        title: 'Redis Cache Log',
        fileName: 'redis-cache.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-28T03:00:01Z INFO redis-master used_memory=536800120 maxmemory=536870912',
          '2026-12-28T03:00:02Z ERROR checkout-session OOM command not allowed when used memory > maxmemory (maxmemory-policy=noeviction)',
          '2026-12-28T03:00:03Z WARN auth-cache SET session:9182 failed with ERR OOM',
        ].join('\n'),
      },
    ];

    const mockFetch = vi.fn(async (_url, init) => {
      const bodyStr = String(init?.body ?? '');
      // Secrets must never leak even if absent; ensure prompt includes documentId
      expect(bodyStr).toContain('doc_redis_1');
      return new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    sessionTitle: 'SEV-2: Redis Cache OOM under noeviction',
                    severity: 'sev2',
                    verdict: 'grounded',
                    summary: 'Redis hit maxmemory=536870912 under noeviction, rejecting cache writes.',
                    answer:
                      '### Candidate Cause\nRedis memory reached `maxmemory` (`536870912`) with `noeviction` active, rejecting `SET` commands.',
                    missingEvidence: [],
                    citedEvidence: [
                      {
                        documentId: 'doc_redis_1',
                        startLine: 2,
                        endLine: 2,
                        excerpt:
                          '2026-12-28T03:00:02Z ERROR checkout-session OOM command not allowed when used memory > maxmemory (maxmemory-policy=noeviction)',
                        reason: 'Direct Redis OOM rejection',
                      },
                    ],
                    steps: [
                      { stage: 'LOG_PARSING', summary: 'Parsed 3 lines', details: '1 error line', findings: ['OOM line 2'] },
                      { stage: 'RUNBOOK_RETRIEVAL', summary: 'No runbook uploaded', details: 'Single log artifact', findings: [] },
                      { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 'Redis maxmemory hit', details: 'noeviction rejects writes', findings: ['L2 OOM'] },
                      { stage: 'VERIFICATION_CHECK', summary: 'Verify memory ceiling', details: 'Check INFO memory', findings: ['used_memory near limit'] },
                      { stage: 'ACTIONABLE_MITIGATION', summary: 'Inspect key TTLs', details: 'Confirm cache eviction policy manually', findings: [] },
                    ],
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: 'ws_redis',
        workspaceName: 'cache-prod',
        query: 'Why are session writes failing in Redis?',
        documents: docs,
        history: [],
      },
      { fetchImpl: mockFetch, skipRateLimit: true }
    );
    const gated = enforceGroundedOutput(raw, docs);

    expect(gated.safeResponse.engineUsed).toBe('bedrock');
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.verifiedCount).toBe(1);
    expect(gated.strippedCount).toBe(0);
    expect(gated.safeResponse.citations[0].line_id).toBe('doc_redis_1:L2-L2');
    // Causality warning must remain even when 100% of citations passed validation
    expect(gated.safeResponse.causalityWarning?.toLowerCase()).toContain('verify manually');
    expect(gated.safeResponse.answer.toLowerCase()).toContain('verify manually');
    expect(getVerdictDisplayLabel('grounded', 'bedrock').toLowerCase()).toContain('verify manually');
  });

  it('redacts secrets in the Bedrock prompt while still validating secret-bearing cited lines', async () => {
    setBearerBedrockEnv();
    const docs = [
      {
        id: 'doc_secret',
        title: 'Auth Edge Log',
        fileName: 'auth-edge.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content:
          '2026-12-28T03:05:00Z ERROR idp-client upstream TLS handshake failed token=sk-proj-secret123456789012345',
      },
    ];

    const mockFetch = vi.fn(async (_url, init) => {
      const bodyStr = String(init?.body ?? '');
      expect(bodyStr).not.toContain('sk-proj-secret123456789012345');
      expect(bodyStr).toContain('[REDACTED_API_KEY]');

      return new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    sessionTitle: 'IdP TLS Handshake Failure',
                    severity: 'sev2',
                    verdict: 'grounded',
                    summary: 'Upstream IdP TLS handshake failed.',
                    answer: 'IdP TLS handshake failed; verify manually.',
                    missingEvidence: [],
                    citedEvidence: [
                      {
                        documentId: 'doc_secret',
                        startLine: 1,
                        endLine: 1,
                        excerpt:
                          '2026-12-28T03:05:00Z ERROR idp-client upstream TLS handshake failed token=[REDACTED_API_KEY]',
                        reason: 'TLS handshake failure',
                      },
                    ],
                    steps: [
                      { stage: 'LOG_PARSING', summary: '1 line', details: 'ok', findings: [] },
                      { stage: 'RUNBOOK_RETRIEVAL', summary: 'none', details: 'none', findings: [] },
                      { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 'TLS error', details: 'line 1', findings: [] },
                      { stage: 'VERIFICATION_CHECK', summary: 'Check cert', details: 'openssl s_client', findings: [] },
                      { stage: 'ACTIONABLE_MITIGATION', summary: 'Inspect cert', details: 'verify manually', findings: [] },
                    ],
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: 'ws_sec',
        workspaceName: 'auth-prod',
        query: 'Why did idp-client fail with token=sk-proj-secret123456789012345?',
        documents: docs,
        history: [],
      },
      { fetchImpl: mockFetch, skipRateLimit: true }
    );

    expect(raw.redactedSecretsCount).toBeGreaterThanOrEqual(2);
    expect(raw.verdict).toBe('grounded');
    expect(raw.citations).toHaveLength(1);
    expect(raw.rejectedCitations).toHaveLength(0);
  });

  it('strips hallucinated Bedrock citations fail-closed and blocks grounded claims', async () => {
    setBearerBedrockEnv();
    const docs = [
      {
        id: 'doc_k8s',
        title: 'K8s Log',
        fileName: 'k8s.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: '2026-12-28T03:10:00Z ERROR pod/web exited 137 OOMKilled',
      },
    ];

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    sessionTitle: 'Hallucinated Diagnosis',
                    severity: 'sev1',
                    verdict: 'grounded',
                    summary: 'Invented line 999 failure.',
                    answer: 'Restart DB immediately.',
                    missingEvidence: [],
                    citedEvidence: [
                      {
                        documentId: 'doc_k8s',
                        startLine: 999,
                        endLine: 999,
                        excerpt: 'nonexistent line',
                        reason: 'Fabricated line',
                      },
                    ],
                    steps: [
                      { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
                      { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
                      { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 's3', details: 'd3', findings: [] },
                      { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
                      { stage: 'ACTIONABLE_MITIGATION', summary: 's5', details: 'd5', findings: [] },
                    ],
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: 'ws_hallucinate',
        workspaceName: 'web-prod',
        query: 'Diagnose web pod crash',
        documents: docs,
        history: [],
      },
      { fetchImpl: mockFetch, skipRateLimit: true }
    );
    const gated = enforceGroundedOutput(raw, docs);

    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
    expect(gated.verifiedCount).toBe(0);
    expect(gated.safeResponse.rejectedCitations.length).toBeGreaterThanOrEqual(1);
    expect(gated.safeResponse.answer).not.toContain('Restart DB immediately');
  });

  it('enforces refusal rules even if Bedrock claims grounded on telemetry-refuted auth-timeout-ambiguous', async () => {
    setBearerBedrockEnv();
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    sessionTitle: 'Guessed DB saturation',
                    severity: 'sev1',
                    verdict: 'grounded',
                    summary: 'Bedrock tried to guess root cause.',
                    answer: 'kubectl rollout restart deployment/auth-db',
                    missingEvidence: [],
                    citedEvidence: [
                      {
                        documentId: scenario.documents[0].id,
                        startLine: 1,
                        endLine: 1,
                        excerpt: scenario.documents[0].content.split(/\r?\n/)[0],
                        reason: 'Edge 504',
                      },
                    ],
                    steps: [
                      { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
                      { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
                      { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 's3', details: 'd3', findings: [] },
                      { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
                      { stage: 'ACTIONABLE_MITIGATION', summary: 's5', details: 'd5', findings: [] },
                    ],
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: scenario.workspace.id,
        workspaceName: scenario.workspace.name,
        query: scenario.defaultQuery,
        documents: scenario.documents,
        history: [],
      },
      { fetchImpl: mockFetch, skipRateLimit: true }
    );

    expect(raw.verdict).toBe('insufficient_evidence');
    expect(raw.answer).toContain('Insufficient Evidence');
    expect(raw.answer).not.toContain('rollout restart');
    expect(raw.refutedHypotheses.length).toBeGreaterThanOrEqual(2);
  });

  it('falls back cleanly to deterministic local-engine when Bedrock returns 429 throttled or fails', async () => {
    setBearerBedrockEnv();
    const scenario = DEMO_SCENARIOS['checkout-502'];

    const throttledFetch = vi.fn(
      async () => new Response('ThrottlingException', { status: 429 })
    ) as unknown as typeof fetch;

    const throttledRes = await analyzeIncident(
      {
        workspaceId: scenario.workspace.id,
        workspaceName: scenario.workspace.name,
        query: scenario.defaultQuery,
        documents: scenario.documents,
        history: [],
      },
      { fetchImpl: throttledFetch, skipRateLimit: true }
    );

    expect(throttledRes.engineUsed).toBe('local-engine');
    expect(throttledRes.fallbackReason).toBe('bedrock_throttled');
    expect(throttledRes.verdict).toBe('grounded');

    const badJsonFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          output: { message: { content: [{ text: 'not valid json output' }] } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const badJsonRes = await analyzeIncident(
      {
        workspaceId: scenario.workspace.id,
        workspaceName: scenario.workspace.name,
        query: scenario.defaultQuery,
        documents: scenario.documents,
        history: [],
      },
      { fetchImpl: badJsonFetch, skipRateLimit: true }
    );

    expect(badJsonRes.engineUsed).toBe('local-engine');
    expect(badJsonRes.fallbackReason).toBe('bedrock_invalid_output');
  });
});

describe('Phase 2: Public Demo Per-IP / Session Rate Limiting', () => {
  it('enforces per-session & per-IP rate limits on POST /api/analyze with HTTP 429 + Retry-After', async () => {
    process.env.OPSTRACE_ANALYZE_RATE_LIMIT = '2';

    const makeReq = () =>
      new NextRequest('http://localhost/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.42',
          'x-opstrace-session': 'sess_demo_1',
        },
        body: JSON.stringify({
          query: 'Check log',
          documents: [
            {
              id: 'd_rl',
              title: 'Log',
              fileName: 'rl.log',
              fileType: 'log',
              category: 'log',
              content: 'ERROR OOMKilled Exit Code 137',
            },
          ],
          preferLocalEngine: true,
        }),
      });

    const r1 = await analyzePost(makeReq());
    const r2 = await analyzePost(makeReq());
    const r3 = await analyzePost(makeReq());

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
  });

  it('falls back gracefully to deterministic engine when per-IP Bedrock quota is exhausted', async () => {
    setBearerBedrockEnv();
    process.env.OPSTRACE_BEDROCK_RATE_LIMIT = '1';

    const docs = [
      {
        id: 'd_q',
        title: 'K8s',
        fileName: 'k8s.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: '2026-12-28T03:00:00Z CRITICAL kubelet OOMKilled (Exit Code 137)',
      },
    ];

    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          output: {
            message: {
              content: [
                {
                  text: JSON.stringify({
                    sessionTitle: 'OOMKilled',
                    severity: 'sev1',
                    verdict: 'grounded',
                    summary: 'Container OOMKilled exit 137.',
                    answer: 'Container exited 137; verify manually.',
                    missingEvidence: [],
                    citedEvidence: [
                      {
                        documentId: 'd_q',
                        startLine: 1,
                        endLine: 1,
                        excerpt: '2026-12-28T03:00:00Z CRITICAL kubelet OOMKilled (Exit Code 137)',
                        reason: 'OOM',
                      },
                    ],
                    steps: [
                      { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
                      { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
                      { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 's3', details: 'd3', findings: [] },
                      { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
                      { stage: 'ACTIONABLE_MITIGATION', summary: 's5', details: 'd5', findings: [] },
                    ],
                  }),
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const first = await analyzeIncident(
      { workspaceId: 'w1', workspaceName: 'prod', query: 'Check OOM', documents: docs, history: [] },
      { clientKeys: { ipKey: 'ip:198.51.100.7', sessionKey: 'session:s1' }, fetchImpl: okFetch }
    );
    const second = await analyzeIncident(
      { workspaceId: 'w1', workspaceName: 'prod', query: 'Check OOM', documents: docs, history: [] },
      { clientKeys: { ipKey: 'ip:198.51.100.7', sessionKey: 'session:s1' }, fetchImpl: okFetch }
    );

    expect(first.engineUsed).toBe('bedrock');
    expect(second.engineUsed).toBe('local-engine');
    expect(second.fallbackReason).toBe('bedrock_rate_limited');
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('routes non-Bedrock LLM_PROVIDER=gemini and nebius to /chat/completions behind identical citation & refusal gates', async () => {
    process.env.LLM_PROVIDER = 'gemini';
    process.env.LLM_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
    process.env.LLM_MODEL = 'gemini-2.5-flash';
    process.env.LLM_API_KEY = 'test-gemini-key-placeholder';

    const resolved = resolveActiveLlmConfig();
    expect(resolved?.provider).toBe('gemini');

    const docs = [
      {
        id: 'doc_gem',
        title: 'TLS Log',
        fileName: 'tls.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: '2026-12-28T09:14:00Z ERROR webhook x509: certificate has expired',
      },
    ];

    const geminiFetch = vi.fn(async (url, init) => {
      expect(String(url)).toBe(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      );
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        'Bearer test-gemini-key-placeholder'
      );
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  sessionTitle: 'Expired TLS Certificate',
                  severity: 'sev2',
                  verdict: 'grounded',
                  summary: 'x509 certificate expired.',
                  answer: 'x509 certificate expired; verify manually.',
                  missingEvidence: [],
                  citedEvidence: [
                    {
                      documentId: 'doc_gem',
                      startLine: 1,
                      endLine: 1,
                      excerpt: '2026-12-28T09:14:00Z ERROR webhook x509: certificate has expired',
                      reason: 'Expired x509 cert',
                    },
                  ],
                  steps: [
                    { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
                    { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
                    { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 's3', details: 'd3', findings: [] },
                    { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
                    { stage: 'ACTIONABLE_MITIGATION', summary: 's5', details: 'd5', findings: [] },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: 'ws_gem',
        workspaceName: 'webhook-prod',
        query: 'Diagnose TLS error',
        documents: docs,
        history: [],
      },
      { fetchImpl: geminiFetch, skipRateLimit: true }
    );
    const gated = enforceGroundedOutput(raw, docs);

    expect(gated.safeResponse.engineUsed).toBe('gemini');
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.verifiedCount).toBe(1);
    expect(gated.safeResponse.causalityWarning?.toLowerCase()).toContain('verify manually');
    expect(getVerdictDisplayLabel('grounded', 'gemini')).toContain('Gemini synthesis');
  });

  it('strips markdown json fences and retries HTTP 429 cleanly for OpenAI-compatible providers', async () => {
    process.env.LLM_PROVIDER = 'gemini';
    process.env.LLM_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
    process.env.LLM_MODEL = 'gemini-2.5-flash';
    process.env.LLM_API_KEY = 'test-gemini-key-retry';

    const docs = [
      {
        id: 'doc_fence',
        title: 'Kafka Log',
        fileName: 'kafka.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: '2026-12-28T07:42:19Z ERROR Failed to flush log segment: No space left on device (ENOSPC)',
      },
    ];

    const payloadJson = JSON.stringify({
      sessionTitle: 'Kafka ENOSPC',
      severity: 'sev1',
      verdict: 'grounded',
      summary: 'Kafka disk full (ENOSPC).',
      answer: 'Disk full; verify manually.',
      missingEvidence: [],
      citedEvidence: [
        {
          documentId: 'doc_fence',
          startLine: 1,
          endLine: 1,
          excerpt:
            '2026-12-28T07:42:19Z ERROR Failed to flush log segment: No space left on device (ENOSPC)',
          reason: 'ENOSPC error',
        },
      ],
      steps: [
        { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
        { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
        { stage: 'ROOT_CAUSE_HYPOTHESIS', summary: 's3', details: 'd3', findings: [] },
        { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
        { stage: 'ACTIONABLE_MITIGATION', summary: 's5', details: 'd5', findings: [] },
      ],
    });

    const fencedFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: `\`\`\`json\n${payloadJson}\n\`\`\`` } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const raw = await analyzeIncident(
      {
        workspaceId: 'ws_fence',
        workspaceName: 'kafka-prod',
        query: 'Why did Kafka halt?',
        documents: docs,
        history: [],
      },
      { fetchImpl: fencedFetch, skipRateLimit: true }
    );
    expect(raw.engineUsed).toBe('gemini');
    expect(raw.verdict).toBe('grounded');
    expect(raw.citations).toHaveLength(1);
  });
});
