import { describe, expect, it } from 'vitest';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '@/lib/incident/verification';
import { getVerdictDisplayLabel } from '@/lib/utils';
import { IncidentSession } from '@/types/opstrace';

describe('P0 #1 Regression: Custom Logs Never Leak Canned Checkout-502 Diagnosis', () => {
  it('does not inject checkout-api, v2.18.4, PR #4821, 18.4M, or canned rollback commands on a custom billing log mentioning PgBouncer, order_audit_events, and 502', async () => {
    const customDocs = [
      {
        id: 'doc_billing_1',
        title: 'Billing Gateway & Worker Logs',
        fileName: 'billing-gateway.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-28T08:15:01Z ERROR billing-worker PgBouncer error acquiring backend connection on order_audit_events',
          '2026-12-28T08:15:02Z ERROR billing-gateway POST /v1/invoices -> 502 Bad Gateway upstream connection dropped',
          '2026-12-28T08:15:03Z ERROR billing-worker PgBouncer pool exhausted for billing_primary',
        ].join('\n'),
      },
    ];

    const raw = await analyzeIncident({
      workspaceId: 'ws_custom_billing',
      workspaceName: 'billing-prod',
      query: 'Why is billing-gateway returning 502 errors?',
      documents: customDocs,
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, customDocs);
    const fullText = [
      gated.safeResponse.sessionTitle,
      gated.safeResponse.summary,
      gated.safeResponse.answer,
      ...gated.safeResponse.traceSteps.map((s) => `${s.title} ${s.summary} ${s.details} ${s.findings.join(' ')}`),
    ].join('\n');

    expect(fullText).not.toContain('checkout-api');
    expect(fullText).not.toContain('v2.18.4');
    expect(fullText).not.toContain('PR #4821');
    expect(fullText).not.toContain('18.4M');
    expect(fullText).not.toContain('kubectl argo rollouts undo');

    // Without SQL query / pool metrics, it must fail closed cleanly rather than guessing a production fix
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
    expect(gated.strippedCount).toBe(0);

    const session: IncidentSession = {
      id: 'sess_billing_custom',
      workspaceId: 'ws_custom_billing',
      title: gated.safeResponse.sessionTitle,
      severity: gated.safeResponse.severity,
      status: 'investigating',
      verdict: gated.safeResponse.verdict,
      query: 'Why is billing-gateway returning 502 errors?',
      summary: gated.safeResponse.summary,
      totalLatencyMs: gated.safeResponse.totalLatencyMs,
      overallConfidence: gated.safeResponse.overallConfidence,
      traceSteps: [],
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          content: gated.safeResponse.answer,
          timestamp: '2026-12-28T08:15:10.000Z',
          citations: gated.safeResponse.citations,
        },
      ],
      createdAt: '2026-12-28T08:15:10.000Z',
      updatedAt: '2026-12-28T08:15:10.000Z',
    };

    const chain = buildDependencyChain(session, gated.safeResponse.citations);
    expect(chain.some((n) => n.name.includes('checkout-api') || n.name === 'checkout_primary DB')).toBe(
      false
    );

    const control = runControlVerification(session);
    expect(control.verdict).toBe('BLOCKED — Missing Evidence');
  });

  it('classifies cl_waiting=40 alongside billing-worker, billing-gateway, PgBouncer, order_audit_events, and 502 as symptom_only / insufficient_evidence', async () => {
    const clWaitingDocs = [
      {
        id: 'doc_billing_clw',
        title: 'Billing Logs with Queue Count',
        fileName: 'billing-clw.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-28T09:00:01Z ERROR billing-worker PgBouncer cl_waiting=40 sv_active=20 sv_idle=0 on order_audit_events',
          '2026-12-28T09:00:02Z ERROR billing-gateway POST /v1/invoices -> status=502 upstream_reset',
        ].join('\n'),
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_billing_clw',
      workspaceName: 'billing-prod',
      query: 'Diagnose 502s and PgBouncer cl_waiting=40 in billing',
      documents: clWaitingDocs,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('insufficient_evidence');
    expect(result.severity).not.toBe('sev1');
    expect(result.answer).not.toContain('checkout-api');
    expect(result.answer).not.toContain('deadlock detected');
    expect(result.answer).not.toContain('too many clients already');
  });

  it('fails closed on single-line PGPoolExhaustedError without fabricating deadlock detected or too many clients already text', async () => {
    const singleLineDocs = [
      {
        id: 'doc_pool_single',
        title: 'Worker Log',
        fileName: 'worker.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: 'ERROR billing-worker PGPoolExhaustedError: pool exhausted',
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_single_pool',
      workspaceName: 'billing-prod',
      query: 'Investigate pool exhaustion error',
      documents: singleLineDocs,
      history: [],
      preferLocalEngine: true,
    });

    const combinedOutput = [
      result.sessionTitle,
      result.summary,
      result.answer,
      ...result.traceSteps.map((s) => `${s.summary} ${s.details} ${s.findings.join(' ')}`),
    ]
      .join('\n')
      .toLowerCase();

    expect(result.verdict).toBe('insufficient_evidence');
    expect(combinedOutput).not.toContain('deadlock detected');
    expect(combinedOutput).not.toContain('too many clients already');
    expect(result.answer).toContain('PGPoolExhaustedError: pool exhausted');
  });

  describe('Value-aware and negation-safe db-lock-pool cause gating (cl_waiting=40 base)', () => {
    const baseLines = [
      '2026-12-28T09:00:01Z ERROR billing-worker PgBouncer cl_waiting=40 sv_active=20 sv_idle=0 on order_audit_events',
      '2026-12-28T09:00:02Z ERROR billing-gateway POST /v1/invoices -> status=502 upstream_reset',
    ];

    it.each([
      ['bare statement without duration', 'statement: SELECT 1'],
      ['zero seq_scan and negated slow query', 'seq_scan=0, no slow query detected'],
      ['zero idle in transaction and negated blocked sessions', '0 idle in transaction, no blocked sessions'],
      ['none wait_event_type and wait_event', 'wait_event_type=none wait_event=none'],
    ])('refuses as insufficient_evidence when appended with %s', async (_desc, extraLine) => {
      const docs = [
        {
          id: 'doc_neg_bypass',
          title: 'Billing Pool Logs',
          fileName: 'billing-pool.log',
          fileType: 'log' as const,
          category: 'log' as const,
          content: [...baseLines, extraLine].join('\n'),
        },
      ];

      const result = await analyzeIncident({
        workspaceId: 'ws_neg_bypass',
        workspaceName: 'billing-prod',
        query: 'Diagnose 502 and PgBouncer cl_waiting=40',
        documents: docs,
        history: [],
        preferLocalEngine: true,
      });

      expect(result.verdict).toBe('insufficient_evidence');
    });

    it('returns grounded on real blocking PID + slow SQL duration and renders the qualified pattern-match label', async () => {
      const docs = [
        {
          id: 'doc_real_block',
          title: 'Billing Blocking Logs',
          fileName: 'billing-block.log',
          fileType: 'log' as const,
          category: 'log' as const,
          content: [
            ...baseLines,
            '2026-12-28T09:00:03Z ERROR billing-db blocked_pid=4821 blocking_pid=4102 duration: 4820ms statement: UPDATE order_audit_events',
          ].join('\n'),
        },
      ];

      const result = await analyzeIncident({
        workspaceId: 'ws_real_block',
        workspaceName: 'billing-prod',
        query: 'Diagnose 502 and PgBouncer cl_waiting=40',
        documents: docs,
        history: [],
        preferLocalEngine: true,
      });

      expect(result.verdict).toBe('grounded');
      expect(result.engineUsed).toBe('local-engine');
      expect(getVerdictDisplayLabel(result.verdict, result.engineUsed)).toBe(
        'Likely cause (pattern match) — verify manually'
      );
    });
  });
});
