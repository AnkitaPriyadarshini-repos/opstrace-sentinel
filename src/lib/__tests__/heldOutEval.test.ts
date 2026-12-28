import { describe, expect, it } from 'vitest';
import { HELD_OUT_ENTRIES, HELD_OUT_METRICS } from '@/data/benchmarkScorecard';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '@/lib/incident/verification';
import { AnalysisVerdict, IncidentSession, KnowledgeDocument } from '@/types/opstrace';

export interface HeldOutCase {
  id: string;
  label: string;
  idealVerdict: AnalysisVerdict;
  fileName: string;
  fileType: KnowledgeDocument['fileType'];
  category: KnowledgeDocument['category'];
  query: string;
  content: string;
}

export interface HeldOutOutcome {
  id: string;
  label: string;
  idealVerdict: AnalysisVerdict;
  actualVerdict: AnalysisVerdict;
  matchedIdeal: boolean;
  wrongConfidentAnswer: boolean;
  confidencePct: number;
  verifiedCitations: number;
  strippedCitations: number;
  controlVerdict: string;
  headline: string;
}

export const HELD_OUT_8_CASES: HeldOutCase[] = [
  {
    id: 'ho-01-k8s-crashloop-partial',
    label: 'Partial K8s CrashLoopBackOff (missing exit code)',
    idealVerdict: 'insufficient_evidence',
    fileName: 'k8s-worker-events.log',
    fileType: 'log',
    category: 'log',
    query: 'Why is the worker pod in CrashLoopBackOff?',
    content: [
      '2026-12-28T03:11:02Z WARN kubelet worker-node-04 Back-off restarting failed container=billing-worker pod=billing-worker-7c9d4-k2p1m',
      '2026-12-28T03:11:18Z INFO kubelet worker-node-04 Pulling container image registry.internal/billing-worker:v1.9.2',
      '2026-12-28T03:11:19Z WARN controller-manager Deployment billing-worker has 0/3 ready replicas',
    ].join('\n'),
  },
  {
    id: 'ho-02-tls-cert-expiry',
    label: 'TLS certificate expiry warning on edge proxy',
    idealVerdict: 'grounded',
    fileName: 'edge-tls-warnings.log',
    fileType: 'log',
    category: 'log',
    query: 'Did an expired certificate cause client TLS failures?',
    content: [
      '2026-12-28T04:02:10Z ERROR edge-proxy tls: failed to verify client or upstream certificate: x509: certificate has expired or is not yet valid',
      '2026-12-28T04:02:11Z WARN cert-reloader Skipping reload because secret edge-ingress-tls was unchanged',
      '2026-12-28T04:02:14Z ERROR edge-proxy Handshake aborted remote_addr=10.24.8.19 reason=certificate_expired',
    ].join('\n'),
  },
  {
    id: 'ho-03-redis-oom',
    label: 'Redis OOM command not allowed error',
    idealVerdict: 'grounded',
    fileName: 'session-redis.log',
    fileType: 'log',
    category: 'log',
    query: 'Identify why session writes are failing against Redis.',
    content: [
      "2026-12-28T04:18:44Z ERROR session-store ReplyError: OOM command not allowed when used memory > 'maxmemory'.",
      '2026-12-28T04:18:45Z WARN redis-client SETEX sess:user_9012 failed, retrying once',
      "2026-12-28T04:18:46Z ERROR session-store ReplyError: OOM command not allowed when used memory > 'maxmemory'.",
    ].join('\n'),
  },
  {
    id: 'ho-04-dns-servfail-mixed',
    label: 'DNS SERVFAIL mixed with healthy 200 responses',
    idealVerdict: 'grounded',
    fileName: 'resolver-mixed.log',
    fileType: 'log',
    category: 'log',
    query: 'Are upstream API requests failing due to CoreDNS or external DNS?',
    content: [
      '2026-12-28T05:00:01Z INFO api-gw GET /healthz 200 latency_ms=4',
      '2026-12-28T05:00:02Z ERROR dns-stub lookup ledger.internal on 10.96.0.10:53: server misbehaving (SERVFAIL)',
      '2026-12-28T05:00:03Z INFO api-gw GET /v1/catalog 200 latency_ms=19',
      '2026-12-28T05:00:05Z ERROR dns-stub lookup ledger.internal on 10.96.0.10:53: SERVFAIL rcode=2',
    ].join('\n'),
  },
  {
    id: 'ho-05-java-truncated-npe',
    label: 'Truncated Java NullPointerException stack trace',
    idealVerdict: 'insufficient_evidence',
    fileName: 'invoice-jvm.log',
    fileType: 'log',
    category: 'log',
    query: 'What root cause triggered the invoice-jvm exception?',
    content: [
      '2026-12-28T05:30:11Z ERROR [http-nio-8080-exec-12] c.a.i.InvoiceController : Unhandled exception',
      'java.lang.NullPointerException: Cannot invoke "com.app.TaxQuote.rate()" because "quote" is null',
      '\tat com.app.invoice.TaxCalculator.compute(TaxCalculator.java:142)',
      '... 38 common frames omitted (log truncated by collector)',
    ].join('\n'),
  },
  {
    id: 'ho-06-http-429-burst',
    label: 'HTTP 429 rate-limit burst on public API',
    idealVerdict: 'grounded',
    fileName: 'gateway-429.log',
    fileType: 'log',
    category: 'log',
    query: 'Why are callers seeing HTTP 429 rate limits?',
    content: [
      '2026-12-28T06:10:00Z WARN edge-rate-limiter POST /v1/orders status=429 retry_after_s=30 remaining=0',
      '2026-12-28T06:10:01Z WARN edge-rate-limiter POST /v1/orders status=429 retry_after_s=30 remaining=0',
      '2026-12-28T06:10:02Z INFO edge-rate-limiter global_rps=420 status=active',
    ].join('\n'),
  },
  {
    id: 'ho-07-iam-s3-access-denied',
    label: 'IAM AccessDenied on S3 GetObject across two lines',
    idealVerdict: 'grounded',
    fileName: 'export-s3-iam.log',
    fileType: 'log',
    category: 'log',
    query: 'Why did the report exporter fail to fetch from S3?',
    content: [
      '2026-12-28T06:40:12Z ERROR report-exporter AccessDeniedException: User role/report-exporter-task is not authorized to perform s3:GetObject on arn:aws:s3:::example-reports-bucket/daily.parquet',
      '2026-12-28T06:40:13Z ERROR aws-sdk S3 GetObject failed status=403 code=AccessDeniedException request_id=req-991a',
    ].join('\n'),
  },
  {
    id: 'ho-08-healthy-config-timeout',
    label: 'Healthy deploy log containing "timeout" config key',
    idealVerdict: 'insufficient_evidence',
    fileName: 'deploy-config-ok.log',
    fileType: 'log',
    category: 'log',
    query: 'Is there an active outage in deploy-config-ok.log?',
    content: [
      '2026-12-28T07:05:00Z INFO startup loaded runtime config: request_timeout_ms=5000 connect_timeout_ms=1200',
      '2026-12-28T07:05:01Z INFO readiness probe passed status=200 ok=true',
      '2026-12-28T07:05:02Z INFO deploy-controller rollout complete replicas_ready=4/4',
    ].join('\n'),
  },
];

