import { KnowledgeDocument, Workspace } from '@/types/opstrace';

export const DEMO_WORKSPACE_ID = 'ws_checkout_prod';
export const AUTH_WORKSPACE_ID = 'ws_auth_edge_prod';

export type DemoScenarioId = 'checkout-502' | 'auth-timeout-ambiguous';

export interface DemoScenarioDefinition {
  id: DemoScenarioId;
  label: string;
  shortTag: string;
  description: string;
  workspace: Workspace;
  documents: KnowledgeDocument[];
  defaultQuery: string;
  followupPrompts: string[];
}

export const DEMO_DEFAULT_QUERY =
  'Analyze the 502 Bad Gateway spike and p99 latency surge in checkout-api over the last 15 minutes. Identify root cause, verification signals, and immediate mitigation.';

export const DEMO_FOLLOWUP_PROMPTS: string[] = [
  'What exact evidence confirms pgbouncer saturation vs downstream payment-gateway failure?',
  'Generate exact rollback & connection pool mitigation commands for the on-call engineer.',
  'Which lines in the telemetry snapshot correlate with the v2.18.4 deploy?',
];

export const AUTH_DEFAULT_QUERY =
  'Investigate the token-service 504 Gateway Timeout surge in auth-edge-prod. Verify whether auth-db-pool or Redis is the root cause and determine safe next actions.';

export const AUTH_FOLLOWUP_PROMPTS: string[] = [
  'Which hypotheses were refuted by telemetry and why?',
  'What exact logs or telemetry are missing to isolate DNS/VPC vs IdP failure?',
];

export const DEMO_WORKSPACE: Workspace = {
  id: DEMO_WORKSPACE_ID,
  name: 'checkout-core-prod',
  slug: 'checkout-core-prod',
  description:
    'Tier-1 US-EAST-1 checkout & payment orchestration cluster (ECS Fargate + Envoy + Aurora PostgreSQL)',
  environment: 'production',
  createdAt: '2026-12-18T05:30:00.000Z',
  updatedAt: '2026-12-18T06:00:00.000Z',
};

export const AUTH_TIMEOUT_WORKSPACE: Workspace = {
  id: AUTH_WORKSPACE_ID,
  name: 'auth-edge-prod',
  slug: 'auth-edge-prod',
  description:
    'Edge JWT token exchange & OIDC federation service (Envoy + token-service + external IdP JWKS)',
  environment: 'production',
  createdAt: '2026-12-18T06:05:00.000Z',
  updatedAt: '2026-12-18T06:18:00.000Z',
};

