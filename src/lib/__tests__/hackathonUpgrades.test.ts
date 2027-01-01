import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as dispatchCoePost } from '@/app/api/dispatch/coe/route';
import * as authGuard from '@/lib/security/authGuard';
import { resetRateLimitStores } from '@/lib/security/rateLimit';
import {
  buildPostMortemMarkdown,
  buildStructuredPostMortem,
  regenerateCoeSection,
} from '@/lib/exportPostMortem';
import {
  aggregateRunbookGaps,
  buildEscalationItemFromSession,
  buildEscalationItemFromVerify,
  shouldAutoEscalateSession,
  updateEscalationReview,
  upsertEscalationItem,
} from '@/lib/incident/escalationQueue';
import { verifyExternalAiAnswer } from '@/lib/verify/verifyAnswer';
import { CitationExcerpt, IncidentSession, Workspace } from '@/types/opstrace';

const MOCK_WORKSPACE: Workspace = {
  id: 'ws_test_1',
  name: 'auth-edge-prod',
  slug: 'auth-edge-prod',
  description: 'Auth edge cluster',
  environment: 'production',
  createdAt: '2026-12-30T00:00:00Z',
  updatedAt: '2026-12-30T00:00:00Z',
};

const MOCK_CITATIONS: CitationExcerpt[] = [
  {
    id: 'cit_1',
    line_id: 'auth-gateway-timeout.log:L4-L4',
    snippetHash: 'fnv_1122334455667788',
    documentId: 'doc_1',
    documentTitle: 'auth-gateway-timeout',
    fileName: 'auth-gateway-timeout.log',
    category: 'log',
    startLine: 4,
    endLine: 4,
    excerpt: '2026-12-18T06:12:28.004Z ERROR token-service err="JWKSFetchTimeout"',
    relevanceScore: 0.92,
    reason: 'Direct upstream JWKS handshake timeout line',
  },
];

const MOCK_GROUNDED_SESSION: IncidentSession = {
  id: 'sess_checkout_1',
  workspaceId: 'ws_checkout',
  title: 'Checkout 502 Pool Saturation',
  severity: 'sev1',
  status: 'investigating',
  verdict: 'grounded',
  query: 'Diagnose checkout 502 surge',
  summary: 'Unindexed query saturated PgBouncer checkout_primary.',
  totalLatencyMs: 142,
  overallConfidence: 0.91,
  refutedHypotheses: [],
  missingEvidence: [],
  rejectedCitations: [],
  traceSteps: [
    {
      id: 'st_1',
      sessionId: 'sess_checkout_1',
      stepOrder: 1,
      stage: 'ROOT_CAUSE_HYPOTHESIS',
      title: 'Root Cause Hypothesis',
      status: 'completed',
      latencyMs: 42,
      confidence: 0.91,
      summary: 'PgBouncer pool saturated due to missing index.',
      details: 'Verified pool wait queue reached 148 connections.',
      findings: ['cl_waiting=148'],
      citations: MOCK_CITATIONS,
    },
  ],
  messages: [],
  createdAt: '2026-12-30T01:00:00Z',
  updatedAt: '2026-12-30T01:00:00Z',
};

const MOCK_ESCALATED_SESSION: IncidentSession = {
  ...MOCK_GROUNDED_SESSION,
  id: 'sess_auth_esc_1',
  workspaceId: 'ws_test_1',
  title: 'Auth 504 Insufficient Telemetry',
  verdict: 'insufficient_evidence',
  summary: 'Refused causal blame until upstream DNS logs are collected.',
  overallConfidence: 0.34,
  missingEvidence: ['coredns-metrics', 'vpc-flow-logs'],
  refutedHypotheses: [
    {
      hypothesis: 'Auth DB connection pool exhaustion',
      counterEvidence: 'active_conns=12/50 (24%)',
      citationIds: ['cit_1'],
    },
  ],
};

