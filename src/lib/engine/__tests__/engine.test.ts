import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { buildWebhookPayload, resolveWebhookFormat } from '@/lib/webhook';
import { analyzeIncident, finalizeWithFailClosedValidation } from '@/lib/engine/analyzer';
import { computeEvidenceConfidence } from '@/lib/engine/confidence';
import { runCitationAuditProof, validateAnalysisCitations } from '@/lib/engine/validator';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import { CitationExcerpt, IncidentSession } from '@/types/opstrace';

describe('Fail-Closed Citation Validator', () => {
  const sampleDocs = [
    {
      id: 'doc_1',
      title: 'Service Log',
      fileName: 'service.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: 'line one\nERROR timeout connecting to db\nline three',
    },
  ];

  it('passes valid 1-based line ranges with matching excerpt text', () => {
    const validCit: CitationExcerpt = {
      id: 'c_ok',
      documentId: 'doc_1',
      documentTitle: 'Service Log',
      fileName: 'service.log',
      category: 'log',
      startLine: 2,
      endLine: 2,
      excerpt: 'ERROR timeout connecting to db',
      relevanceScore: 0.9,
      reason: 'Matched ERROR',
    };

    const outcome = validateAnalysisCitations([validCit], [], sampleDocs);
    expect(outcome.validCitations).toHaveLength(1);
    expect(outcome.rejectedCitations).toHaveLength(0);
  });

  it('strips out-of-bounds, unknown doc, and mismatched excerpt citations', () => {
    const badCitations: CitationExcerpt[] = [
      {
        id: 'c_oob',
        documentId: 'doc_1',
        documentTitle: 'Service Log',
        fileName: 'service.log',
        category: 'log',
        startLine: 1,
        endLine: 99,
        excerpt: 'line one',
        relevanceScore: 0.9,
        reason: 'OOB',
      },
      {
        id: 'c_mismatch',
        documentId: 'doc_1',
        documentTitle: 'Service Log',
        fileName: 'service.log',
        category: 'log',
        startLine: 2,
        endLine: 2,
        excerpt: 'hallucinated log line',
        relevanceScore: 0.9,
        reason: 'Mismatch',
      },
      {
        id: 'c_unknown',
        documentId: 'missing_doc',
        documentTitle: 'Missing',
        fileName: 'ghost.log',
        category: 'log',
        startLine: 1,
        endLine: 1,
        excerpt: 'anything',
        relevanceScore: 0.9,
        reason: 'Ghost',
      },
    ];

    const outcome = validateAnalysisCitations(badCitations, [], sampleDocs);
    expect(outcome.validCitations).toHaveLength(0);
    expect(outcome.rejectedCitations).toHaveLength(3);
  });

  it('fails closed to insufficient_evidence when zero valid citations remain', () => {
    const finalized = finalizeWithFailClosedValidation(
      {
        sessionTitle: 'Test Claim',
        severity: 'sev1',
        verdict: 'grounded',
        answer: 'Ungrounded root cause claim',
        summary: 'Ungrounded summary',
        totalLatencyMs: 50,
        refutedHypotheses: [],
        missingEvidence: [],
        verificationChecksPassed: 2,
        engineUsed: 'local-engine',
        traceSteps: [
          {
            stepOrder: 1,
            stage: 'LOG_PARSING',
            title: 'Log Parsing',
            status: 'completed',
            latencyMs: 10,
            confidence: 0,
            summary: 'Step 1',
            details: '',
            findings: [],
            citations: [],
          },
          {
            stepOrder: 3,
            stage: 'ROOT_CAUSE_HYPOTHESIS',
            title: 'Root Cause Hypothesis',
            status: 'completed',
            latencyMs: 10,
            confidence: 0,
            summary: 'Hallucinated claim',
            details: '',
            findings: [],
            citations: [
              {
                id: 'bad_1',
                documentId: 'doc_1',
                documentTitle: 'Service Log',
                fileName: 'service.log',
                category: 'log',
                startLine: 2,
                endLine: 2,
                excerpt: 'fabricated text',
                relevanceScore: 0.9,
                reason: 'Fake',
              },
            ],
          },
        ],
        citations: [],
      },
      sampleDocs
    );

    expect(finalized.verdict).toBe('insufficient_evidence');
    expect(finalized.citations).toHaveLength(0);
    expect(finalized.rejectedCitations).toHaveLength(1);
    expect(finalized.overallConfidence).toBeLessThanOrEqual(0.15);
    expect(finalized.answer).toContain('Insufficient Evidence');
    expect(finalized.traceSteps[1].status).toBe('insufficient_evidence');
  });
});

