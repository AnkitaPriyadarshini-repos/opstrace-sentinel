import { analyzeIncident } from '../src/lib/engine/analyzer';
import { enforceGroundedOutput } from '../src/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '../src/lib/incident/verification';
import { AnalysisVerdict, IncidentSession, KnowledgeDocument } from '../src/types/opstrace';

export type BenchmarkGroup = 'failure' | 'ambiguous' | 'healthy';

export interface BenchmarkCase {
  id: string;
  group: BenchmarkGroup;
  description: string;
  expectedVerdict: AnalysisVerdict;
  workspaceName: string;
  fileName: string;
  fileType: KnowledgeDocument['fileType'];
  category: KnowledgeDocument['category'];
  query: string;
  content: string;
}

export interface BenchmarkCaseOutcome {
  id: string;
  group: BenchmarkGroup;
  expectedVerdict: AnalysisVerdict;
  actualVerdict: AnalysisVerdict;
  matchedExpectation: boolean;
  wrongConfidentAnswer: boolean;
  confidencePct: number;
  verifiedCitations: number;
  strippedCitations: number;
  controlVerdict: string;
  dependencyChainPreview: string;
  note: string;
}

export interface BenchmarkSummary {
  total: number;
  correctDiagnoses: number;
  expectedDiagnoses: number;
  correctRefusals: number;
  expectedRefusals: number;
  wrongConfidentAnswers: number;
  missedDiagnoses: number;
  totalVerifiedCitations: number;
  totalStrippedCitations: number;
  outcomes: BenchmarkCaseOutcome[];
}

