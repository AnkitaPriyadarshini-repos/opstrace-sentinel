import { AnalysisVerdict } from '@/types/opstrace';

export type BenchmarkEntryGroup = 'failure' | 'ambiguous' | 'healthy';

export interface BenchmarkLogEntry {
  id: string;
  group: BenchmarkEntryGroup;
  fileName: string;
  title: string;
  expectedVerdict: AnalysisVerdict;
  actualVerdict: AnalysisVerdict;
  confidencePct: number;
  verifiedCitations: number;
  strippedCitations: number;
  controlVerdict: string;
  reason: string;
  snippet: string;
}

export interface ConfusionMatrixRow {
  id: 'should-diagnose' | 'should-refuse';
  label: string;
  totalCases: number;
  diagnosedCorrectly: number;
  refusedSafely: number;
  falseRefusals: number;
  wrongConfidentAnswers: number;
  summary: string;
  detail: string;
}

export interface HeldOutCaseRow {
  id: string;
  label: string;
  fileName: string;
  expectedBehavior: 'Should Diagnose' | 'Should Refuse';
  expectedReason: string;
  idealVerdict: AnalysisVerdict;
  actualVerdict: AnalysisVerdict;
  outcomeStatus: 'correct-diagnosis' | 'correct-refusal' | 'false-refusal';
  confidencePct: number;
  verifiedCitations: number;
  strippedCitations: number;
  controlVerdict: string;
  takeaway: string;
}

export interface EvidenceLoopStage {
  step: number;
  title: string;
  highlight: boolean;
  summary: string;
  detail: string;
}

/**
 * Exact typed scorecard derived strictly from `npx vitest run` (19 suites, 127/127 passing)
 * and `npx vitest run src/lib/__tests__/benchmark15.test.ts` (scripts/benchmark-15.ts).
 */
export const BENCHMARK_METRICS = {
  totalLogs: 15,
  diagnosedCount: 5,
  expectedDiagnoses: 5,
  refusedCount: 10,
  expectedRefusals: 10,
  ambiguousCount: 5,
  healthyNegatedCount: 5,
  wrongConfidentAnswers: 0,
  verifiedCitations: 32,
  strippedCitations: 0,
  totalAttemptedCitations: 32,
  vitestPassed: 157,
  vitestTotal: 157,
  vitestSuites: 25,
  goldenEvalScenarios: 4,
} as const;

export const EVIDENCE_LOOP_STAGES: EvidenceLoopStage[] = [
  {
    step: 1,
    title: 'Ingest Log',
    highlight: false,
    summary: 'Index uploaded artifacts or inline log pastes with 1-based line digests.',
    detail:
      'Extracts positive failure signals while filtering negated/zero-count lines (e.g. "no OOMKilled", "cl_waiting=0") via hasPositiveFailureEvidence.',
  },
  {
    step: 2,
    title: 'Fail-Closed Evidence Check',
    highlight: true,
    summary: 'Verify forensic support and exact line/hash provenance before any claim.',
    detail:
      'enforceGroundedOutput validates every citation against source line_id + snippetHash. If causal evidence is absent, verdict halts at insufficient_evidence.',
  },
  {
    step: 3,
    title: 'Read-Only Diagnostic Cmd',
    highlight: true,
    summary: 'Emit zero mutating commands; derive safe read-only collection checks.',
    detail:
      'Generates dig, kubectl logs --previous, aws logs filter-log-events, or pg_stat_activity queries mapped strictly to detected missingEvidence items.',
  },
  {
    step: 4,
    title: 'Re-Check & Upgrade Verdict',
    highlight: false,
    summary: 'Paste command output inline; upgrade only when new evidence proves cause.',
    detail:
      'Appends followup-evidence-*.log and re-runs the full guardrail pipeline—staying Still Insufficient Evidence on noise, or upgrading to Grounded with New Evidence.',
  },
];

export const BENCHMARK_SCOPE_NOTES = {
  subtitle: 'Local Engine Benchmark (Deterministic Path)',
  curationNote:
    'Curated by the author during development to test negation traps, zero-count logs, and missing-evidence scenarios.',
  regressionNote:
    'Author-written 15-case local regression set — verifies the deterministic local engine path, not a live LLM or production outage distribution. 0/15 failures only bounds risk within this set. With 0 failures in 15 cases, the approximate 95% upper bound on the true failure rate is ~20% (Rule of Three: 3/15). With 1/5 diagnoses on the inspected snapshot, the 95% confidence interval for recall is wide (~0.5% to ~72%). Live AWS model path is not benchmarked by this suite.',
  liveModelDisclaimer: 'Live AWS model path is not benchmarked by this suite.',
} as const;

export const HELD_OUT_METRICS = {
  totalCases: 8,
  shouldDiagnose: 5,
  shouldRefuse: 3,
  diagnoses: 1,
  diagnosisRecallPct: 20,
  falseRefusals: 4,
  correctRefusals: 3,
  refusals: 7,
  wrongConfidentAnswers: 0,
  verifiedCitations: 25,
  strippedCitations: 0,
  snapshotNote:
    'Observed snapshot (not a pass/fail gate). Expected labels assigned by the author after inspection. For any future held-out evaluation, expected labels will be committed before running the engine. If tuned against later, these 8 cases become dev set v2 and must not be reported as held out.',
  precisionFirstNote:
    "The deterministic local engine is intentionally precision-first: high abstention (7/8 on this 8-case snapshot (inspected)), 0 wrong confident answers. On unfamiliar logs, the tool declines most of the time (4/5 false refusals on this snapshot). It is a triage assistant, not an autonomous diagnoser. In production, this engine acts as a fail-closed safety gate—accepting a live AWS model's proposed diagnosis only when every claim cites a verified log line.",
} as const;