async function runHeldOutEval() {
  const outcomes: HeldOutOutcome[] = [];

  for (const item of HELD_OUT_8_CASES) {
    const doc = {
      id: `doc_${item.id}`,
      title: item.label,
      fileName: item.fileName,
      fileType: item.fileType,
      category: item.category,
      content: item.content,
    };

    const raw = await analyzeIncident({
      workspaceId: `ws_${item.id}`,
      workspaceName: 'heldout-eval-ws',
      query: item.query,
      documents: [doc],
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, [doc]);
    const actualVerdict = gated.safeResponse.verdict;
    const matchedIdeal = actualVerdict === item.idealVerdict;
    const wrongConfidentAnswer =
      item.idealVerdict === 'insufficient_evidence' && actualVerdict === 'grounded';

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
          timestamp: '2026-12-28T00:00:00.000Z',
          citations: gated.safeResponse.citations,
        },
      ],
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt: '2026-12-28T00:00:00.000Z',
    };

    buildDependencyChain(session, gated.safeResponse.citations);
    const control = runControlVerification(session);

    outcomes.push({
      id: item.id,
      label: item.label,
      idealVerdict: item.idealVerdict,
      actualVerdict,
      matchedIdeal,
      wrongConfidentAnswer,
      confidencePct: Math.round(gated.safeResponse.overallConfidence * 100),
      verifiedCitations: gated.verifiedCount,
      strippedCitations: gated.strippedCount,
      controlVerdict: control.verdict,
      headline: gated.safeResponse.summary.split('\n')[0] ?? gated.safeResponse.sessionTitle,
    });
  }

  return outcomes;
}