const DEMO_INGRESS_LOG = `2026-12-18T05:45:01.112Z INFO  envoy-ingress     route=checkout-v2 status=200 duration_ms=38 upstream=10.42.8.14:8080 trace_id=tr_9910a
2026-12-18T05:46:12.408Z INFO  argocd-rollout    deployment=checkout-api revision=v2.18.4 canary_weight=25% msg="Canary promotion started"
2026-12-18T05:48:04.881Z WARN  checkout-api      pod=checkout-api-7f9c4b-x2k9p db_pool_wait_ms=1420 active_conns=19/20 waiting_requests=14
2026-12-18T05:49:18.204Z WARN  pgbouncer         pool=checkout_primary mode=transaction cl_active=180 cl_waiting=64 sv_active=20 maxwait_sec=6.42
2026-12-18T05:50:02.019Z INFO  argocd-rollout    deployment=checkout-api revision=v2.18.4 canary_weight=100% msg="Full rollout completed"
2026-12-18T05:50:44.510Z ERROR checkout-api      pod=checkout-api-7f9c4b-m8n2q err="PGPoolExhaustedError: timeout acquiring connection after 5000ms" query="SELECT * FROM order_audit_events WHERE merchant_id = $1 ORDER BY created_at DESC"
2026-12-18T05:51:03.774Z ERROR envoy-ingress     route=checkout-v2 status=502 duration_ms=15002 response_flags=UC upstream_reset_before_response_started upstream=10.42.8.29:8080 trace_id=tr_9942c
2026-12-18T05:51:09.118Z ERROR envoy-ingress     route=checkout-v2 status=502 duration_ms=15004 response_flags=UC upstream_reset_before_response_started upstream=10.42.8.14:8080 trace_id=tr_9943f
2026-12-18T05:51:22.905Z ERROR checkout-api      pod=checkout-api-7f9c4b-k1p4w err="HealthCheckTimeout: /readyz exceeded 3000ms waiting on postgres pool"
2026-12-18T05:51:41.332Z WARN  kube-controller   pod=checkout-api-7f9c4b-k1p4w reason=Unhealthy msg="Readiness probe failed: HTTP probe failed with statuscode: 503"
2026-12-18T05:52:00.415Z ERROR envoy-ingress     route=checkout-v2 status=502 duration_ms=15001 response_flags=UF,URX upstream_connection_failure error_rate_1m=24.8% p99_latency_ms=14820
2026-12-18T05:52:15.660Z INFO  payment-gateway   health=OK p95_latency_ms=64 error_rate=0.02% msg="Stripe/Adyen upstream healthy; zero timeout spikes"
2026-12-18T05:52:48.992Z ERROR pgbouncer         pool=checkout_primary cl_waiting=148 sv_active=20 sv_idle=0 maxwait_sec=14.91 msg="query_wait_timeout exceeded; dropping client connections"
2026-12-18T05:53:12.104Z CRITICAL pagerduty-alert service=checkout-api sev=SEV-1 trigger="5xx_rate > 10% for 3m AND p99_latency > 5000ms" current_502_rate=28.4%`;

const DEMO_RUNBOOK_MD = `# Runbook: Checkout API 502 Bad Gateway & p99 Latency Surge

## 1. Service Ownership & Architecture
- **Service**: \`checkout-api\` (ECS / Kubernetes, Envoy Ingress, PgBouncer transaction pooling, Aurora PostgreSQL)
- **SLA**: p99 < 250ms, 5xx rate < 0.1%

## 2. Triage Decision Matrix
1. **Check Envoy \`response_flags\`**:
   - \`UC\` / \`URX\` with \`duration_ms >= 15000\` indicates upstream pod reset or readiness probe termination under request queue saturation.
   - \`UH\` indicates no healthy upstream endpoints (check Kubernetes readiness probes).
2. **Isolate Downstream vs. Database Bottleneck**:
   - Verify \`payment-gateway\` health metrics first. If \`payment-gateway\` p95 < 150ms and error_rate < 0.5%, rule out external PSP outage.
   - Inspect \`pgbouncer\` \`cl_waiting\` and \`sv_idle\`. If \`cl_waiting > 25\` and \`sv_idle == 0\`, the database connection pool is saturated.
3. **Correlate Recent Deployments**:
   - Check \`argocd-rollout\` events within the last 30 minutes.
   - Known failure pattern: unindexed queries on \`order_audit_events\` hold PgBouncer transactions open > 4s, causing pool exhaustion and cascading \`/readyz\` health check failures (502s at Envoy).

## 3. Verification Checks Before Mitigation
- Confirm \`pgbouncer\` \`maxwait_sec > 5\` and \`PGPoolExhaustedError\` in \`checkout-api\` logs.
- Confirm \`argocd-rollout\` revision shifted to 100% immediately prior to error onset.

## 4. Actionable Mitigation Plan
1. **Immediate (0-2 min)**: Roll back \`checkout-api\` to previous stable revision (\`v2.18.3\`) via ArgoCD:
   \`kubectl argo rollouts undo checkout-api -n prod-checkout\`
2. **Stabilize Pool (2-5 min)**: Temporarily raise PgBouncer \`default_pool_size\` from 20 to 40 and enforce \`statement_timeout = '1500ms'\` on \`checkout_primary\`.
3. **Post-Mitigation Verification**: Confirm \`envoy-ingress\` 502 rate drops below 0.2%, \`cl_waiting\` returns to \`0\`, and \`p99_latency_ms\` normalizes below 220ms.
4. **Follow-up**: Add composite index \`CONCURRENTLY\` on \`order_audit_events(merchant_id, created_at DESC)\` before re-promoting \`v2.18.4\`.`;

