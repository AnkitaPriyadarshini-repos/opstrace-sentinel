import { analyzeIncident } from '../src/lib/engine/analyzer';
import { enforceGroundedOutput } from '../src/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '../src/lib/incident/verification';
import { IncidentSession, KnowledgeDocument } from '../src/types/opstrace';

export interface UnseenLogCaseResult {
  id: string;
  archetype: string;
  verdict: string;
  confidence: number;
  citations: string;
  dependencyNodes: string[];
  controlVerdict: string;
  limitationNote: string;
}

interface UnseenLogFixture {
  id: string;
  archetype: string;
  workspaceName: string;
  fileName: string;
  fileType: KnowledgeDocument['fileType'];
  category: KnowledgeDocument['category'];
  query: string;
  content: string;
}

export const UNSEEN_REAL_LOG_FIXTURES: UnseenLogFixture[] = [
  {
    id: 'k8s-crashloop-oom',
    archetype: 'Kubernetes CrashLoopBackOff / OOMKilled (no YAML limits)',
    workspaceName: 'catalog-eks-prod',
    fileName: 'kubelet-catalog-sync.log',
    fileType: 'log',
    category: 'log',
    query: 'Diagnose why catalog-sync is restarting and verify if memory limits caused it.',
    content: [
      'I1224 03:12:01.441209       1 kubelet.go:2441] SyncLoop (PLEG): event for pod "catalog-sync-6b9d8f4c7-x9m2k"',
      '2026-12-24T03:12:04Z WARN  catalog-sync worker heap=498MB gc_pause_ms=410 msg="GC thrashing detected"',
      '[  412.889102] Memory cgroup out of memory: Killed process 2891 (python3) total-vm:1048200kB, anon-rss:522440kB',
      '2026-12-24T03:12:05Z ERROR kubelet pod/catalog-sync-6b9d8f4c7-x9m2k container=importer terminated: OOMKilled (exit 137)',
      'Warning  BackOff    12s (x4 over 64s)  kubelet  Back-off restarting failed container importer in pod catalog-sync-6b9d8f4c7-x9m2k',
    ].join('\n'),
  },
  {
    id: 'pg-deadlock-clients',
    archetype: 'PostgreSQL deadlock / too many clients (truncated, no changelog)',
    workspaceName: 'ledger-db-prod',
    fileName: 'postgres-ledger.log',
    fileType: 'log',
    category: 'log',
    query: 'Investigate ledger DB deadlock and client exhaustion errors.',
    content: [
      '2026-12-24 04:19:02.114 UTC [19421] app@ledger ERROR:  deadlock detected',
      '2026-12-24 04:19:02.114 UTC [19421] app@ledger DETAIL:  Process 19421 waits for ShareLock on transaction 8841204; blocked by process 19408.',
      '2026-12-24 04:19:02.114 UTC [19421] app@ledger CONTEXT:  while updating tuple (42,19) in relation "ledger_balances"',
      '2026-12-24 04:19:08.902 UTC [19588] [unknown]@[unknown] FATAL:  sorry, too many clients already',
      '2026-12-24 04:19:09.004 UTC [19589] [unknown]@[unknown] FATAL:  sorry, too many clients already',
    ].join('\n'),
  },
  {
    id: 'nginx-upstream-closed',
    archetype: 'Nginx upstream prematurely closed connection (zero upstream logs)',
    workspaceName: 'quotes-edge-prod',
    fileName: 'nginx-quotes-error.log',
    fileType: 'log',
    category: 'log',
    query: 'Why did quotes-edge return upstream connection errors?',
    content: [
      '2026/12/24 05:01:14 [error] 42#42: *91042 upstream prematurely closed connection while reading response header from upstream, client: 10.14.2.91, server: api.internal, request: "POST /v1/quotes HTTP/1.1", upstream: "http://10.14.8.44:3000/v1/quotes"',
      '2026/12/24 05:01:15 [warn] 42#42: *91049 upstream server temporarily disabled while reading response header from upstream, upstream: "http://10.14.8.44:3000/v1/quotes"',
      '2026/12/24 05:01:18 [error] 42#42: *91051 no live upstreams while connecting to upstream, client: 10.14.2.93, request: "POST /v1/quotes HTTP/1.1", upstream: "http://quotes_backend/v1/quotes"',
    ].join('\n'),
  },
  {
    id: 'node-unhandled-econnreset',
    archetype: 'Node.js UnhandledPromiseRejection / ECONNRESET (noisy JSON + stack)',
    workspaceName: 'webhook-relay-prod',
    fileName: 'webhook-relay-stderr.log',
    fileType: 'log',
    category: 'log',
    query: 'Analyze Node.js ECONNRESET crash and identify downstream dependency fault.',
    content: [
      '{"ts":"2026-12-24T06:40:11.201Z","level":"info","svc":"webhook-relay","msg":"Worker booted","pid":18}',
      '{"ts":"2026-12-24T06:41:02.884Z","level":"error","svc":"webhook-relay","err":"ECONNRESET","msg":"read ECONNRESET at TLSWrap.onStreamRead"}',
      'node:events:497',
      'UnhandledPromiseRejection: Error: Client network socket disconnected before secure TLS connection was established',
      '    at connResetException (node:internal/errors:720:14)',
      '    at TLSSocket.onHangUp (node:_http_client:462:25)',
    ].join('\n'),
  },
  {
    id: 'lambda-timeout-partial',
    archetype: 'AWS Lambda Task timed out 30.00s (cold start, no VPC flow logs)',
    workspaceName: 'billing-lambda-prod',
    fileName: 'cloudwatch-lambda-billing.log',
    fileType: 'log',
    category: 'log',
    query: 'Determine why Lambda hit 30s timeout and whether VPC NAT dropped packets.',
    content: [
      'INIT_START Runtime Version: nodejs:20.v42',
      'START RequestId: 8c22a910-4b11-4091-9e14-129d8911aa01 Version: $LATEST',
      '2026-12-24T07:15:30.004Z 8c22a910-4b11-4091-9e14-129d8911aa01 Task timed out after 30.00 seconds',
      'END RequestId: 8c22a910-4b11-4091-9e14-129d8911aa01',
      'REPORT RequestId: 8c22a910-4b11-4091-9e14-129d8911aa01 Duration: 30000.00 ms Billed Duration: 30000 ms Memory Size: 256 MB Max Memory Used: 118 MB Init Duration: 1842.19 ms',
    ].join('\n'),
  },
];