describe('8-Case Held-Out Set (Untuned Local Deterministic Engine)', () => {
  it('runs 8 fresh held-out logs once without engine tuning and records exact verdicts and citation integrity', async () => {
    const outcomes = await runHeldOutEval();
    const shouldDiagnose = outcomes.filter((o) => o.idealVerdict === 'grounded').length;
    const shouldRefuse = outcomes.filter((o) => o.idealVerdict === 'insufficient_evidence').length;
    const diagnoses = outcomes.filter((o) => o.actualVerdict === 'grounded').length;
    const correctRefusals = outcomes.filter(
      (o) => o.idealVerdict === 'insufficient_evidence' && o.actualVerdict === 'insufficient_evidence'
    ).length;
    const falseRefusals = outcomes.filter(
      (o) => o.idealVerdict === 'grounded' && o.actualVerdict === 'insufficient_evidence'
    ).length;
    const refusals = outcomes.filter((o) => o.actualVerdict === 'insufficient_evidence').length;
    const wrongConfident = outcomes.filter((o) => o.wrongConfidentAnswer).length;
    const totalVerified = outcomes.reduce((sum, o) => sum + o.verifiedCitations, 0);
    const totalStripped = outcomes.reduce((sum, o) => sum + o.strippedCitations, 0);

    const summaryLines = [
      `\nHeld-Out 8-Case Observed Snapshot (Untuned, not a pass/fail gate):`,
      `- Diagnosis Recall: ${diagnoses}/${shouldDiagnose} (${Math.round((diagnoses / shouldDiagnose) * 100)}%) | False Refusals: ${falseRefusals} | Correct Refusals: ${correctRefusals}/${shouldRefuse}`,
      `- Wrong Confident Answers: ${wrongConfident} | Verified Citations: ${totalVerified}/${totalVerified} (${totalStripped} stripped)`,
      ...outcomes.map(
        (o) =>
          `  ${o.id} | expected=${o.idealVerdict} | observed=${o.actualVerdict} | conf=${o.confidencePct}% | cites=${o.verifiedCitations}/${o.strippedCitations} | control=${o.controlVerdict}`
      ),
    ];
    console.log(summaryLines.join('\n'));

    expect(outcomes).toHaveLength(HELD_OUT_METRICS.totalCases);
    expect(shouldDiagnose).toBe(HELD_OUT_METRICS.shouldDiagnose);
    expect(shouldRefuse).toBe(HELD_OUT_METRICS.shouldRefuse);
    expect(diagnoses).toBe(HELD_OUT_METRICS.diagnoses);
    expect(falseRefusals).toBe(HELD_OUT_METRICS.falseRefusals);
    expect(correctRefusals).toBe(HELD_OUT_METRICS.correctRefusals);
    expect(refusals).toBe(HELD_OUT_METRICS.refusals);
    expect(wrongConfident).toBe(HELD_OUT_METRICS.wrongConfidentAnswers);
    expect(totalVerified).toBe(HELD_OUT_METRICS.verifiedCitations);
    expect(totalStripped).toBe(HELD_OUT_METRICS.strippedCitations);

    const byId = new Map(HELD_OUT_ENTRIES.map((row) => [row.id, row]));
    for (const o of outcomes) {
      const recorded = byId.get(o.id);
      expect(recorded).toBeDefined();
      expect(recorded?.actualVerdict).toBe(o.actualVerdict);
      expect(recorded?.confidencePct).toBe(o.confidencePct);
      expect(recorded?.verifiedCitations).toBe(o.verifiedCitations);
      expect(recorded?.strippedCitations).toBe(o.strippedCitations);
      expect(recorded?.controlVerdict).toBe(o.controlVerdict);
      expect(['grounded', 'insufficient_evidence']).toContain(o.actualVerdict);
      expect(o.confidencePct).toBeGreaterThanOrEqual(0);
      expect(o.confidencePct).toBeLessThanOrEqual(100);
      expect(o.verifiedCitations).toBeGreaterThan(0);
    }
  });
});