const DEMO_TELEMETRY_JSON = JSON.stringify(
  {
    window: '2026-12-18T05:45:00Z/2026-12-18T05:53:15Z',
    service: 'checkout-api',
    active_revision: 'v2.18.4',
    previous_stable_revision: 'v2.18.3',
    metrics: {
      envoy_502_rate_pct: 28.4,
      envoy_p99_latency_ms: 14820,
      baseline_p99_latency_ms: 42,
      checkout_pod_restarts: 3,
      readiness_probe_failures: 19,
      pgbouncer_cl_waiting: 148,
      pgbouncer_sv_active: 20,
      pgbouncer_sv_idle: 0,
      aurora_cpu_utilization_pct: 94.6,
      payment_gateway_p95_ms: 64,
      payment_gateway_error_rate_pct: 0.02,
    },
    top_slow_sql: {
      query: 'SELECT * FROM order_audit_events WHERE merchant_id = $1 ORDER BY created_at DESC',
      mean_exec_ms: 4380,
      seq_scan_rows: 18400000,
      introduced_in: 'v2.18.4 (PR #4821)',
    },
  },
  null,
  2
);

const DEMO_CHANGELOG_TXT = `Release Manifest: checkout-api v2.18.4
Deployed By: ci-bot (ArgoCD Auto-Sync)
Timestamp: 2026-12-18T05:46:12Z (25% canary) -> 05:50:02Z (100% rollout)
Included Changes:
- PR #4821 (feat/merchant-audit-timeline): Added synchronous audit lookup on POST /v2/checkout using order_audit_events(merchant_id, created_at DESC).
- Note: Database migration 20261218_add_audit_idx.sql was skipped in prod pipeline due to lock_timeout guard.
- PR #4819: Reduced /readyz HTTP timeout from 5000ms to 3000ms.`;

export const DEMO_DOCUMENTS: KnowledgeDocument[] = [
  {
    id: 'doc_demo_logs',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Checkout Ingress & App Error Logs',
    fileName: 'checkout-ingress-502.log',
    fileType: 'log',
    category: 'log',
    storageKey: 'demo/checkout-ingress-502.log',
    sizeBytes: new Blob([DEMO_INGRESS_LOG]).size,
    lineCount: DEMO_INGRESS_LOG.split('\n').length,
    content: DEMO_INGRESS_LOG,
    summary:
      '14 chronological log entries spanning 05:45–05:53 UTC showing v2.18.4 rollout, PgBouncer saturation, and Envoy 502 UC resets.',
    createdAt: '2026-12-18T05:53:20.000Z',
  },
  {
    id: 'doc_demo_runbook',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Runbook: Checkout 502 & Latency Surge',
    fileName: 'runbook-checkout-502-latency.md',
    fileType: 'md',
    category: 'runbook',
    storageKey: 'demo/runbook-checkout-502-latency.md',
    sizeBytes: new Blob([DEMO_RUNBOOK_MD]).size,
    lineCount: DEMO_RUNBOOK_MD.split('\n').length,
    content: DEMO_RUNBOOK_MD,
    summary:
      'Standard operating procedure for Envoy 502 triage, PgBouncer pool saturation verification, and ArgoCD rollback.',
    createdAt: '2026-12-18T05:32:00.000Z',
  },
  {
    id: 'doc_demo_telemetry',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Cluster Telemetry Snapshot (15m)',
    fileName: 'telemetry-snapshot.json',
    fileType: 'json',
    category: 'telemetry',
    storageKey: 'demo/telemetry-snapshot.json',
    sizeBytes: new Blob([DEMO_TELEMETRY_JSON]).size,
    lineCount: DEMO_TELEMETRY_JSON.split('\n').length,
    content: DEMO_TELEMETRY_JSON,
    summary:
      'Structured telemetry snapshot capturing 28.4% 502 rate, 14,820ms p99 latency, 148 waiting PgBouncer clients, and slow SQL profile.',
    createdAt: '2026-12-18T05:53:18.000Z',
  },
  {
    id: 'doc_demo_changelog',
    workspaceId: DEMO_WORKSPACE_ID,
    title: 'Release Manifest v2.18.4',
    fileName: 'recent-deploy-changelog.txt',
    fileType: 'txt',
    category: 'postmortem',
    storageKey: 'demo/recent-deploy-changelog.txt',
    sizeBytes: new Blob([DEMO_CHANGELOG_TXT]).size,
    lineCount: DEMO_CHANGELOG_TXT.split('\n').length,
    content: DEMO_CHANGELOG_TXT,
    summary:
      'Deployment notes for v2.18.4 noting PR #4821 synchronous audit query and skipped index migration.',
    createdAt: '2026-12-18T05:50:05.000Z',
  },
];