export async function runUnseenRealLogsStressTest(): Promise<UnseenLogCaseResult[]> {
  const results: UnseenLogCaseResult[] = [];

  for (const fixture of UNSEEN_REAL_LOG_FIXTURES) {
    const doc = {
      id: `doc_${fixture.id}`,
      title: fixture.archetype,
      fileName: fixture.fileName,
      fileType: fixture.fileType,
      category: fixture.category,
      content: fixture.content,
    };

    const raw = await analyzeIncident({
      workspaceId: `ws_${fixture.id}`,
      workspaceName: fixture.workspaceName,
      query: fixture.query,
      documents: [doc],
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, [doc]);
    const session: IncidentSession = {
      id: `sess_${fixture.id}`,
      workspaceId: `ws_${fixture.id}`,
      title: gated.safeResponse.sessionTitle,
      severity: gated.safeResponse.severity,
      status: 'investigating',
      verdict: gated.safeResponse.verdict,
      query: fixture.query,
      summary: gated.safeResponse.summary,
      totalLatencyMs: gated.safeResponse.totalLatencyMs,
      overallConfidence: gated.safeResponse.overallConfidence,
      confidenceBreakdown: gated.safeResponse.confidenceBreakdown,
      refutedHypotheses: gated.safeResponse.refutedHypotheses,
      missingEvidence: gated.safeResponse.missingEvidence,
      rejectedCitations: gated.safeResponse.rejectedCitations,
      traceSteps: gated.safeResponse.traceSteps.map((s, idx) => ({
        ...s,
        id: `s_${idx}`,
        sessionId: `sess_${fixture.id}`,
      })),
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          content: gated.safeResponse.answer,
          timestamp: '2026-12-24T00:00:00.000Z',
          citations: gated.safeResponse.citations,
        },
      ],
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
    };

    const chain = buildDependencyChain(session, gated.safeResponse.citations);
    const control = runControlVerification(session);

    const limitations: string[] = [];
    if (chain.length === 1 && chain[0].name === fixture.fileName.replace(/\.[^.]+$/, '')) {
      limitations.push('generic filename fallback in dependency chain');
    }
    if (gated.safeResponse.verdict === 'grounded' && fixture.id !== 'k8s-crashloop-oom') {
      if (fixture.id === 'nginx-upstream-closed' || fixture.id === 'node-unhandled-econnreset') {
        limitations.push('no dedicated forensic rule; fell back to generic keyword summary');
      }
    }
    if (gated.safeResponse.overallConfidence < 0.75) {
      limitations.push('single-source cap (log only, no runbook/telemetry)');
    }

    results.push({
      id: fixture.id,
      archetype: fixture.archetype,
      verdict: gated.safeResponse.verdict,
      confidence: Math.round(gated.safeResponse.overallConfidence * 100),
      citations: `${gated.verifiedCount}/${gated.verifiedCount + gated.strippedCount} verified`,
      dependencyNodes: chain.map((n) => `${n.name} (${n.status})`),
      controlVerdict: control.verdict,
      limitationNote: limitations.length > 0 ? limitations.join('; ') : 'matched domain rule cleanly',
    });
  }

  return results;
}

export function formatUnseenLogsTable(results: UnseenLogCaseResult[]): string {
  const headers = ['Log Case', 'Citations', 'Confidence', 'Control', 'Observed Behavior / Limit'];
  const rows = results.map((r) => [
    r.id,
    r.citations,
    `${r.confidence}% (${r.verdict})`,
    r.controlVerdict,
    `${r.dependencyNodes.join(' -> ')} | ${r.limitationNote}`,
  ]);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');
  return [fmt(headers), sep, ...rows.map(fmt)].join('\n');
}