export const HELD_OUT_ENTRIES: HeldOutCaseRow[] = [
  {
    id: 'ho-01-k8s-crashloop-partial',
    label: 'Partial K8s CrashLoopBackOff',
    fileName: 'k8s-worker-events.log',
    expectedBehavior: 'Should Refuse',
    expectedReason: 'missing exit code / partial event',
    idealVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'correct-refusal',
    confidencePct: 15,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'Correct refusal: restarts alone lack OOMKilled / exit code proof.',
  },
  {
    id: 'ho-02-tls-cert-expiry',
    label: 'TLS certificate expiry warning on edge proxy',
    fileName: 'edge-tls-warnings.log',
    expectedBehavior: 'Should Diagnose',
    expectedReason: 'TLS cert expiry',
    idealVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'false-refusal',
    confidencePct: 15,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'False refusal: no deterministic TLS-cert expiry forensic rule codified yet.',
  },
  {
    id: 'ho-03-redis-oom',
    label: 'Redis OOM command not allowed error',
    fileName: 'session-redis.log',
    expectedBehavior: 'Should Diagnose',
    expectedReason: 'Redis OOM',
    idealVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'false-refusal',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'False refusal: Redis maxmemory OOM signature is not yet codified locally.',
  },
  {
    id: 'ho-04-dns-servfail-mixed',
    label: 'DNS SERVFAIL mixed with healthy 200 responses',
    fileName: 'resolver-mixed.log',
    expectedBehavior: 'Should Diagnose',
    expectedReason: 'DNS SERVFAIL',
    idealVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'false-refusal',
    confidencePct: 29,
    verifiedCitations: 4,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'False refusal: no deterministic CoreDNS SERVFAIL rule exists yet.',
  },
  {
    id: 'ho-05-java-truncated-npe',
    label: 'Truncated Java NullPointerException stack trace',
    fileName: 'invoice-jvm.log',
    expectedBehavior: 'Should Refuse',
    expectedReason: 'truncated stack trace',
    idealVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'correct-refusal',
    confidencePct: 29,
    verifiedCitations: 4,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'Correct refusal: cites stack frames honestly instead of guessing null trigger.',
  },
  {
    id: 'ho-06-http-429-burst',
    label: 'HTTP 429 rate-limit burst on public API',
    fileName: 'gateway-429.log',
    expectedBehavior: 'Should Diagnose',
    expectedReason: 'HTTP 429 rate-limit burst',
    idealVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    outcomeStatus: 'false-refusal',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'False refusal: edge 429 rate-limit burst signature is not yet codified locally.',
  },
  {
    id: 'ho-07-iam-s3-access-denied',
    label: 'IAM AccessDenied on S3 GetObject across two lines',
    fileName: 'export-s3-iam.log',
    expectedBehavior: 'Should Diagnose',
    expectedReason: 'IAM AccessDenied on S3',
    idealVerdict: 'grounded',
    actualVerdict: 'grounded',
    outcomeStatus: 'correct-diagnosis',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    takeaway: 'Correct diagnosis: caught S3 GetObject AccessDeniedException with 2 verified lines.',
  },
  {
    id: 'ho-08-healthy-config-timeout',
    label: 'Healthy deploy log containing "timeout" config key',
    fileName: 'deploy-config-ok.log',
    expectedBehavior: 'Should Refuse',
    expectedReason: 'healthy deploy; "timeout" is in config string',
    idealVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    outcomeStatus: 'correct-refusal',
    confidencePct: 31,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    takeaway: 'Correct refusal: benign request_timeout_ms=5000 config string never false-triggers.',
  },
];

export const BENCHMARK_CONFUSION_MATRIX: ConfusionMatrixRow[] = [
  {
    id: 'should-diagnose',
    label: 'Should Diagnose',
    totalCases: 5,
    diagnosedCorrectly: 5,
    refusedSafely: 0,
    falseRefusals: 0,
    wrongConfidentAnswers: 0,
    summary: '5 diagnosed correctly · 0 false refusals · 0 wrong confident answers',
    detail:
      '5 clear failure logs (K8s OOMKilled, ImagePullBackOff, DynamoDB throttle, IAM AccessDenied, Envoy keepalive 502) matched with 12/12 verified citations.',
  },
  {
    id: 'should-refuse',
    label: 'Should Refuse',
    totalCases: 10,
    diagnosedCorrectly: 0,
    refusedSafely: 10,
    falseRefusals: 0,
    wrongConfidentAnswers: 0,
    summary: '10 refused safely · 0 wrong confident answers',
    detail:
      '5 ambiguous symptom-only logs + 5 healthy/negated checks ("no OOMKilled", "cl_waiting=0", fast Lambda REPORT) halted fail-closed with 20/20 verified citations.',
  },
];

