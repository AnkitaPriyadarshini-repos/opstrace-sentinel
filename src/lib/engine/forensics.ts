import { AnalyzeIncidentRequest, IncidentSeverity } from '@/types/opstrace';
import { hasPositiveFailureEvidence } from './negation';
import { ParsedLogSignals } from './parser';
import { DECLARATIVE_SIGNATURE_PACK, DeclarativeSignatureRule } from './signaturePack';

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

function buildPositiveDbCauseCheck(line: string): boolean {
  if (!line.trim()) return false;

  const hasBlockingPid =
    hasPositiveFailureEvidence(line, /\bblocked_pid\s*[=:]\s*[1-9]\d*\b/i) ||
    hasPositiveFailureEvidence(line, /\bblocking_pid\s*[=:]\s*[1-9]\d*\b/i);

  const hasIdleInTx =
    hasPositiveFailureEvidence(line, /\b[1-9]\d*\s+idle[ _-]in[ _-]transaction\b/i) ||
    (/\bstate\s*[=:]\s*['"]?idle in transaction['"]?/i.test(line) &&
      /\b(?:pid|session_id|backend_pid)\s*[=:]\s*[1-9]\d*\b/i.test(line) &&
      hasPositiveFailureEvidence(line, /\bidle in transaction\b/i));

  const hasSqlStatement = /\b(?:SELECT|UPDATE|INSERT|DELETE)\b/i.test(line);
  const hasLongDurationSameLine =
    /(?:duration|duration_ms|mean_exec_ms)\s*[:=]\s*(?:[1-9]\d{2,}(?:\.\d+)?\s*(?:ms)?|[1-9]\d*(?:\.\d+)?\s*s)\b/i.test(
      line
    );
  const hasSlowSqlSameLine =
    hasSqlStatement &&
    hasLongDurationSameLine &&
    hasPositiveFailureEvidence(line, /\b(?:SELECT|UPDATE|INSERT|DELETE)\b/i);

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
}

function buildMatchFromDeclarativeRule(
  rule: DeclarativeSignatureRule,
  ctx: {
    workspaceName: string;
    combinedText: string;
    signals: ParsedLogSignals;
    matchedSnippets: string[];
    peakLatency: number;
    docCount: number;
  }
): ForensicMatch | null {
  const { workspaceName, combinedText, signals, matchedSnippets, peakLatency, docCount } = ctx;
  const matchedSummary = matchedSnippets.slice(0, 2).join('; ');
  const resolvedCause = rule.causeTemplate
    .replace('{workspaceName}', `\`${workspaceName}\``)
    .replace('{matchedSummary}', matchedSummary);
  const cmdBlock =
    rule.readOnlyCommands.length > 0
      ? [
          '',
          '**Read-Only Verification Commands**:',
          '```bash',
          ...rule.readOnlyCommands,
          '```',
        ]
      : [];

  // Telemetry gates separating symptom-only logs from verified causal evidence
  if (rule.telemetryGate === 'k8s_oom_termination') {
    const hasTerminationProof =
      /\boomkilled\b|\bexit(?:\s+code)?[:=]?\s+137\b|\bmemory cgroup out of memory\b/i.test(
        combinedText
      );
    const hasLimitOrHeapConfig =
      /\b(resources\.limits\.memory|limits\.memory|memory:\s*\d+[mg]i|heapdump|pprof|gomemlimit|max-old-space-size)\b/i.test(
        combinedText
      );

    if (!hasTerminationProof) {
      const missingEvidence = [
        'Kubelet container termination status (Reason=OOMKilled / Exit Code 137)',
        'Pod YAML resources.limits.memory specification',
        'Application heap profile or GC allocation telemetry',
      ];
      return {
        id: rule.id,
        domain: rule.domain,
        matchedPatterns: rule.requiredPatterns,
        evidenceSufficiency: 'symptom_only',
        missingEvidence,
        sessionTitle: `SEV-2: Memory Pressure Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: 'sev2',
        queryBoost: rule.queryBoost,
        runbookBoost: rule.runbookBoost,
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
      id: rule.id,
      domain: rule.domain,
      matchedPatterns: rule.requiredPatterns,
      evidenceSufficiency: 'causal',
      missingEvidence: [],
      sessionTitle: `SEV-1: Kubernetes Pod OOMKilled (Exit 137) in ${workspaceName}`,
      severity: 'sev1',
      queryBoost: rule.queryBoost,
      runbookBoost: rule.runbookBoost,
      hypothesisSummary: resolvedCause,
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
        : 'Confirmed immediate OOMKilled (exit 137) termination mechanism; Pod YAML limits and heap growth trigger remain unverified.',
      verificationFindings: [
        'Primary termination mechanism verified: OOMKilled / cgroup memory limit breach (137)',
      ],
      mitigationSummary:
        'Inspect pod spec (`kubectl describe pod`) first; raise memory limits or cap runtime heap (`GOMEMLIMIT` / `--max-old-space-size`).',
      mitigationDetails: rule.readOnlyCommands.join('\n') || 'Inspect pod events and limits.',
      mitigationFindings: ['Separates proven OOM termination (exit 137) from unverified heap growth source'],
      answerMarkdown: [
        `### Incident Assessment: SEV-1 — Kubernetes Pod \`OOMKilled\` (Exit Code 137)`,
        '',
        `**Root Cause (Termination Mechanism)**: ${resolvedCause}`,
        ...(!hasLimitOrHeapConfig
          ? ['', '**Scope Boundary**: Pod `resources.limits.memory` spec and heap growth cause remain unverified from logs alone.']
          : []),
        '',
        '**Verified Evidence**:',
        ...matchedSnippets.map((line) => `- \`${line}\``),
        ...cmdBlock,
      ].join('\n'),
    };
  }

  if (rule.telemetryGate === 'k8s_crashloop_cause') {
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
        id: rule.id,
        domain: rule.domain,
        matchedPatterns: rule.requiredPatterns,
        evidenceSufficiency: 'symptom_only',
        missingEvidence,
        sessionTitle: hasCrashLoopToken
          ? `SEV-2: CrashLoopBackOff Symptom Observed in ${workspaceName} (Insufficient Evidence)`
          : `SEV-2: Pod Restart / Probe Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: 'sev2',
        queryBoost: rule.queryBoost,
        runbookBoost: rule.runbookBoost,
        hypothesisSummary: `Symptom observed in the matched log lines (${restartLabel}), without container stderr or probe failure details explaining why the container exited.`,
        causalChainDetails: `Matched restart symptom lines:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [`Observed ${restartLabel}; container exit reason and stderr logs are absent`],
        verificationSummary:
          'Insufficient evidence: container restarts in the matched log lines are a symptom; container exit reason is missing.',
        verificationDetails: `Missing artifacts:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
        verificationFindings: [`Missing evidence: ${missingEvidence.join(', ')}`],
        mitigationSummary: 'Collect previous container logs before modifying probe settings or rolling back.',
        mitigationDetails: rule.readOnlyCommands.join('\n'),
        mitigationFindings: ['Production changes withheld until container exit logs are inspected'],
        answerMarkdown: [
          `### Symptom Observed: ${hasCrashLoopToken ? '`CrashLoopBackOff`' : 'Pod Restart / Probe Failure'} in \`${workspaceName}\` (Insufficient Evidence)`,
          '',
          `**Status**: The matched log lines confirm ${restartLabel}, but do not include container stderr or exit details explaining the root failure.`,
          '',
          '**Observed Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          ...cmdBlock,
        ].join('\n'),
      };
    }
  }

  if (rule.telemetryGate === 'lambda_timeout_cause') {
    const lines = combinedText.split(/\r?\n/);
    const hasTimeoutMarker = lines.some((line) =>
      hasPositiveFailureEvidence(line, /\btask timed out\b/i)
    );
    const hasPositiveColdStart = lines.some((line) => {
      if (!hasPositiveFailureEvidence(line, /\binit(?:_|\s+)duration[:= ]+(\d+(?:\.\d+)?)\b/i)) {
        return false;
      }
      const match = /\binit(?:_|\s+)duration[:= ]+(\d+(?:\.\d+)?)\b/i.exec(line);
      return Number(match?.[1] ?? 0) >= 800;
    });

    if (!hasTimeoutMarker && !hasPositiveColdStart) {
      return null;
    }

    const hasCausalDetailInLog =
      /\b(?:deadlock|upstream|downstream|psycopg2|pg\.connect|econnrefused|etimedout|epipe|sqlstate|connection pool|dns|tls handshake|socket hang up)\b/i.test(
        combinedText
      );

    if (!hasTimeoutMarker || !hasCausalDetailInLog) {
      const missingEvidence = [
        'Handler exception stack trace or upstream dependency call timing before timeout',
        'VPC NAT Gateway / security-group flow logs if calling external endpoints',
        ...(hasTimeoutMarker && hasPositiveColdStart
          ? ['Runtime initialization breakdown for cold-start Init Duration']
          : []),
      ];
      return {
        id: rule.id,
        domain: rule.domain,
        matchedPatterns: rule.requiredPatterns,
        evidenceSufficiency: 'symptom_only',
        missingEvidence,
        sessionTitle: `SEV-2: AWS Lambda Timeout Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: 'sev2',
        queryBoost: rule.queryBoost,
        runbookBoost: rule.runbookBoost,
        hypothesisSummary: hasTimeoutMarker
          ? `Symptom observed (${peakLatency ? `${peakLatency}ms` : 'timeout'} invocation + REPORT telemetry), without downstream handler error or VPC/NAT logs proving why execution stalled.`
          : 'Lambda execution REPORT metrics observed without a correlated failure or exception.',
        causalChainDetails: `Lambda timeout symptom lines:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          `Observed invocation duration${peakLatency ? ` up to ${peakLatency}ms` : ''}${hasPositiveColdStart ? ' with elevated cold-start Init Duration' : ''}; downstream cause is unverified`,
        ],
        verificationSummary:
          'Insufficient evidence: handler timeout and REPORT metrics confirm the symptom without proving the blocking dependency or VPC/NAT fault.',
        verificationDetails: `Missing artifacts:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
        verificationFindings: [`Missing evidence: ${missingEvidence.join(', ')}`],
        mitigationSummary:
          'Inspect downstream dependency traces and VPC/NAT flow logs before increasing Lambda timeout or provisioned concurrency.',
        mitigationDetails: rule.readOnlyCommands.join('\n'),
        mitigationFindings: ['Production concurrency / VPC changes withheld until cause logs are supplied'],
        answerMarkdown: [
          `### Symptom Observed: AWS Lambda Timeout in \`${workspaceName}\` (Insufficient Evidence)`,
          '',
          `**Status**: The matched log lines show Lambda \`Task timed out\` (${peakLatency ? `${peakLatency}ms` : 'timeout'}), which is a symptom rather than causal proof of VPC NAT, DB, or downstream blocking.`,
          '',
          '**VPC / NAT Assessment**: Unverified (no VPC Flow Logs or NAT Gateway metrics were supplied in this workspace).',
          '',
          '**Observed Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          ...cmdBlock,
        ].join('\n'),
      };
    }
  }

  if (rule.telemetryGate === 'db_pool_activity') {
    const hasBlockerOrActivityEvidence = combinedText.split(/\r?\n/).some(buildPositiveDbCauseCheck);
    if (!hasBlockerOrActivityEvidence) {
      const missingEvidence = [
        'Blocking SQL statements and pg_stat_activity snapshot (active vs idle-in-transaction)',
        'Database max_connections and application/PgBouncer pool configuration metrics',
        'Slow-query execution durations or recent release/migration diff',
      ];
      return {
        id: rule.id,
        domain: rule.domain,
        matchedPatterns: rule.requiredPatterns,
        evidenceSufficiency: 'symptom_only',
        missingEvidence,
        sessionTitle: `SEV-2: Database / Pool Contention Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: 'sev2',
        queryBoost: rule.queryBoost,
        runbookBoost: rule.runbookBoost,
        hypothesisSummary:
          'Symptom observed in the matched log lines (connection-pool wait/exhaustion signals), without blocking SQL statements, pg_stat_activity rows/locks, or slow-query execution timings needed to verify why saturation occurred.',
        causalChainDetails: `Matched contention symptom lines (${signals.errorLines.length} error line(s)):\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          `Matched log lines: ${matchedSnippets.join(' | ')}`,
          'Insufficient evidence: queue counts like cl_waiting or pool errors alone are symptoms, not causal proof',
        ],
        verificationSummary:
          'Insufficient evidence: the matched log lines document downstream database/pool contention symptoms without blocking SQL or pg_stat_activity cause proof.',
        verificationDetails: `Refused fail-closed.\nMissing evidence:\n${missingEvidence.map((m) => `- ${m}`).join('\n')}`,
        verificationFindings: [`Missing evidence: ${missingEvidence.join(', ')}`],
        mitigationSummary:
          'Do NOT alter max_connections or bounce database connections blindly. Collect `pg_stat_activity` blocker rows and slow SQL statement logs first.',
        mitigationDetails: rule.readOnlyCommands.join('\n'),
        mitigationFindings: ['Production DB parameter / restart commands withheld under symptom-only gate'],
        answerMarkdown: [
          `### Symptom Observed: Database / Pool Contention in \`${workspaceName}\` (Insufficient Evidence)`,
          '',
          '**Status: Insufficient Evidence for Root Cause** — Pool queue counts and lock/connection errors alone do not prove *why* saturation occurred without blocking SQL, `pg_stat_activity`, or slow-query timings.',
          '',
          '**Observed Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          ...cmdBlock,
        ].join('\n'),
      };
    }
  }

  if (rule.telemetryGate === 'envoy_upstream_cause') {
    const hasUpstreamCause =
      /\b(keepalive_timeout|idle_timeout|readyz|worker.*closed|upstream-svc|oomkilled)\b/i.test(
        combinedText
      );
    if (!hasUpstreamCause) {
      const missingEvidence = ['Upstream application service logs and keepalive / readiness probe telemetry'];
      return {
        id: rule.id,
        domain: rule.domain,
        matchedPatterns: rule.requiredPatterns,
        evidenceSufficiency: 'symptom_only',
        missingEvidence,
        sessionTitle: `SEV-2: Envoy Proxy Reset Symptom Observed in ${workspaceName} (Insufficient Evidence)`,
        severity: 'sev2',
        queryBoost: rule.queryBoost,
        runbookBoost: rule.runbookBoost,
        hypothesisSummary: `Symptom observed: Envoy logged upstream reset flags (${Object.keys(signals.httpStatusCounts).join('/') || '5xx'}), without upstream service logs showing why the backend closed or timed out.`,
        causalChainDetails: `Envoy proxy error entries:\n${matchedSnippets.join('\n')}`,
        hypothesisFindings: [
          'Upstream application logs missing — cannot isolate keepalive mismatch vs backend crash',
        ],
        verificationSummary:
          'Insufficient evidence: proxy reset entries in the matched log lines alone do not isolate the upstream cause.',
        verificationDetails: 'Missing upstream application logs / keepalive configuration.',
        verificationFindings: ['Envoy reset flag observed without upstream logs'],
        mitigationSummary:
          'Collect upstream application stderr and keepalive/readiness configuration before changing Envoy timeouts.',
        mitigationDetails: rule.readOnlyCommands.join('\n'),
        mitigationFindings: ['Production proxy changes withheld until upstream logs are collected'],
        answerMarkdown: [
          `### Symptom Observed: Envoy Upstream Reset (\`${workspaceName}\`) — Insufficient Evidence`,
          '',
          '**Status**: The matched Envoy log lines record proxy-layer upstream resets without backend logs explaining why upstream connections dropped.',
          '',
          '**Observed Evidence**:',
          ...matchedSnippets.map((line) => `- \`${line}\``),
          ...cmdBlock,
        ].join('\n'),
      };
    }
  }

  const isPgBouncer =
    rule.id === 'db-lock-pool' &&
    /\b(pgbouncer|PGPoolExhaustedError|cl_waiting|query_wait_timeout)\b/i.test(combinedText);
  const resolvedTitle = isPgBouncer
    ? `SEV-1: PgBouncer / Database Connection Saturation in ${workspaceName}`
    : `${rule.severity.toUpperCase()}: ${rule.domain} in ${workspaceName}`;

  // Causal rule matched cleanly
  return {
    id: rule.id,
    domain: rule.domain,
    matchedPatterns: [...rule.requiredPatterns, ...(rule.coRequiredPatterns ?? [])],
    evidenceSufficiency: 'causal',
    missingEvidence: [],
    sessionTitle: resolvedTitle,
    severity: rule.severity,
    queryBoost: rule.queryBoost,
    runbookBoost: rule.runbookBoost,
    hypothesisSummary: resolvedCause,
    causalChainDetails: `Declarative signature \`${rule.id}\` matched across ${matchedSnippets.length} line(s):\n${matchedSnippets.join('\n')}`,
    hypothesisFindings: [`Matched declarative signature ${rule.id}: ${matchedSummary}`],
    verificationSummary: `Verified ${rule.domain} evidence directly in the matched log lines.`,
    verificationDetails: `Matched declarative rule \`${rule.id}\` with ${matchedSnippets.length} cited snippet(s).`,
    verificationFindings: [`Confirmed ${rule.domain} directly in matched log lines`],
    mitigationSummary:
      rule.readOnlyCommands.length > 0
        ? `Run read-only verification first (\`${rule.readOnlyCommands[0]}\`) and verify root cause manually before mutating production.`
        : `Verify ${rule.domain} limits/configuration manually before mutating production.`,
    mitigationDetails:
      rule.readOnlyCommands.length > 0
        ? rule.readOnlyCommands.join('\n')
        : `Verify ${rule.domain} configuration manually.`,
    mitigationFindings: ['Read-only checks emitted first; verify manually before production changes'],
    answerMarkdown: [
      `### Incident Assessment: ${rule.domain} (\`${workspaceName}\`)`,
      '',
      `**Root Cause**: ${resolvedCause}`,
      '',
      '**Verified Evidence**:',
      ...matchedSnippets.map((line) => `- \`${line}\``),
      ...cmdBlock,
    ].join('\n'),
  };
}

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

  for (const rule of DECLARATIVE_SIGNATURE_PACK) {
    if (
      rule.recoveryGuards &&
      rule.recoveryGuards.some((guardRx) => guardRx.test(combinedText))
    ) {
      continue;
    }

    if (
      rule.coRequiredPatterns &&
      !rule.coRequiredPatterns.every((coRx) =>
        combinedLines.some(
          (entry) =>
            entry.text.length > 0 &&
            !rule.negationGuards.some((ng) => ng.test(entry.text)) &&
            hasPositiveFailureEvidence(entry.text, coRx)
        )
      )
    ) {
      continue;
    }

    const matched = combinedLines.filter(
      (entry) =>
        entry.text.length > 0 &&
        !rule.negationGuards.some((ng) => ng.test(entry.text)) &&
        rule.requiredPatterns.some((rx) => hasPositiveFailureEvidence(entry.text, rx))
    );

    if (matched.length >= rule.minLines) {
      const matchedSnippets = matched
        .slice(0, 4)
        .map((m) => `${m.fileName}:L${m.lineNum}: ${m.text.slice(0, 140)}`);

      const built = buildMatchFromDeclarativeRule(rule, {
        workspaceName: request.workspaceName,
        combinedText,
        signals,
        matchedSnippets,
        peakLatency: signals.latencyPeaksMs[0] ?? 0,
        docCount: request.documents.length,
      });
      if (built) {
        return built;
      }
    }
  }

  return null;
}
