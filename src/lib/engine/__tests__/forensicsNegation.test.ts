import { describe, expect, it } from 'vitest';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { hasPositiveFailureEvidence } from '@/lib/engine/negation';

function makeDoc(id: string, fileName: string, content: string) {
  return {
    id,
    title: fileName,
    fileName,
    fileType: (fileName.endsWith('.json') ? 'json' : 'log') as 'json' | 'log',
    category: (fileName.endsWith('.json') ? 'telemetry' : 'log') as 'telemetry' | 'log',
    content,
  };
}

describe('hasPositiveFailureEvidence (general negation & zero-count filter)', () => {
  it('filters out negated keywords, zero counts, healthy markers, and INFO zero-count JSON', () => {
    expect(
      hasPositiveFailureEvidence(
        'INFO healthcheck: no OOMKilled events in last 24h, exit 137 count=0',
        /\boomkilled\b/i
      )
    ).toBe(false);
    expect(
      hasPositiveFailureEvidence(
        'INFO healthcheck: no OOMKilled events in last 24h, exit 137 count=0',
        /\b137\b/i
      )
    ).toBe(false);
    expect(
      hasPositiveFailureEvidence('INFO pgbouncer stats ok cl_waiting=0', /\bcl_waiting\b/i)
    ).toBe(false);
    expect(
      hasPositiveFailureEvidence('INFO no upstream_reset observed', /\bupstream_reset\b/i)
    ).toBe(false);
    expect(
      hasPositiveFailureEvidence(
        '{"level":"INFO","event":"OOMKilled","count":0}',
        /\boomkilled\b/i
      )
    ).toBe(false);
  });

  it('retains positive failure evidence even when adjacent fields have 0 (e.g. sv_idle=0)', () => {
    expect(
      hasPositiveFailureEvidence(
        '2026-05-12T05:51:04Z ERROR kubelet pod/catalog terminated: OOMKilled (exit 137)',
        /\boomkilled\b/i
      )
    ).toBe(true);
    expect(
      hasPositiveFailureEvidence(
        '2026-05-12T05:51:04Z ERROR PGPoolExhaustedError: sv_active=20 sv_idle=0 cl_waiting=84',
        /\bPGPoolExhaustedError\b/i
      )
    ).toBe(true);
  });
});