describe('Evidence-Computed Confidence Score', () => {
  it('increases with verified source diversity and penalizes/caps refuted or insufficient evidence', () => {
    const highCitations: CitationExcerpt[] = [
      { id: '1', documentId: 'd1', documentTitle: 'L', fileName: 'a.log', category: 'log', startLine: 1, endLine: 1, excerpt: 'x', relevanceScore: 0.9, reason: 'r' },
      { id: '2', documentId: 'd2', documentTitle: 'R', fileName: 'b.md', category: 'runbook', startLine: 1, endLine: 1, excerpt: 'x', relevanceScore: 0.9, reason: 'r' },
      { id: '3', documentId: 'd3', documentTitle: 'T', fileName: 'c.json', category: 'telemetry', startLine: 1, endLine: 1, excerpt: 'x', relevanceScore: 0.9, reason: 'r' },
      { id: '4', documentId: 'd1', documentTitle: 'L', fileName: 'a.log', category: 'log', startLine: 2, endLine: 2, excerpt: 'x', relevanceScore: 0.9, reason: 'r' },
      { id: '5', documentId: 'd2', documentTitle: 'R', fileName: 'b.md', category: 'runbook', startLine: 2, endLine: 2, excerpt: 'x', relevanceScore: 0.9, reason: 'r' },
    ];

    const strong = computeEvidenceConfidence({
      validCitations: highCitations,
      verdict: 'grounded',
      verificationChecksPassed: 2,
      refutedHypotheses: [],
      missingEvidence: [],
    });

    const weak = computeEvidenceConfidence({
      validCitations: highCitations.slice(0, 2),
      verdict: 'insufficient_evidence',
      verificationChecksPassed: 1,
      refutedHypotheses: [
        { hypothesis: 'DB saturation', counterEvidence: '24% utilization', citationIds: ['1'] },
      ],
      missingEvidence: ['vpc-flow-logs', 'idp-jwks-server-logs'],
    });

    expect(strong.finalScore).toBeGreaterThan(0.85);
    expect(strong.sourceDiversityCount).toBe(3);
    expect(weak.finalScore).toBeLessThanOrEqual(0.38);
    expect(weak.contradictionPenalty).toBeGreaterThan(0);
    expect(weak.capApplied).toBe(0.38);
  });
});

describe('Demo Scenarios & COE Export', () => {
  it('analyzes checkout-502 with grounded multi-source citations and high confidence', async () => {
    const scenario = DEMO_SCENARIOS['checkout-502'];
    const result = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('grounded');
    expect(result.severity).toBe('sev1');
    expect(result.traceSteps).toHaveLength(5);
    expect(result.citations.length).toBeGreaterThanOrEqual(3);
    expect(result.rejectedCitations).toHaveLength(0);
    expect(result.confidenceBreakdown.sourceDiversityCount).toBeGreaterThanOrEqual(3);
    expect(result.overallConfidence).toBe(result.confidenceBreakdown.finalScore);
  });

  it('analyzes auth-timeout-ambiguous by refuting DB/Redis and halting at insufficient_evidence', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const result = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('insufficient_evidence');
    expect(result.severity).toBe('sev2');
    expect(result.refutedHypotheses.length).toBeGreaterThanOrEqual(2);
    expect(result.missingEvidence).toContain('vpc-flow-logs');
    expect(result.missingEvidence).toContain('idp-jwks-server-logs');
    expect(result.rejectedCitations).toHaveLength(0);
    expect(result.overallConfidence).toBeLessThanOrEqual(0.38);

    const hypothesisStep = result.traceSteps.find((s) => s.stage === 'ROOT_CAUSE_HYPOTHESIS');
    const mitigationStep = result.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION');
    expect(hypothesisStep?.status).toBe('refuted');
    expect(mitigationStep?.status).toBe('insufficient_evidence');
  });

  it('exports authentic COE Markdown without generic LP notes', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const result = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    const session: IncidentSession = {
      id: 'sess_test',
      workspaceId: scenario.workspace.id,
      title: result.sessionTitle,
      severity: result.severity,
      status: 'investigating',
      verdict: result.verdict,
      query: scenario.defaultQuery,
      summary: result.summary,
      totalLatencyMs: result.totalLatencyMs,
      overallConfidence: result.overallConfidence,
      confidenceBreakdown: result.confidenceBreakdown,
      refutedHypotheses: result.refutedHypotheses,
      missingEvidence: result.missingEvidence,
      rejectedCitations: result.rejectedCitations,
      traceSteps: result.traceSteps.map((s, idx) => ({
        ...s,
        id: `step_${idx}`,
        sessionId: 'sess_test',
      })),
      messages: [],
      createdAt: '2026-12-18T06:15:00.000Z',
      updatedAt: '2026-12-18T06:15:00.000Z',
    };

    const coe = buildPostMortemMarkdown(session, scenario.workspace, result.citations);
    expect(coe).toContain('# Correction of Errors (COE):');
    expect(coe).toContain('## 5. Refuted Hypotheses');
    expect(coe).toContain('## 6. Five Whys & Corrective/Preventive Action Items');
    expect(coe).toContain('Status: Insufficient Evidence');
    expect(coe).not.toContain('Amazon Leadership Principle');
  });

  it('catches and strips injected bad line-999 citation during interactive audit proof', async () => {
    const scenario = DEMO_SCENARIOS['checkout-502'];
    const result = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    const proof = runCitationAuditProof({
      citations: result.citations,
      steps: result.traceSteps,
      documents: scenario.documents,
      verdict: result.verdict,
      refutedHypotheses: result.refutedHypotheses,
      missingEvidence: result.missingEvidence,
    });

    expect(proof.rejectedCitations).toHaveLength(1);
    expect(proof.rejectedCitations[0].id).toBe('audit_bad_cit_999');
    expect(proof.rejectedCitations[0].reason).toContain('L999-L999');
    expect(proof.validCitations).toHaveLength(result.citations.length);
  });
});

