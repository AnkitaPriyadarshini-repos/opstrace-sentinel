import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import {
  buildReadOnlyDiagnosticCommands,
  SAMPLE_EVIDENCE_FOLLOWUPS,
} from '@/lib/engine/evidenceLoop';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '@/lib/incident/verification';
import { IncidentSession } from '@/types/opstrace';

function toSession(
  workspaceId: string,
  query: string,
  res: Awaited<ReturnType<typeof analyzeIncident>>
): IncidentSession {
  return {
    id: 'sess_evidence_loop',
    workspaceId,
    title: res.sessionTitle,
    severity: res.severity,
    status: 'investigating',
    verdict: res.verdict,
    query,
    summary: res.summary,
    totalLatencyMs: res.totalLatencyMs,
    overallConfidence: res.overallConfidence,
    confidenceBreakdown: res.confidenceBreakdown,
    refutedHypotheses: res.refutedHypotheses,
    missingEvidence: res.missingEvidence,
    rejectedCitations: res.rejectedCitations,
    traceSteps: res.traceSteps.map((s, idx) => ({
      ...s,
      id: `step_${idx}`,
      sessionId: 'sess_evidence_loop',
    })),
    messages: [
      {
        id: 'm1',
        role: 'assistant',
        content: res.answer,
        timestamp: '2026-12-25T12:00:00.000Z',
        citations: res.citations,
      },
    ],
    createdAt: '2026-12-25T12:00:00.000Z',
    updatedAt: '2026-12-25T12:00:00.000Z',
  };
}