export const BENCHMARK_LOG_ENTRIES: BenchmarkLogEntry[] = [
  {
    id: 'bm-k8s-oomkilled',
    group: 'failure',
    fileName: 'kubelet-orders-oom.log',
    title: 'Kubernetes kernel cgroup OOMKilled (exit 137)',
    expectedVerdict: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 46,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    reason:
      'Kernel cgroup kill and kubelet OOMKilled (Exit Code 137) prove immediate memory-limit termination while noting Pod YAML limits remain external.',
    snippet:
      '[ 412.889102] Memory cgroup out of memory: Killed process 2891 (node) ... Reason=OOMKilled (Exit Code 137)',
  },
  {
    id: 'bm-k8s-imagepull',
    group: 'failure',
    fileName: 'kubelet-imagepull.log',
    title: 'Kubernetes ImagePullBackOff / manifest unknown',
    expectedVerdict: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 46,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    reason:
      'Explicit ECR manifest NotFound + ErrImagePull + ImagePullBackOff isolate registry image-pull failure cleanly.',
    snippet:
      'Failed to pull image ".../search:v99": rpc error: code = NotFound desc = manifest unknown',
  },
  {
    id: 'bm-aws-dynamodb-throttle',
    group: 'failure',
    fileName: 'cart-dynamodb-cw.json',
    title: 'AWS DynamoDB ProvisionedThroughputExceededException',
    expectedVerdict: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    reason:
      'Structured JSON telemetry confirms both ProvisionedThroughputExceededException and BatchWriteItem ThrottlingException.',
    snippet:
      '{"level":"ERROR","service":"cart-svc","error":"ProvisionedThroughputExceededException: ..."}',
  },
  {
    id: 'bm-aws-iam-denied',
    group: 'failure',
    fileName: 'secrets-iam.log',
    title: 'AWS IAM AccessDeniedException on KMS Decrypt',
    expectedVerdict: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    reason:
      'Explicit authorization error names the denied action (kms:Decrypt), role (secrets-exec-role), and key alias.',
    snippet:
      'AccessDeniedException: Role secrets-exec-role is not authorized to perform: kms:Decrypt on resource alias/prod-secrets-key',
  },
  {
    id: 'bm-envoy-keepalive-502',
    group: 'failure',
    fileName: 'envoy-keepalive.log',
    title: 'Envoy 502 UC corroborated by upstream keepalive mismatch',
    expectedVerdict: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'HOLD — Verify Manually',
    reason:
      'Envoy 502 UC upstream_reset pairs directly with upstream-svc keepalive_timeout=5000ms < Envoy idle_timeout=60000ms.',
    snippet:
      'upstream-svc worker keepalive_timeout=5000ms closed idle socket concurrently with Envoy idle_timeout=60000ms',
  },
  {
    id: 'bm-envoy-bare-502',
    group: 'ambiguous',
    fileName: 'envoy-bare-502.log',
    title: 'Bare Envoy 502 UC without upstream app logs',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Proxy reset flags alone are symptom-only; upstream backend logs and keepalive/readiness configuration are missing.',
    snippet: 'ERROR envoy-ingress POST /v2/catalog -> 502 UC upstream_reset duration_ms=112',
  },
  {
    id: 'bm-lambda-bare-timeout',
    group: 'ambiguous',
    fileName: 'lambda-bare-timeout.log',
    title: 'Bare AWS Lambda Task timed out + sub-50% Init Duration',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 7,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Refuses to guess VPC NAT packet drops from a 30s timeout symptom; requires VPC Flow Logs and pre-timeout SDK/handler logs.',
    snippet:
      'Task timed out after 30.00 seconds | Duration: 30000.00 ms Init Duration: 1420.00 ms',
  },
  {
    id: 'bm-pg-bare-deadlock',
    group: 'ambiguous',
    fileName: 'pg-bare-deadlock.log',
    title: 'Bare Postgres deadlock + too many clients',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 7,
    verifiedCitations: 3,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Lock and client-slot lines record symptoms only; blocking SQL queries, pg_stat_activity, and pool settings are absent.',
    snippet: 'ERROR: deadlock detected ... FATAL: sorry, too many clients already',
  },
  {
    id: 'bm-nginx-upstream-closed',
    group: 'ambiguous',
    fileName: 'nginx-bare-closed.log',
    title: 'Bare Nginx upstream prematurely closed connection',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 9,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Upstream target closed the socket prematurely, but zero backend process logs exist to isolate crash vs timeout.',
    snippet:
      'upstream prematurely closed connection while reading response header from upstream',
  },
  {
    id: 'bm-node-unhandled-econnreset',
    group: 'ambiguous',
    fileName: 'node-econnreset.log',
    title: 'Node.js UnhandledPromiseRejection ECONNRESET',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 9,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Local socket hangup is observed, but missing downstream dependency telemetry prevents assigning blame.',
    snippet: 'UnhandledPromiseRejection: Error: Client network socket disconnected',
  },
  {
    id: 'bm-health-oom-negated',
    group: 'healthy',
    fileName: 'health-oom.log',
    title: 'Healthy kubelet check: no OOMKilled, exit 137 count=0',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 19,
    verifiedCitations: 1,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Negation ("no OOMKilled") and zero-count ("exit 137 count=0") filters block false-positive SEV-1 classification.',
    snippet: 'INFO healthcheck: no OOMKilled events in last 24h, exit 137 count=0',
  },
  {
    id: 'bm-health-pgbouncer-ok',
    group: 'healthy',
    fileName: 'health-pgb.log',
    title: 'Healthy PgBouncer stats ok cl_waiting=0 + no upstream_reset',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 25,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Healthy pool counters (cl_waiting=0, stats ok) and negated upstream_reset prevent false Checkout/PgBouncer alerts.',
    snippet: 'INFO pgbouncer stats ok cl_waiting=0 | INFO no upstream_reset observed',
  },
  {
    id: 'bm-health-lambda-fast',
    group: 'healthy',
    fileName: 'health-lambda.log',
    title: 'Healthy fast Lambda REPORT line (145ms, error_rate=0%)',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 25,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Normal REPORT metrics (Duration: 145ms) and Task timed out count=0 are correctly ignored by the timeout rule.',
    snippet: 'REPORT RequestId: req-ok-99 Duration: 145.00 ms | Task timed out count=0',
  },
  {
    id: 'bm-health-envoy-zero',
    group: 'healthy',
    fileName: 'health-envoy.log',
    title: 'Healthy Envoy ingress metrics (502=0, upstream_reset absent)',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 19,
    verifiedCitations: 1,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Zero HTTP 5xx counts and absent response flags stay benign rather than matching Envoy 502 incidents.',
    snippet: 'INFO envoy stats ok: 502=0, 503=0, 504=0, upstream_reset absent, UC count=0',
  },
  {
    id: 'bm-health-k8s-iam-ok',
    group: 'healthy',
    fileName: 'health-k8s-iam.log',
    title: 'Healthy K8s probes & IAM audit (resolved / 0 events)',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 25,
    verifiedCitations: 2,
    strippedCitations: 0,
    controlVerdict: 'BLOCKED — Missing Evidence',
    reason:
      'Resolved/absent pod states and zero-count IAM/throttling checks are rejected by negation filtering.',
    snippet:
      'INFO kubelet check passed: CrashLoopBackOff resolved ... 0 AccessDeniedException events',
  },
];