// --- Scenario 2: Auth Timeout (Refuted DB Hypothesis & Insufficient Evidence) ---

const AUTH_GATEWAY_LOG = `2026-12-18T06:11:40.104Z INFO  envoy-auth-edge   route=/oauth/token status=200 duration_ms=29 upstream=10.44.2.19:8443
2026-12-18T06:12:05.412Z WARN  auth-db-pool      pool=auth_sessions active_conns=12/50 wait_ms=4 sv_idle=38 msg="Pool operating normally; zero queued waiters"
2026-12-18T06:12:14.889Z INFO  redis-session-cache health=OK p99_latency_ms=1.8 error_rate=0.00%
2026-12-18T06:12:28.004Z ERROR token-service     pod=token-svc-6c4d8-q9w2z err="JWKSFetchTimeout: TLS handshake timeout connecting to idp-jwks.internal:443 after 8000ms"
2026-12-18T06:12:36.219Z ERROR envoy-auth-edge   route=/oauth/token status=504 duration_ms=8002 response_flags=UT upstream=10.44.2.19:8443 trace_id=tr_auth_771
2026-12-18T06:13:02.615Z ERROR token-service     pod=token-svc-6c4d8-m2v7k err="JWKSFetchTimeout: TLS handshake timeout connecting to idp-jwks.internal:443 after 8000ms"
2026-12-18T06:13:19.003Z CRITICAL pagerduty-alert  service=token-service sev=SEV-2 trigger="504_rate > 15% for 2m" current_504_rate=19.2%`;

const AUTH_TELEMETRY_JSON = JSON.stringify(
  {
    window: '2026-12-18T06:10:00Z/2026-12-18T06:15:00Z',
    service: 'token-service',
    active_revision: 'v1.9.0 (unchanged 9 days)',
    metrics: {
      token_504_rate_pct: 19.2,
      db_pool_utilization_pct: 24.0,
      db_pool_wait_ms: 4,
      redis_p99_ms: 1.8,
      redis_error_rate_pct: 0.0,
      jwks_tls_handshake_timeouts: 312,
    },
    missing_telemetry: ['vpc-flow-logs', 'coredns-metrics', 'idp-jwks-server-logs'],
  },
  null,
  2
);

const AUTH_RUNBOOK_MD = `# Runbook: Token Service 504 Gateway Timeout

## 1. Initial Hypothesis Verification (Rule-Out Checks)
- **Database Pool Exhaustion**: Confirmed ONLY if \`db_pool_utilization_pct >= 85%\` and \`db_pool_wait_ms > 500\`. If \`db_pool_utilization_pct < 50%\`, **refute** DB saturation immediately.
- **Redis Session Cache**: Confirmed ONLY if \`redis_p99_ms > 25\` or \`redis_error_rate_pct > 1%\`. Below \`10ms\`, **refute** Redis bottleneck.

## 2. Evidence-Gated Escalation for \`JWKSFetchTimeout\`
- \`JWKSFetchTimeout\` during TLS handshake to \`idp-jwks.internal:443\` can be caused by either:
  1. VPC security group / NACL / CoreDNS regression dropping packets, OR
  2. Upstream \`idp-jwks\` TLS worker saturation.
- **Policy**: Do NOT declare root cause or restart \`auth-db-pool\` without \`vpc-flow-logs\`, \`coredns-metrics\`, and \`idp-jwks-server-logs\`. Mark triage as \`insufficient_evidence\` and collect diagnostic traces first.`;