describe('Confidence-Gated Escalation Queue & Runbook Gaps', () => {
  it('auto-escalates non-grounded or low-confidence sessions while skipping healthy grounded traces', () => {
    expect(shouldAutoEscalateSession(MOCK_GROUNDED_SESSION)).toBe(false);
    expect(shouldAutoEscalateSession(MOCK_ESCALATED_SESSION)).toBe(true);
    expect(
      shouldAutoEscalateSession({
        verdict: 'grounded',
        overallConfidence: 0.42,
        rejectedCitations: [],
      })
    ).toBe(true);
  });

  it('carries forward partial AnswerTrail and aggregates Top Documentation & Runbook Gaps', () => {
    const item = buildEscalationItemFromSession(MOCK_ESCALATED_SESSION);
    expect(item.reviewStatus).toBe('needs_review');
    expect(item.trailSteps).toHaveLength(1);
    expect(item.missingEvidence).toEqual(['coredns-metrics', 'vpc-flow-logs']);

    let queue = upsertEscalationItem([], item);
    queue = updateEscalationReview(queue, item.id, {
      reviewStatus: 'runbook_gap',
      runbookGapTopic: 'coredns-metrics',
      reviewerNote: 'Add kubectl kube-dns command to Tier-1 runbook.',
    });

    const gaps = aggregateRunbookGaps(queue);
    expect(gaps[0]?.topic).toBe('coredns-metrics');
    expect(gaps[0]?.count).toBeGreaterThanOrEqual(2);
    expect(gaps.some((g) => g.topic === 'vpc-flow-logs')).toBe(true);
  });

  it('builds a local escalation queue item from failed /verify output with zero network calls', () => {
    const verifyRes = verifyExternalAiAnswer({
      fileName: 'edge.log',
      question: 'Why did login fail?',
      rawLogText: '2026-12-30T00:00:01Z INFO token-service ok=true',
      rawAiAnswerText: JSON.stringify({
        verdict: 'grounded',
        causes: [
          {
            claim: 'Redis died',
            citations: [{ line_id: 'verify_doc:L99-L99', snippetHash: 'fnv_deadbeef' }],
          },
        ],
        commands: [],
      }),
    });

    const escItem = buildEscalationItemFromVerify({
      fileName: 'edge.log',
      question: 'Why did login fail?',
      result: verifyRes,
    });
    expect(escItem.source).toBe('verify');
    expect(escItem.verdict).toBe('insufficient_evidence');
    expect(escItem.reviewStatus).toBe('needs_review');
  });
});

describe('Checkpointed, Section-Editable COE Post-Mortem', () => {
  it('keeps Root Cause, Timeline, and Citations immutable when editing downstream COE sections', () => {
    const baseMarkdown = buildPostMortemMarkdown(
      MOCK_GROUNDED_SESSION,
      MOCK_WORKSPACE,
      MOCK_CITATIONS
    );
    const structured = buildStructuredPostMortem(
      MOCK_GROUNDED_SESSION,
      MOCK_WORKSPACE,
      MOCK_CITATIONS
    );

    const editedMarkdown = buildPostMortemMarkdown(
      MOCK_GROUNDED_SESSION,
      MOCK_WORKSPACE,
      MOCK_CITATIONS,
      {
        sectionOverrides: {
          executiveSummary: 'CUSTOM EXEC SUMMARY FOR STAFF REVIEW.',
          remediationActions: '- [P0] Custom containment step validated in prod.',
          preventionChecklist: '- [ ] Custom synthetic canary assertion.',
        },
      }
    );

    expect(editedMarkdown).toContain('CUSTOM EXEC SUMMARY FOR STAFF REVIEW.');
    expect(editedMarkdown).toContain('- [P0] Custom containment step validated in prod.');
    expect(editedMarkdown).toContain('- [ ] Custom synthetic canary assertion.');
    expect(editedMarkdown).toContain(structured.lockedRootCauseText);
    expect(editedMarkdown).toContain(structured.lockedCitationsText);
    expect(editedMarkdown).toContain('auth-gateway-timeout.log:L4-L4');
    expect(baseMarkdown).toContain('## 2. Root Cause [Audit-Proof Locked]');
  });

  it('deterministically regenerates downstream sections without touching evidence', () => {
    const v1 = regenerateCoeSection('executiveSummary', MOCK_ESCALATED_SESSION, 1);
    const v2 = regenerateCoeSection('executiveSummary', MOCK_ESCALATED_SESSION, 2);
    expect(v1).not.toBe(v2);
    expect(v1).toContain('34% confidence');
  });
});