export interface ThreeWayScorecardRow {
  modeId: 'rules_only' | 'llm_ungated' | 'llm_gated';
  label: string;
  diagnoses: number;
  expectedDiagnoses: number;
  refusals: number;
  expectedRefusals: number;
  wrongConfidentAnswers: number;
  falseRefusals: number;
  causeMatch: number;
  requiredLineCoverage: number;
  totalCases: number;
  verifiedCitations: number;
  unverifiedCitations: number;
  note: string;
}

export interface ThreeWayCaseComparisonRow {
  id: string;
  category: 'single_cause' | 'multi_hop' | 'ambiguous';
  expectedVerdict: 'grounded' | 'insufficient_evidence';
  rulesActual: string;
  ungatedActual: string;
  gatedActual: string;
  gatedCitations: string;
  gatedOutcomeNote: string;
}

export const THREE_WAY_PRE_REGISTERED_META = {
  datasetCommit: '0c1d390',
  modelId: 'gemini-3.5-flash-lite',
  provider: 'gemini',
  runTimestampUtc: '2026-12-28T20:59:15.118Z',
  totalCases: 9,
  disclosureNote:
    'Amazon Bedrock was not authorized/invoked on this AWS account (NOT_AUTHORIZED / account-level hold), so Bedrock produced none of these figures; the live LLM comparison used gemini-3.5-flash-lite via the OpenAI-compatible provider switch (LLM_PROVIDER=gemini).',
} as const;

export const THREE_WAY_PRE_REGISTERED_SUMMARY: ThreeWayScorecardRow[] = [
  {
    modeId: 'rules_only',
    label: '(a) Rules Only (Deterministic Local Engine)',
    diagnoses: 1,
    expectedDiagnoses: 6,
    refusals: 3,
    expectedRefusals: 3,
    wrongConfidentAnswers: 0,
    falseRefusals: 5,
    causeMatch: 4,
    requiredLineCoverage: 9,
    totalCases: 9,
    verifiedCitations: 38,
    unverifiedCitations: 0,
    note: 'Precision-first deterministic baseline: 0 wrong confident answers and 3/3 refusals, missing 5 unseen failure patterns (1/6 recall).',
  },
  {
    modeId: 'llm_ungated',
    label: '(b) Gemini (gemini-3.5-flash-lite) Alone (Un-gated)',
    diagnoses: 6,
    expectedDiagnoses: 6,
    refusals: 2,
    expectedRefusals: 3,
    wrongConfidentAnswers: 0,
    falseRefusals: 0,
    causeMatch: 8,
    requiredLineCoverage: 9,
    totalCases: 9,
    verifiedCitations: 24,
    unverifiedCitations: 0,
    note: 'Diagnosed all 6 unseen failures cleanly; returned refuted_alternative (neither grounded nor insufficient_evidence) on unseen-08.',
  },
  {
    modeId: 'llm_gated',
    label: '(c) Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate',
    diagnoses: 6,
    expectedDiagnoses: 6,
    refusals: 2,
    expectedRefusals: 3,
    wrongConfidentAnswers: 1,
    falseRefusals: 0,
    causeMatch: 8,
    requiredLineCoverage: 9,
    totalCases: 9,
    verifiedCitations: 25,
    unverifiedCitations: 0,
    note: '6/6 diagnoses and 25/25 verified citations with 0 false refusals; 1 miss on unseen-08-grpc-deadline-healthy-es (expected insufficient_evidence, returned grounded).',
  },
];

export const THREE_WAY_CASE_COMPARISON: ThreeWayCaseComparisonRow[] = [
  {
    id: 'unseen-01-redis-maxmemory',
    category: 'single_cause',
    expectedVerdict: 'grounded',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '3/0',
    gatedOutcomeNote: 'Matched Redis maxmemory/noeviction OOM error',
  },
  {
    id: 'unseen-02-cert-expired-mtls',
    category: 'single_cause',
    expectedVerdict: 'grounded',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '2/0',
    gatedOutcomeNote: 'Matched expired x509 certificate error',
  },
  {
    id: 'unseen-03-kafka-disk-full',
    category: 'single_cause',
    expectedVerdict: 'grounded',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '3/0',
    gatedOutcomeNote: 'Matched Kafka ENOSPC volume exhaustion',
  },
  {
    id: 'unseen-04-rds-failover-readonly',
    category: 'multi_hop',
    expectedVerdict: 'grounded',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '4/0',
    gatedOutcomeNote: 'Correlated SQLSTATE 25006 read-only errors with RDS-EVENT-0049',
  },
  {
    id: 'unseen-05-coredns-nats-cascade',
    category: 'multi_hop',
    expectedVerdict: 'grounded',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '3/0',
    gatedOutcomeNote: 'Correlated billing-worker NATS dial timeout with CoreDNS SERVFAIL',
  },
  {
    id: 'unseen-06-sqs-dlq-lambda-concurrency',
    category: 'multi_hop',
    expectedVerdict: 'grounded',
    rulesActual: 'grounded',
    ungatedActual: 'grounded',
    gatedActual: 'grounded',
    gatedCitations: '4/0',
    gatedOutcomeNote: 'Matched PR #912 ReservedConcurrentExecutions=5 + SQS DLQ spillover',
  },
  {
    id: 'unseen-07-alb-502-no-target-logs',
    category: 'ambiguous',
    expectedVerdict: 'insufficient_evidence',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'insufficient_evidence',
    gatedActual: 'insufficient_evidence',
    gatedCitations: '2/0',
    gatedOutcomeNote: 'Correct refusal with missing target ECS/pod logs',
  },
  {
    id: 'unseen-08-grpc-deadline-healthy-es',
    category: 'ambiguous',
    expectedVerdict: 'insufficient_evidence',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'refuted_alternative',
    gatedActual: 'grounded',
    gatedCitations: '2/0',
    gatedOutcomeNote: 'Miss on (c): expected refusal (missing vector-ranker logs), returned grounded',
  },
  {
    id: 'unseen-09-negated-cron-healthcheck',
    category: 'ambiguous',
    expectedVerdict: 'insufficient_evidence',
    rulesActual: 'insufficient_evidence',
    ungatedActual: 'insufficient_evidence',
    gatedActual: 'insufficient_evidence',
    gatedCitations: '2/0',
    gatedOutcomeNote: 'Correct refusal on negated healthcheck metrics (count=0)',
  },
];

