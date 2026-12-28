import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import {
  buildDependencyChain,
  findEpisodicRecall,
  runControlVerification,
} from '@/lib/incident/verification';
import { IncidentSession, KnowledgeDocument } from '@/types/opstrace';

async function makeSessionFromScenario(
  scenarioId: 'checkout-502' | 'auth-timeout-ambiguous'
): Promise<IncidentSession> {
  const scenario = DEMO_SCENARIOS[scenarioId];
  const result = await analyzeIncident({
    workspaceId: scenario.workspace.id,
    workspaceName: scenario.workspace.name,
    query: scenario.defaultQuery,
    documents: scenario.documents,
    history: [],
    preferLocalEngine: true,
  });

  return {
    id: `sess_${scenarioId}`,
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
      sessionId: `sess_${scenarioId}`,
    })),
    messages: [
      {
        id: 'msg_assistant',
        role: 'assistant',
        content: result.answer,
        timestamp: '2026-12-24T00:00:00.000Z',
        citations: result.citations,
      },
    ],
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

describe('OpenSRE Dependency Chain & SniffDog Control Verification', () => {
  it('builds the Checkout 502 dependency path with saturated pgbouncer', async () => {
    const session = await makeSessionFromScenario('checkout-502');
    const chain = buildDependencyChain(session, session.messages[0].citations);

    expect(chain.map((n) => [n.name, n.status])).toEqual([
      ['envoy-ingress', 'degraded'],
      ['checkout-api v2.18.4', 'degraded'],
      ['pgbouncer', 'saturated'],
      ['checkout_primary DB', 'degraded'],
    ]);
  });

  it('builds the Auth 504 dependency path marking vpc-dns unknown and db/redis healthy', async () => {
    const session = await makeSessionFromScenario('auth-timeout-ambiguous');
    const chain = buildDependencyChain(session, session.messages[0].citations);

    expect(chain.map((n) => [n.name, n.status])).toEqual([
      ['auth-edge', 'degraded'],
      ['vpc-dns', 'unknown'],
      ['db-pool', 'healthy'],
      ['redis', 'healthy'],
    ]);
  });

  it('derives custom log components without inventing fake hosts', async () => {
    const customDoc: KnowledgeDocument = {
      id: 'doc_oom_1',
      workspaceId: 'ws_custom',
      title: 'K8s Pod Log',
      fileName: 'orders-worker.log',
      fileType: 'log',
      category: 'log',
      storageKey: 'ws_custom/orders-worker.log',
      sizeBytes: 180,
      lineCount: 2,
      content:
        '2026-12-24T01:00:00Z ERROR kubelet pod=orders-worker-9d4f reason=OOMKilled exit code 137\n2026-12-24T01:00:01Z WARN kubelet container exceeded memory cgroup limit',
      summary: 'Pod OOMKilled log',
      createdAt: '2026-12-24T01:00:00.000Z',
    };

    const result = await analyzeIncident({
      workspaceId: 'ws_custom',
      workspaceName: 'orders-prod',
      query: 'Diagnose OOMKilled restart',
      documents: [customDoc],
      history: [],
      preferLocalEngine: true,
    });

    const session: IncidentSession = {
      id: 'sess_custom',
      workspaceId: 'ws_custom',
      title: result.sessionTitle,
      severity: result.severity,
      status: 'investigating',
      verdict: result.verdict,
      query: 'Diagnose OOMKilled restart',
      summary: result.summary,
      totalLatencyMs: result.totalLatencyMs,
      overallConfidence: result.overallConfidence,
      traceSteps: [],
      messages: [
        {
          id: 'msg_1',
          role: 'assistant',
          content: result.answer,
          timestamp: '2026-12-24T01:00:02.000Z',
          citations: result.citations,
        },
      ],
      createdAt: '2026-12-24T01:00:02.000Z',
      updatedAt: '2026-12-24T01:00:02.000Z',
    };

    const chain = buildDependencyChain(session, result.citations);
    expect(chain.some((n) => n.name === 'orders-worker-9d4f' && n.status === 'saturated')).toBe(
      true
    );
    expect(chain.some((n) => n.name === 'pgbouncer' || n.name === 'redis')).toBe(false);
  });

  it('passes Checkout 502 baseline control verification as Baseline Met (Verify Manually)', async () => {
    const byId = runControlVerification('checkout-502');
    const bySession = runControlVerification(await makeSessionFromScenario('checkout-502'));

    for (const outcome of [byId, bySession]) {
      expect(outcome.verdict).toBe('PASS — Baseline Met (Verify Manually)');
      expect(outcome.checks).toEqual([
        { metric: 'cl_waiting', current: '148', postFixControl: '0', target: '0', status: 'pass' },
        {
          metric: '5xx rate',
          current: '18.4%',
          postFixControl: '0.14%',
          target: '< 0.2%',
          status: 'pass',
        },
        {
          metric: 'p99 latency',
          current: '15004ms',
          postFixControl: '44ms',
          target: '~42ms',
          status: 'pass',
        },
      ]);
    }
  });

  it('blocks Auth 504 baseline control verification when telemetry is missing', async () => {
    const byId = runControlVerification('auth-timeout-ambiguous');
    const bySession = runControlVerification(
      await makeSessionFromScenario('auth-timeout-ambiguous')
    );

    for (const outcome of [byId, bySession]) {
      expect(outcome.verdict).toBe('BLOCKED — Missing Evidence');
      expect(outcome.checks).toHaveLength(1);
      expect(outcome.checks[0]).toMatchObject({
        metric: 'vpc/dns telemetry',
        current: 'missing',
        status: 'blocked',
      });
    }
  });

  it('embeds dependency path and control verification into exported COE Markdown when run', async () => {
    const session = await makeSessionFromScenario('checkout-502');
    const chain = buildDependencyChain(session, session.messages[0].citations);
    const control = runControlVerification(session);
    const md = buildPostMortemMarkdown(
      session,
      DEMO_SCENARIOS['checkout-502'].workspace,
      session.messages[0].citations,
      { dependencyChain: chain, controlVerification: control }
    );

    expect(md).toContain(
      '**Dependency Path**: `envoy-ingress` (degraded) -> `checkout-api v2.18.4` (degraded)'
    );
    expect(md).toContain('## 1b. Baseline Control Verification (Verify-Before-Promote)');
    expect(md).toContain('`PASS — Baseline Met (Verify Manually)`');
    expect(md).toContain('| `cl_waiting` | 148 | 0 | 0 | `PASS` |');
  });

  it('recalls matched runbook and changelog context from workspace documents', async () => {
    const session = await makeSessionFromScenario('checkout-502');
    const recall = findEpisodicRecall(session, DEMO_SCENARIOS['checkout-502'].documents);

    expect(recall.map((r) => r.fileName)).toContain('runbook-checkout-502-latency.md');
    expect(recall.map((r) => r.fileName)).toContain('recent-deploy-changelog.txt');
    expect(session.messages[0].content).toContain(
      '### Incident Assessment: SEV-1 — Checkout API 502'
    );
  });
});