describe('Refuse -> Collect Read-Only -> Paste Output -> Re-Check Evidence Loop', () => {
  it('1. auth-timeout-ambiguous + noisy/unrelated pasted output stays insufficient_evidence (BLOCKED)', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const followupDoc = {
      id: 'doc_followup_noisy',
      title: 'Follow-up Noisy Output',
      fileName: 'followup-evidence-noisy.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: SAMPLE_EVIDENCE_FOLLOWUPS.noisyUnrelatedOutput,
    };

    const docs = [followupDoc, ...scenario.documents];
    const query = 'Re-evaluate root cause with newly supplied diagnostic output.';
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query,
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, docs);
    const session = toSession(scenario.workspace.id, query, gated.safeResponse);
    const control = runControlVerification(session);

    expect(gated.strippedCount).toBe(0);
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
    expect(control.verdict).toBe('BLOCKED — Missing Evidence');
    expect(gated.safeResponse.citations.some((c) => c.fileName === 'followup-evidence-noisy.log')).toBe(
      false
    );
  });

  it('2. auth-timeout-ambiguous + positive DNS timeout output updates citations and passes enforceGroundedOutput cleanly', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const followupDoc = {
      id: 'doc_followup_dns',
      title: 'Follow-up DNS Output',
      fileName: 'followup-evidence-dns.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: SAMPLE_EVIDENCE_FOLLOWUPS.dnsTimeoutOutput,
    };

    const docs = [followupDoc, ...scenario.documents];
    const query = 'Re-evaluate root cause with newly supplied CoreDNS/dig output.';
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query,
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, docs);
    const session = toSession(scenario.workspace.id, query, gated.safeResponse);
    const chain = buildDependencyChain(session, gated.safeResponse.citations);
    const control = runControlVerification(session);

    expect(gated.strippedCount).toBe(0);
    expect(gated.verifiedCount).toBeGreaterThanOrEqual(3);
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.safeResponse.citations.some((c) => c.fileName === 'followup-evidence-dns.log')).toBe(
      true
    );
    expect(gated.safeResponse.refutedHypotheses.length).toBeGreaterThanOrEqual(2);
    expect(chain.length).toBeGreaterThanOrEqual(1);
    expect(control.verdict).toBe('HOLD — Verify Manually');
  });

  it('3. healthy/negated pasted output (no errors found, timeout=0) stays insufficient_evidence', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const followupDoc = {
      id: 'doc_followup_negated',
      title: 'Follow-up Healthy Check',
      fileName: 'followup-evidence-healthy.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: [
        'INFO coredns check passed: no errors found, SERVFAIL count=0',
        'INFO dig idp-jwks.internal ok timeout=0',
        'INFO vpc flow check: no REJECT observed',
      ].join('\n'),
    };

    const docs = [followupDoc, ...scenario.documents];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: 'Re-evaluate with healthy CoreDNS/dig output.',
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, docs);
    expect(gated.strippedCount).toBe(0);
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
  });

  it('4. generated diagnostic commands for missing evidence are strictly read-only', () => {
    const missingItems = [
      'vpc-flow-logs',
      'coredns-metrics',
      'idp-jwks-server-logs',
      'db-pool-metrics',
      'redis-metrics',
      'Application handler / SDK error logs & AWS X-Ray trace',
      'Previous container stdout/stderr (`kubectl logs <pod> --previous`)',
      'Upstream application logs from the target backend',
    ];

    const commands = buildReadOnlyDiagnosticCommands(missingItems, DEMO_SCENARIOS['auth-timeout-ambiguous'].documents);
    expect(commands.length).toBeGreaterThanOrEqual(3);

    const mutatingRx = /\b(delete|drop|restart|apply|undo|rollback|terminate|kill)\b|SET\s+default_pool_size/i;
    for (const item of commands) {
      expect(item.command.trim().length).toBeGreaterThan(8);
      expect(mutatingRx.test(item.command)).toBe(false);
    }

    // Also verifies remaining generic items are read-only
    const dbAndLambda = buildReadOnlyDiagnosticCommands(missingItems.slice(3));
    expect(dbAndLambda.length).toBe(3);
    for (const item of dbAndLambda) {
      expect(mutatingRx.test(item.command)).toBe(false);
    }
  });

  it('5a. CoreDNS timeouts from an unrelated service do NOT upgrade auth-timeout-ambiguous', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const unrelatedDnsDoc = {
      id: 'doc_followup_unrelated_dns',
      title: 'Unrelated Service DNS Log',
      fileName: 'followup-evidence-unrelated-dns.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: [
        '2026-12-18T06:12:26Z ERROR coredns plugin/forward: i/o timeout connecting to upstream DNS 10.0.0.2:53 for metrics-collector.monitoring.svc.cluster.local (udp/53)',
        '2026-12-18T06:12:27Z ERROR telemetry-agent lookup metrics-collector.monitoring.svc.cluster.local failed: SERVFAIL',
      ].join('\n'),
    };

    const docs = [unrelatedDnsDoc, ...scenario.documents];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: 'Re-evaluate root cause with CoreDNS output.',
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, docs);
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
  });

  it('5b. DNS errors from hours before the 06:12Z incident do NOT upgrade auth-timeout-ambiguous', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const staleDnsDoc = {
      id: 'doc_followup_stale_dns',
      title: 'Stale DNS Log (4.5h earlier)',
      fileName: 'followup-evidence-stale-dns.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: [
        '2026-12-18T01:40:11Z ERROR coredns plugin/forward: i/o timeout resolving idp-jwks.internal (udp/53)',
        '2026-12-18T01:40:12Z ERROR token-service lookup idp-jwks.internal returned SERVFAIL during nightly rotation',
      ].join('\n'),
    };

    const docs = [staleDnsDoc, ...scenario.documents];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: 'Re-evaluate root cause with historical CoreDNS logs.',
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, docs);
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
  });

  it('5c. real DNS timeout at incident time worded differently SHOULD upgrade auth-timeout-ambiguous', async () => {
    const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const rewordedDnsDoc = {
      id: 'doc_followup_reworded_dns',
      title: 'Resolver Timeout During Incident Window',
      fileName: 'followup-evidence-reworded-dns.log',
      fileType: 'log' as const,
      category: 'log' as const,
      content: [
        '2026-12-18T06:12:25Z WARN kube-dns nameserver 10.96.0.10:53 did not respond in time while resolving idp-jwks.internal (nameserver unreachable)',
        '2026-12-18T06:12:27Z ERROR token-service resolver socket timed out querying idp-jwks.internal: UDP lookup exceeded 2000ms deadline',
      ].join('\n'),
    };

    const docs = [rewordedDnsDoc, ...scenario.documents];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: 'Re-evaluate root cause with resolver logs.',
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, docs);
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.safeResponse.citations.some((c) => c.fileName === 'followup-evidence-reworded-dns.log')).toBe(
      true
    );
  });
});
