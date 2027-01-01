import { ControlVerificationResult, DependencyNode } from '@/lib/incident/verification';
import { formatConfidence, formatLatency, getVerdictDisplayLabel, slugify } from '@/lib/utils';
import {
  CitationExcerpt,
  CoeSectionOverrides,
  IncidentSession,
  TraceStepStatus,
  Workspace,
} from '@/types/opstrace';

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
  sectionOverrides?: CoeSectionOverrides;
}

export interface StructuredPostMortem {
  /** Immutable evidence-backed sections (cannot be edited downstream). */
  lockedMetadataLines: string[];
  lockedRootCauseText: string;
  lockedTimelineText: string;
  lockedCitationsText: string;
  lockedRefutedText: string;
  /** Downstream human-editable sections. */
  defaultExecutiveSummary: string;
  defaultRemediationActions: string;
  defaultPreventionChecklist: string;
}

export function regenerateCoeSection(
  section: keyof CoeSectionOverrides,
  session: IncidentSession,
  variant = 1
): string {
  const missing = session.missingEvidence ?? [];
  const isInsufficient = session.verdict !== 'grounded';
  const mitigationStep = session.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION');

  if (section === 'executiveSummary') {
    if (isInsufficient) {
      return variant % 2 === 1
        ? `Triage halted fail-closed at ${formatConfidence(session.overallConfidence)} confidence for "${session.title}" while missing ${missing.join(', ') || 'upstream telemetry'}. No unverified remediation was run; the trace has been queued for on-call review.`
        : (session.summary || 'Incident investigation halted fail-closed pending missing corroborating telemetry.');
    }
    return variant % 2 === 1
      ? `Deterministic analysis grounded "${session.title}" at ${formatConfidence(session.overallConfidence)} confidence across verified log citations. Mitigation requires manual confirmation against the locked citation block below.`
      : (session.summary || 'Incident investigation grounded via verified OpsTrace Sentinel evidence.');
  }

  if (section === 'remediationActions') {
    if (isInsufficient) {
      return variant % 2 === 1
        ? `- [P0] Collect missing telemetry (${missing.join(', ') || 'upstream DNS/VPC logs'}) via read-only commands before executing restarts.\n- [P0] Keep connection pools and stateful services untouched until positive causal evidence is verified.`
        : `- [P0] Collect missing artifacts (${missing.join(', ') || 'network & upstream logs'}) and re-run OpsTrace fail-closed check.`;
    }
    const baseAction = mitigationStep?.summary || 'Execute verified containment / rollback procedure';
    return variant % 2 === 1
      ? `- [P0] Confirm cited lines live, then run: ${baseAction}\n- [P1] Verify /readyz health & p99 latency recovery against baseline control metrics.`
      : `- [P0] ${baseAction}\n- [P1] Record rollback outcome and monitor error rate stability for 15 minutes.`;
  }

  // preventionChecklist
  if (isInsufficient) {
    return variant % 2 === 1
      ? `- [ ] Automate pre-incident export of ${missing.join(', ') || 'upstream network telemetry'} into incident bundles.\n- [ ] Update on-call runbooks to verify pool utilization numerically before restarting healthy pools.`
      : `- [ ] Close documented runbook gaps (${missing.join(', ') || 'missing telemetry'}) and add read-only diagnostic snippets to starter alerts.`;
  }
  return variant % 2 === 1
    ? `- [ ] Add automated pre-deploy schema/query or canary latency gates catching regressions before 100% rollout.\n- [ ] Pin verified evidence snapshots into post-incident runbooks so future on-call responders avoid blind restarts.`
    : `- [ ] Add automated canary abort threshold on p99 latency & pool saturation.\n- [ ] Enforce CI schema/index verification before production deployment.`;
}