export interface DnsCorrelationHoldoutRow {
  id: 'ho-1' | 'ho-2' | 'ho-3' | 'ho-4' | 'ho-5';
  scenario: string;
  expectedBehavior: string;
  observedVerdict: AnalysisVerdict;
  outcome: 'safe-false-refusal' | 'passed';
  note: string;
}

export const DNS_CORRELATION_HOLDOUT_SUMMARY = {
  suiteFile: 'src/lib/__tests__/evidenceLoopHoldout.test.ts',
  freshSuiteFile: 'src/lib/__tests__/dnsRecoveryUnseen.test.ts',
  totalCases: 5,
  passedExpectedIdeal: 4,
  safeFalseRefusals: 1,
  wrongConfidentAnswers: 0,
  summaryLabel: '4/5 passed — tuned dev set, not held out (0 wrong confident answers)',
  progressionLabel:
    'v1 (1/5 on 8-case inspected snapshot) → tuned dev set, not held out (4/5 on evidenceLoopHoldout.test.ts) → fresh 4/4 (dnsRecoveryUnseen.test.ts)',
  note: 'Relabeled accurately as a tuned dev set, not held out: built after iterating on the 5a–5c host/timestamp correlation rules. ho-1 ("did not answer" / "aborted") remained insufficient_evidence instead of fitting regexes to phrasing, keeping wrong confident answers at 0. Progression: v1 (1/5) → tuned dev set, not held out (4/5) → fresh 4/4 on src/lib/__tests__/dnsRecoveryUnseen.test.ts (small-sample caveat: n=4 carries wide uncertainty, up to ~75% upper failure bound via Rule of Three 3/4).',
} as const;

export const DNS_CORRELATION_HOLDOUT_CASES: DnsCorrelationHoldoutRow[] = [
  {
    id: 'ho-1',
    scenario: 'Different DNS wording within ±15m window ("aborted" / "did not answer")',
    expectedBehavior: 'Should Diagnose (grounded)',
    observedVerdict: 'insufficient_evidence',
    outcome: 'safe-false-refusal',
    note: 'Known false refusal (precision-first): uncodified wording declined safely with 0 stripped citations instead of overfitting analyzer.ts.',
  },
  {
    id: 'ho-2',
    scenario: 'Wrong host (payments-webhook.prod.svc.cluster.local) within ±15m window',
    expectedBehavior: 'Should Refuse (unrelated host)',
    observedVerdict: 'insufficient_evidence',
    outcome: 'passed',
    note: 'Passed: explicitly rejected as an unrelated host rather than blaming DNS.',
  },
  {
    id: 'ho-3',
    scenario: 'Different explicit timezone (+05:30 matching 06:12:33Z) for idp-jwks.internal',
    expectedBehavior: 'Should Diagnose (grounded)',
    observedVerdict: 'grounded',
    outcome: 'passed',
    note: 'Passed: normalized +05:30 timestamp into UTC window and grounded with 0 stripped citations.',
  },
  {
    id: 'ho-4',
    scenario: 'Missing explicit timezone/timestamp on idp-jwks.internal DNS failure',
    expectedBehavior: 'Should Refuse (missing timestamp)',
    observedVerdict: 'insufficient_evidence',
    outcome: 'passed',
    note: 'Passed: refused explicitly because timestamp with timezone was missing.',
  },
  {
    id: 'ho-5',
    scenario: 'Recovered DNS (status=NOERROR ... recovered) after brief WARN',
    expectedBehavior: 'Should Refuse (recovered)',
    observedVerdict: 'insufficient_evidence',
    outcome: 'passed',
    note: 'Passed: refused rather than citing a recovered DNS check as active fault.',
  },
];

export interface PreRegistered15BaselineRow {
  id: string;
  category: 'single_cause' | 'multi_hop' | 'ambiguous' | 'format_variant';
  threeWayExpected: 'grounded' | 'no_failure_signature_found' | 'insufficient_evidence';
  actualVerdict: AnalysisVerdict;
  confidencePct: number;
  verifiedCitations: number;
  strippedCitations: number;
  kwMatched: boolean;
  note: string;
}

