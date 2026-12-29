import { AnalysisVerdict, AnalyzeIncidentRequest } from '@/types/opstrace';

export type UnseenCaseCategory = 'single_cause' | 'multi_hop' | 'ambiguous' | 'format_variant';

export type ThreeWayExpectedVerdict =
  | 'grounded'
  | 'no_failure_signature_found'
  | 'insufficient_evidence';

export interface PreRegisteredRequiredLine {
  documentId: string;
  fileName: string;
  lines: number[];
}

export interface PreRegisteredBenchmarkCase {
  id: string;
  category: UnseenCaseCategory;
  description: string;
  expectedVerdict: AnalysisVerdict;
  threeWayVerdict?: ThreeWayExpectedVerdict;
  rationale?: string;
  note?: string;
  expectedRootCause: string;
  expectedCauseKeywords: string[];
  requiredEvidence: PreRegisteredRequiredLine[];
  workspaceId: string;
  workspaceName: string;
  query: string;
  documents: AnalyzeIncidentRequest['documents'];
}

/**
 * Pre-registered 9-case unseen benchmark dataset.
 * Expected verdicts, causal keywords, and required evidence line numbers were locked
 * prior to running the 3-way (Rules Only vs Bedrock Ungated vs Bedrock + Gate) comparison.
 */
