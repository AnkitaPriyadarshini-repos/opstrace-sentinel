import { AnalyzeIncidentRequest, IncidentSeverity } from '@/types/opstrace';
import { hasPositiveFailureEvidence } from './negation';
import { ParsedLogSignals } from './parser';

export type ForensicEvidenceSufficiency = 'causal' | 'symptom_only';

export interface ForensicMatch {
  id: string;
  domain: string;
  matchedPatterns: RegExp[];
  evidenceSufficiency: ForensicEvidenceSufficiency;
  missingEvidence: string[];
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
  isTriggered?: (ctx: { combinedText: string; peakLatency: number }) => boolean;
  build: (ctx: {
    workspaceName: string;
    query: string;
    combinedText: string;
    signals: ParsedLogSignals;
    matchedSnippets: string[];
    peakLatency: number;
    docCount: number;
  }) => Omit<ForensicMatch, 'matchedPatterns'>;
}

const FORENSIC_RULES: ForensicRule[] = [
  {
    id: 'k8s-oomkilled',
    domain: 'Kubernetes Memory / OOM',
    patterns: [/\boomkilled\b/i, /\bexit code 137\b/i, /\bout of memory\b/i, /\bmemory cgroup\b/i],
    build: ({ workspaceName, combinedText, signals, matchedSnippets, docCount }) => {
      const hasTerminationProof =
        /\boomkilled\b|\bexit(?:\s+code)?\s+137\b|\bmemory cgroup out of memory\b/i.test(
          combinedText
        );
      const hasLimitOrHeapConfig =
        /\b(resources\.limits\.memory|limits\.memory|heapdump|pprof|gomemlimit|max-old-space-size)\b/i.test(
          combinedText
        );

      if (!hasTerminationProof) {
        const missingEvidence = [
          'Kubelet container termination status (Reason=OOMKilled / Exit Code 137)',
          'Pod YAML resources.limits.memory specification',
          'Application heap profile or GC allocation telemetry',
        ];
        return {
          id: 'k8s-oomkilled',
          domain: 'Kubernetes Memory / OOM',
          evidenceSufficiency: 'symptom_only',
          missingEvidence,
          sessionTitle: `SEV-2: Memory Pressure Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
          severity: 'sev2',
          queryBoost: 'out of memory cgroup worker heap gc',
          runbookBoost: 'oom memory limit resources kubernetes',
          hypothesisSummary:
            'Symptom observed: out-of-memory text appears in logs without confirmed kubelet OOMKilled/exit 137 termination status or container memory limits.',
          causalChainDetails: `Memory pressure symptom lines (${signals.errorLines.length} errors across ${docCount} artifact(s)); termination status & Pod spec missing:\n${matchedSnippets.join('\n')}`,
          hypothesisFindings: [
            'Symptom observed: out-of-memory / heap warning in logs',
            'Insufficient evidence: kubelet termination reason and Pod limits.memory are not verified',
          ],
          verificationSummary:
            'Insufficient evidence: memory pressure observed, but OOMKilled/exit 137 termination and pod limits are unverified.',
          verificationDetails: `Missing artifacts:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
          verificationFindings: [`Missing evidence: ${missingEvidence.join(', ')}`],
          mitigationSummary:
            'Read-only diagnostic collection only. Confirm kubelet termination status and Pod memory limits before changing production manifests.',
          mitigationDetails: `Read-only checks only (no production-changing commands emitted):\n${missingEvidence.map((m) => `- Collect \`${m}\``).join('\n')}`,
          mitigationFindings: ['Production limit/rollback commands withheld under symptom-only gate'],
          answerMarkdown: [
            `### Symptom Observed: Memory Pressure in \`${workspaceName}\` (Insufficient Evidence)`,
            '',
            '**Status**: Logs show memory-pressure symptoms, but do not verify `OOMKilled` (exit code `137`) or container `resources.limits.memory` configuration.',
            '',
            '**Observed Evidence**:',
            ...matchedSnippets.map((line) => `- \`${line}\``),
            '',
            '**Required Before Mitigation**:',
            ...missingEvidence.map((m) => `- \`${m}\``),
          ].join('\n'),
        };
      }

      return {
        id: 'k8s-oomkilled',
        domain: 'Kubernetes Memory / OOM',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: `SEV-1: Kubernetes Pod OOMKilled (Exit 137) in ${workspaceName}`,
        severity: 'sev1',
        queryBoost: 'OOMKilled 137 memory limit cgroup killed container',
        runbookBoost: 'oom memory limit resources rollback kubernetes heap',
        hypothesisSummary: hasLimitOrHeapConfig
          ? 'Container RSS exceeded its configured Kubernetes memory limit, triggering kernel cgroup OOM killer termination (exit code 137).'
          : 'Immediate termination mechanism proven: kernel cgroup OOM killer terminated the container (OOMKilled / exit code 137). Underlying Pod YAML limit value and heap growth cause remain unverified from logs alone.',
        causalChainDetails: `Parsed ${signals.errorLines.length} error events across ${docCount} artifact(s). Triggering signature(s):\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Immediate termination verified: Kernel OOM killer sent SIGKILL (exit code 137) on cgroup memory limit breach',
          hasLimitOrHeapConfig
            ? 'Pod memory limits / heap configuration corroborated in artifacts'
            : 'Underlying trigger note: Pod YAML resources.limits.memory and heap profile are absent from logs alone',
        ],
        verificationSummary:
          'Verified OOMKilled / exit code 137 and memory cgroup termination directly in kernel/kubelet logs.',
        verificationDetails: hasLimitOrHeapConfig
          ? 'Confirmed OOM signature and Pod limit/heap metadata across uploaded artifacts.'
          : 'Confirmed immediate OOMKilled (exit 137) termination mechanism; Pod YAML resources.limits.memory and application heap growth trigger remain unverified.',
        verificationFindings: [
          'Primary termination mechanism verified: OOMKilled / cgroup memory limit breach (137)',
          hasLimitOrHeapConfig
            ? 'Memory limit / heap configuration verified'
            : 'Pod YAML limits & heap dump absent — inspect pod spec before tuning limits',
        ],
        mitigationSummary:
          'Inspect pod spec (`kubectl describe pod`) first; raise memory limits or cap runtime heap (`GOMEMLIMIT` / `--max-old-space-size`), and check recent releases if RSS climbed post-deploy.',
        mitigationDetails:
          '1. Inspect last termination reason & configured container limits:\n   `kubectl describe pod -l app=<service> -n <namespace>`\n2. Capture heap profile or raise `resources.limits.memory` / set runtime heap ceiling (`--max-old-space-size` or `GOMEMLIMIT` at 80% of limit).\n3. Roll back any recent deployment confirmed to introduce unbounded buffering.',
        mitigationFindings: [
          'Prevents CrashLoopBackOff cascade from repeated SIGKILL 137 restarts',
          'Separates proven OOM termination (exit 137) from unverified heap growth source',
        ],
        answerMarkdown: [
          `### Incident Assessment: SEV-1 — Kubernetes Pod \`OOMKilled\` (Exit Code 137)`,
          '',
          `**Root Cause (Termination Mechanism)**: Kernel/kubelet logs in \`${workspaceName}\` confirm the container was terminated by Linux memory cgroup enforcement (\`OOMKilled\`, exit code \`137\`).`,
          ...(hasLimitOrHeapConfig
            ? []
            : [
                '',
                '**Scope Boundary**: The log proves memory cgroup termination (`exit 137`), while the exact Pod `resources.limits.memory` spec and why process RSS spiked are unverified without the Pod YAML manifest or a heap profile.',
              ]),
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          '',
          '**Immediate Next Steps**:',
          '1. Confirm configured pod limits & events (read-only): `kubectl describe pod -l app=<service> -n <namespace>`',
          '2. Increase `resources.limits.memory` (or cap runtime heap via `GOMEMLIMIT` / `--max-old-space-size` at ~80% of container limit) after checking the pod spec.',
          '3. Inspect recent releases or heap dumps to isolate the allocation spike.',
        ].join('\n'),
      };
    },
  },
  {
    id: 'k8s-crashloop',
    domain: 'Kubernetes CrashLoop / Probes',
    patterns: [
      /\bcrashloopbackoff\b/i,
      /\bback-off restarting failed container\b/i,
      /\b(readiness|liveness) probe failed\b/i,
    ],
    build: ({ workspaceName, combinedText, signals, matchedSnippets, peakLatency }) => {
      const hasProbeOrExitCause =
        /\b(readiness|liveness) probe failed\b/i.test(combinedText) ||
        /\b(exit code \d+|panic:|segfault|econnrefused|bind: address already in use)\b/i.test(
          combinedText
        );

      if (!hasProbeOrExitCause) {
        const hasCrashLoopToken = /\bcrashloopbackoff\b/i.test(combinedText);
        const restartLabel = hasCrashLoopToken
          ? '`CrashLoopBackOff` restart events'
          : 'pod restart events in the matched log lines';
        const missingEvidence = [
          'Previous container stdout/stderr (`kubectl logs <pod> --previous`)',
          'Kubelet probe failure details (`kubectl describe pod`)',
        ];
        return {
          id: 'k8s-crashloop',
          domain: 'Kubernetes CrashLoop / Probes',
          evidenceSufficiency: 'symptom_only',
          missingEvidence,
          sessionTitle: hasCrashLoopToken
            ? `SEV-2: CrashLoopBackOff Symptom Observed in ${workspaceName} (Insufficient Evidence)`
            : `SEV-2: Pod Restart / Probe Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
          severity: 'sev2',
          queryBoost: 'CrashLoopBackOff back-off restarting failed container',
          runbookBoost: 'crashloop logs previous container',
          hypothesisSummary: `Symptom observed in the matched log lines (${restartLabel}), without container stderr or probe failure details explaining why the container exited.`,
          causalChainDetails: `Matched restart symptom lines:\n${matchedSnippets.join('\n')}`,
          hypothesisFindings: [
            `Observed ${restartLabel}; container exit reason and stderr logs are absent`,
          ],
          verificationSummary:
            'Insufficient evidence: container restarts in the matched log lines are a symptom; container exit reason is missing.',
          verificationDetails: `Missing artifacts:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
          verificationFindings: [`Missing evidence: ${missingEvidence.join(', ')}`],
          mitigationSummary:
            'Collect previous container logs before modifying probe settings or rolling back.',
          mitigationDetails: `Read-only diagnostic collection only:\n- \`kubectl logs <pod> --previous -n <namespace>\``,
          mitigationFindings: ['Production changes withheld until container exit logs are inspected'],
          answerMarkdown: [
            `### Symptom Observed: ${hasCrashLoopToken ? '`CrashLoopBackOff`' : 'Pod Restart / Probe Failure'} in \`${workspaceName}\` (Insufficient Evidence)`,
            '',
            `**Status**: The matched log lines confirm ${restartLabel}, but do not include container stderr or exit details explaining the root failure.`,
            '',
            '**Observed Evidence**:',
            ...matchedSnippets.map((line) => `- \`${line}\``),
            '',
            '**Required Before Mitigation**:',
            ...missingEvidence.map((m) => `- ${m}`),
          ].join('\n'),
        };
      }

      return {
        id: 'k8s-crashloop',
        domain: 'Kubernetes CrashLoop / Probes',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: `SEV-1: Pod CrashLoopBackOff / Health Probe Failure in ${workspaceName}`,
        severity: 'sev1',
        queryBoost: 'CrashLoopBackOff readiness liveness probe failed back-off restarting',
        runbookBoost: 'crashloop readiness liveness startup probe rollback',
        hypothesisSummary:
          'Containers failed startup/probe or entrypoint execution per the matched kubelet log lines, triggering container restarts.',
        causalChainDetails: `Detected probe/restart failures${peakLatency ? ` (peak latency ${peakLatency}ms)` : ''}:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Kubelet terminated or unrouted pods after repeated probe or entrypoint failures',
          `Observed ${signals.errorLines.length} error lines and ${signals.warnLines.length} warnings`,
        ],
        verificationSummary:
          'Verified probe/exit failure events directly in the matched log lines.',
        verificationDetails:
          'Probe/exit details explain endpoint removal and container restart backoff.',
        verificationFindings: ['Confirmed kubelet probe/exit failure event in matched log lines'],
        mitigationSummary:
          'Inspect previous container crash logs, relax aggressive probe thresholds, or roll back broken config/env vars.',
        mitigationDetails:
          '1. Read previous container stderr before restart:\n   `kubectl logs <pod> --previous -n <namespace>`\n2. Verify startup dependencies/env secrets and add a `startupProbe` or raise `initialDelaySeconds`.\n3. Roll back Deployment if startup failure began with a recent rollout.',
        mitigationFindings: [
          'Captures exact exit stack trace via `--previous` before pod rotation',
        ],
        answerMarkdown: [
          `### Incident Assessment: Kubernetes Probe / Startup Failure`,
          '',
          `**Root Cause**: The matched log lines in \`${workspaceName}\` show kubelet probe failures or container startup exit causes driving restarts.`,
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          '',
          '**Immediate Action**:',
          '1. Inspect last container exit output: `kubectl logs <pod> --previous -n <namespace>`',
          '2. Check missing ConfigMap/Secret keys or adjust `startupProbe` / `initialDelaySeconds`.',
        ].join('\n'),
      };
    },
  },
  {
    id: 'k8s-imagepull',
    domain: 'Kubernetes Registry / ImagePull',
    patterns: [/\bimagepullbackoff\b/i, /\berrimagepull\b/i, /\bmanifest unknown\b/i],
    build: ({ workspaceName, combinedText, matchedSnippets }) => {
      const hasPullBackOff = /\bimagepullbackoff\b/i.test(combinedText);
      const isEcr = /\becr\b/i.test(combinedText);
      return {
        id: 'k8s-imagepull',
        domain: 'Kubernetes Registry / ImagePull',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: `SEV-2: ${hasPullBackOff ? 'ImagePullBackOff' : 'Container Image Pull'} / Registry Failure in ${workspaceName}`,
        severity: 'sev2',
        queryBoost: 'ImagePullBackOff ErrImagePull manifest unknown repository pull',
        runbookBoost: 'imagepullbackoff ecr registry secret tag',
        hypothesisSummary:
          'Nodes cannot pull the target container image manifest or lack registry credentials per the matched log lines.',
        causalChainDetails: `Image pull errors found:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Container runtime rejected image pull per the matched registry/manifest log lines',
        ],
        verificationSummary: 'Confirmed image pull / manifest failure in the matched log lines.',
        verificationDetails:
          'Failure occurs prior to container start; application code is not yet executing.',
        verificationFindings: ['Isolated failure to container image pull stage'],
        mitigationSummary:
          'Verify the target image tag exists in the container registry, check pull credentials, and restore last known good tag.',
        mitigationDetails:
          '1. Verify image URI & tag in the container registry\n2. Refresh `imagePullSecrets` or node pull role permissions\n3. Pin Deployment back to the prior verified digest.',
        mitigationFindings: ['Zero code changes required; fixes scheduling immediately'],
        answerMarkdown: [
          `### Incident Assessment: ${hasPullBackOff ? '`ImagePullBackOff`' : 'Container Image Pull Failure'} in \`${workspaceName}\``,
          '',
          `**Root Cause**: The matched log lines show kubelet failed to fetch the target image manifest or authenticate to the ${isEcr ? 'ECR ' : ''}container registry.`,
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
        ].join('\n'),
      };
    },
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
    isTriggered: ({ combinedText, peakLatency }) => {
      const lines = combinedText.split(/\r?\n/);
      const hasTimeoutLine = lines.some((l) => hasPositiveFailureEvidence(l, /\btask timed out\b/i));
      const initMatch = combinedText.match(/\bInit Duration:\s*(\d+(?:\.\d+)?)\s*ms/i) ??
        combinedText.match(/"Init Duration"\s*:\s*(\d+(?:\.\d+)?)/i);
      const initMs = initMatch ? Number(initMatch[1]) : 0;
      return hasTimeoutLine || peakLatency >= 5000 || initMs >= 3000;
    },
    build: ({ workspaceName, query, combinedText, signals, matchedSnippets, peakLatency }) => {
      const initMatch = combinedText.match(/\bInit Duration:\s*(\d+(?:\.\d+)?)\s*ms/i) ??
        combinedText.match(/"Init Duration"\s*:\s*(\d+(?:\.\d+)?)/i);
      const billedMatch = combinedText.match(/\bBilled Duration:\s*(\d+(?:\.\d+)?)\s*ms/i) ??
        combinedText.match(/\bDuration:\s*(\d+(?:\.\d+)?)\s*ms/i) ??
        combinedText.match(/"Billed Duration"\s*:\s*(\d+(?:\.\d+)?)/i);

      const initMs = initMatch ? Number(initMatch[1]) : 0;
      const totalMs = billedMatch ? Number(billedMatch[1]) : peakLatency;
      const coldStartDominant = initMs > 0 && totalMs > 0 && initMs / totalMs >= 0.5;

      const hasVpcEvidence =
        /\b(vpc flow|nat gateway|nat-gw|packet drop|dropped packets|eni-|route table)\b/i.test(
          combinedText
        );
      const asksVpcOrNat = /\b(vpc|nat|packet)\b/i.test(query);
      const hasDownstreamErrorCause =
        /\b(econnrefused|etimedout|enotfound|eai_again|connecttimeout|sockettimedout|throttlingexception|rate exceeded|deadlock|pool exhausted)\b/i.test(
          combinedText
        );

      const isCausalSupported =
        hasVpcEvidence ||
        (!asksVpcOrNat && (hasDownstreamErrorCause || coldStartDominant));

      if (!isCausalSupported) {
        const missingEvidence: string[] = [];
        if (asksVpcOrNat && !hasVpcEvidence) {
          missingEvidence.push('VPC Flow Logs and NAT Gateway drop / port-allocation metrics');
        }
        missingEvidence.push(
          'Application handler / SDK error logs showing which downstream call blocked before timeout',
          'AWS X-Ray trace or downstream service telemetry'
        );

        const initNote =
          initMs > 0 && totalMs > 0
            ? `\`Init Duration\` (${initMs}ms) accounts for ${((initMs / totalMs) * 100).toFixed(1)}% of ${totalMs}ms total duration, so cold start does not explain the full hang.`
            : 'No dominant cold-start duration or handler exception was logged prior to the ceiling.';

        return {
          id: 'aws-lambda-timeout',
          domain: 'AWS Lambda / CloudWatch Execution',
          evidenceSufficiency: 'symptom_only',
          missingEvidence,
          sessionTitle: `SEV-2: AWS Lambda Timeout Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
          severity: 'sev2',
          queryBoost: 'Task timed out Init Duration Billed Duration Duration RequestId lambda',
          runbookBoost: 'lambda vpc flow logs x-ray downstream timeout',
          hypothesisSummary: `Symptom observed: Lambda execution hit the timeout ceiling${peakLatency ? ` (${peakLatency}ms)` : ''}, but CloudWatch START/END/REPORT lines alone do not isolate the blocking call or prove VPC NAT packet drops.`,
          causalChainDetails: `CloudWatch Lambda timeout symptom lines (${signals.structuredRecordsParsed} structured records):\n${matchedSnippets.join('\n')}\n${initNote}`,
          hypothesisFindings: [
            `Symptom verified: Task timed out ceiling reached${peakLatency ? ` (${peakLatency}ms)` : ''}`,
            initNote,
            asksVpcOrNat && !hasVpcEvidence
              ? 'VPC NAT hypothesis UNVERIFIED: no VPC Flow Logs or NAT Gateway metrics present'
              : 'Downstream / handler blocking cause absent from logs',
          ],
          verificationSummary:
            'Insufficient evidence: CloudWatch confirms the timeout symptom only; underlying cause (VPC NAT vs. downstream I/O vs. handler loop) cannot be verified without missing telemetry.',
          verificationDetails: `Refused fail-closed.\nMissing evidence:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
          verificationFindings: [
            'Timeout ceiling breach verified as a symptom only',
            `Missing evidence: ${missingEvidence.join(', ')}`,
          ],
          mitigationSummary:
            'Do NOT change VPC routing, memory limits, or function timeouts blindly. Collect VPC Flow Logs, X-Ray traces, or pre-timeout SDK logs first.',
          mitigationDetails: `Read-only diagnostic collection only (no production-changing commands emitted):\n${missingEvidence.map((m) => `- Collect \`${m}\``).join('\n')}`,
          mitigationFindings: [
            'Production config/VPC/timeout changes withheld under symptom-only gate',
            `Required telemetry: ${missingEvidence.join(', ')}`,
          ],
          answerMarkdown: [
            `### Symptom Observed: AWS Lambda Timeout in \`${workspaceName}\` (Insufficient Evidence)`,
            '',
            `**Status: Insufficient Evidence for Root Cause** — The matched log lines confirm the invocation hit its execution ceiling${peakLatency ? ` (\`${peakLatency}ms\`)` : ''}, which is a **symptom**, not a root cause. ${initNote}`,
            '',
            ...(asksVpcOrNat && !hasVpcEvidence
              ? [
                  '**VPC / NAT Assessment**: **Untested / Cannot Verify** — uploaded logs contain zero VPC Flow Logs or NAT Gateway metrics, so packet drops cannot be confirmed or ruled out.',
                  '',
                ]
              : []),
            '**Observed Evidence**:',
            ...matchedSnippets.map((line) => `- \`${line}\``),
            '',
            '**Required Evidence Before Production Changes**:',
            ...missingEvidence.map((m) => `- \`${m}\``),
          ].join('\n'),
        };
      }

      return {
        id: 'aws-lambda-timeout',
        domain: 'AWS Lambda / CloudWatch Execution',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: `SEV-1: AWS Lambda Timeout / Init Cold-Start Stall in ${workspaceName}`,
        severity: 'sev1',
        queryBoost: 'Task timed out Init Duration Billed Duration Duration RequestId lambda',
        runbookBoost: 'lambda timeout vpc cold start memory provisioned concurrency',
        hypothesisSummary: coldStartDominant
          ? `Lambda Init Duration (${initMs}ms of ${totalMs}ms) consumed over half the invocation budget before handler completion.`
          : `Lambda invocation exceeded its configured execution timeout${peakLatency ? ` (observed ${peakLatency}ms)` : ''} with corroborated downstream/network stall signals.`,
        causalChainDetails: `CloudWatch Lambda execution signals (${signals.structuredRecordsParsed} structured JSON records):\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          `Detected Lambda timeout with corroborated causal evidence${peakLatency ? ` (peak ${peakLatency}ms)` : ''}`,
          `Total error lines parsed: ${signals.errorLines.length}`,
        ],
        verificationSummary:
          'Confirmed Lambda Task timed out alongside corroborated cold-start/downstream/VPC causal evidence.',
        verificationDetails:
          'Corroborating telemetry isolates the blocking phase prior to hitting the function timeout ceiling.',
        verificationFindings: [
          'CloudWatch execution log + causal telemetry verified',
        ],
        mitigationSummary:
          'Set bounded SDK timeouts below Lambda timeout, remediate the verified VPC/downstream stall, or adjust Provisioned Concurrency.',
        mitigationDetails:
          '1. Enforce client timeouts strictly below Lambda timeout on verified failing calls.\n2. Remediate verified VPC/NAT or cold-start bottleneck.',
        mitigationFindings: [
          'Prevents silent 504/retry storms caused by corroborated blocking dependency',
        ],
        answerMarkdown: [
          `### Incident Assessment: AWS Lambda \`Task timed out\` / Latency Surge`,
          '',
          `**Root Cause**: CloudWatch logs in \`${workspaceName}\` confirm Lambda invocations hit the execution timeout ceiling${peakLatency ? ` (peak \`${peakLatency}ms\`)` : ''} with corroborated causal signals.`,
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          '',
          '**Immediate Action**:',
          '1. Bound failing downstream SDK timeouts below the Lambda function timeout.',
          '2. Apply targeted fix for the verified cold-start / VPC / downstream stall.',
        ].join('\n'),
      };
    },
  },
  {
    id: 'aws-throttling',
    domain: 'AWS Throttling / Quota',
    patterns: [
      /\bprovisionedthroughputexceededexception\b/i,
      /\bthrottlingexception\b/i,
      /\bthroughput exceeds the current capacity\b/i,
      /\brate exceeded\b/i,
    ],
    build: ({ workspaceName, combinedText, signals, matchedSnippets }) => {
      const isDynamo = /\b(dynamodb|provisionedthroughputexceededexception|wcu|rcu|hot partition)\b/i.test(
        combinedText
      );
      return {
        id: 'aws-throttling',
        domain: isDynamo ? 'AWS Throttling / DynamoDB Quota' : 'AWS Throttling / Quota',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: isDynamo
          ? `SEV-1: AWS Throttling / DynamoDB Capacity Exhaustion in ${workspaceName}`
          : `SEV-1: AWS API Throttling / Quota Exhaustion in ${workspaceName}`,
        severity: 'sev1',
        queryBoost: 'ProvisionedThroughputExceededException ThrottlingException 429 capacity rate exceeded',
        runbookBoost: 'dynamodb throttling backoff on-demand quota burst',
        hypothesisSummary: isDynamo
          ? 'Requests are failing due to DynamoDB provisioned capacity / throttling errors reflected in the matched log lines.'
          : 'Requests are failing due to rate/throttling quota rejections reflected in the matched log lines.',
        causalChainDetails: `Throttling errors matched (${signals.errorLines.length} error lines):\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Target service rejected requests exceeding provisioned throughput or rate quota in matched log lines',
        ],
        verificationSummary: 'Confirmed explicit throttling / quota rejection lines in uploaded artifacts.',
        verificationDetails:
          'Throttling signals in the matched log lines isolate capacity/rate limits rather than syntax errors.',
        verificationFindings: ['Throttling / capacity rejection confirmed in matched log lines'],
        mitigationSummary: isDynamo
          ? 'Switch table to On-Demand (or raise WCU/RCU), enable SDK adaptive retries with jittered backoff, and check partition distribution.'
          : 'Inspect service quota limits, enable SDK adaptive retries with jittered backoff, and smooth request bursts.',
        mitigationDetails: isDynamo
          ? '1. Check CloudWatch Contributor Insights for hot partition keys.\n2. Raise provisioned capacity or switch table to On-Demand billing mode.\n3. Verify AWS SDK `maxAttempts` & exponential backoff with jitter.'
          : '1. Inspect account/API rate quota utilization.\n2. Enforce exponential backoff with jitter and client-side rate limiting.',
        mitigationFindings: ['Relieves throttling pressure without introducing unverified config changes'],
        answerMarkdown: [
          `### Incident Assessment: AWS Throttling / Capacity Exhaustion (\`${workspaceName}\`)`,
          '',
          '**Root Cause**: The matched log lines show service requests exceeded rate or capacity quotas.',
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
        ].join('\n'),
      };
    },
  },
  {
    id: 'aws-iam-denied',
    domain: 'AWS IAM Authorization',
    patterns: [/\baccessdeniedexception\b/i, /\bis not authorized to perform\b/i],
    build: ({ workspaceName, matchedSnippets }) => ({
      id: 'aws-iam-denied',
      domain: 'AWS IAM Authorization',
      evidenceSufficiency: 'causal',
      missingEvidence: [],
      sessionTitle: `SEV-2: AWS IAM AccessDeniedException in ${workspaceName}`,
      severity: 'sev2',
      queryBoost: 'AccessDeniedException authorized perform iam policy role',
      runbookBoost: 'iam policy accessdenied role kms s3 dynamodb',
      hypothesisSummary:
        'Workload execution role lacks an explicit IAM or resource-policy permission for the denied API action in the matched log lines.',
      causalChainDetails: `Authorization failures:\n${matchedSnippets.join('\n')}`,
      hypothesisFindings: [
        'Authorization denial logged on service call in the matched log lines',
      ],
      verificationSummary: 'Confirmed IAM authorization denial directly in the matched log lines.',
      verificationDetails: 'Deterministic IAM denial requires policy alignment rather than retries.',
      verificationFindings: ['Verified authorization denial in matched log lines'],
      mitigationSummary:
        'Grant the missing least-privilege IAM action for the exact principal, action, and resource named in the matched log lines.',
      mitigationDetails:
        '1. Extract the denied action and resource ARN from the matched log lines.\n2. Update IAM execution role / resource policy to allow the required least-privilege action.\n3. Confirm CloudTrail authorization errors clear.',
      mitigationFindings: ['Eliminates non-retryable authorization failures'],
      answerMarkdown: [
        `### Incident Assessment: AWS IAM Authorization Denial`,
        '',
        `**Root Cause**: Workload in \`${workspaceName}\` is missing an IAM, SCP, or resource-based permission for the call shown in the matched log lines.`,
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
      /\bPGPoolExhaustedError\b/i,
      /\bquery_wait_timeout\b/i,
      /\bcl_waiting\s*[=:]\s*[1-9]\d*/i,
      /\bpgbouncer\b.*\b(?:exhausted|saturated|timeout|deadlock|fatal|exceeded)\b/i,
    ],
  build: ({ workspaceName, combinedText, signals, matchedSnippets }) => {
      const hasPositiveDbCauseLine = (line: string): boolean => {
        if (!line.trim()) return false;

        // 1. Non-zero blocking/blocked PIDs (rejects 0, none, null, or negated clauses)
        const hasBlockingPid =
          hasPositiveFailureEvidence(line, /\bblocked_pid\s*[=:]\s*[1-9]\d*\b/i) ||
          hasPositiveFailureEvidence(line, /\bblocking_pid\s*[=:]\s*[1-9]\d*\b/i);

        // 2. Positive idle-in-transaction count (> 0) or non-negated state with session PID
        const hasIdleInTx =
          hasPositiveFailureEvidence(line, /\b[1-9]\d*\s+idle[ _-]in[ _-]transaction\b/i) ||
          (/\bstate\s*[=:]\s*['"]?idle in transaction['"]?/i.test(line) &&
            /\b(?:pid|session_id|backend_pid)\s*[=:]\s*[1-9]\d*\b/i.test(line) &&
            hasPositiveFailureEvidence(line, /\bidle in transaction\b/i));

        // 3. Slow SQL: DML/DQL statement paired with long duration (>=100ms or >=1s) on the same line
        const hasSqlStatement = /\b(?:SELECT|UPDATE|INSERT|DELETE)\b/i.test(line);
        const hasLongDurationSameLine =
          /(?:duration|duration_ms|mean_exec_ms)\s*[:=]\s*(?:[1-9]\d{2,}(?:\.\d+)?\s*(?:ms)?|[1-9]\d*(?:\.\d+)?\s*s)\b/i.test(
            line
          );
        const hasSlowSqlSameLine =
          hasSqlStatement &&
          hasLongDurationSameLine &&
          hasPositiveFailureEvidence(line, /\b(?:SELECT|UPDATE|INSERT|DELETE)\b/i);

        // 4. Non-none wait_event/wait_event_type or non-zero seq_scan / non-negated slow query flag
        const hasActiveWaitEvent = hasPositiveFailureEvidence(
          line,
          /\bwait_event(?:_type)?\s*[=:]\s*(?!(?:none|null|nil|0|false|ok|n\/a)\b)[a-z][a-z0-9_]*\b/i
        );
        const hasNonZeroScanOrSlowFlag =
          hasPositiveFailureEvidence(line, /\bseq_scan(?:_rows)?\s*[=:]\s*[1-9]\d*\b/i) ||
          hasPositiveFailureEvidence(
            line,
            /\b(?:slow query|long[- ]running query|unindexed query)\b/i
          );

        return (
          hasBlockingPid ||
          hasIdleInTx ||
          hasSlowSqlSameLine ||
          hasActiveWaitEvent ||
          hasNonZeroScanOrSlowFlag
        );
      };

      const hasBlockerOrActivityEvidence = combinedText
        .split(/\r?\n/)
        .some(hasPositiveDbCauseLine);

      if (!hasBlockerOrActivityEvidence) {
        const missingEvidence = [
          'Blocking SQL statements and pg_stat_activity snapshot (active vs idle-in-transaction)',
          'Database max_connections and application/PgBouncer pool configuration metrics',
          'Slow-query execution durations or recent release/migration diff',
        ];
        const isPgBouncerText = /\b(pgbouncer|PGPoolExhaustedError|cl_waiting|query_wait_timeout)\b/i.test(
          combinedText
        );
        return {
          id: 'db-lock-pool',
          domain: 'Database Locks / Connection Pool',
          evidenceSufficiency: 'symptom_only',
          missingEvidence,
          sessionTitle: `SEV-2: Database / Pool Contention Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
          severity: 'sev2',
          queryBoost: 'pg_stat_activity wait_event_type slow query blocking statement',
          runbookBoost: 'pg_stat_activity max_connections deadlock trace',
          hypothesisSummary: `Symptom observed in the matched log lines${isPgBouncerText ? ' (connection-pool wait/exhaustion signals)' : ''}, without blocking SQL statements, pg_stat_activity rows/locks, or slow-query execution timings needed to verify why saturation occurred.`,
          causalChainDetails: `Matched contention symptom lines (${signals.errorLines.length} error line(s)):\n${matchedSnippets.join('\n')}`,
          hypothesisFindings: [
            `Matched log lines: ${matchedSnippets.join(' | ')}`,
            'Insufficient evidence: blocking SQL, pg_stat_activity lock rows, and slow-query durations are absent (queue counts like cl_waiting or pool errors alone are symptoms, not causal proof)',
          ],
          verificationSummary:
            'Insufficient evidence: the matched log lines document downstream database/pool contention symptoms without blocking SQL or pg_stat_activity cause proof.',
          verificationDetails: `Refused fail-closed.\nMatched lines:\n${matchedSnippets.map((l) => `- ${l}`).join('\n')}\nMissing evidence:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
          verificationFindings: [
            'Pool / database symptom lines verified without causal SQL or pg_stat_activity proof',
            `Missing evidence: ${missingEvidence.join(', ')}`,
          ],
          mitigationSummary:
            'Do NOT alter max_connections or bounce database connections blindly. Collect `pg_stat_activity` blocker rows and slow SQL statement logs first.',
          mitigationDetails: `Read-only diagnostic collection only (no production-changing commands emitted):\n${missingEvidence.map((m) => `- Collect \`${m}\``).join('\n')}`,
          mitigationFindings: [
            'Production DB parameter / restart commands withheld under symptom-only gate',
            `Required telemetry: ${missingEvidence.join(', ')}`,
          ],
          answerMarkdown: [
            `### Symptom Observed: Database / Pool Contention in \`${workspaceName}\` (Insufficient Evidence)`,
            '',
            '**Status: Insufficient Evidence for Root Cause** — The matched log lines show database or connection-pool contention symptoms (including any queue counts such as `cl_waiting` or pool exhaustion errors), which do not prove *why* the pool saturated without blocking SQL, `pg_stat_activity` rows/locks, or slow-query timings.',
            '',
            '**Observed Evidence**:',
            ...matchedSnippets.map((line) => `- \`${line}\``),
            '',
            '**Required Evidence Before Production Changes**:',
            ...missingEvidence.map((m) => `- \`${m}\``),
          ].join('\n'),
        };
      }

      const isPgBouncer = /\b(pgbouncer|PGPoolExhaustedError|cl_waiting|query_wait_timeout)\b/i.test(
        combinedText
      );

      return {
        id: 'db-lock-pool',
        domain: 'Database Locks / Connection Pool',
        evidenceSufficiency: 'causal',
        missingEvidence: [],
        sessionTitle: isPgBouncer
          ? `SEV-1: PgBouncer / Database Connection Saturation in ${workspaceName}`
          : `SEV-1: Database Connection Saturation / Contention in ${workspaceName}`,
        severity: 'sev1',
        queryBoost: 'pg_stat_activity wait_event_type slow query statement pgbouncer',
        runbookBoost: 'postgres deadlock connection pool pgbouncer statement_timeout',
        hypothesisSummary:
          'Database pool saturation or lock contention was corroborated by blocking SQL, pg_stat_activity state, or slow-query timings in the matched log lines.',
        causalChainDetails: `Database contention signals (${signals.errorLines.length} errors):\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Detected database/pool contention corroborated by blocking SQL, pg_stat_activity, or slow-query timings in matched log lines',
        ],
        verificationSummary:
          'Verified database/pool contention alongside blocking SQL or pg_stat_activity evidence in the matched log lines.',
        verificationDetails: 'Confirmed database contention pattern with causal SQL/activity context.',
        verificationFindings: ['Verified database contention + causal SQL/activity telemetry'],
        mitigationSummary:
          'Inspect pg_stat_activity blockers, enforce statement_timeout, and route connections through PgBouncer/RDS Proxy.',
        mitigationDetails:
          '1. Query `pg_stat_activity` for `wait_event_type = Lock` or idle-in-transaction sessions.\n2. Route application pools through RDS Proxy / PgBouncer transaction pooling.\n3. Enforce `statement_timeout` & consistent table lock ordering.',
        mitigationFindings: ['Prevents cascading worker exhaustion during traffic spikes'],
        answerMarkdown: [
          `### Incident Assessment: Database / Pool Contention (\`${workspaceName}\`)`,
          '',
          '**Root Cause**: The matched log lines correlate database/pool contention with blocking SQL, `pg_stat_activity`, or slow-query timing evidence.',
          '',
          '**Verified Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
        ].join('\n'),
      };
    },
  },
  {
    id: 'envoy-upstream',
    domain: 'Envoy / Ingress Proxy 5xx',
    patterns: [/\b(502|503|504)\b.*\b(UC|UF|UT|URX|NR)\b/, /\bupstream_reset\b/i],
    build: ({ workspaceName, combinedText, signals, matchedSnippets, peakLatency }) => {
      const hasUpstreamCause =
        /\b(keepalive_timeout|idle_timeout|readyz|worker.*closed|upstream-svc|oomkilled)\b/i.test(
          combinedText
        );

      return {
        id: 'envoy-upstream',
        domain: 'Envoy / Ingress Proxy 5xx',
        evidenceSufficiency: hasUpstreamCause ? 'causal' : 'symptom_only',
        missingEvidence: hasUpstreamCause
          ? []
          : ['Upstream application service logs and keepalive / readiness probe telemetry'],
        sessionTitle: hasUpstreamCause
          ? `SEV-1: Envoy Upstream 5xx Failure in ${workspaceName}`
          : `SEV-2: Envoy Proxy Reset Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: hasUpstreamCause ? 'sev1' : 'sev2',
        queryBoost: '502 503 504 UC UF UT URX upstream_reset envoy',
        runbookBoost: 'envoy upstream reset connection timeout 502 503 504',
        hypothesisSummary: hasUpstreamCause
          ? `Ingress proxy logged upstream reset/timeout flags (${Object.keys(signals.httpStatusCounts).join('/') || '5xx'})${peakLatency ? ` with ${peakLatency}ms peak latency` : ''}, corroborated by upstream socket/keepalive logs.`
          : `Symptom observed: Envoy logged upstream reset flags (${Object.keys(signals.httpStatusCounts).join('/') || '5xx'}), without upstream service logs showing why the backend closed or timed out.`,
        causalChainDetails: `Envoy proxy error entries:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          `HTTP statuses observed: ${Object.entries(signals.httpStatusCounts).map(([k, v]) => `${k} (${v}x)`).join(', ') || '5xx'}`,
          hasUpstreamCause
            ? 'Upstream application socket / keepalive timing evidence present'
            : 'Upstream application logs missing — cannot isolate keepalive mismatch vs backend crash',
        ],
        verificationSummary: hasUpstreamCause
          ? 'Confirmed Envoy proxy errors alongside upstream socket/keepalive evidence in the matched log lines.'
          : 'Insufficient evidence: proxy reset entries in the matched log lines alone do not isolate the upstream cause.',
        verificationDetails: hasUpstreamCause
          ? 'Matched proxy entries and upstream logs isolate proxy-to-upstream connection drops.'
          : 'Missing upstream application logs / keepalive configuration.',
        verificationFindings: [
          hasUpstreamCause
            ? 'Confirmed Envoy flags + upstream evidence directly in log lines'
            : 'Envoy reset flag observed without upstream logs',
        ],
        mitigationSummary: hasUpstreamCause
          ? 'Align upstream HTTP keepalive timeout above Envoy idle_timeout and check connection draining.'
          : 'Collect upstream application stderr and keepalive/readiness configuration before changing Envoy timeouts.',
        mitigationDetails: hasUpstreamCause
          ? '1. Align application HTTP keep-alive timeout strictly higher than Envoy `idle_timeout` to avoid `UC` race resets.\n2. Check upstream service saturation & `/readyz` latency.'
          : 'Read-only diagnostic collection only: inspect upstream service logs and keepalive timeouts.',
        mitigationFindings: [
          hasUpstreamCause
            ? 'Targets exact Envoy response flag cause'
            : 'Production proxy changes withheld until upstream logs are collected',
        ],
        answerMarkdown: hasUpstreamCause
          ? [
              `### Incident Assessment: Envoy Upstream Proxy 5xx (\`${workspaceName}\`)`,
              '',
              '**Root Cause**: The matched Envoy and upstream log lines confirm upstream connection drops or keepalive mismatch.',
              '',
              '**Verified Evidence**:',
              ...matchedSnippets.map((line) => `- \`${line}\``),
            ].join('\n')
          : [
              `### Symptom Observed: Envoy Upstream Reset (\`${workspaceName}\`) — Insufficient Evidence`,
              '',
              '**Status**: The matched Envoy log lines record proxy-layer upstream resets without backend logs explaining why upstream connections dropped.',
              '',
              '**Observed Evidence**:',
              ...matchedSnippets.map((line) => `- \`${line}\``),
            ].join('\n'),
      };
    },
  },
];