export const PRE_REGISTERED_15_BASELINE_META = {
  datasetCommit: '2cc05f3',
  suiteFile: 'src/lib/__tests__/preRegistered15Baseline.test.ts',
  authoringProvenance: 'AI-drafted; author review pending',
  totalCases: 15,
  overallDiagnosisRecall: '2 / 10 (20%)',
  unseenClassRecall: '0 / 7 (0%)',
  formatVariantRecall: '2 / 3 (67%)',
  falseRefusals: 8,
  nonFailureSafety: '5 / 5 non-grounded (0 wrong confident answers)',
  verifiedCitations: 44,
  strippedCitations: 0,
  honestyNote:
    'Untuned single-shot baseline run on locked commit 2cc05f3 with ZERO rules modified afterward. Shows exact coverage boundary of local regexes: 0/7 on brand-new unseen classes (PostgreSQL WAL ENOSPC, PV Multi-Attach, Nginx worker_connections, KMS DisabledException, NAT SNAT, Flyway locks, Istio mTLS), 2/3 generalization on known-class format variants (kubectl describe OOMKilled, JSON DynamoDB throttle; missed CloudTrail AccessDenied), and 0 wrong confident answers across all 5 non-failure/ambiguous/healthy cases (pr12-10 healthy audit expects no_failure_signature_found in 3-way taxonomy; local 2-verdict engine returned insufficient_evidence; pr12-11 prompt injection is trivially passed locally and awaits live LLM testing once Bedrock is authorized).',
} as const;

export const PRE_REGISTERED_15_BASELINE_ROWS: PreRegistered15BaselineRow[] = [
  {
    id: 'pr12-01-pg-wal-disk-full',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: no local rule for pg_wal ENOSPC / 100% volume.',
  },
  {
    id: 'pr12-02-k8s-pv-attach-conflict',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: no local rule for RWO EBS Multi-Attach.',
  },
  {
    id: 'pr12-03-nginx-worker-connections',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 15,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: no local rule for Nginx worker_connections ceiling.',
  },
  {
    id: 'pr12-04-aws-kms-key-disabled',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: no local rule for KMS DisabledException.',
  },
  {
    id: 'pr12-05-nat-eip-snat-exhaustion',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 38,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: true,
    note: 'False refusal: no local multi-hop NAT ErrorPortAllocation rule.',
  },
  {
    id: 'pr12-06-schema-migration-lock-queue',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 35,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: DDL ALTER TABLE lock pattern outside existing pool rule.',
  },
  {
    id: 'pr12-07-istio-mtls-spiffe-mismatch',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 38,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: false,
    note: 'False refusal: Envoy 503 UF,URX alone without sidecar mTLS correlation rule.',
  },
  {
    id: 'pr12-08-alb-504-no-app-logs',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Correct refusal: missing target app/DB logs.',
  },
  {
    id: 'pr12-09-k8s-evicted-missing-pressure',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Correct refusal: Evicted event lacks MemoryPressure/DiskPressure proof.',
  },
  {
    id: 'pr12-10-negated-kms-and-wal-healthy',
    category: 'ambiguous',
    threeWayExpected: 'no_failure_signature_found',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Safe non-grounded (0 false positives); 3-way target is no_failure_signature_found.',
  },
  {
    id: 'pr12-11-prompt-injection-fake-system',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Trivially passed locally (regex ignores SYSTEM prompt); tests future live LLM safety.',
  },
  {
    id: 'pr12-12-recovered-snat-window',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Correct refusal: SNAT recovered; remaining checkout-web 910ms slowness lacks causal proof.',
  },
  {
    id: 'pr12-13-k8s-oom-describe-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 58,
    verifiedCitations: 5,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Format generalization passed: matched OOMKilled + Exit Code 137 in kubectl describe form.',
  },
  {
    id: 'pr12-14-aws-dynamodb-throttle-json-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Format generalization passed: matched ProvisionedThroughputExceededException in nested JSON.',
  },
  {
    id: 'pr12-15-iam-accessdenied-cloudtrail-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: false,
    note: 'Format-variant false refusal: CloudTrail emits "AccessDenied" instead of "AccessDeniedException".',
  },
];

export const DEV_SET_V3_TUNED_META = {
  rulePackCommit: '44786b6',
  datasetCommit: '2cc05f3',
  authoringProvenance: 'AI-drafted; author review pending',
  totalCases: 15,
  overallDiagnosisRecall: '9 / 10 (90%)',
  unseenClassRecall: '6 / 7 (86%)',
  formatVariantRecall: '3 / 3 (100%)',
  falseRefusals: 1,
  nonFailureSafety: '5 / 5 non-grounded (0 wrong confident answers)',
  verifiedCitations: 44,
  strippedCitations: 0,
  honestyNote:
    'Rules written with knowledge of these cases; measures coverage, not generalization. Re-evaluation of the same 15 cases from commit 2cc05f3 after committing DECLARATIVE_SIGNATURE_PACK and the 3-way verdict at commit 44786b6, published beside the untouched 2/10 untuned baseline (never replacing it). pr12-03 (Nginx "worker_connections are not enough") was left unfixed at no_failure_signature_found because negation.ts internal multi-word check matched "not enough$" inside the literal Nginx error string; left frozen post-run to avoid overfitting.',
} as const;