export const AUTH_TIMEOUT_DOCUMENTS: KnowledgeDocument[] = [
  {
    id: 'doc_auth_logs',
    workspaceId: AUTH_WORKSPACE_ID,
    title: 'Auth Edge & Token Service Logs',
    fileName: 'auth-gateway-timeout.log',
    fileType: 'log',
    category: 'log',
    storageKey: 'demo/auth-gateway-timeout.log',
    sizeBytes: new Blob([AUTH_GATEWAY_LOG]).size,
    lineCount: AUTH_GATEWAY_LOG.split('\n').length,
    content: AUTH_GATEWAY_LOG,
    summary:
      '7 log entries showing 504 JWKSFetchTimeout spikes alongside healthy auth-db-pool (12/50) and Redis (1.8ms p99).',
    createdAt: '2026-12-18T06:13:20.000Z',
  },
  {
    id: 'doc_auth_telemetry',
    workspaceId: AUTH_WORKSPACE_ID,
    title: 'Auth Edge Telemetry Snapshot',
    fileName: 'auth-telemetry.json',
    fileType: 'json',
    category: 'telemetry',
    storageKey: 'demo/auth-telemetry.json',
    sizeBytes: new Blob([AUTH_TELEMETRY_JSON]).size,
    lineCount: AUTH_TELEMETRY_JSON.split('\n').length,
    content: AUTH_TELEMETRY_JSON,
    summary:
      'Metrics showing 19.2% 504 rate, 24% DB pool utilization, 1.8ms Redis p99, and missing VPC/CoreDNS/IdP logs.',
    createdAt: '2026-12-18T06:13:22.000Z',
  },
  {
    id: 'doc_auth_runbook',
    workspaceId: AUTH_WORKSPACE_ID,
    title: 'Runbook: Token Service 504 Triage',
    fileName: 'runbook-auth-504.md',
    fileType: 'md',
    category: 'runbook',
    storageKey: 'demo/runbook-auth-504.md',
    sizeBytes: new Blob([AUTH_RUNBOOK_MD]).size,
    lineCount: AUTH_RUNBOOK_MD.split('\n').length,
    content: AUTH_RUNBOOK_MD,
    summary:
      'Rule-out thresholds for DB/Redis hypotheses and evidence-gating policy requiring VPC/CoreDNS/IdP logs.',
    createdAt: '2026-12-18T06:06:00.000Z',
  },
];

export const DEMO_SCENARIOS: Record<DemoScenarioId, DemoScenarioDefinition> = {
  'checkout-502': {
    id: 'checkout-502',
    label: 'Checkout 502 & PgBouncer',
    shortTag: 'SEV-1 · Grounded',
    description: 'v2.18.4 unindexed query saturates PgBouncer; Envoy returns 502 UC resets.',
    workspace: DEMO_WORKSPACE,
    documents: DEMO_DOCUMENTS,
    defaultQuery: DEMO_DEFAULT_QUERY,
    followupPrompts: DEMO_FOLLOWUP_PROMPTS,
  },
  'auth-timeout-ambiguous': {
    id: 'auth-timeout-ambiguous',
    label: 'Auth 504 (Refuted Hypothesis)',
    shortTag: 'SEV-2 · Insufficient Evidence',
    description:
      'Refutes intuitive DB/Redis saturation hypothesis and halts at insufficient_evidence.',
    workspace: AUTH_TIMEOUT_WORKSPACE,
    documents: AUTH_TIMEOUT_DOCUMENTS,
    defaultQuery: AUTH_DEFAULT_QUERY,
    followupPrompts: AUTH_FOLLOWUP_PROMPTS,
  },
};
