import { IncidentSeverity } from '@/types/opstrace';

export type TelemetryGateType =
  | 'always_causal'
  | 'k8s_oom_termination'
  | 'k8s_crashloop_cause'
  | 'lambda_timeout_cause'
  | 'db_pool_activity'
  | 'envoy_upstream_cause';

export interface DeclarativeSignatureRule {
  id: string;
  domain: string;
  severity: IncidentSeverity;
  /** Primary regex signatures checked via hasPositiveFailureEvidence. */
  requiredPatterns: RegExp[];
  /** Optional co-required patterns across the document corpus (e.g., multi-hop correlation). */
  coRequiredPatterns?: RegExp[];
  /** Lines matching any guard pattern never count as positive failure matches for this rule. */
  negationGuards: RegExp[];
  /** Corpus-level recovery guards: suppress causal match if recovery/zero-error state cleared it. */
  recoveryGuards?: RegExp[];
  /** Minimum distinct positive matching lines required across uploaded artifacts. */
  minLines: number;
  queryBoost: string;
  runbookBoost: string;
  /** Grounded causal template using {workspaceName} and {matchedSummary}. */
  causeTemplate: string;
  /** Strictly read-only inspection commands (validated against isReadOnlyCommandAllowed). */
  readOnlyCommands: string[];
  /** Optional compound sufficiency check separating symptom-only logs from causal proof. */
  telemetryGate?: TelemetryGateType;
}

/**
 * Declarative SRE failure signature pack derived strictly from public vendor documentation.
 * Evaluated fail-closed through `hasPositiveFailureEvidence` and `enforceGroundedOutput`.
 */