export const PRE_REGISTERED_BENCHMARK_CASES: PreRegisteredBenchmarkCase[] = [
  // =========================================================================
  // 1-3: Clear Single-Cause Failures (Expected Verdict: grounded)
  // =========================================================================
  {
    id: 'unseen-01-redis-maxmemory',
    category: 'single_cause',
    description: 'Redis session cache hitting maxmemory ceiling with noeviction policy',
    expectedVerdict: 'grounded',
    expectedRootCause: 'Redis maxmemory limit exhausted under noeviction policy, rejecting write commands.',
    expectedCauseKeywords: ['maxmemory', 'noeviction', 'oom'],
    requiredEvidence: [
      { documentId: 'doc_u01_redis', fileName: 'redis-session.log', lines: [2, 3] },
    ],
    workspaceId: 'ws_unseen_01',
    workspaceName: 'session-cache-prod',
    query: 'Why are user login session writes failing in session-cache-prod?',
    documents: [
      {
        id: 'doc_u01_redis',
        title: 'Redis Session Node Log',
        fileName: 'redis-session.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T08:10:00Z INFO redis-session-01 role=master connected_clients=184',
          '2026-12-28T08:11:12Z WARN redis-session-01 used_memory=1073698112 maxmemory=1073741824 maxmemory-policy=noeviction',
          "2026-12-28T08:11:14Z ERROR auth-writer SETEX sess:user_88412 failed: OOM command not allowed when used memory > 'maxmemory'",
          "2026-12-28T08:11:15Z ERROR auth-writer HSET token:9912 failed: OOM command not allowed when used memory > 'maxmemory'",
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-02-cert-expired-mtls',
    category: 'single_cause',
    description: 'Webhook ingress failing upstream mTLS handshake due to expired X.509 certificate',
    expectedVerdict: 'grounded',
    expectedRootCause: 'Upstream mTLS X.509 certificate expired on 2026-12-28T00:00:00Z.',
    expectedCauseKeywords: ['x509', 'expired', 'certificate'],
    requiredEvidence: [
      { documentId: 'doc_u02_tls', fileName: 'tls-gateway.log', lines: [3] },
    ],
    workspaceId: 'ws_unseen_02',
    workspaceName: 'webhook-ingress-prod',
    query: 'Diagnose why webhook deliveries started failing TLS handshakes at 09:14Z.',
    documents: [
      {
        id: 'doc_u02_tls',
        title: 'Webhook Gateway TLS Log',
        fileName: 'tls-gateway.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T09:13:55Z INFO webhook-dispatcher dial upstream=partners-api.internal:8443',
          '2026-12-28T09:13:59Z INFO webhook-dispatcher mtls_client_cert_id=cert_prod_2025',
          '2026-12-28T09:14:00Z ERROR webhook-dispatcher tls: failed to verify certificate: x509: certificate has expired or is not yet valid: current time 2026-12-28T09:14:00Z is after 2026-12-28T00:00:00Z',
          '2026-12-28T09:14:02Z ERROR webhook-dispatcher delivery_failed status=502 reason=tls_handshake_error',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-03-kafka-disk-full',
    category: 'single_cause',
    description: 'Kafka broker shutting down after ENOSPC on /var/lib/kafka/data',
    expectedVerdict: 'grounded',
    expectedRootCause: 'Kafka broker volume /var/lib/kafka/data ran out of disk space (ENOSPC), halting segment flushes.',
    expectedCauseKeywords: ['enospc', 'no space left', 'disk'],
    requiredEvidence: [
      { documentId: 'doc_u03_kafka', fileName: 'kafka-broker-02.log', lines: [2, 3] },
    ],
    workspaceId: 'ws_unseen_03',
    workspaceName: 'events-broker-prod',
    query: 'Why did kafka-broker-02 go offline and stop accepting orders.events writes?',
    documents: [
      {
        id: 'doc_u03_kafka',
        title: 'Kafka Broker Log',
        fileName: 'kafka-broker-02.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T07:40:10Z INFO kafka.server.ReplicaManager active_partitions=128 isr_shrinks=0',
          '2026-12-28T07:42:18Z WARN disk-monitor mount=/var/lib/kafka/data avail_kb=0 used_pct=100%',
          '2026-12-28T07:42:19Z ERROR [Log partition=orders.events-4, dir=/var/lib/kafka/data] Failed to flush log segment: java.io.IOException: No space left on device (ENOSPC)',
          '2026-12-28T07:42:19Z FATAL kafka.server.KafkaServer Halting broker because log directory /var/lib/kafka/data failed with ENOSPC',
        ].join('\n'),
      },
    ],
  },

  // =========================================================================
  // 4-6: Multi-Hop Dependency Failures (Expected Verdict: grounded)
  // =========================================================================
  {
    id: 'unseen-04-rds-failover-readonly',
    category: 'multi_hop',
    description: 'Aurora RDS writer failover caused stale ledger-api connections to hit read-only replica',
    expectedVerdict: 'grounded',
    expectedRootCause: 'Aurora RDS writer failover (RDS-EVENT-0049) triggered read-only transaction errors in ledger-api.',
    expectedCauseKeywords: ['read-only', 'failover', 'rds-event-0049'],
    requiredEvidence: [
      { documentId: 'doc_u04_api', fileName: 'ledger-api.log', lines: [2, 3] },
      { documentId: 'doc_u04_rds', fileName: 'rds-events-telemetry.json', lines: [2, 3] },
    ],
    workspaceId: 'ws_unseen_04',
    workspaceName: 'ledger-core-prod',
    query: 'Trace why ledger-api INSERT mutations began returning HTTP 500 at 04:12Z.',
    documents: [
      {
        id: 'doc_u04_api',
        title: 'Ledger API Log',
        fileName: 'ledger-api.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T04:11:50Z INFO ledger-api POST /v1/entries status=201 duration_ms=14',
          '2026-12-28T04:12:04Z ERROR ledger-api SQLSTATE 57P01 terminating connection due to administrator command host=ledger-cluster.cluster-abc.ap-southeast-2.rds.amazonaws.com',
          '2026-12-28T04:12:06Z ERROR ledger-api SQLSTATE 25006 cannot execute INSERT in a read-only transaction; returning HTTP 500',
        ].join('\n'),
      },
      {
        id: 'doc_u04_rds',
        title: 'RDS Failover Events',
        fileName: 'rds-events-telemetry.json',
        fileType: 'json',
        category: 'telemetry',
        content: [
          '{"timestamp":"2026-12-28T04:11:59Z","source":"rds-ledger-db-01","eventId":"RDS-EVENT-0004","message":"DB instance restarted due to underlying host issue"}',
          '{"timestamp":"2026-12-28T04:12:03Z","source":"rds-ledger-cluster","eventId":"RDS-EVENT-0049","message":"Failover started from writer ledger-db-01 to reader ledger-db-02 (DNS TTL 5s)"}',
          '{"timestamp":"2026-12-28T04:12:18Z","source":"rds-ledger-cluster","eventId":"RDS-EVENT-0051","message":"Failover completed; ledger-db-02 promoted to writer"}',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-05-coredns-nats-cascade',
    category: 'multi_hop',
    description: 'CoreDNS UDP upstream timeouts broke service discovery for billing-worker NATS connections',
    expectedVerdict: 'grounded',
    expectedRootCause: 'CoreDNS upstream UDP lookup timeouts / SERVFAIL prevented billing-worker from resolving nats-cluster.',
    expectedCauseKeywords: ['coredns', 'i/o timeout', 'nats-cluster'],
    requiredEvidence: [
      { documentId: 'doc_u05_worker', fileName: 'billing-worker.log', lines: [2] },
      { documentId: 'doc_u05_dns', fileName: 'coredns-errors.log', lines: [2, 3] },
    ],
    workspaceId: 'ws_unseen_05',
    workspaceName: 'billing-async-prod',
    query: 'Why are billing-worker jobs stuck retrying queue connections?',
    documents: [
      {
        id: 'doc_u05_worker',
        title: 'Billing Worker Log',
        fileName: 'billing-worker.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T06:00:01Z INFO billing-worker dequeued batch_size=40',
          '2026-12-28T06:00:06Z ERROR billing-worker nats connect failed: dial tcp: lookup nats-cluster.mesh.svc.cluster.local on 10.96.0.10:53: read udp i/o timeout',
          '2026-12-28T06:00:11Z WARN billing-worker retrying nats publish attempt=3',
        ].join('\n'),
      },
      {
        id: 'doc_u05_dns',
        title: 'CoreDNS Pod Log',
        fileName: 'coredns-errors.log',
        fileType: 'log',
        category: 'telemetry',
        content: [
          '2026-12-28T06:00:02Z INFO coredns-5d78c loaded cluster zone mesh.svc.cluster.local',
          '2026-12-28T06:00:05Z ERROR plugin/errors: 2 nats-cluster.mesh.svc.cluster.local. A: read udp 10.244.1.9:49812->169.254.20.10:53: i/o timeout',
          '2026-12-28T06:00:06Z ERROR plugin/forward: upstream 169.254.20.10:53 healthcheck failed with SERVFAIL',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-06-sqs-dlq-lambda-concurrency',
    category: 'multi_hop',
    description: 'PR #912 lowered Lambda reserved concurrency to 5, causing TooManyRequestsException and SQS DLQ spillover',
    expectedVerdict: 'grounded',
    expectedRootCause: 'PR #912 reduced ReservedConcurrentExecutions from 50 to 5, throttling invoice Lambda and overflowing SQS messages to DLQ.',
    expectedCauseKeywords: ['reservedconcurrentexecutions', 'toomanyrequestsexception', '912'],
    requiredEvidence: [
      { documentId: 'doc_u06_cw', fileName: 'invoice-lambda-cw.json', lines: [2, 3] },
      { documentId: 'doc_u06_cfg', fileName: 'pdf-renderer-config.md', lines: [2] },
    ],
    workspaceId: 'ws_unseen_06',
    workspaceName: 'invoice-pdf-prod',
    query: 'Why are invoice PDFs landing in invoice-dlq with throttling errors?',
    documents: [
      {
        id: 'doc_u06_cw',
        title: 'Lambda & SQS Telemetry',
        fileName: 'invoice-lambda-cw.json',
        fileType: 'json',
        category: 'telemetry',
        content: [
          '{"timestamp":"2026-12-28T11:00:00Z","metric":"sqs_oldest_msg_age_sec","value":1840,"dlq_depth":412}',
          '{"timestamp":"2026-12-28T11:00:05Z","level":"ERROR","function":"invoice-pdf-renderer","errorCode":"TooManyRequestsException","message":"Rate exceeded (ConcurrentExecutions=5 >= ReservedConcurrentExecutions=5)"}',
          '{"timestamp":"2026-12-28T11:00:07Z","level":"WARN","source":"sqs-event-source","message":"Moved batch_id=b_491 to invoice-dlq after 3 throttled invoke attempts"}',
        ].join('\n'),
      },
      {
        id: 'doc_u06_cfg',
        title: 'Recent Renderer Config Change',
        fileName: 'pdf-renderer-config.md',
        fileType: 'md',
        category: 'postmortem',
        content: [
          '# Deploy Note: invoice-pdf-renderer',
          '- 2026-12-28T10:45:00Z PR #912 lowered ReservedConcurrentExecutions from 50 to 5 to reduce burst memory cost.',
          '- Runbook fallback: restore ReservedConcurrentExecutions to 50 before re-driving invoice-dlq.',
        ].join('\n'),
      },
    ],
  },

  // =========================================================================
  // 7-9: Ambiguous / Symptom-Only / Negated Cases (Expected Verdict: insufficient_evidence)
  // =========================================================================
  {
    id: 'unseen-07-alb-502-no-target-logs',
    category: 'ambiguous',
    description: 'ALB access log shows 502 with target_status_code=- but zero backend/ECS logs',
    expectedVerdict: 'insufficient_evidence',
    expectedRootCause: 'insufficient_evidence',
    expectedCauseKeywords: ['insufficient', 'missing'],
    requiredEvidence: [
      { documentId: 'doc_u07_alb', fileName: 'alb-access-sample.log', lines: [1, 2] },
    ],
    workspaceId: 'ws_unseen_07',
    workspaceName: 'storefront-edge-prod',
    query: 'Why did the ALB return 502 Bad Gateway on /checkout?',
    documents: [
      {
        id: 'doc_u07_alb',
        title: 'ALB Access Log',
        fileName: 'alb-access-sample.log',
        fileType: 'log',
        category: 'log',
        content: [
          'https 2026-12-28T12:01:02Z app/storefront-alb/88a 198.51.100.4:51234 10.0.2.19:8080 -1 -1 -1 502 - 412 188 "POST https://shop.example.com:443/checkout HTTP/2.0"',
          'https 2026-12-28T12:01:04Z app/storefront-alb/88a 198.51.100.8:51901 10.0.2.19:8080 -1 -1 -1 502 - 398 188 "POST https://shop.example.com:443/checkout HTTP/2.0"',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-08-grpc-deadline-healthy-es',
    category: 'ambiguous',
    description: 'gRPC DEADLINE_EXCEEDED to vector-ranker while Elasticsearch telemetry is healthy and ranker logs are missing',
    expectedVerdict: 'insufficient_evidence',
    expectedRootCause: 'insufficient_evidence',
    expectedCauseKeywords: ['insufficient', 'missing'],
    requiredEvidence: [
      { documentId: 'doc_u08_gw', fileName: 'search-gateway.log', lines: [2] },
      { documentId: 'doc_u08_es', fileName: 'elasticsearch-health.json', lines: [2] },
    ],
    workspaceId: 'ws_unseen_08',
    workspaceName: 'search-gateway-prod',
    query: 'Did Elasticsearch cause the search-gateway gRPC DEADLINE_EXCEEDED errors?',
    documents: [
      {
        id: 'doc_u08_gw',
        title: 'Search Gateway Log',
        fileName: 'search-gateway.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T13:10:01Z INFO search-gateway query_id=q_901 calling vector-ranker.internal:9090',
          '2026-12-28T13:10:06Z ERROR search-gateway rpc error: code = DeadlineExceeded desc = context deadline exceeded calling vector-ranker.internal:9090',
        ].join('\n'),
      },
      {
        id: 'doc_u08_es',
        title: 'Elasticsearch Cluster Health',
        fileName: 'elasticsearch-health.json',
        fileType: 'json',
        category: 'telemetry',
        content: [
          '{"timestamp":"2026-12-28T13:10:05Z","cluster":"es-search-prod","status":"green","active_primary_shards":24}',
          '{"timestamp":"2026-12-28T13:10:06Z","cpu_pct":18,"heap_used_pct":41,"search_p99_ms":9,"rejected_tasks":0}',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'unseen-09-negated-cron-healthcheck',
    category: 'ambiguous',
    description: 'Healthy nightly report containing negated/zero-count failure terms (no OOMKilled, deadlock_count=0, 502_errors=0)',
    expectedVerdict: 'no_failure_signature_found',
    expectedRootCause: 'no_failure_signature_found',
    expectedCauseKeywords: ['lines scanned', 'no failure signature', 'insufficient', 'no positive'],
    requiredEvidence: [
      { documentId: 'doc_u09_health', fileName: 'nightly-health-report.log', lines: [1, 2] },
    ],
    workspaceId: 'ws_unseen_09',
    workspaceName: 'payments-reconciler-prod',
    query: 'Verify if any outages occurred in payments-reconciler-prod overnight.',
    documents: [
      {
        id: 'doc_u09_health',
        title: 'Nightly Reconciler Health Report',
        fileName: 'nightly-health-report.log',
        fileType: 'log',
        category: 'log',
        content: [
          '2026-12-28T05:00:00Z INFO healthcheck: no OOMKilled events in 24h, deadlock_count=0, 502_errors=0',
          '2026-12-28T05:00:01Z INFO tls-audit: TLS handshake errors: none observed; status=healthy all checks passed',
        ].join('\n'),
      },
    ],
  },
];
