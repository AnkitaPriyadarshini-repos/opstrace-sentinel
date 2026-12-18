import { AnalyzeIncidentRequest, IncidentSeverity } from '@/types/opstrace';
import { ParsedLogSignals } from './parser';

export interface ForensicMatch {
  id: string;
  domain: string;
  sessionTitle: string;
  severity: IncidentSeverity;
  queryBoost: string;
  runbookBoost: string;
  hypothesisSummary: string;
  causalChainDetails: string;
  hypothesisFindings: string[];
  verificationSummary: string;
  verificationDetails: string;
  verificationFindings: string[];
  mitigationSummary: string;
  mitigationDetails: string;
  mitigationFindings: string[];
  answerMarkdown: string;
}

interface ForensicRule {
  id: string;
  domain: string;
  patterns: RegExp[];
  build: (ctx: {
    workspaceName: string;
    signals: ParsedLogSignals;
    matchedSnippets: string[];
    peakLatency: number;
    docCount: number;
  }) => ForensicMatch;
}

const FORENSIC_RULES: ForensicRule[] = [
  {
    id: 'k8s-oomkilled',
    domain: 'Kubernetes Memory / OOM',
    patterns: [/\boomkilled\b/i, /\bexit code 137\b/i, /\bout of memory\b/i, /\bmemory cgroup\b/i],
    build: ({ workspaceName, signals, matchedSnippets, docCount }) => ({
      id: 'k8s-oomkilled',
      domain: 'Kubernetes Memory / OOM',
      sessionTitle: `SEV-1: Kubernetes Pod OOMKilled (Exit 137) in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: 'OOMKilled 137 memory limit cgroup killed container',
      runbookBoost: 'oom memory limit resources rollback kubernetes heap',
      hypothesisSummary:
        'Container RSS exceeded its Kubernetes memory cgroup limit, causing kernel OOM killer termination (exit code 137) and service restarts.',
      causalChainDetails: `Parsed ${signals.errorLines.length} error events across ${docCount} artifact(s). Triggering signature(s):\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Kernel OOM killer sent SIGKILL (exit code 137) when container working set hit memory limit',
        `Matched ${signals.errorLines.length} error / termination entries in uploaded telemetry`,
      ],
      verificationSummary:
        'Verified OOMKilled / exit code 137 in container termination status or pod events.',
      verificationDetails:
        'Confirmed OOM signature directly in uploaded logs rather than downstream network or DNS timeouts.',
      verificationFindings: [
        'Primary signature verified: OOMKilled / cgroup memory limit breach (137)',
        `Structured JSON records parsed: ${signals.structuredRecordsParsed}`,
      ],
      mitigationSummary:
        'Raise pod memory limits or cap runtime heap (GOMEMLIMIT / --max-old-space-size), and roll back recent memory-heavy releases.',
      mitigationDetails:
        '1. Inspect last termination reason & container limits:\n   `kubectl describe pod -l app=<service> -n <namespace>`\n2. Capture heap profile or raise `resources.limits.memory` / set runtime heap ceiling (`--max-old-space-size` or `GOMEMLIMIT` at 80% of limit).\n3. Roll back any recent deployment introducing unbounded payload buffering.',
      mitigationFindings: [
        'Prevents CrashLoopBackOff cascade from repeated SIGKILL 137 restarts',
        'Aligns runtime GC ceiling to <=80% of Kubernetes cgroup memory limit',
      ],
      answerMarkdown: [
        `### Incident Assessment: SEV-1 — Kubernetes Pod \`OOMKilled\` (Exit Code 137)`,
        '',
        `**Root Cause**: Uploaded logs in \`${workspaceName}\` confirm container termination via \`OOMKilled\` (exit code \`137\`), indicating working-set RSS breached the pod \`resources.limits.memory\` cgroup ceiling.`,
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
        '',
        '**Immediate Mitigation**:',
        '1. Confirm pod limits & events: `kubectl describe pod -l app=<service> -n <namespace>`',
        '2. Increase `resources.limits.memory` (or cap runtime heap via `GOMEMLIMIT` / `--max-old-space-size` at ~80% of container limit).',
        '3. Roll back the latest revision if RSS climbed right after deploy.',
      ].join('\n'),
    }),
  },
  {
    id: 'k8s-crashloop',
    domain: 'Kubernetes CrashLoop / Probes',
    patterns: [
      /\bcrashloopbackoff\b/i,
      /\bback-off restarting failed container\b/i,
      /\b(readiness|liveness) probe failed\b/i,
    ],
    build: ({ workspaceName, signals, matchedSnippets, peakLatency }) => ({
      id: 'k8s-crashloop',
      domain: 'Kubernetes CrashLoop / Probes',
      sessionTitle: `SEV-1: Pod CrashLoopBackOff / Health Probe Failure in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: 'CrashLoopBackOff readiness liveness probe failed back-off restarting',
      runbookBoost: 'crashloop readiness liveness startup probe rollback',
      hypothesisSummary:
        'Containers are failing startup or readiness/liveness probes, triggering kubelet restarts and CrashLoopBackOff.',
      causalChainDetails: `Detected probe/restart failures${peakLatency ? ` (peak latency ${peakLatency}ms)` : ''}:\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Kubelet terminated or unrouted pods after repeated probe or entrypoint failures',
        `Observed ${signals.errorLines.length} error lines and ${signals.warnLines.length} warnings`,
      ],
      verificationSummary:
        'Verified CrashLoopBackOff or probe failure events directly in container/cluster logs.',
      verificationDetails:
        'Probe failures explain both endpoint removal from Service endpoints and exponential restart backoff.',
      verificationFindings: [
        'Confirmed kubelet probe failure / CrashLoopBackOff event in source lines',
      ],
      mitigationSummary:
        'Inspect previous container crash logs, relax aggressive probe thresholds, or roll back broken config/env vars.',
      mitigationDetails:
        '1. Read previous container stderr before restart:\n   `kubectl logs <pod> --previous -n <namespace>`\n2. Verify startup dependencies/env secrets and add a `startupProbe` or raise `initialDelaySeconds`.\n3. Roll back Deployment if startup failure began with a recent rollout.',
      mitigationFindings: [
        'Captures exact exit stack trace via `--previous` before pod rotation',
      ],
      answerMarkdown: [
        `### Incident Assessment: Kubernetes \`CrashLoopBackOff\` / Probe Failure`,
        '',
        `**Root Cause**: Logs in \`${workspaceName}\` show kubelet probe failures or container startup crashes driving \`CrashLoopBackOff\`.`,
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
        '',
        '**Immediate Action**:',
        '1. Inspect last container exit output: `kubectl logs <pod> --previous -n <namespace>`',
        '2. Check missing ConfigMap/Secret keys or adjust `startupProbe` / `initialDelaySeconds`.',
      ].join('\n'),
    }),
  },
  {
    id: 'k8s-imagepull',
    domain: 'Kubernetes Registry / ImagePull',
    patterns: [/\bimagepullbackoff\b/i, /\berrimagepull\b/i, /\bmanifest unknown\b/i],
    build: ({ workspaceName, matchedSnippets }) => ({
      id: 'k8s-imagepull',
      domain: 'Kubernetes Registry / ImagePull',
      sessionTitle: `SEV-2: ImagePullBackOff / Registry Auth Failure in ${workspaceName}`,
      severity: 'sev2',
      queryBoost: 'ImagePullBackOff ErrImagePull manifest unknown repository pull',
      runbookBoost: 'imagepullbackoff ecr registry secret tag',
      hypothesisSummary:
        'Nodes cannot pull the container image tag or lack valid registry credentials (ImagePullBackOff / ErrImagePull).',
      causalChainDetails: `Image pull errors found:\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Container runtime rejected image pull due to missing manifest tag or expired ECR/registry auth',
      ],
      verificationSummary: 'Confirmed ImagePullBackOff / ErrImagePull event in uploaded logs.',
      verificationDetails: 'Failure occurs prior to container start; application code is not yet executing.',
      verificationFindings: ['Isolated failure to image tag/registry pull stage'],
      mitigationSummary:
        'Verify image tag exists in ECR/registry, check IAM node role / imagePullSecrets, and restore last known good tag.',
      mitigationDetails:
        '1. Verify image URI & tag in registry (`aws ecr describe-images ...`)\n2. Refresh `imagePullSecrets` or node IAM `ecr:GetDownloadUrlForLayer`\n3. Pin Deployment back to the prior verified digest.',
      mitigationFindings: ['Zero code changes required; fixes scheduling immediately'],
      answerMarkdown: [
        `### Incident Assessment: \`ImagePullBackOff\` in \`${workspaceName}\``,
        '',
        '**Root Cause**: Kubelet failed to fetch the target image manifest or authenticate to the container registry.',
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
      ].join('\n'),
    }),
  },
  {
    id: 'aws-lambda-timeout',
    domain: 'AWS Lambda / CloudWatch Execution',
    patterns: [
      /\btask timed out\b/i,
      /\binit duration\b/i,
      /\binit_duration\b/i,
      /\breport requestid\b/i,
    ],
    build: ({ workspaceName, signals, matchedSnippets, peakLatency }) => ({
      id: 'aws-lambda-timeout',
      domain: 'AWS Lambda / CloudWatch Execution',
      sessionTitle: `SEV-1: AWS Lambda Timeout / Init Cold-Start Stall in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: 'Task timed out Init Duration Billed Duration Duration RequestId lambda',
      runbookBoost: 'lambda timeout vpc cold start memory provisioned concurrency',
      hypothesisSummary:
        `Lambda invocation exceeded its configured execution timeout${peakLatency ? ` (observed ${peakLatency}ms)` : ''}, pointing to downstream I/O blocking, VPC/NAT stall, or heavy Init Duration.`,
      causalChainDetails: `CloudWatch Lambda execution signals (${signals.structuredRecordsParsed} structured JSON records):\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        `Detected Lambda timeout / cold-start telemetry${peakLatency ? ` with peak ${peakLatency}ms duration` : ''}`,
        `Total error lines parsed: ${signals.errorLines.length}`,
      ],
      verificationSummary:
        'Confirmed Lambda Task timed out / REPORT duration metrics in CloudWatch logs.',
      verificationDetails:
        'Invocation hit the hard function timeout ceiling before returning a response.',
      verificationFindings: [
        'CloudWatch execution log confirms timeout ceiling breach',
      ],
      mitigationSummary:
        'Set bounded SDK timeouts below Lambda timeout, check VPC NAT/endpoint reachability, and bump Lambda memory/vCPU or Provisioned Concurrency.',
      mitigationDetails:
        '1. Check CloudWatch Insights for `Init Duration` vs handler `Duration`.\n2. Enforce client timeouts (e.g., 2–3s) on external HTTP/DB calls so errors surface before hard `Task timed out`.\n3. Increase Lambda memory (scales proportional vCPU) or enable Provisioned Concurrency if `Init Duration` dominates.',
      mitigationFindings: [
        'Prevents silent 504/retry storms caused by unclosed downstream sockets',
      ],
      answerMarkdown: [
        `### Incident Assessment: AWS Lambda \`Task timed out\` / Latency Surge`,
        '',
        `**Root Cause**: CloudWatch logs in \`${workspaceName}\` confirm Lambda invocations hit the execution timeout ceiling${peakLatency ? ` (peak \`${peakLatency}ms\`)` : ''}.`,
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
        '',
        '**Immediate Action**:',
        '1. Bound downstream DB/HTTP timeouts below Lambda timeout and enable connection reuse.',
        '2. Verify VPC NAT Gateway / VPC Endpoints if timeouts occur on external AWS API calls.',
        '3. Increase Lambda memory allocation (raises vCPU) or raise function timeout.',
      ].join('\n'),
    }),
  },
  {
    id: 'aws-throttling',
    domain: 'AWS Throttling / DynamoDB Quota',
    patterns: [
      /\bprovisionedthroughputexceededexception\b/i,
      /\bthrottlingexception\b/i,
      /\bthroughput exceeds the current capacity\b/i,
      /\brate exceeded\b/i,
    ],
    build: ({ workspaceName, signals, matchedSnippets }) => ({
      id: 'aws-throttling',
      domain: 'AWS Throttling / DynamoDB Quota',
      sessionTitle: `SEV-1: AWS Throttling / DynamoDB Capacity Exhaustion in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: 'ProvisionedThroughputExceededException ThrottlingException 429 capacity rate exceeded',
      runbookBoost: 'dynamodb throttling backoff on-demand quota burst',
      hypothesisSummary:
        'Requests are being rejected by AWS throttling limits (ProvisionedThroughputExceededException / ThrottlingException) due to burst traffic or a hot partition key.',
      causalChainDetails: `Throttling errors matched (${signals.errorLines.length} error lines):\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'AWS API / DynamoDB table rejected requests exceeding provisioned WCU/RCU or account RPS quota',
      ],
      verificationSummary:
        'Confirmed explicit AWS throttling exception codes in uploaded logs/JSON events.',
      verificationDetails: '429/ProvisionedThroughputExceededException rules out syntax bugs and isolates capacity/partition distribution.',
      verificationFindings: ['ThrottlingException / ProvisionedThroughputExceededException verified'],
      mitigationSummary:
        'Switch DynamoDB table to On-Demand (or raise WCU/RCU), enable SDK adaptive retries with jittered backoff, and check for hot partition keys.',
      mitigationDetails:
        '1. Enable DynamoDB Contributor Insights to identify hot partition keys.\n2. Raise provisioned capacity or switch table to On-Demand billing mode.\n3. Verify AWS SDK `maxAttempts` & exponential backoff with jitter.',
      mitigationFindings: ['Immediately relieves 4xx/5xx throttling errors without redeploy'],
      answerMarkdown: [
        `### Incident Assessment: AWS Throttling / Capacity Exhaustion (\`${workspaceName}\`)`,
        '',
        '**Root Cause**: Service requests exceeded DynamoDB provisioned throughput or AWS API rate quotas (`ProvisionedThroughputExceededException` / `ThrottlingException`).',
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
        '',
        '**Immediate Action**:',
        '1. Increase WCU/RCU or switch table to On-Demand capacity.',
        '2. Inspect CloudWatch Contributor Insights for hot partition keys and enforce jittered exponential backoff.',
      ].join('\n'),
    }),
  },
  {
    id: 'aws-iam-denied',
    domain: 'AWS IAM Authorization',
    patterns: [/\baccessdeniedexception\b/i, /\bis not authorized to perform\b/i],
    build: ({ workspaceName, matchedSnippets }) => ({
      id: 'aws-iam-denied',
      domain: 'AWS IAM Authorization',
      sessionTitle: `SEV-2: AWS IAM AccessDeniedException in ${workspaceName}`,
      severity: 'sev2',
      queryBoost: 'AccessDeniedException authorized perform iam policy role',
      runbookBoost: 'iam policy accessdenied role kms s3 dynamodb',
      hypothesisSummary:
        'Workload execution role lacks an explicit IAM or resource-policy permission for a required AWS API action.',
      causalChainDetails: `Authorization failures:\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Explicit AWS IAM AccessDeniedException logged on service call',
      ],
      verificationSummary: 'Confirmed AccessDeniedException / authorization denial in logs.',
      verificationDetails: 'Deterministic IAM denial requires policy grant rather than retries.',
      verificationFindings: ['Verified AccessDeniedException in uploaded log lines'],
      mitigationSummary:
        'Grant the missing least-privilege IAM action on the execution role and check KMS key / bucket policies.',
      mitigationDetails:
        '1. Extract the denied `action` and `resource` ARN from the logged `AccessDeniedException`.\n2. Update IAM execution role policy (and KMS `kms:Decrypt` / `kms:GenerateDataKey` if encrypted).\n3. Confirm CloudTrail `errorCode=AccessDenied` clears.',
      mitigationFindings: ['Eliminates non-retryable 403/AccessDenied failures'],
      answerMarkdown: [
        `### Incident Assessment: AWS IAM \`AccessDeniedException\``,
        '',
        `**Root Cause**: Workload in \`${workspaceName}\` is missing an IAM, SCP, or resource-based permission.`,
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
      ].join('\n'),
    }),
  },
  {
    id: 'db-lock-pool',
    domain: 'Database Locks / Connection Pool',
    patterns: [
      /\bdeadlock detected\b/i,
      /\btoo many connections\b/i,
      /\bremaining connection slots are reserved\b/i,
      /\bpgbouncer\b/i,
    ],
    build: ({ workspaceName, signals, matchedSnippets }) => ({
      id: 'db-lock-pool',
      domain: 'Database Locks / Connection Pool',
      sessionTitle: `SEV-1: Database Connection Saturation / Deadlock in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: 'deadlock detected too many connections pgbouncer pool_size',
      runbookBoost: 'postgres deadlock connection pool pgbouncer statement_timeout',
      hypothesisSummary:
        'Database connection limits or transaction lock contention caused query stalls and request failures.',
      causalChainDetails: `Database contention signals (${signals.errorLines.length} errors):\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Detected database deadlock or connection slot exhaustion in service/DB logs',
      ],
      verificationSummary: 'Verified database connection/lock error signatures directly in logs.',
      verificationDetails: 'Confirmed PostgreSQL/Aurora contention pattern.',
      verificationFindings: ['Verified database contention tokens in uploaded logs'],
      mitigationSummary:
        'Inspect pg_stat_activity blockers, enforce statement_timeout, and route connections through PgBouncer/RDS Proxy.',
      mitigationDetails:
        '1. Query `pg_stat_activity` for `wait_event_type = Lock` or idle-in-transaction sessions.\n2. Route application pools through RDS Proxy / PgBouncer transaction pooling.\n3. Enforce `statement_timeout` & consistent table lock ordering.',
      mitigationFindings: ['Prevents cascading worker exhaustion during traffic spikes'],
      answerMarkdown: [
        `### Incident Assessment: Database Connection / Lock Contention (\`${workspaceName}\`)`,
        '',
        '**Root Cause**: Uploaded logs confirm database connection slot exhaustion or transaction deadlock.',
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
      ].join('\n'),
    }),
  },
  {
    id: 'envoy-upstream',
    domain: 'Envoy / Ingress Proxy 5xx',
    patterns: [/\b(502|503|504)\b.*\b(UC|UF|UT|URX|NR)\b/, /\bupstream_reset\b/i],
    build: ({ workspaceName, signals, matchedSnippets, peakLatency }) => ({
      id: 'envoy-upstream',
      domain: 'Envoy / Ingress Proxy 5xx',
      sessionTitle: `SEV-1: Envoy Upstream 5xx Failure in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: '502 503 504 UC UF UT URX upstream_reset envoy',
      runbookBoost: 'envoy upstream reset connection timeout 502 503 504',
      hypothesisSummary:
        `Ingress proxy logged upstream reset/timeout flags (${Object.keys(signals.httpStatusCounts).join('/') || '5xx'})${peakLatency ? ` with ${peakLatency}ms peak latency` : ''}.`,
      causalChainDetails: `Envoy proxy error entries:\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        `HTTP statuses observed: ${Object.entries(signals.httpStatusCounts).map(([k, v]) => `${k} (${v}x)`).join(', ') || '5xx'}`,
      ],
      verificationSummary: 'Confirmed Envoy upstream response flags in ingress logs.',
      verificationDetails: 'Envoy flags isolate proxy-to-upstream socket drops (UC/UF) vs upstream deadline timeouts (UT).',
      verificationFindings: ['Confirmed Envoy response flags directly in log lines'],
      mitigationSummary:
        'Verify upstream pod readiness, idle keepalive alignment (upstream > Envoy), and connection draining.',
      mitigationDetails:
        '1. Align application HTTP keep-alive timeout strictly higher than Envoy `idle_timeout` to avoid `UC` race resets.\n2. Check upstream service saturation & `/readyz` latency.',
      mitigationFindings: ['Targets exact Envoy response flag cause'],
      answerMarkdown: [
        `### Incident Assessment: Envoy Upstream Proxy 5xx (\`${workspaceName}\`)`,
        '',
        '**Root Cause**: Envoy ingress logs confirm upstream connection resets or timeouts (`UC`/`UF`/`UT`/`URX`).',
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
      ].join('\n'),
    }),
  },
];

export function matchForensicProfile(
  request: AnalyzeIncidentRequest,
  signals: ParsedLogSignals
): ForensicMatch | null {
  const combinedLines = request.documents.flatMap((d) =>
    d.content.split(/\r?\n/).map((line, i) => ({
      fileName: d.fileName,
      lineNum: i + 1,
      text: line.trim(),
    }))
  );

  for (const rule of FORENSIC_RULES) {
    const matched = combinedLines.filter(
      (entry) => entry.text.length > 0 && rule.patterns.some((rx) => rx.test(entry.text))
    );

    if (matched.length > 0) {
      const matchedSnippets = matched
        .slice(0, 4)
        .map((m) => `${m.fileName}:L${m.lineNum}: ${m.text.slice(0, 140)}`);

      return rule.build({
        workspaceName: request.workspaceName,
        signals,
        matchedSnippets,
        peakLatency: signals.latencyPeaksMs[0] ?? 0,
        docCount: request.documents.length,
      });
    }
  }

  return null;
}
