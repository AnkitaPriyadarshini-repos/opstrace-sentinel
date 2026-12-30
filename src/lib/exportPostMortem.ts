import { ControlVerificationResult, DependencyNode } from '@/lib/incident/verification';
import { formatConfidence, formatLatency, getVerdictDisplayLabel, slugify } from '@/lib/utils';
import { CitationExcerpt, IncidentSession, TraceStepStatus, Workspace } from '@/types/opstrace';

function formatPlainStepStatus(status: TraceStepStatus): string {
  switch (status) {
    case 'insufficient_evidence':
      return 'not enough evidence';
    case 'completed':
      return 'completed';
    case 'refuted':
      return 'ruled out';
    case 'running':
      return 'running';
    case 'failed':
      return 'failed';
    case 'pending':
    default:
      return 'pending';
  }
}

export interface PostMortemExportOptions {
  dependencyChain?: DependencyNode[];
  controlVerification?: ControlVerificationResult | null;
}

export function buildPostMortemMarkdown(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[],
  options?: PostMortemExportOptions
): string {
  const rootCauseStep = session.traceSteps.find((s) => s.stage === 'ROOT_CAUSE_HYPOTHESIS');
  const verificationStep = session.traceSteps.find((s) => s.stage === 'VERIFICATION_CHECK');
  const mitigationStep = session.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION');
  const isInsufficient = session.verdict === 'insufficient_evidence';
  const refuted = session.refutedHypotheses ?? [];
  const missing = session.missingEvidence ?? [];
  const rejected = session.rejectedCitations ?? [];

  const lines: string[] = [
    `# Correction of Errors (COE): ${session.title}`,
    '',
    '## 1. Incident Summary & Impact',
    '| Field | Value |',
    '| --- | --- |',
    `| **Workspace** | \`${workspace?.name ?? session.workspaceId}\` (${workspace?.environment ?? 'production'}) |`,
    `| **Severity** | ${session.severity.toUpperCase()} |`,
    `| **Triage Status** | ${session.status} |`,
    `| **Verdict** | ${getVerdictDisplayLabel(session.verdict)} |`,
    `| **Timestamp (UTC)** | ${session.createdAt} |`,
    `| **Trace Latency** | ${formatLatency(session.totalLatencyMs)} |`,
    `| **Confidence Score** | ${formatConfidence(session.overallConfidence)} |`,
    '',
    session.summary || 'Incident investigation executed via OpsTrace Sentinel.',
    '',
    `**Triggering Query**: ${session.query}`,
    '',
  ];

  if (session.confidenceBreakdown) {
    lines.push(
      `**Confidence Computation**: \`${session.confidenceBreakdown.rationale}\``,
      ''
    );
  }

  const dependencyChain = options?.dependencyChain ?? [];
  if (dependencyChain.length > 0) {
    lines.push(
      `**Dependency Path**: ${dependencyChain
        .map((n) => `\`${n.name}\` (${n.status})`)
        .join(' -> ')}`,
      ''
    );
  }

  const controlVerification = options?.controlVerification;
  if (controlVerification) {
    const isSimulatedCheckoutBaseline =
      controlVerification.isSimulatedBaseline || controlVerification.scenarioKey === 'checkout-502';
    const simTag = isSimulatedCheckoutBaseline ? ' *(Simulated demo data)*' : '';
    lines.push(
      `## 1b. Baseline Control Verification (Verify-Before-Promote)${simTag}`,
      `**Verdict**: \`${controlVerification.verdict}\`${simTag}`,
      '',
      controlVerification.summary,
      '',
      '| Metric | Current | Post-Fix Control | Target | Status |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const check of controlVerification.checks) {
      lines.push(
        `| \`${check.metric}\` | ${check.current} | ${check.postFixControl} | ${check.target} | \`${check.status.toUpperCase()}\` |`
      );
    }
    lines.push('');
  }

  lines.push('## 2. Root Cause');
  if (isInsufficient) {
    lines.push(
      '**Status: Insufficient Evidence** — Verified workspace artifacts do not uniquely confirm a root cause without risking misdiagnosis.',
      ''
    );
    if (missing.length > 0) {
      lines.push('### Required Diagnostic Artifacts Before Mitigation');
      for (const item of missing) {
        lines.push(`- \`${item}\``);
      }
      lines.push('');
    }
    if (mitigationStep) {
      lines.push('### Safe Next Diagnostic Step', mitigationStep.details || mitigationStep.summary, '');
    }
  } else {
    lines.push(rootCauseStep?.details || rootCauseStep?.summary || 'See trace timeline below.', '');
    if (verificationStep) {
      lines.push('### Verification Signals', verificationStep.summary);
      for (const finding of verificationStep.findings) {
        lines.push(`- ${finding}`);
      }
      lines.push('');
    }
  }

  lines.push('## 3. Detection & Trace Timeline');
  for (const step of session.traceSteps) {
    lines.push(
      `### 0${step.stepOrder}. ${step.title} [${formatPlainStepStatus(step.status)}] (${formatLatency(step.latencyMs)}, ${formatConfidence(step.confidence)} confidence)`
    );
    lines.push(step.summary);
    if (step.findings.length > 0) {
      for (const f of step.findings) {
        lines.push(`- ${f}`);
      }
    }
    lines.push('');
  }

  lines.push('## 4. Verified Evidence & Line-Range Citations');
  if (citations.length === 0) {
    lines.push('_Zero citations passed fail-closed verification._', '');
  } else {
    for (const cit of citations) {
      const hashTag = cit.snippetHash ? ` · \`${cit.snippetHash}\`` : '';
      const lineIdTag = cit.line_id ? ` (\`${cit.line_id}\`)` : '';
      lines.push(
        `### \`${cit.fileName}\` (L${cit.startLine}–L${cit.endLine}${lineIdTag} · ${cit.category} · ${formatConfidence(cit.relevanceScore)} match${hashTag})`
      );
      lines.push(`> ${cit.reason}`);
      lines.push('```text');
      lines.push(cit.excerpt);
      lines.push('```', '');
    }
  }

  if (rejected.length > 0) {
    lines.push('### Fail-Closed Rejected Citations');
    for (const rej of rejected) {
      lines.push(`- \`${rej.fileName}:L${rej.startLine}-L${rej.endLine}\` — ${rej.reason}`);
    }
    lines.push('');
  }

  lines.push('## 5. Refuted Hypotheses');
  if (refuted.length === 0) {
    lines.push('_No candidate hypotheses were contradicted by workspace evidence._', '');
  } else {
    for (const item of refuted) {
      lines.push(`- **${item.hypothesis}**: ${item.counterEvidence}`);
    }
    lines.push('');
  }

  lines.push('## 6. Five Whys & Corrective/Preventive Action Items');
  if (isInsufficient) {
    lines.push(
      '1. **Why did triage halt?** Downstream distinguishing logs (`' +
        (missing.join('`, `') || 'required telemetry') +
        '`) were unavailable in the workspace.',
      '2. **Why were blind mitigations avoided?** Runbook evidence-gating prohibits DB/service restarts without corroborating saturation metrics.',
      '',
      '| Priority | Type | Action Item | Owner | Status |',
      '| --- | --- | --- | --- | --- |',
      `| P0 | Diagnostic | Collect missing artifacts (${missing.join(', ') || 'network & upstream logs'}) and re-run trace | [On-Call SRE] | Open |`,
      '| P1 | Preventive | Automate collection of edge VPC/DNS/IdP telemetry into incident workspace bundle | [Platform Eng] | Open |',
      ''
    );
  } else {
    lines.push(
      '1. **Why did customers see elevated errors/latency?** Upstream service responses timed out or reset before completion.',
      '2. **Why did the upstream stall?** Application workers saturated shared resource/pool capacity under regression.',
      '3. **Why did the regression reach 100% traffic?** Canary guardrails did not block promotion before saturation.',
      '4. **Why was remediation delayed?** Diagnostic correlation across logs, telemetry, and release diffs required manual triage.',
      '5. **Why can this recur without follow-up?** Missing automated pre-deploy schema/query and telemetry gates.',
      '',
      '| Priority | Type | Action Item | Owner | Status |',
      '| --- | --- | --- | --- | --- |',
      `| P0 | Corrective | ${mitigationStep?.summary || 'Execute verified rollback / containment procedure'} | [On-Call SRE] | Open |`,
      '| P1 | Preventive | Add automated canary abort gate on p99 latency & pool saturation metrics | [Service Owner] | Open |',
      '| P2 | Preventive | Enforce schema/index migration verification in CI before production rollout | [Release Eng] | Open |',
      ''
    );
  }

  return lines.join('\n');
}

export function downloadPostMortemMarkdown(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[],
  options?: PostMortemExportOptions
): void {
  const markdown = buildPostMortemMarkdown(session, workspace, citations, options);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `opstrace-coe-${slugify(session.title).slice(0, 48)}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
