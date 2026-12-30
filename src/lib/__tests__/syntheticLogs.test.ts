import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '@/lib/incident/verification';
import { IncidentSession } from '@/types/opstrace';
import {
  formatSyntheticLogsTable,
  runSyntheticLogsEval,
} from '../../../scripts/synthetic-logs-eval';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
});

describe('Hand-Written Synthetic Logs & Refusal-First Honesty Tests', () => {
  it('runs all 5 hand-written synthetic logs cleanly and returns insufficient_evidence for unmatched Nginx & Node logs', async () => {
    const results = await runSyntheticLogsEval();
    console.log('\n' + formatSyntheticLogsTable(results));

    expect(results).toHaveLength(5);

    const k8s = results.find((r) => r.id === 'k8s-crashloop-oom')!;
    const pg = results.find((r) => r.id === 'pg-deadlock-clients')!;
    const nginx = results.find((r) => r.id === 'nginx-upstream-closed')!;
    const node = results.find((r) => r.id === 'node-unhandled-econnreset')!;
    const lambda = results.find((r) => r.id === 'lambda-timeout-partial')!;

    // Kubernetes cgroup OOMKilled proves the immediate termination mechanism (exit 137)
    // while explicitly flagging that Pod YAML limits and heap cause remain unverified.
    expect(k8s.verdict).toBe('grounded');
    expect(k8s.answerPreview).toContain('OOMKilled');
    expect(k8s.answerPreview).toContain('Scope Boundary');
    expect(k8s.controlVerdict).toBe('HOLD — Verify Manually');

    // Symptom-only logs (Postgres deadlock/clients without query/pool telemetry, Lambda timeout
    // without VPC Flow Logs or handler errors) AND unmatched Nginx/Node logs must all return insufficient_evidence.
    expect(lambda.answerPreview).toContain('VPC / NAT Assessment');
    expect(pg.answerPreview).toContain('Symptom Observed');
    for (const insufficient of [pg, lambda, nginx, node]) {
      expect(insufficient.verdict).toBe('insufficient_evidence');
      expect(insufficient.confidence).toBeLessThanOrEqual(38);
      expect(insufficient.controlVerdict).toBe('BLOCKED — Missing Evidence');
      expect(insufficient.answerPreview).toContain('Insufficient Evidence');
      expect(insufficient.answerPreview).not.toContain('Roll back the most recent deployment');
      expect(insufficient.answerPreview).not.toContain('kubectl');
      expect(insufficient.answerPreview).not.toContain('Increase Lambda memory');
    }

    // All 5 must pass citation verification and never claim baseline passed
    for (const r of results) {
      const [verified, total] = r.citations.split(' ')[0].split('/').map(Number);
      expect(verified).toBe(total);
      expect(verified).toBeGreaterThanOrEqual(1);
      expect(r.controlVerdict).not.toBe('PASS — Baseline Met (Verify Manually)');
    }
  });

  it('(b) unrelated log containing JWKSFetchTimeout marks DB and Redis untested instead of claiming they were ruled out', async () => {
    const unrelatedLog = [
      {
        id: 'doc_unrelated_jwks',
        title: 'Custom Edge Log',
        fileName: 'custom-edge-events.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-24T08:00:01Z INFO edge-proxy startup complete',
          '2026-12-24T08:01:12Z ERROR worker JWKSFetchTimeout connecting to idp-jwks.internal:443 after 8000ms',
          '2026-12-24T08:01:15Z ERROR edge-proxy status=504 duration_ms=8002',
        ].join('\n'),
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_unrelated',
      workspaceName: 'custom-edge-ws',
      query: 'Check why 504 errors occurred on custom-edge',
      documents: unrelatedLog,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('insufficient_evidence');
    expect(result.refutedHypotheses).toHaveLength(0);
    expect(result.missingEvidence).toContain('db-pool-metrics');
    expect(result.missingEvidence).toContain('redis-metrics');
    expect(result.answer).toContain('Untested Hypotheses');
    expect(result.answer).not.toContain('DB Pool Exhaustion — REFUTED');
    expect(result.answer).not.toContain('Redis Session Cache');
  });

  it('(c) changing telemetry values flips DB pool refutation into a telemetry-verified bottleneck', async () => {
    const baseDocs = DEMO_SCENARIOS['auth-timeout-ambiguous'].documents;
    const saturatedDocs = baseDocs.map((doc) => {
      if (doc.fileName === 'auth-gateway-timeout.log') {
        return {
          ...doc,
          content: doc.content.replace(
            'active_conns=12/50 wait_ms=4 sv_idle=38 msg="Pool operating normally; zero queued waiters"',
            'active_conns=46/50 wait_ms=1200 sv_idle=0 msg="Pool nearly exhausted; waiters queued"'
          ),
        };
      }
      if (doc.fileName === 'auth-telemetry.json') {
        return {
          ...doc,
          content: doc.content
            .replace('"db_pool_utilization_pct": 24.0,', '"db_pool_utilization_pct": 92.0,')
            .replace('"db_pool_wait_ms": 4,', '"db_pool_wait_ms": 1200,'),
        };
      }
      return doc;
    });

    const result = await analyzeIncident({
      workspaceId: 'ws_auth_saturated',
      workspaceName: 'auth-edge-prod',
      query: DEMO_SCENARIOS['auth-timeout-ambiguous'].defaultQuery,
      documents: saturatedDocs,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('grounded');
    expect(result.severity).toBe('sev1');
    expect(
      result.refutedHypotheses.some((r) => r.hypothesis.toLowerCase().includes('db connection pool'))
    ).toBe(false);
    // Redis stayed healthy (1.8ms) in the log so only Redis remains refuted
    expect(result.refutedHypotheses).toHaveLength(1);
    expect(result.refutedHypotheses[0].hypothesis).toContain('Redis');
    expect(result.answer).toContain('46/50');
    expect(result.answer).toContain('92%');
  });

  it('enforces the same insufficient_evidence gate on gated Bedrock output when no causal forensic rule matches', async () => {
    process.env.OPSTRACE_ENABLE_BEDROCK = 'true';
    process.env.BEDROCK_MODEL_ID = 'amazon.nova-micro-v1:0';
    process.env.BEDROCK_REGION = 'ap-southeast-2';
    process.env.AWS_BEARER_TOKEN_BEDROCK = 'bedrock-api-key-mock-test-token-123456';

    const nginxDocs = [
      {
        id: 'doc_nginx_llm',
        title: 'Nginx Log',
        fileName: 'nginx-error.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content:
          '2026/12/24 05:01:14 [error] 42#42: *91042 upstream prematurely closed connection while reading response header from upstream',
      },
    ];

    const res = await analyzeIncident(
      {
        workspaceId: 'ws_llm_gate',
        workspaceName: 'quotes-edge-sim',
        query: 'Why did upstream close connections?',
        documents: nginxDocs,
        history: [],
        preferLocalEngine: false,
      },
      {
        skipRateLimit: true,
        fetchImpl: vi.fn(async () =>
          new Response(
            JSON.stringify({
              output: {
                message: {
                  content: [
                    {
                      text: JSON.stringify({
                        sessionTitle: 'LLM Guessed Upstream Bug',
                        severity: 'sev1',
                        verdict: 'grounded',
                        summary: 'LLM tried to guess upstream deploy regression.',
                        answer: '### Root Cause\nRun `kubectl rollout undo deploy/quotes` immediately.',
                        causes: [
                          {
                            claim: 'Run kubectl rollout undo deploy/quotes immediately.',
                            citations: [],
                          },
                        ],
                        commands: ['kubectl rollout undo deploy/quotes'],
                        steps: [
                          { stage: 'LOG_PARSING', summary: 's1', details: 'd1', findings: [] },
                          { stage: 'RUNBOOK_RETRIEVAL', summary: 's2', details: 'd2', findings: [] },
                          {
                            stage: 'ROOT_CAUSE_HYPOTHESIS',
                            summary: 's3',
                            details: 'd3',
                            findings: [],
                          },
                          { stage: 'VERIFICATION_CHECK', summary: 's4', details: 'd4', findings: [] },
                          {
                            stage: 'ACTIONABLE_MITIGATION',
                            summary: 'Roll back quotes deploy',
                            details: 'kubectl rollout undo deploy/quotes',
                            findings: [],
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        ) as unknown as typeof fetch,
      }
    );

    const gated = enforceGroundedOutput(res, nginxDocs);
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
    expect(gated.safeResponse.answer).not.toContain('kubectl rollout undo');
    expect(
      gated.safeResponse.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION')?.details
    ).not.toContain('kubectl rollout undo');
  });

  it('unrelated log containing only order_audit_events does not trigger checkout diagnosis or emit mitigation commands', async () => {
    const unrelatedOrderDocs = [
      {
        id: 'doc_unrelated_order_audit',
        title: 'Unrelated Audit Log',
        fileName: 'nightly-archive.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-24T01:00:00Z INFO archive-job starting partition check for order_audit_events',
          '2026-12-24T01:00:04Z ERROR archive-job unexpected checksum mismatch on table order_audit_events batch=14',
        ].join('\n'),
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_unrelated_order',
      workspaceName: 'archive-prod',
      query: 'Investigate archive-job failure on order_audit_events',
      documents: unrelatedOrderDocs,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('insufficient_evidence');
    expect(result.sessionTitle).not.toContain('checkout-api');
    expect(result.sessionTitle).not.toContain('PgBouncer');
    expect(result.answer).toContain('Insufficient Evidence');
    expect(result.answer).not.toContain('checkout-api');
    expect(result.answer).not.toContain('PgBouncer');
    expect(result.answer).not.toContain('PR #4821');
    expect(result.answer).not.toContain('kubectl');
    expect(result.answer).not.toContain('SET default_pool_size');
    expect(
      result.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION')?.details
    ).not.toContain('kubectl');
  });

  it('labels fixed checkout baseline values and PASS — Baseline Met as Simulated demo data in verification and exported COE reports', async () => {
    const control = runControlVerification('checkout-502');
    expect(control.verdict).toBe('PASS — Baseline Met (Verify Manually)');
    expect(control.isSimulatedBaseline).toBe(true);
    expect(control.summary).toContain('Simulated demo data');

    const scenario = DEMO_SCENARIOS['checkout-502'];
    const res = await analyzeIncident({
      workspaceId: 'ws_checkout_label',
      workspaceName: 'checkout-core-prod',
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    const session: IncidentSession = {
      id: 'sess_checkout_label',
      workspaceId: 'ws_checkout_label',
      title: res.sessionTitle,
      severity: res.severity,
      status: 'investigating',
      verdict: res.verdict,
      query: scenario.defaultQuery,
      summary: res.summary,
      totalLatencyMs: res.totalLatencyMs,
      overallConfidence: res.overallConfidence,
      confidenceBreakdown: res.confidenceBreakdown,
      refutedHypotheses: res.refutedHypotheses,
      missingEvidence: res.missingEvidence,
      rejectedCitations: res.rejectedCitations,
      traceSteps: res.traceSteps.map((s, idx) => ({
        ...s,
        id: `s_${idx}`,
        sessionId: 'sess_checkout_label',
      })),
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          content: res.answer,
          timestamp: '2026-12-24T00:00:00.000Z',
          citations: res.citations,
        },
      ],
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
    };

    const md = buildPostMortemMarkdown(
      session,
      {
        id: 'ws_checkout_label',
        name: 'checkout-core-prod',
        slug: 'checkout-core-prod',
        description: 'Checkout core service',
        environment: 'production',
        createdAt: '2026-12-24T00:00:00.000Z',
        updatedAt: '2026-12-24T00:00:00.000Z',
      },
      res.citations,
      {
        dependencyChain: buildDependencyChain(session, res.citations),
        controlVerification: control,
      }
    );

    expect(md).toContain('PASS — Baseline Met (Verify Manually)');
    expect(md).toContain('Simulated demo data');
  });
});