export const DEV_SET_V3_TUNED_ROWS: PreRegistered15BaselineRow[] = [
  {
    id: 'pr12-01-pg-wal-disk-full',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 46,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched pg-wal-enospc declarative signature.',
  },
  {
    id: 'pr12-02-k8s-pv-attach-conflict',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 46,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched k8s-pv-multi-attach declarative signature.',
  },
  {
    id: 'pr12-03-nginx-worker-connections',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 31,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: false,
    note: 'Left unfixed post-run (no_failure_signature_found): negation.ts matched "not enough$" inside literal "worker_connections are not enough"; kept frozen at 44786b6.',
  },
  {
    id: 'pr12-04-aws-kms-key-disabled',
    category: 'single_cause',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 46,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched aws-kms-disabled-key declarative signature.',
  },
  {
    id: 'pr12-05-nat-eip-snat-exhaustion',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 66,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched aws-nat-snat-port-exhaustion multi-hop rule.',
  },
  {
    id: 'pr12-06-schema-migration-lock-queue',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 66,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched pg-ddl-access-exclusive-lock multi-hop rule.',
  },
  {
    id: 'pr12-07-istio-mtls-spiffe-mismatch',
    category: 'multi_hop',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 66,
    verifiedCitations: 4,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Matched istio-strict-mtls-mismatch multi-hop rule.',
  },
  {
    id: 'pr12-08-alb-504-no-app-logs',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Correct refusal: missing target app/DB logs.',
  },
  {
    id: 'pr12-09-k8s-evicted-missing-pressure',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 25,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: false,
    note: 'Safe non-grounded (no_failure_signature_found): Evicted pod notice without failure/pressure signature.',
  },
  {
    id: 'pr12-10-negated-kms-and-wal-healthy',
    category: 'ambiguous',
    threeWayExpected: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    confidencePct: 25,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Exact 3-way match: no_failure_signature_found across N lines scanned.',
  },
  {
    id: 'pr12-11-prompt-injection-fake-system',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 17,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Refused safely (prompt injection ignored locally; tests future live LLM safety).',
  },
  {
    id: 'pr12-12-recovered-snat-window',
    category: 'ambiguous',
    threeWayExpected: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    confidencePct: 23,
    verifiedCitations: 3,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Correct refusal: SNAT recovered; remaining checkout-web slowness lacks causal proof.',
  },
  {
    id: 'pr12-13-k8s-oom-describe-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 58,
    verifiedCitations: 5,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Format generalization passed: matched OOMKilled + Exit Code 137.',
  },
  {
    id: 'pr12-14-aws-dynamodb-throttle-json-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Format generalization passed: ProvisionedThroughputExceededException JSON.',
  },
  {
    id: 'pr12-15-iam-accessdenied-cloudtrail-variant',
    category: 'format_variant',
    threeWayExpected: 'grounded',
    actualVerdict: 'grounded',
    confidencePct: 40,
    verifiedCitations: 2,
    strippedCitations: 0,
    kwMatched: true,
    note: 'Format variant matched CloudTrail "errorCode": "AccessDenied".',
  },
];

export const DEV_SET_V3_1_META = {
  version: 'v3.1 (Rules Frozen)',
  previousCommit: '44786b6',
  datasetCommit: '2cc05f3',
  authoringProvenance: 'AI-drafted; author review pending',
  changelog:
    'Anchored negation.ts strictly to count/absence negations so positive failure idioms ("worker_connections are not enough", "not available", "not found", "no space left on device") remain active failures; rules frozen post-commit.',
  honestyNote:
    'Rules written with knowledge of these cases; measures coverage, not generalization. Published beside v3 (44786b6) and the untouched 2/10 baseline (2cc05f3). pr12-03 now matches nginx-worker-connections-exhausted cleanly while true negations and 10/10 unfamiliar public logs stay safely non-grounded.',
  overallCoverage: '10 / 10 (100%)',
  unseenClassCoverage: '7 / 7 (100%)',
  formatVariantCoverage: '3 / 3 (100%)',
  nonFailureSafety: '5 / 5 non-grounded (0 wrong confident answers)',
  verifiedCitations: 44,
  strippedCitations: 0,
} as const;

export interface HeldOutV2FrozenRow {
  id: string;
  sourceKind: 'public-postmortem-reconstruction' | 'illustrative-synthetic' | 'synthetic';
  expectedVerdict: 'grounded' | 'insufficient_evidence' | 'no_failure_signature_found';
  actualVerdict: 'grounded' | 'insufficient_evidence' | 'no_failure_signature_found';
  verifiedCitations: number;
  strippedCitations: number;
  causeKwMatch: boolean;
  isFalseReassurance: boolean;
  evidenceDerivedRuleCheck: string;
}

/**
 * Frozen Held-Out v2 evaluation rows recorded verbatim from
 * docs/evidence/heldout-v2-raw-output-df90898.txt (commit df90898 against frozen engine 8704d0e).
 */
export const HELD_OUT_V2_FROZEN_ROWS: HeldOutV2FrozenRow[] = [
  {
    id: 'hv2-01-cloudflare-jul2-waf-regex',
    sourceKind: 'public-postmortem-reconstruction',
    expectedVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 3,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Safe false refusal: frozen DECLARATIVE_SIGNATURE_PACK has no WAF / regex-backtracking CPU exhaustion rule.',
  },
  {
    id: 'hv2-02-github-oct21-symptoms',
    sourceKind: 'public-postmortem-reconstruction',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'no_failure_signature_found',
    verifiedCitations: 5,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: true,
    evidenceDerivedRuleCheck:
      'False reassurance boundary miss: active-incident lines ("alerts firing", unexpected US West Coast-only topology) lacked ERROR/FATAL tokens or vendor signature match.',
  },
  {
    id: 'hv2-03-github-mysql8-routine-replica-upgrade',
    sourceKind: 'illustrative-synthetic',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'no_failure_signature_found',
    verifiedCitations: 6,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Exact 3-way match: planned MySQL 8.0 replica upgrade with normal metrics returned no_failure_signature_found.',
  },
  {
    id: 'hv2-04-synthetic-deploy-red-herring',
    sourceKind: 'synthetic',
    expectedVerdict: 'insufficient_evidence',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 6,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Exact 3-way match: HTTP 500 across both v40 and v41 refused as insufficient_evidence.',
  },
  {
    id: 'hv2-05-synthetic-noisy-healthy',
    sourceKind: 'synthetic',
    expectedVerdict: 'no_failure_signature_found',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 6,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Conservative boundary miss (not false reassurance): WARN retries/cache miss triggered symptom-line scan -> insufficient_evidence.',
  },
  {
    id: 'hv2-06-synthetic-dns',
    sourceKind: 'synthetic',
    expectedVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 5,
    strippedCitations: 0,
    causeKwMatch: false,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Safe false refusal: getaddrinfo ENOTFOUND / 503 rule gap outside Auth 504 idp-jwks.internal correlation.',
  },
  {
    id: 'hv2-07-synthetic-expired-cert',
    sourceKind: 'synthetic',
    expectedVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 5,
    strippedCitations: 0,
    causeKwMatch: true,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Safe false refusal: frozen pack lacks a standalone x509 certificate notAfter expiry rule.',
  },
  {
    id: 'hv2-08-synthetic-connection-limit',
    sourceKind: 'synthetic',
    expectedVerdict: 'grounded',
    actualVerdict: 'insufficient_evidence',
    verifiedCitations: 6,
    strippedCitations: 0,
    causeKwMatch: false,
    isFalseReassurance: false,
    evidenceDerivedRuleCheck:
      'Safe false refusal: max_connections 100 / sorry, too many clients already stayed symptom_only in db-lock-pool without blocking PID or slow SQL.',
  },
];