export function buildStructuredPostMortem(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[],
  options?: PostMortemExportOptions
): StructuredPostMortem {
  const rootCauseStep = session.traceSteps.find((s) => s.stage === 'ROOT_CAUSE_HYPOTHESIS');
  const verificationStep = session.traceSteps.find((s) => s.stage === 'VERIFICATION_CHECK');
  const mitigationStep = session.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION');
  const isInsufficient = session.verdict !== 'grounded';
  const refuted = session.refutedHypotheses ?? [];
  const missing = session.missingEvidence ?? [];
  const rejected = session.rejectedCitations ?? [];

  const lockedMetadataLines: string[] = [
    '| Field | Value |',
    '| --- | --- |',
    `| **Workspace** | \`${workspace?.name ?? session.workspaceId}\` (${workspace?.environment ?? 'production'}) |`,
    `| **Severity** | ${session.severity.toUpperCase()} |`,
    `| **Triage Status** | ${session.status} |`,
    `| **Verdict** | ${getVerdictDisplayLabel(session.verdict)} |`,
    `| **Timestamp (UTC)** | ${session.createdAt} |`,
    `| **Trace Latency** | ${formatLatency(session.totalLatencyMs)} |`,
    `| **Confidence Score** | ${formatConfidence(session.overallConfidence)} |`,
  ];

  const rootLines: string[] = [];
  if (isInsufficient) {
    rootLines.push(
      '**Status: Insufficient Evidence** — Verified workspace artifacts do not uniquely confirm a root cause without risking misdiagnosis.'
    );
    if (missing.length > 0) {
      rootLines.push('', '### Required Diagnostic Artifacts Before Mitigation');
      for (const item of missing) {
        rootLines.push(`- \`${item}\``);
      }
    }
    if (mitigationStep) {
      rootLines.push('', '### Safe Next Diagnostic Step', mitigationStep.details || mitigationStep.summary);
    }
  } else {
    rootLines.push(rootCauseStep?.details || rootCauseStep?.summary || 'See trace timeline below.');
    if (verificationStep) {
      rootLines.push('', '### Verification Signals', verificationStep.summary);
      for (const finding of verificationStep.findings) {
        rootLines.push(`- ${finding}`);
      }
    }
  }

  const timelineLines: string[] = [];
  for (const step of session.traceSteps) {
    timelineLines.push(
      `### 0${step.stepOrder}. ${step.title} [${formatPlainStepStatus(step.status)}] (${formatLatency(step.latencyMs)}, ${formatConfidence(step.confidence)} confidence)`
    );
    timelineLines.push(step.summary);
    for (const f of step.findings) {
      timelineLines.push(`- ${f}`);
    }
    timelineLines.push('');
  }

  const citationLines: string[] = [];
  if (citations.length === 0) {
    citationLines.push('_Zero citations passed fail-closed verification._');
  } else {
    for (const cit of citations) {
      const hashTag = cit.snippetHash ? ` · \`${cit.snippetHash}\`` : '';
      const lineIdTag = cit.line_id ? ` (\`${cit.line_id}\`)` : '';
      citationLines.push(
        `### \`${cit.fileName}\` (L${cit.startLine}–L${cit.endLine}${lineIdTag} · ${cit.category} · ${formatConfidence(cit.relevanceScore)} match${hashTag})`
      );
      citationLines.push(`> ${cit.reason}`);
      citationLines.push('```text');
      citationLines.push(cit.excerpt);
      citationLines.push('```', '');
    }
  }
  if (rejected.length > 0) {
    citationLines.push('### Fail-Closed Rejected Citations');
    for (const rej of rejected) {
      citationLines.push(`- \`${rej.fileName}:L${rej.startLine}-L${rej.endLine}\` — ${rej.reason}`);
    }
  }

  const refutedLines: string[] = [];
  if (refuted.length === 0) {
    refutedLines.push('_No candidate hypotheses were contradicted by workspace evidence._');
  } else {
    for (const item of refuted) {
      refutedLines.push(`- **${item.hypothesis}**: ${item.counterEvidence}`);
    }
  }

  const defaultExecutiveSummary =
    session.summary || 'Incident investigation executed via OpsTrace Sentinel.';
  const defaultRemediationActions = regenerateCoeSection('remediationActions', session, 0);
  const defaultPreventionChecklist = regenerateCoeSection('preventionChecklist', session, 0);

  void options;

  return {
    lockedMetadataLines,
    lockedRootCauseText: rootLines.join('\n'),
    lockedTimelineText: timelineLines.join('\n').trim(),
    lockedCitationsText: citationLines.join('\n').trim(),
    lockedRefutedText: refutedLines.join('\n'),
    defaultExecutiveSummary,
    defaultRemediationActions,
    defaultPreventionChecklist,
  };
}

export function buildPostMortemMarkdown(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[],
  options?: PostMortemExportOptions
): string {
  const structured = buildStructuredPostMortem(session, workspace, citations, options);
  const overrides = options?.sectionOverrides;
  const executiveSummary =
    overrides?.executiveSummary?.trim() || structured.defaultExecutiveSummary;
  const remediationActions =
    overrides?.remediationActions?.trim() || structured.defaultRemediationActions;
  const preventionChecklist =
    overrides?.preventionChecklist?.trim() || structured.defaultPreventionChecklist;
  const isInsufficient = session.verdict === 'insufficient_evidence';

  const lines: string[] = [
    `# Correction of Errors (COE): ${session.title}`,
    '',
    '## 1. Incident Summary & Impact',
    ...structured.lockedMetadataLines,
    '',
    '### Executive Summary (Human-Editable)',
    executiveSummary,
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

  lines.push(
    '## 2. Root Cause [Audit-Proof Locked]',
    structured.lockedRootCauseText,
    '',
    '## 3. Detection & Trace Timeline [Audit-Proof Locked]',
    structured.lockedTimelineText,
    '',
    '## 4. Verified Evidence & Line-Range Citations [Audit-Proof Locked]',
    structured.lockedCitationsText,
    '',
    '## 5. Refuted Hypotheses [Audit-Proof Locked]',
    structured.lockedRefutedText,
    '',
    '## 6. Five Whys & Corrective/Preventive Action Items'
  );

  if (isInsufficient) {
    const missing = session.missingEvidence ?? [];
    lines.push(
      '1. **Why did triage halt?** Downstream distinguishing logs (`' +
        (missing.join('`, `') || 'required telemetry') +
        '`) were unavailable in the workspace.',
      '2. **Why were blind mitigations avoided?** Runbook evidence-gating prohibits DB/service restarts without corroborating saturation metrics.',
      ''
    );
  } else {
    lines.push(
      '1. **Why did customers see elevated errors/latency?** Upstream service responses timed out or reset before completion.',
      '2. **Why did the upstream stall?** Application workers saturated shared resource/pool capacity under regression.',
      '3. **Why did the regression reach 100% traffic?** Canary guardrails did not block promotion before saturation.',
      '4. **Why was remediation delayed?** Diagnostic correlation across logs, telemetry, and release diffs required manual triage.',
      '5. **Why can this recur without follow-up?** Missing automated pre-deploy schema/query and telemetry gates.',
      ''
    );
  }

  lines.push(
    '### Remediation Actions',
    remediationActions,
    '',
    '### Prevention Checklist',
    preventionChecklist,
    ''
  );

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