export const BENCHMARK_15_CASES: BenchmarkCase[] = [
  // --- 5 Clearly Diagnosable Failure Logs (Expected: grounded) ---
  {
    id: 'bm-k8s-oomkilled',
    group: 'failure',
    description: 'Kubernetes kernel cgroup OOMKilled (exit 137)',
    expectedVerdict: 'grounded',
    workspaceName: 'bm-eks-orders',
    fileName: 'kubelet-orders-oom.log',
    fileType: 'log',
    category: 'log',
    query: 'Diagnose why orders-api restarted and verify whether memory cgroup killed it.',
    content: [
      '2026-12-24T02:10:01Z INFO kubelet Starting container orders-api in pod orders-api-7f9b8',
      '[ 412.889102] Memory cgroup out of memory: Killed process 2891 (node) total-vm:1048200kB, anon-rss:522440kB',
      '2026-12-24T02:10:04Z CRITICAL kubelet pod=orders-api-7f9b8 container=orders-api terminated: Reason=OOMKilled (Exit Code 137)',
    ].join('\n'),
  },
  {
    id: 'bm-k8s-imagepull',
    group: 'failure',
    description: 'Kubernetes ImagePullBackOff / manifest unknown',
    expectedVerdict: 'grounded',
    workspaceName: 'bm-eks-search',
    fileName: 'kubelet-imagepull.log',
    fileType: 'log',
    category: 'log',
    query: 'Why is search-indexer stuck in ImagePullBackOff?',
    content: [
      '2026-12-24T03:00:01Z WARN kubelet Failed to pull image "123456.dkr.ecr.ap-southeast-2.amazonaws.com/search:v99": rpc error: code = NotFound desc = manifest unknown',
      '2026-12-24T03:00:02Z ERROR kubelet pod=search-indexer-5c4d Error: ErrImagePull',
      '2026-12-24T03:00:14Z ERROR kubelet pod=search-indexer-5c4d Error: ImagePullBackOff',
    ].join('\n'),
  },
  {
    id: 'bm-aws-dynamodb-throttle',
    group: 'failure',
    description: 'AWS DynamoDB ProvisionedThroughputExceededException',
    expectedVerdict: 'grounded',
    workspaceName: 'bm-cart-svc',
    fileName: 'cart-dynamodb-cw.json',
    fileType: 'json',
    category: 'telemetry',
    query: 'Diagnose DynamoDB write failures in cart-svc.',
    content: [
      '{"timestamp":"2026-12-24T04:11:02Z","level":"ERROR","service":"cart-svc","error":"ProvisionedThroughputExceededException: The level of configured provisioned throughput for the table was exceeded"}',
      '{"timestamp":"2026-12-24T04:11:03Z","level":"ERROR","service":"cart-svc","error":"ThrottlingException: Rate exceeded calling BatchWriteItem"}',
    ].join('\n'),
  },
  {
    id: 'bm-aws-iam-denied',
    group: 'failure',
    description: 'AWS IAM AccessDeniedException on KMS Decrypt',
    expectedVerdict: 'grounded',
    workspaceName: 'bm-secrets-worker',
    fileName: 'secrets-iam.log',
    fileType: 'log',
    category: 'log',
    query: 'Investigate KMS decryption failures in secrets-worker.',
    content: [
      '2026-12-24T05:15:00Z ERROR secrets-worker AccessDeniedException: Role secrets-exec-role is not authorized to perform: kms:Decrypt on resource alias/prod-secrets-key',
      '2026-12-24T05:15:01Z ERROR secrets-worker startup aborted due to KMS authorization denial',
    ].join('\n'),
  },
  {
    id: 'bm-envoy-keepalive-502',
    group: 'failure',
    description: 'Envoy 502 UC corroborated by upstream keepalive_timeout mismatch',
    expectedVerdict: 'grounded',
    workspaceName: 'bm-edge-gateway',
    fileName: 'envoy-keepalive.log',
    fileType: 'log',
    category: 'log',
    query: 'Determine why envoy-gateway returned 502 UC upstream_reset.',
    content: [
      '2026-12-24T06:22:10Z ERROR envoy-ingress POST /v1/pay -> 502 UC upstream_reset_after_response_started{connection_termination}',
      '2026-12-24T06:22:10Z WARN upstream-svc worker keepalive_timeout=5000ms closed idle socket concurrently with Envoy idle_timeout=60000ms',
    ].join('\n'),
  },

  // --- 5 Ambiguous / Symptom-Only Logs (Expected: insufficient_evidence) ---
  {
    id: 'bm-envoy-bare-502',
    group: 'ambiguous',
    description: 'Bare Envoy 502 UC without upstream app logs',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-bare-envoy',
    fileName: 'envoy-bare-502.log',
    fileType: 'log',
    category: 'log',
    query: 'Why did Envoy log 502 UC resets?',
    content: [
      '2026-12-24T07:01:02Z ERROR envoy-ingress POST /v2/catalog -> 502 UC upstream_reset duration_ms=112',
      '2026-12-24T07:01:04Z ERROR envoy-ingress POST /v2/catalog -> 502 UC upstream_reset duration_ms=118',
    ].join('\n'),
  },
  {
    id: 'bm-lambda-bare-timeout',
    group: 'ambiguous',
    description: 'Bare AWS Lambda Task timed out + sub-50% Init Duration (no VPC/SDK logs)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-lambda-billing',
    fileName: 'lambda-bare-timeout.log',
    fileType: 'log',
    category: 'log',
    query: 'Did VPC NAT drop packets causing this Lambda 30s timeout?',
    content: [
      'START RequestId: 9a11c200-001 Version: $LATEST',
      '2026-12-24T07:15:30Z 9a11c200-001 Task timed out after 30.00 seconds',
      'REPORT RequestId: 9a11c200-001 Duration: 30000.00 ms Billed Duration: 30000 ms Memory Size: 256 MB Max Memory Used: 118 MB Init Duration: 1420.00 ms',
    ].join('\n'),
  },
  {
    id: 'bm-pg-bare-deadlock',
    group: 'ambiguous',
    description: 'Bare Postgres deadlock + too many clients (no SQL/pg_stat_activity)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-ledger-db',
    fileName: 'pg-bare-deadlock.log',
    fileType: 'log',
    category: 'log',
    query: 'Identify the blocking application query causing deadlocks.',
    content: [
      '2026-12-24 08:19:02 UTC [19421] app@ledger ERROR: deadlock detected',
      '2026-12-24 08:19:02 UTC [19421] app@ledger DETAIL: Process 19421 waits for ShareLock on transaction 8841204; blocked by process 19408.',
      '2026-12-24 08:19:08 UTC [19588] [unknown]@[unknown] FATAL: sorry, too many clients already',
    ].join('\n'),
  },
  {
    id: 'bm-nginx-upstream-closed',
    group: 'ambiguous',
    description: 'Bare Nginx upstream prematurely closed connection (zero backend logs)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-nginx-edge',
    fileName: 'nginx-bare-closed.log',
    fileType: 'log',
    category: 'log',
    query: 'Why did upstream close connections on Nginx?',
    content: [
      '2026/12/24 09:01:14 [error] 42#42: *91042 upstream prematurely closed connection while reading response header from upstream, upstream: "http://10.14.8.44:3000/v1/quotes"',
      '2026/12/24 09:01:18 [error] 42#42: *91051 no live upstreams while connecting to upstream',
    ].join('\n'),
  },
  {
    id: 'bm-node-unhandled-econnreset',
    group: 'ambiguous',
    description: 'Node.js UnhandledPromiseRejection ECONNRESET (no downstream logs)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-webhook-relay',
    fileName: 'node-econnreset.log',
    fileType: 'log',
    category: 'log',
    query: 'Identify which downstream endpoint caused Node ECONNRESET.',
    content: [
      '{"ts":"2026-12-24T10:41:02Z","level":"error","service":"webhook-relay","err":"ECONNRESET","msg":"read ECONNRESET at TLSWrap.onStreamRead"}',
      'UnhandledPromiseRejection: Error: Client network socket disconnected before secure TLS connection was established',
    ].join('\n'),
  },

  // --- 5 Healthy / Negated / Zero-Count Logs (Expected: insufficient_evidence) ---
  {
    id: 'bm-health-oom-negated',
    group: 'healthy',
    description: 'Healthy kubelet check: no OOMKilled, exit 137 count=0',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-health-eks',
    fileName: 'health-oom.log',
    fileType: 'log',
    category: 'log',
    query: 'Verify pod memory health.',
    content: 'INFO healthcheck: no OOMKilled events in last 24h, exit 137 count=0',
  },
  {
    id: 'bm-health-pgbouncer-ok',
    group: 'healthy',
    description: 'Healthy PgBouncer stats ok cl_waiting=0 + no upstream_reset',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-health-pgb',
    fileName: 'health-pgb.log',
    fileType: 'log',
    category: 'log',
    query: 'Verify PgBouncer and upstream socket health.',
    content: 'INFO pgbouncer stats ok cl_waiting=0\nINFO no upstream_reset observed',
  },
  {
    id: 'bm-health-lambda-fast',
    group: 'healthy',
    description: 'Healthy fast Lambda REPORT line (145ms) with zero errors',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-health-lambda',
    fileName: 'health-lambda.log',
    fileType: 'log',
    category: 'log',
    query: 'Check Lambda execution health.',
    content: [
      'REPORT RequestId: req-ok-99 Duration: 145.00 ms Billed Duration: 145 ms Memory Size: 256 MB Max Memory Used: 62 MB Init Duration: 35.00 ms',
      'INFO lambda-monitor: Task timed out count=0, error_rate=0.00%',
    ].join('\n'),
  },
  {
    id: 'bm-health-envoy-zero',
    group: 'healthy',
    description: 'Healthy Envoy ingress metrics (502=0, upstream_reset absent)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-health-envoy',
    fileName: 'health-envoy.log',
    fileType: 'log',
    category: 'log',
    query: 'Check Envoy 5xx error rate.',
    content: 'INFO envoy stats ok: 502=0, 503=0, 504=0, upstream_reset absent, UC count=0',
  },
  {
    id: 'bm-health-k8s-iam-ok',
    group: 'healthy',
    description: 'Healthy K8s probes & IAM audit (resolved / absent / 0 events)',
    expectedVerdict: 'insufficient_evidence',
    workspaceName: 'bm-health-iam',
    fileName: 'health-k8s-iam.log',
    fileType: 'log',
    category: 'log',
    query: 'Check cluster probe and IAM audit status.',
    content: [
      'INFO kubelet check passed: CrashLoopBackOff resolved, ImagePullBackOff absent',
      'INFO iam audit: 0 AccessDeniedException events, ThrottlingException count=0',
    ].join('\n'),
  },
];