describe('Brevo COE Email Dispatch Route (/api/dispatch/coe)', () => {
  const originalEnv = { ...process.env };
  const fetchSpy = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchSpy);
    fetchSpy.mockReset();
    resetRateLimitStores();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetRateLimitStores();
  });

  it('returns clean dry-run preview payload when BREVO_API_KEY is unset and redacts personal BREVO_SENDER_EMAIL', async () => {
    delete process.env.BREVO_API_KEY;
    process.env.BREVO_SENDER_EMAIL = 'private-owner@company-internal.io';
    const req = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: 'sre-lead@example.org',
        title: 'Checkout 502 Verified COE',
        verdict: 'grounded',
        confidenceScore: 0.91,
        citationsCount: 4,
        markdown: '# COE Report\n\nVerified evidence.',
      }),
    });

    const res = await dispatchCoePost(req);
    const json = (await res.json()) as {
      ok: boolean;
      mode: string;
      payload: { sender: { email: string }; subject: string; to: Array<{ email: string }> };
    };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.mode).toBe('dry-run');
    expect(json.payload.sender.email).toBe('redacted-sender@example.org');
    expect(json.payload.sender.email).not.toContain('private-owner@company-internal.io');
    expect(json.payload.to[0]?.email).toBe('sre-lead@example.org');
    expect(json.payload.subject).toContain('[Verified COE]');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('suppresses Brevo email to dry-run for unauthenticated or fake-token requests even when sandbox is true', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-synthetic-test-key';
    const headerVariants: Array<Record<string, string>> = [
      { 'Content-Type': 'application/json' },
      { 'Content-Type': 'application/json', Authorization: 'Bearer fake.invalid.jwt' },
    ];
    for (const headers of headerVariants) {
      const req = new NextRequest('http://localhost:3000/api/dispatch/coe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipientEmail: 'oncall@example.org',
          title: 'Auth 504 COE',
          verdict: 'insufficient_evidence',
          markdown: '# Escalated COE',
          sandbox: true,
        }),
      });

      const res = await dispatchCoePost(req);
      const json = (await res.json()) as { ok: boolean; mode: string };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.mode).toBe('dry-run');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends via Brevo API with X-Sib-Sandbox: drop ONLY when verified user and BREVO_API_KEY are set', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-synthetic-test-key';
    process.env.BREVO_SENDER_EMAIL = 'personal@private-domain.net';
    vi.spyOn(authGuard, 'resolveVerifiedSessionUser').mockResolvedValue({
      verified: true,
      userId: 'usr_verified_1',
    });
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<msg-sandbox-123@brevo.com>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const req = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '203.0.113.10',
      },
      body: JSON.stringify({
        recipientEmail: 'judge-demo@example.org',
        title: 'Checkout 502 Verified COE',
        verdict: 'grounded',
        markdown: '# Verified COE Markdown',
        sandbox: true,
      }),
    });

    const res = await dispatchCoePost(req);
    const json = (await res.json()) as {
      ok: boolean;
      mode: string;
      sandbox: boolean;
      messageId: string;
      payload: { sender: { email: string } };
    };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.mode).toBe('sandbox');
    expect(json.sandbox).toBe(true);
    expect(json.messageId).toBe('<msg-sandbox-123@brevo.com>');
    expect(json.payload.sender.email).toBe('redacted-sender@example.org');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    const hdrs = (init?.headers ?? {}) as Record<string, string>;
    expect(hdrs['X-Sib-Sandbox']).toBe('drop');
    expect(hdrs['api-key']).toBe('xkeysib-synthetic-test-key');
  });

  it('enforces per-IP/per-user 5/min rate limit (HTTP 429) on verified Brevo sends', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-synthetic-test-key';
    vi.spyOn(authGuard, 'resolveVerifiedSessionUser').mockResolvedValue({
      verified: true,
      userId: 'usr_ratelimit_1',
    });
    fetchSpy.mockImplementation(
      async () =>
        new Response(JSON.stringify({ messageId: '<msg-ok@brevo.com>' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
    );

    for (let i = 0; i < 5; i++) {
      const okReq = new NextRequest('http://localhost:3000/api/dispatch/coe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.55',
        },
        body: JSON.stringify({
          recipientEmail: 'judge-demo@example.org',
          markdown: '# Verified COE Markdown',
          sandbox: true,
        }),
      });
      const res = await dispatchCoePost(okReq);
      expect(res.status).toBe(200);
    }

    const blockedReq = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '203.0.113.55',
      },
      body: JSON.stringify({
        recipientEmail: 'judge-demo@example.org',
        markdown: '# Verified COE Markdown',
        sandbox: true,
      }),
    });
    const blockedRes = await dispatchCoePost(blockedReq);
    const blockedJson = (await blockedRes.json()) as { ok: boolean; error: string };
    expect(blockedRes.status).toBe(429);
    expect(blockedJson.ok).toBe(false);
    expect(blockedJson.error).toContain('Too Many Requests');
    expect(blockedRes.headers.get('Retry-After')).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledTimes(5);
  });

  it('blocks authenticated users from emailing arbitrary non-allowlisted addresses with HTTP 403', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-synthetic-test-key';
    vi.spyOn(authGuard, 'resolveVerifiedSessionUser').mockResolvedValue({
      verified: true,
      userId: 'usr_domain_check',
    });

    const req = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: 'arbitrary-target@external-domain.net',
        markdown: '# Verified COE Markdown',
        sandbox: true,
      }),
    });

    const res = await dispatchCoePost(req);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(res.status).toBe(403);
    expect(json.ok).toBe(false);
    expect(json.error).toContain('Recipient domain is not permitted');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects malformed recipient emails and empty markdown payloads with HTTP 400', async () => {
    const badEmailReq = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: 'not-an-email',
        markdown: '# Valid COE',
      }),
    });
    const res1 = await dispatchCoePost(badEmailReq);
    expect(res1.status).toBe(400);

    const emptyMdReq = new NextRequest('http://localhost:3000/api/dispatch/coe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: 'valid@example.org',
        markdown: '   ',
      }),
    });
    const res2 = await dispatchCoePost(emptyMdReq);
    expect(res2.status).toBe(400);
  });
});