describe('Custom CloudWatch / Kubernetes Forensics & Webhook Helpers', () => {
  it('diagnoses Kubernetes OOMKilled (exit 137) logs with grounded citations', async () => {
    const customK8sDocs = [
      {
        id: 'doc_k8s_1',
        title: 'Kubernetes Events',
        fileName: 'k8s-pod-events.log',
        fileType: 'log' as const,
        category: 'log' as const,
        content: [
          '2026-12-18T02:10:01Z INFO kubelet Starting container worker-billing in pod billing-7d9c',
          '2026-12-18T02:11:18Z ERROR kernel Memory cgroup out of memory: Kill process 412 (node)',
          '2026-12-18T02:11:19Z CRITICAL kubelet Container worker-billing terminated with Reason=OOMKilled (Exit Code 137)',
          '2026-12-18T02:11:25Z WARN kubelet Back-off restarting failed container worker-billing',
        ].join('\n'),
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_custom_k8s',
      workspaceName: 'billing-prod-eks',
      query: 'Why did billing-7d9c restart repeatedly?',
      documents: customK8sDocs,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('grounded');
    expect(result.severity).toBe('sev1');
    expect(result.sessionTitle).toContain('OOMKilled');
    expect(result.answer).toContain('137');
    expect(result.rejectedCitations).toHaveLength(0);
    expect(result.citations.length).toBeGreaterThanOrEqual(1);
    expect(result.citations.every((c) => c.documentId === 'doc_k8s_1')).toBe(true);
  });

  it('parses AWS CloudWatch JSON logs for Lambda timeouts & verifies citations fail-closed', async () => {
    const cwJsonDocs = [
      {
        id: 'doc_cw_1',
        title: 'CloudWatch Lambda Logs',
        fileName: 'lambda-orders-cw.json',
        fileType: 'json' as const,
        category: 'telemetry' as const,
        content: [
          '{"timestamp":"2026-12-18T04:00:01Z","level":"INFO","requestId":"req-101","duration_ms":210,"message":"Order validated"}',
          '{"timestamp":"2026-12-18T04:00:15Z","level":"ERROR","requestId":"req-102","duration_ms":15000,"message":"2026-12-18T04:00:15Z req-102 Task timed out after 15.00 seconds"}',
          '{"timestamp":"2026-12-18T04:00:16Z","level":"REPORT","requestId":"req-102","Init Duration":1420,"Billed Duration":15000,"message":"REPORT RequestId: req-102 Duration: 15000.00 ms Init Duration: 1420.00 ms"}',
        ].join('\n'),
      },
    ];

    const result = await analyzeIncident({
      workspaceId: 'ws_custom_cw',
      workspaceName: 'orders-lambda-prod',
      query: 'Investigate CloudWatch Lambda timeouts on orders processor',
      documents: cwJsonDocs,
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('insufficient_evidence');
    expect(result.severity).toBe('sev2');
    expect(result.sessionTitle).toContain('Lambda Timeout');
    expect(result.answer).toContain('15000ms');
    expect(result.answer).toContain('Insufficient Evidence');
    expect(result.missingEvidence.length).toBeGreaterThanOrEqual(1);
    expect(result.rejectedCitations).toHaveLength(0);
    expect(result.citations.length).toBeGreaterThanOrEqual(1);
    expect(result.citations[0].startLine).toBeGreaterThanOrEqual(1);
    expect(result.citations[0].endLine).toBeLessThanOrEqual(3);
  });

  it('auto-detects Slack, Discord, and generic webhook payload formats', () => {
    expect(resolveWebhookFormat('hooks.slack.com', 'auto')).toBe('slack');
    expect(resolveWebhookFormat('discord.com', 'auto')).toBe('discord');
    expect(resolveWebhookFormat('example.com', 'auto')).toBe('generic');

    const slack = buildWebhookPayload('slack', 'SEV-1 COE', 'Root cause summary');
    expect(slack).toHaveProperty('text');

    const discord = buildWebhookPayload('discord', 'SEV-1 COE', 'x'.repeat(2500));
    expect(typeof discord.content).toBe('string');
    expect((discord.content as string).length).toBeLessThanOrEqual(1900);
  });
});