export function matchForensicProfile(
  request: AnalyzeIncidentRequest,
  signals: ParsedLogSignals
): ForensicMatch | null {
  const combinedText = request.documents.map((d) => d.content).join('\n');
  const combinedLines = request.documents.flatMap((d) =>
    d.content.split(/\r?\n/).map((line, i) => ({
      fileName: d.fileName,
      lineNum: i + 1,
      text: line.trim(),
    }))
  );

  for (const rule of FORENSIC_RULES) {
    if (rule.isTriggered && !rule.isTriggered({ combinedText, peakLatency: signals.latencyPeaksMs[0] ?? 0 })) {
      continue;
    }

    const matched = combinedLines.filter(
      (entry) =>
        entry.text.length > 0 &&
        rule.patterns.some((rx) => hasPositiveFailureEvidence(entry.text, rx))
    );

    if (matched.length > 0) {
      const matchedSnippets = matched
        .slice(0, 4)
        .map((m) => `${m.fileName}:L${m.lineNum}: ${m.text.slice(0, 140)}`);

      return {
        ...rule.build({
          workspaceName: request.workspaceName,
          query: request.query,
          combinedText,
          signals,
          matchedSnippets,
          peakLatency: signals.latencyPeaksMs[0] ?? 0,
          docCount: request.documents.length,
        }),
        matchedPatterns: rule.patterns,
      };
    }
  }

  return null;
}