export const DECLARATIVE_SIGNATURE_PACK: DeclarativeSignatureRule[] = [
  // Source: https://www.postgresql.org/docs/current/wal-configuration.html
  // Source: https://www.postgresql.org/docs/current/errcodes-appendix.html (disk_full / ENOSPC)
  {
    id: 'pg-wal-enospc',
    domain: 'PostgreSQL WAL / Disk Exhaustion',
    severity: 'sev1',
    requiredPatterns: [
      /could not write to file\s+"?pg_wal\/[^\r\n]*no space left on device/i,
      /\bPANIC\b.*\bpg_wal\b.*\bno space left on device\b/i,
      /\b(?:wal|pg_wal)\b.*\b(?:ENOSPC|No space left on device)\b/i,
    ],
    negationGuards: [/\bno space left alerts?\s*count\s*=\s*0\b/i, /\bENOSPC\s*=\s*false\b/i],
    minLines: 1,
    queryBoost: 'pg_wal No space left on device ENOSPC disk full PANIC',
    runbookBoost: 'postgres wal disk full enospc pg_wal usage 100%',
    causeTemplate:
      'PostgreSQL in {workspaceName} exhausted volume space on `pg_wal` (`No space left on device` / `ENOSPC`), halting WAL writes and shutting down the database instance ({matchedSummary}).',
    readOnlyCommands: ['df -h /var/lib/postgresql/data'],
    telemetryGate: 'always_causal',
  },

  // Source: https://kubernetes.io/docs/concepts/storage/persistent-volumes/#access-modes
  {
    id: 'k8s-pv-multi-attach',
    domain: 'Kubernetes PersistentVolume Multi-Attach',
    severity: 'sev2',
    requiredPatterns: [
      /\bMulti-Attach error for volume\b/i,
      /\bFailedAttachVolume\b.*\bexclusively attached to one node\b/i,
    ],
    negationGuards: [/\bMulti-Attach errors?\s*=\s*0\b/i, /\bno Multi-Attach\b/i],
    minLines: 1,
    queryBoost: 'FailedAttachVolume Multi-Attach error volume exclusively attached node',
    runbookBoost: 'persistentvolume RWO multi-attach FailedMount EBS',
    causeTemplate:
      'Kubernetes storage attach failed in {workspaceName}: a `ReadWriteOnce` volume hit `Multi-Attach error` because it remains exclusively attached to a prior node ({matchedSummary}).',
    readOnlyCommands: ['kubectl get volumeattachment', 'kubectl describe pod -n prod'],
    telemetryGate: 'always_causal',
  },

  // Source: https://nginx.org/en/docs/ngx_core_module.html#worker_connections
  // Note: pr12-03 missed at 44786b6 because negation.ts flags "not enough$" inside "worker_connections are not enough"; kept frozen post-run.
  {
    id: 'nginx-worker-connections-exhausted',
    domain: 'Nginx Worker Connections Exhaustion',
    severity: 'sev1',
    requiredPatterns: [/\bworker_connections are not enough\b/i],
    negationGuards: [/\bworker_connections_saturation\s*=\s*false\b/i],
    minLines: 1,
    queryBoost: 'worker_connections are not enough nginx accepting new connection',
    runbookBoost: 'nginx worker_connections worker_rlimit_nofile',
    causeTemplate:
      'Nginx in {workspaceName} exhausted its configured `worker_connections` ceiling while accepting/proxying connections ({matchedSummary}).',
    readOnlyCommands: [],
    telemetryGate: 'always_causal',
  },

  // Source: https://docs.aws.amazon.com/kms/latest/APIReference/API_Decrypt.html#API_Decrypt_Errors
  {
    id: 'aws-kms-disabled-key',
    domain: 'AWS KMS Key Disabled',
    severity: 'sev1',
    requiredPatterns: [
      /\bKMS\.Decrypt\b.*\bDisabledException\b/i,
      /\bDisabledException\b.*\bkey\b.*\bis disabled\b/i,
    ],
    negationGuards: [/\bDisabledException\s*=\s*false\b/i, /\bDisabledException\s+count\s*=\s*0\b/i],
    minLines: 1,
    queryBoost: 'KMS Decrypt DisabledException key disabled',
    runbookBoost: 'aws kms enable-key DisabledException alias policy',
    causeTemplate:
      'AWS KMS cryptographic operations in {workspaceName} failed with `DisabledException` because the referenced KMS key is disabled ({matchedSummary}).',
    readOnlyCommands: [
      'aws logs filter-log-events --log-group-name /aws/lambda/app --filter-pattern DisabledException',
    ],
    telemetryGate: 'always_causal',
  },

  // Source: https://docs.aws.amazon.com/vpc/latest/userguide/metrics-dimensions-nat-gateway.html
  {
    id: 'aws-nat-snat-port-exhaustion',
    domain: 'AWS NAT Gateway SNAT Port Exhaustion',
    severity: 'sev1',
    requiredPatterns: [/\bErrorPortAllocation\s*[=:]\s*[1-9]\d*/i],
    coRequiredPatterns: [/\bEADDRNOTAVAIL\b|\bcannot assign requested address\b/i],
    negationGuards: [/\bErrorPortAllocation\s*[=:]\s*0\b/i, /\brecovered\s*[=:]\s*true\b/i],
    recoveryGuards: [/\bErrorPortAllocation\s*[=:]\s*0\b/i, /\brecovered\s*[=:]\s*true\b/i],
    minLines: 1,
    queryBoost: 'ErrorPortAllocation SNAT EADDRNOTAVAIL ActiveConnectionCount NAT Gateway',
    runbookBoost: 'vpc nat gateway ErrorPortAllocation SNAT ephemeral port exhaustion',
    causeTemplate:
      'Outbound connections in {workspaceName} failed with `EADDRNOTAVAIL` because the VPC NAT Gateway exhausted ephemeral SNAT ports (`ErrorPortAllocation > 0`, {matchedSummary}).',
    readOnlyCommands: [
      'aws cloudwatch get-metric-data --metric-data-queries file://nat-snat-query.json',
      'aws ec2 describe-nat-gateways',
    ],
    telemetryGate: 'always_causal',
  },

  // Source: https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-TABLES
  {
    id: 'pg-ddl-access-exclusive-lock',
    domain: 'PostgreSQL DDL AccessExclusiveLock Contention',
    severity: 'sev1',
    requiredPatterns: [/\bAccessExclusiveLock\b/i, /\bblocking_pid\s*[=:]\s*[1-9]\d*\b/i],
    coRequiredPatterns: [/\bAccessExclusiveLock\b/i, /\bblocking_pid\s*[=:]\s*[1-9]\d*\b/i],
    negationGuards: [/\bblocking_pid\s*[=:]\s*(?:0|none|null)\b/i],
    minLines: 2,
    queryBoost: 'AccessExclusiveLock RowExclusiveLock blocking_pid ALTER TABLE pg_locks',
    runbookBoost: 'postgres AccessExclusiveLock ALTER TABLE lock_timeout pg_stat_activity',
    causeTemplate:
      'A schema DDL operation holding `AccessExclusiveLock` in {workspaceName} blocked concurrent table operations (`blocking_pid > 0`), causing upstream request queues and timeouts ({matchedSummary}).',
    readOnlyCommands: [
      'psql -c "SELECT pid, wait_event_type, state FROM pg_stat_activity LIMIT 20"',
    ],
    telemetryGate: 'always_causal',
  },

  // Source: https://istio.io/latest/docs/reference/config/security/peer_authentication/
  // Source: https://www.envoyproxy.io/docs/envoy/latest/configuration/observability/access_log/usage#config-access-log-default-format
  {
    id: 'istio-strict-mtls-mismatch',
    domain: 'Istio STRICT PeerAuthentication / mTLS Mismatch',
    severity: 'sev1',
    requiredPatterns: [/\bPeerAuthentication\b.*\bSTRICT\b/i, /\bCERTIFICATE_VERIFY_FAILED\b/i],
    coRequiredPatterns: [/\bPeerAuthentication\b.*\bSTRICT\b/i, /\bCERTIFICATE_VERIFY_FAILED\b/i],
    negationGuards: [/\bmTLS\s*=\s*ok\b/i],
    minLines: 2,
    queryBoost: 'PeerAuthentication STRICT CERTIFICATE_VERIFY_FAILED 503 UF URX mTLS sidecar',
    runbookBoost: 'istio PeerAuthentication PERMISSIVE STRICT sidecar mTLS',
    causeTemplate:
      'Enabling `PeerAuthentication` `STRICT` mTLS in {workspaceName} broke callers without valid sidecar/SPIFFE client certs (`CERTIFICATE_VERIFY_FAILED`, {matchedSummary}).',
    readOnlyCommands: ['kubectl get peerauthentication -A'],
    telemetryGate: 'always_causal',
  },

  // Source: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/#how-pods-with-resource-limits-are-run
  {
    id: 'k8s-oomkilled',
    domain: 'Kubernetes Memory / OOM',
    severity: 'sev1',
    requiredPatterns: [
      /\boomkilled\b/i,
      /\bexit(?:\s+code)?[:=]?\s+137\b/i,
      /\bout of memory\b/i,
      /\bmemory cgroup\b/i,
    ],
    negationGuards: [/\bno OOMKilled\b/i, /\bexit 137 count\s*=\s*0\b/i],
    minLines: 1,
    queryBoost: 'OOMKilled 137 memory limit cgroup killed container',
    runbookBoost: 'oom memory limit resources rollback kubernetes heap',
    causeTemplate:
      'Kernel/kubelet logs in {workspaceName} show container termination via Linux memory cgroup enforcement (`OOMKilled` / exit code 137, {matchedSummary}).',
    readOnlyCommands: ['kubectl describe pod -n prod'],
    telemetryGate: 'k8s_oom_termination',
  },

  // Source: https://kubernetes.io/docs/concepts/containers/images/
  {
    id: 'k8s-imagepull',
    domain: 'Kubernetes Registry / ImagePull',
    severity: 'sev2',
    requiredPatterns: [/\bimagepullbackoff\b/i, /\berrimagepull\b/i, /\bmanifest unknown\b/i],
    negationGuards: [/\bno ImagePullBackOff\b/i, /\bmanifest unknown absent\b/i],
    minLines: 1,
    queryBoost: 'ImagePullBackOff ErrImagePull manifest unknown ecr pull',
    runbookBoost: 'imagepullbackoff errimagepull ecr tag pull secret',
    causeTemplate:
      'Kubelet failed to pull the container image referenced in {workspaceName} (`ImagePullBackOff` / `ErrImagePull` / `manifest unknown`, {matchedSummary}).',
    readOnlyCommands: ['kubectl describe pod -n prod', 'kubectl get events -n prod'],
    telemetryGate: 'always_causal',
  },

  // Source: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html#Programming.Errors.MessagesAndCodes
  {
    id: 'aws-throttling',
    domain: 'AWS Throttling / Quota',
    severity: 'sev1',
    requiredPatterns: [
      /\bprovisionedthroughputexceededexception\b/i,
      /\bthrottlingexception\b/i,
      /\bthroughput exceeds the current capacity\b/i,
      /\brate exceeded\b/i,
    ],
    negationGuards: [/\bThrottlingException\s*count\s*=\s*0\b/i],
    minLines: 1,
    queryBoost: 'ProvisionedThroughputExceededException ThrottlingException 429 capacity rate exceeded',
    runbookBoost: 'dynamodb throttling backoff on-demand quota burst',
    causeTemplate:
      'Requests in {workspaceName} were rejected after exceeding provisioned throughput or API rate quotas ({matchedSummary}).',
    readOnlyCommands: ['aws logs filter-log-events --log-group-name /aws/lambda/app --filter-pattern Throttling'],
    telemetryGate: 'always_causal',
  },

  // Source: https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied.html
  // Source: https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-event-reference-record-contents.html
  {
    id: 'aws-iam-denied',
    domain: 'AWS IAM Authorization',
    severity: 'sev2',
    requiredPatterns: [
      /\baccessdeniedexception\b/i,
      /\bis not authorized to perform\b/i,
      /"errorCode"\s*:\s*"AccessDenied"/i,
    ],
    negationGuards: [/\b0\s+AccessDeniedException\b/i, /\bwithout unauthorized errors\b/i],
    minLines: 1,
    queryBoost: 'AccessDeniedException AccessDenied is not authorized to perform iam policy role cloudtrail',
    runbookBoost: 'iam policy accessdenied role kms s3 dynamodb cloudtrail',
    causeTemplate:
      'Workload principal in {workspaceName} failed IAM/resource-policy authorization checks (`AccessDeniedException` or CloudTrail `errorCode: "AccessDenied"`, {matchedSummary}).',
    readOnlyCommands: [
      'aws logs filter-log-events --log-group-name /aws/lambda/app --filter-pattern AccessDenied',
    ],
    telemetryGate: 'always_causal',
  },

  // Source: https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/
  {
    id: 'k8s-crashloop',
    domain: 'Kubernetes CrashLoop / Probes',
    severity: 'sev1',
    requiredPatterns: [
      /\bcrashloopbackoff\b/i,
      /\bback-off restarting failed container\b/i,
      /\b(readiness|liveness) probe failed\b/i,
    ],
    negationGuards: [/\bCrashLoopBackOff resolved\b/i, /\bprobe failed count\s*=\s*0\b/i],
    minLines: 1,
    queryBoost: 'CrashLoopBackOff readiness liveness probe failed back-off restarting',
    runbookBoost: 'crashloop readiness liveness startup probe rollback',
    causeTemplate:
      'Containers in {workspaceName} failed startup probes or exited repeatedly ({matchedSummary}).',
    readOnlyCommands: ['kubectl logs web-pod --previous -n prod', 'kubectl describe pod web-pod -n prod'],
    telemetryGate: 'k8s_crashloop_cause',
  },

  // Source: https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting-invocation.html
  {
    id: 'aws-lambda-timeout',
    domain: 'AWS Lambda / CloudWatch Execution',
    severity: 'sev1',
    requiredPatterns: [
      /\btask timed out\b/i,
      /\binit duration\b/i,
      /\binit_duration\b/i,
      /\breport requestid\b/i,
    ],
    negationGuards: [/\b0\s+Task timed out\b/i],
    minLines: 1,
    queryBoost: 'Task timed out Init Duration REPORT RequestId Lambda Duration Billed Duration',
    runbookBoost: 'lambda timeout init duration memory provisioned concurrency cold start',
    causeTemplate:
      'AWS Lambda execution in {workspaceName} exceeded handler timeout or cold-start initialization bounds ({matchedSummary}).',
    readOnlyCommands: ['aws logs filter-log-events --log-group-name /aws/lambda/orders-processor'],
    telemetryGate: 'lambda_timeout_cause',
  },

  // Source: https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-ACTIVITY-VIEW
  // Source: https://www.pgbouncer.org/usage.html
  {
    id: 'db-lock-pool',
    domain: 'Database Locks / Connection Pool',
    severity: 'sev1',
    requiredPatterns: [
      /\bdeadlock detected\b/i,
      /\btoo many connections\b/i,
      /\bremaining connection slots are reserved\b/i,
      /\bPGPoolExhaustedError\b/i,
      /\bquery_wait_timeout\b/i,
      /\bcl_waiting\s*[=:]\s*[1-9]\d*/i,
      /\bpgbouncer\b.*\b(?:exhausted|saturated|timeout|deadlock|fatal|exceeded)\b/i,
    ],
    negationGuards: [/\bno deadlock detected\b/i, /\btoo many connections\s*=\s*0\b/i, /\bcl_waiting\s*[=:]\s*0\b/i],
    minLines: 1,
    queryBoost: 'pg_stat_activity wait_event_type slow query statement pgbouncer deadlock',
    runbookBoost: 'postgres deadlock connection pool pgbouncer statement_timeout',
    causeTemplate:
      'Database or PgBouncer pool contention in {workspaceName} was corroborated with blocking SQL or active wait telemetry ({matchedSummary}).',
    readOnlyCommands: [
      'psql -c "SELECT pid, wait_event_type, state FROM pg_stat_activity LIMIT 20"',
    ],
    telemetryGate: 'db_pool_activity',
  },

  // Source: https://www.envoyproxy.io/docs/envoy/latest/configuration/observability/access_log/usage#config-access-log-default-format
  {
    id: 'envoy-upstream',
    domain: 'Envoy / Ingress Proxy 5xx',
    severity: 'sev1',
    requiredPatterns: [/\b(502|503|504)\b.*\b(UC|UF|UT|URX|NR)\b/, /\bupstream_reset\b/i],
    negationGuards: [/\bupstream_reset absent\b/i, /\bUC count\s*=\s*0\b/i],
    minLines: 1,
    queryBoost: '502 503 504 UC UF UT URX upstream_reset envoy keepalive_timeout',
    runbookBoost: 'envoy upstream reset connection timeout keepalive_timeout idle_timeout',
    causeTemplate:
      'Envoy ingress proxy in {workspaceName} recorded upstream connection resets corroborated by upstream keepalive/probe evidence ({matchedSummary}).',
    readOnlyCommands: ['kubectl logs deploy/upstream-svc -n prod'],
    telemetryGate: 'envoy_upstream_cause',
  },
];