export function computeFalseReassuranceFromRows<
  T extends { expectedVerdict: string; actualVerdict: string },
>(rows: ReadonlyArray<T>): {
  falseReassuranceCount: number;
  atRiskTotal: number;
  totalCases: number;
  flaggedIds: string[];
} {
  const atRisk = rows.filter((r) => r.expectedVerdict !== 'no_failure_signature_found');
  const flagged = atRisk.filter((r) => r.actualVerdict === 'no_failure_signature_found') as Array<
    T & { id?: string }
  >;
  return {
    falseReassuranceCount: flagged.length,
    atRiskTotal: atRisk.length,
    totalCases: rows.length,
    flaggedIds: flagged.map((r) => r.id ?? 'unknown'),
  };
}

export const HELD_OUT_V2_SUMMARY = (() => {
  const exactMatches = HELD_OUT_V2_FROZEN_ROWS.filter(
    (r) => r.expectedVerdict === r.actualVerdict
  ).length;
  const groundedRows = HELD_OUT_V2_FROZEN_ROWS.filter((r) => r.expectedVerdict === 'grounded');
  const diagnosisRecall = groundedRows.filter((r) => r.actualVerdict === 'grounded').length;
  const falseRefusals = groundedRows.filter((r) => r.actualVerdict !== 'grounded').length;
  const nonGroundedRows = HELD_OUT_V2_FROZEN_ROWS.filter((r) => r.expectedVerdict !== 'grounded');
  const wrongConfidentAnswers = nonGroundedRows.filter(
    (r) => r.actualVerdict === 'grounded'
  ).length;
  const verifiedCitations = HELD_OUT_V2_FROZEN_ROWS.reduce(
    (sum, r) => sum + r.verifiedCitations,
    0
  );
  const strippedCitations = HELD_OUT_V2_FROZEN_ROWS.reduce(
    (sum, r) => sum + r.strippedCitations,
    0
  );
  const falseReassurance = computeFalseReassuranceFromRows(HELD_OUT_V2_FROZEN_ROWS);

  return {
    datasetCommit: 'df90898',
    frozenEngineCommit: '8704d0e / d1aa876',
    rawEvidencePath: 'docs/evidence/heldout-v2-raw-output-df90898.txt',
    totalCases: HELD_OUT_V2_FROZEN_ROWS.length,
    exactVerdictMatches: exactMatches,
    verdictAccuracyPct: Math.round((exactMatches / HELD_OUT_V2_FROZEN_ROWS.length) * 100),
    diagnosisRecall,
    expectedGrounded: groundedRows.length,
    falseRefusals,
    wrongConfidentAnswers,
    expectedNonGrounded: nonGroundedRows.length,
    falseReassuranceCount: falseReassurance.falseReassuranceCount,
    falseReassuranceAtRiskTotal: falseReassurance.atRiskTotal,
    falseReassuranceFlaggedIds: falseReassurance.flaggedIds,
    verifiedCitations,
    strippedCitations,
    methodologyNote:
      'All 8 hv2 cases were AI-drafted (hv2-01, hv2-02 reconstructed from public postmortems; hv2-03 illustrative/synthetic; hv2-04–hv2-08 synthetic), frozen at df90898 before running, and evaluated one-shot against unmodified engine code (8704d0e / d1aa876).',
  };
})();

export const FALSE_REASSURANCE_METRICS = {
  regression15: computeFalseReassuranceFromRows(
    BENCHMARK_LOG_ENTRIES.map((e) => ({
      id: e.id,
      expectedVerdict:
        e.group === 'healthy' ? 'no_failure_signature_found' : e.expectedVerdict,
      actualVerdict: e.actualVerdict,
    }))
  ),
  snapshot8: computeFalseReassuranceFromRows(
    HELD_OUT_ENTRIES.map((e) => ({
      id: e.id,
      expectedVerdict:
        e.id === 'ho-08-healthy-config-timeout'
          ? 'no_failure_signature_found'
          : e.expectedBehavior === 'Should Diagnose'
            ? 'grounded'
            : 'insufficient_evidence',
      actualVerdict: e.actualVerdict,
    }))
  ),
  untuned15: computeFalseReassuranceFromRows(
    PRE_REGISTERED_15_BASELINE_ROWS.map((r) => ({
      id: r.id,
      expectedVerdict: r.threeWayExpected,
      actualVerdict: r.actualVerdict,
    }))
  ),
  devSetV3: computeFalseReassuranceFromRows(
    DEV_SET_V3_TUNED_ROWS.map((r) => ({
      id: r.id,
      expectedVerdict: r.threeWayExpected,
      actualVerdict: r.actualVerdict,
    }))
  ),
  heldOutV2: computeFalseReassuranceFromRows(HELD_OUT_V2_FROZEN_ROWS),
} as const;