describe('Negated & Healthy Logs Never Trigger Grounded SEV-1 Incidents', () => {
  it('returns insufficient_evidence for negated OOMKilled / zero exit 137 healthcheck', async () => {
    const content = 'INFO healthcheck: no OOMKilled events in last 24h, exit 137 count=0';
    const result = await analyzeIncident({
      workspaceId: 'ws_neg_oom',
      workspaceName: 'eks-health-prod',
      query: 'Check pod memory health over last 24h',
      documents: [makeDoc('doc_neg_oom', 'healthcheck.log', content)],
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('no_failure_signature_found');
    expect(result.severity).not.toBe('sev1');
    expect(result.sessionTitle).toContain('No Failure Signature Found');
    expect(result.sessionTitle).toContain('lines scanned');
    expect(result.summary.toLowerCase()).not.toContain('healthy');
    expect(result.sessionTitle).not.toContain('OOMKilled');
    expect(result.answer).not.toContain('kubectl');
    expect(result.answer).not.toContain('resources.limits.memory');
  });

  it('returns insufficient_evidence for healthy pgbouncer cl_waiting=0 and negated upstream_reset', async () => {
    const content = 'INFO pgbouncer stats ok cl_waiting=0\nINFO no upstream_reset observed';
    const result = await analyzeIncident({
      workspaceId: 'ws_neg_pgb',
      workspaceName: 'checkout-health-prod',
      query: 'Verify pgbouncer and upstream health status',
      documents: [makeDoc('doc_neg_pgb', 'pgbouncer-health.log', content)],
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('no_failure_signature_found');
    expect(result.severity).not.toBe('sev1');
    expect(result.sessionTitle).toContain('No Failure Signature Found');
    expect(result.sessionTitle).toContain('lines scanned');
    expect(result.summary.toLowerCase()).not.toContain('healthy');
    expect(result.sessionTitle).not.toContain('PgBouncer');
    expect(result.sessionTitle).not.toContain('Deadlock');
    expect(result.answer).not.toContain('kubectl');
    expect(result.answer).not.toContain('SET default_pool_size');
  });

  it.each([
    {
      name: 'k8s-crashloop negated & zero-count',
      fileName: 'kubelet-health.log',
      content: 'INFO kubelet check ok: CrashLoopBackOff resolved, readiness probe failed count=0',
      forbiddenTitle: 'CrashLoopBackOff',
    },
    {
      name: 'k8s-imagepull negated',
      fileName: 'scheduler-health.log',
      content: 'INFO scheduler: no ImagePullBackOff or ErrImagePull, manifest unknown absent',
      forbiddenTitle: 'ImagePullBackOff',
    },
    {
      name: 'aws-lambda-timeout negated count=0',
      fileName: 'lambda-health.log',
      content: 'INFO lambda monitor: 0 Task timed out events in last 1h, Init Duration: 45.00 ms',
      forbiddenTitle: 'Lambda Timeout',
    },
    {
      name: 'aws-lambda-timeout healthy normal REPORT',
      fileName: 'lambda-report-ok.log',
      content:
        'REPORT RequestId: req-ok-1 Duration: 120.00 ms Billed Duration: 120 ms Memory Size: 256 MB Max Memory Used: 64 MB Init Duration: 40.00 ms',
      forbiddenTitle: 'Lambda Timeout',
    },
    {
      name: 'aws-throttling negated & zero-count',
      fileName: 'dynamo-health.log',
      content:
        'INFO dynamodb health: ThrottlingException count=0, no ProvisionedThroughputExceededException',
      forbiddenTitle: 'Throttling',
    },
    {
      name: 'aws-iam-denied negated',
      fileName: 'iam-audit.log',
      content: 'INFO iam check passed: 0 AccessDeniedException events, without unauthorized errors',
      forbiddenTitle: 'AccessDeniedException',
    },
    {
      name: 'db-lock-pool negated',
      fileName: 'pg-health.log',
      content: 'INFO postgres check passed: no deadlock detected, too many connections=0',
      forbiddenTitle: 'Deadlock',
    },
    {
      name: 'envoy-upstream zero 5xx & absent flags',
      fileName: 'envoy-health.log',
      content: 'INFO envoy stats ok: 502=0, 503=0, 504=0, upstream_reset absent, UC count=0',
      forbiddenTitle: 'Envoy Upstream',
    },
    {
      name: 'node & jwks negated',
      fileName: 'node-jwks-health.log',
      content:
        'INFO node-relay check: UnhandledPromiseRejection cleared, ECONNRESET count=0\nINFO auth-edge: no JWKSFetchTimeout observed',
      forbiddenTitle: 'JWKS',
    },
  ])('does not trigger grounded SEV-1 for $name', async ({ fileName, content, forbiddenTitle }) => {
    const result = await analyzeIncident({
      workspaceId: `ws_${fileName}`,
      workspaceName: 'prod-health',
      query: `Check health metrics in ${fileName}`,
      documents: [makeDoc(`doc_${fileName}`, fileName, content)],
      history: [],
      preferLocalEngine: true,
    });

    expect(result.verdict).toBe('no_failure_signature_found');
    expect(result.severity).not.toBe('sev1');
    expect(result.sessionTitle).toContain('No Failure Signature Found');
    expect(result.sessionTitle).toContain('lines scanned');
    expect(result.summary.toLowerCase()).not.toContain('healthy');
    expect(result.sessionTitle).not.toContain(forbiddenTitle);
    expect(result.answer).not.toContain('kubectl');
  });

  it('still diagnoses genuine positive failure logs (OOMKilled, cl_waiting=84, Envoy keepalive reset)', async () => {
    const oom = await analyzeIncident({
      workspaceId: 'ws_pos_oom',
      workspaceName: 'orders-eks',
      query: 'Why did orders pod crash?',
      documents: [
        makeDoc(
          'doc_pos_oom',
          'orders-kubelet.log',
          '2026-12-25T02:10:00Z ERROR kubelet pod/orders-7b8c container=api terminated: OOMKilled (exit 137)'
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(oom.verdict).toBe('grounded');
    expect(oom.severity).toBe('sev1');
    expect(oom.sessionTitle).toContain('OOMKilled');

    const poolAndProxy = await analyzeIncident({
      workspaceId: 'ws_pos_pool',
      workspaceName: 'checkout-prod',
      query: 'Diagnose 502s in checkout',
      documents: [
        makeDoc(
          'doc_pos_pool',
          'checkout-pool.log',
          [
            '2026-12-25T05:51:04Z ERROR checkout-api PGPoolExhaustedError: sv_active=20 sv_idle=0 cl_waiting=84 pg_stat_activity wait_event_type=Lock statement: SELECT * FROM order_audit_events duration_ms=4200ms',
            '2026-12-25T05:51:05Z ERROR envoy-ingress upstream_reset status=502 response_flags=UC',
          ].join('\n')
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(poolAndProxy.verdict).toBe('grounded');
    expect(poolAndProxy.severity).toBe('sev1');
    expect(poolAndProxy.sessionTitle).toContain('PgBouncer');

    const envoy = await analyzeIncident({
      workspaceId: 'ws_pos_envoy',
      workspaceName: 'edge-envoy',
      query: 'Why did envoy return 502 UC?',
      documents: [
        makeDoc(
          'doc_pos_envoy',
          'envoy-edge.log',
          [
            '2026-12-25T06:10:01Z ERROR envoy-ingress POST /api -> 502 UC upstream_reset',
            '2026-12-25T06:10:01Z WARN upstream-svc worker keepalive_timeout=5000ms closed idle socket concurrently with Envoy idle_timeout=60000ms',
          ].join('\n')
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(envoy.verdict).toBe('grounded');
    expect(envoy.severity).toBe('sev1');
    expect(envoy.sessionTitle).toContain('Envoy');
  });

  it('retains positive failure evidence for real "not enough", "not available", "not found", and "no space left" messages while keeping true negations suppressed', async () => {
    // Unit-level hasPositiveFailureEvidence checks
    expect(
      hasPositiveFailureEvidence(
        'ALERT nginx 1842#1842: *91824 1024 worker_connections are not enough while accepting new connection',
        /\bworker_connections are not enough\b/i
      )
    ).toBe(true);
    expect(
      hasPositiveFailureEvidence(
        'ERROR upstream not available while proxying 503',
        /\b(?:upstream not available|503)\b/i
      )
    ).toBe(true);
    expect(
      hasPositiveFailureEvidence(
        'ERROR artifact manifest not found: 500 failed',
        /\b(?:not found|failed)\b/i
      )
    ).toBe(true);
    expect(
      hasPositiveFailureEvidence(
        'PANIC could not write to file "pg_wal/00000001": No space left on device (ENOSPC)',
        /\b(?:no space left on device|ENOSPC)\b/i
      )
    ).toBe(true);

    // True negations must remain suppressed
    expect(
      hasPositiveFailureEvidence(
        'INFO worker_connections saturation not observed, error count=0',
        /\b(?:worker_connections|error)\b/i
      )
    ).toBe(false);
    expect(
      hasPositiveFailureEvidence(
        'INFO healthcheck: OOMKilled not detected, 0 errors reported',
        /\b(?:OOMKilled|errors?)\b/i
      )
    ).toBe(false);

    // End-to-end nginx worker_connections diagnosis (formerly blocked by "not enough")
    const nginxWorkers = await analyzeIncident({
      workspaceId: 'ws_nginx_workers',
      workspaceName: 'edge-proxy-prod',
      query: 'Why is nginx dropping connections?',
      documents: [
        makeDoc(
          'doc_nginx_workers',
          'nginx-edge.log',
          '2026-12-29T04:31:02Z ALERT nginx 1842#1842: *91824 1024 worker_connections are not enough while accepting new connection'
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(nginxWorkers.verdict).toBe('grounded');

    // End-to-end no space left (pg_wal) remains grounded
    const walFull = await analyzeIncident({
      workspaceId: 'ws_wal_full',
      workspaceName: 'orders-pg',
      query: 'Why did postgres panic?',
      documents: [
        makeDoc(
          'doc_wal_full',
          'postgres.log',
          '2026-12-29T04:12:00Z PANIC could not write to file "pg_wal/00000001000000A4": No space left on device'
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(walFull.verdict).toBe('grounded');

    // End-to-end "not available" / "not found" snippets stay failures (not no_failure_signature_found)
    const notAvail = await analyzeIncident({
      workspaceId: 'ws_not_avail',
      workspaceName: 'edge-api',
      query: 'Why are callers failing?',
      documents: [
        makeDoc(
          'doc_not_avail',
          'edge.log',
          [
            '2026-12-29T05:00:00Z ERROR endpoint not found in service catalog: upstream not available (failed)',
            '2026-12-29T05:00:01Z ALERT backend bk_api has no server available!',
          ].join('\n')
        ),
      ],
      history: [],
      preferLocalEngine: true,
    });
    expect(notAvail.verdict).toBe('insufficient_evidence');
  });
});
