import { formatConfidence, formatLatency, slugify } from '@/lib/utils';
import { CitationExcerpt, IncidentSession, Workspace } from '@/types/opstrace';

export function buildPostMortemMarkdown(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[]
): string {
  const rootCauseStep = session.traceSteps.find((s) => s.stage === 'ROOT_CAUSE_HYPOTHESIS');
  const verificationStep = session.traceSteps.find((s) => s.stage === 'VERIFICATION_CHECK');
  const mitigationStep = session.traceSteps.find((s) => s.stage === 'ACTIONABLE_MITIGATION');

  const lines: string[] = [
    `# Post-Mortem Report: ${session.title}`,
    '',
    '| Field | Value |',
    '| --- | --- |',
    `| **Workspace** | \`${workspace?.name ?? session.workspaceId}\` (${workspace?.environment ?? 'production'}) |`,
    `| **Severity** | ${session.severity.toUpperCase()} |`,
    `| **Status** | ${session.status} |`,
    `| **Created** | ${session.createdAt} |`,
    `| **Trace Latency** | ${formatLatency(session.totalLatencyMs)} |`,
    `| **Overall Confidence** | ${formatConfidence(session.overallConfidence)} |`,
    '',
    '## 1. Executive Summary',
    session.summary || 'Incident investigation completed via OpsTrace Copilot.',
    '',
    `**Triggering Query**: ${session.query}`,
    '',
    '## 2. Root Cause & Verification',
    rootCauseStep?.details || rootCauseStep?.summary || 'See trace timeline below.',
    '',
  ];

  if (verificationStep) {
    lines.push('### Verification Signals');
    lines.push(verificationStep.summary);
    for (const finding of verificationStep.findings) {
      lines.push(`- ${finding}`);
    }
    lines.push('');
  }

  lines.push('## 3. Reasoning Trace Timeline');
  for (const step of session.traceSteps) {
    lines.push(
      `### 0${step.stepOrder}. ${step.title} (${formatLatency(step.latencyMs)}, ${formatConfidence(step.confidence)} confidence)`
    );
    lines.push(step.summary);
    if (step.findings.length > 0) {
      for (const f of step.findings) {
        lines.push(`- ${f}`);
      }
    }
    lines.push('');
  }

  lines.push('## 4. Cited Evidence');
  if (citations.length === 0) {
    lines.push('_No source excerpts attached._', '');
  } else {
    for (const cit of citations) {
      lines.push(
        `### \`${cit.fileName}\` (L${cit.startLine}–L${cit.endLine} · ${cit.category} · ${formatConfidence(cit.relevanceScore)} match)`
      );
      lines.push(`> ${cit.reason}`);
      lines.push('```text');
      lines.push(cit.excerpt);
      lines.push('```', '');
    }
  }

  lines.push('## 5. Actionable Mitigation & Follow-Up Items');
  if (mitigationStep) {
    lines.push(mitigationStep.details || mitigationStep.summary);
    for (const finding of mitigationStep.findings) {
      lines.push(`- [ ] ${finding}`);
    }
  } else {
    lines.push('- [ ] Confirm mitigation metrics stabilize below SLA thresholds.');
  }
  lines.push('');

  lines.push(
    '## 6. Prevention & Operational Review (Amazon Leadership Principles)',
    '- **Operational Excellence**: Enforce automated pre-promotion checks for non-concurrent schema migrations and readiness-probe timeouts.',
    '- **Customer Obsession**: Prioritize immediate rollback (`< 2m`) to restore customer checkout availability before deep schema remediation.',
    '- **Dive Deep**: Verify downstream dependencies (e.g., `payment-gateway`) alongside database pool metrics before declaring root cause.',
    ''
  );

  return lines.join('\n');
}

export function downloadPostMortemMarkdown(
  session: IncidentSession,
  workspace: Workspace | null,
  citations: CitationExcerpt[]
): void {
  const markdown = buildPostMortemMarkdown(session, workspace, citations);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `opstrace-postmortem-${slugify(session.title).slice(0, 48)}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