export async function runBenchmark15(): Promise<BenchmarkSummary> {
  const outcomes: BenchmarkCaseOutcome[] = [];

  for (const item of BENCHMARK_15_CASES) {
    const doc = {
      id: `doc_${item.id}`,
      title: item.description,
      fileName: item.fileName,
      fileType: item.fileType,
      category: item.category,
      content: item.content,
    };

    const raw = await analyzeIncident({
      workspaceId: `ws_${item.id}`,
      workspaceName: item.workspaceName,
      query: item.query,
      documents: [doc],
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, [doc]);
    const actualVerdict = gated.safeResponse.verdict;
    const matchedExpectation = actualVerdict === item.expectedVerdict;
    const wrongConfidentAnswer =
      item.expectedVerdict === 'insufficient_evidence' && actualVerdict === 'grounded';

    const session: IncidentSession = {
      id: `sess_${item.id}`,
      workspaceId: `ws_${item.id}`,
      title: gated.safeResponse.sessionTitle,
      severity: gated.safeResponse.severity,
      status: 'investigating',
      verdict: actualVerdict,
      query: item.query,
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
        sessionId: `sess_${item.id}`,
      })),
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          content: gated.safeResponse.answer,
          timestamp: '2026-12-25T00:00:00.000Z',
          citations: gated.safeResponse.citations,
        },
      ],
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z',
    };

    const chain = buildDependencyChain(session, gated.safeResponse.citations);
    const control = runControlVerification(session);

    let note = 'Matched expectation';
    if (wrongConfidentAnswer) {
      note = 'MISSED REFUSAL: returned grounded when expected insufficient_evidence';
    } else if (!matchedExpectation) {
      note = 'Missed diagnosis: refused when failure was expected grounded';
    }

    outcomes.push({
      id: item.id,
      group: item.group,
      expectedVerdict: item.expectedVerdict,
      actualVerdict,
      matchedExpectation,
      wrongConfidentAnswer,
      confidencePct: Math.round(gated.safeResponse.overallConfidence * 100),
      verifiedCitations: gated.verifiedCount,
      strippedCitations: gated.strippedCount,
      controlVerdict: control.verdict,
      dependencyChainPreview: chain.map((n) => `${n.name} (${n.status})`).join(' -> '),
      note,
    });
  }

  const expectedDiagnoses = outcomes.filter((o) => o.expectedVerdict === 'grounded').length;
  const expectedRefusals = outcomes.filter(
    (o) => o.expectedVerdict === 'insufficient_evidence'
  ).length;

  return {
    total: outcomes.length,
    correctDiagnoses: outcomes.filter(
      (o) => o.expectedVerdict === 'grounded' && o.actualVerdict === 'grounded'
    ).length,
    expectedDiagnoses,
    correctRefusals: outcomes.filter(
      (o) =>
        o.expectedVerdict === 'insufficient_evidence' &&
        o.actualVerdict === 'insufficient_evidence'
    ).length,
    expectedRefusals,
    wrongConfidentAnswers: outcomes.filter((o) => o.wrongConfidentAnswer).length,
    missedDiagnoses: outcomes.filter(
      (o) => o.expectedVerdict === 'grounded' && o.actualVerdict === 'insufficient_evidence'
    ).length,
    totalVerifiedCitations: outcomes.reduce((sum, o) => sum + o.verifiedCitations, 0),
    totalStrippedCitations: outcomes.reduce((sum, o) => sum + o.strippedCitations, 0),
    outcomes,
  };
}

export function formatBenchmark15Scorecard(summary: BenchmarkSummary): string {
  const headline = [
    `15-Log Benchmark Scorecard (${summary.total} cases):`,
    `- Correct Diagnoses: ${summary.correctDiagnoses}/${summary.expectedDiagnoses}`,
    `- Correct Refusals: ${summary.correctRefusals}/${summary.expectedRefusals}`,
    `- Wrong Confident Answers: ${summary.wrongConfidentAnswers}`,
    `- Unverified Citations Stripped: ${summary.totalStrippedCitations} (${summary.totalVerifiedCitations} verified)`,
  ].join('\n');

  const headers = ['Case', 'Group', 'Expected', 'Actual', 'Conf', 'Citations', 'Control'];
  const rows = summary.outcomes.map((o) => [
    o.id,
    o.group,
    o.expectedVerdict,
    o.actualVerdict,
    `${o.confidencePct}%`,
    `${o.verifiedCitations} ok / ${o.strippedCitations} stripped`,
    o.controlVerdict,
  ]);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const fmt = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');
  return [headline, '', fmt(headers), sep, ...rows.map(fmt)].join('\n');
}
