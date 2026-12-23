'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileSearch,
  FlaskConical,
  GitBranch,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  ConfidenceBadge,
  LatencyBadge,
  StepStatusBadge,
} from '@/components/ui/Badge';
import { cn, formatLatency } from '@/lib/utils';
import {
  ConfidenceBreakdown,
  RefutedHypothesis,
  RejectedCitation,
  TraceStage,
  TraceStep,
} from '@/types/opstrace';

interface ReasoningTraceProps {
  steps: TraceStep[];
  totalLatencyMs: number;
  liveElapsedMs: number;
  overallConfidence: number;
  confidenceBreakdown?: ConfidenceBreakdown;
  refutedHypotheses?: RefutedHypothesis[];
  missingEvidence?: string[];
  auditProofActive: boolean;
  auditRejectedCitations: RejectedCitation[];
  engineUsed: string;
  isAnalyzing: boolean;
  onToggleAuditProof: () => void;
  onOpenCitation: (citationId: string) => void;
}

const STAGE_META: Record<
  TraceStage,
  { tag: string; shortTag: string; icon: React.ComponentType<{ className?: string }> }
> = {
  LOG_PARSING: { tag: 'Log Parsing', shortTag: 'Parse', icon: FileSearch },
  RUNBOOK_RETRIEVAL: { tag: 'Runbook Retrieval', shortTag: 'Retrieve', icon: BookMarked },
  ROOT_CAUSE_HYPOTHESIS: { tag: 'Root Cause Hypothesis', shortTag: 'Hypothesize', icon: GitBranch },
  VERIFICATION_CHECK: { tag: 'Verification Check', shortTag: 'Verify', icon: ShieldCheck },
  ACTIONABLE_MITIGATION: { tag: 'Actionable Mitigation Plan', shortTag: 'Mitigate', icon: Wrench },
};

const EMPTY_STAGES: TraceStage[] = [
  'LOG_PARSING',
  'RUNBOOK_RETRIEVAL',
  'ROOT_CAUSE_HYPOTHESIS',
  'VERIFICATION_CHECK',
  'ACTIONABLE_MITIGATION',
];

export function ReasoningTrace({
  steps,
  totalLatencyMs,
  liveElapsedMs,
  overallConfidence,
  confidenceBreakdown,
  refutedHypotheses,
  missingEvidence,
  auditProofActive,
  auditRejectedCitations,
  engineUsed,
  isAnalyzing,
  onToggleAuditProof,
  onOpenCitation,
}: ReasoningTraceProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [showConfidenceDetail, setShowConfidenceDetail] = useState(false);

  function toggleExpand(stepId: string) {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  }

  const finishedSteps = steps.filter(
    (s) =>
      s.status === 'completed' ||
      s.status === 'refuted' ||
      s.status === 'insufficient_evidence'
  );
  const completedCount = finishedSteps.length;
  const rollingConfidence =
    isAnalyzing && completedCount > 0
      ? finishedSteps.reduce((acc, s) => acc + s.confidence, 0) / completedCount
      : overallConfidence;

  const displayedDurationMs = isAnalyzing ? liveElapsedMs : totalLatencyMs;

  return (
    <section className="flex h-full w-[38%] min-w-[300px] xl:min-w-[350px] max-w-[480px] shrink-0 flex-col border-l border-slate-400/[0.14] bg-[#0f131a] overflow-hidden">
      {/* Header */}
      <div className="flex h-10 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-slate-400/[0.14] bg-[#0f131a] px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Cpu
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              isAnalyzing ? 'animate-pulse text-sky-400' : 'text-emerald-400'
            )}
          />
          <span className="truncate font-sans text-xs font-semibold text-[#f8fafc]">
            Reasoning Trace
          </span>
          <Badge variant={completedCount === 5 ? 'emerald' : isAnalyzing ? 'sky' : 'default'}>
            {completedCount}/5
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isAnalyzing ? (
            <Badge variant="sky" className="gap-1">
              <Clock className="h-3 w-3" />
              <span>{formatLatency(displayedDurationMs)}</span>
            </Badge>
          ) : (
            displayedDurationMs > 0 && <LatencyBadge ms={displayedDurationMs} />
          )}

          {(completedCount > 0 || overallConfidence > 0) && (
            <button
              type="button"
              onClick={() => setShowConfidenceDetail((v) => !v)}
              title="Toggle evidence-computed confidence breakdown"
              className="flex items-center gap-1 rounded focus:outline-none"
            >
              <ConfidenceBadge score={rollingConfidence} />
            </button>
          )}

          <Badge
            variant="default"
            className={cn(
              displayedDurationMs > 0 ? 'hidden 2xl:inline-flex' : 'hidden xl:inline-flex'
            )}
          >
            {engineUsed}
          </Badge>
        </div>
      </div>

      {/* Pipeline Bar */}
      <div className="border-b border-slate-400/[0.14] bg-[#090b0f]/70 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9.5px] text-slate-500">
          {EMPTY_STAGES.map((stage, idx) => {
            const matched = steps.find((s) => s.stage === stage);
            const active = matched?.status === 'running';
            const done = matched?.status === 'completed';
            const refuted = matched?.status === 'refuted';
            const insufficient = matched?.status === 'insufficient_evidence';

            return (
              <div key={stage} className="flex items-center gap-0.5">
                <span
                  className={cn(
                    'rounded-[4px] border px-1.5 py-0.5 whitespace-nowrap tabular-nums transition-colors duration-150',
                    done
                      ? 'border-emerald-500/30 bg-emerald-500/[0.10] text-emerald-400'
                      : refuted
                        ? 'border-rose-500/35 bg-rose-500/[0.12] text-rose-400'
                        : insufficient
                          ? 'border-amber-500/30 bg-amber-500/[0.10] text-amber-400'
                          : active
                            ? 'border-emerald-400/45 bg-emerald-400/[0.12] text-emerald-300'
                            : 'border-slate-400/[0.14] bg-[#0f131a] text-slate-400'
                  )}
                >
                  {STAGE_META[stage].shortTag}
                </span>
                {idx < EMPTY_STAGES.length - 1 && (
                  <span className="hidden xl:inline text-slate-600">→</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Evidence-Computed Confidence Breakdown Bar */}
      {!isAnalyzing && confidenceBreakdown && (
        <div className="border-b border-slate-400/[0.14] bg-[#090b0f]/55 px-3 py-2 xl:px-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowConfidenceDetail((v) => !v)}
              className="flex min-w-0 items-center gap-2 text-left"
            >
              <span className="truncate font-mono text-[10px] text-slate-400 tabular-nums">
                Evidence Confidence:{' '}
                <span className="text-slate-200">
                  {confidenceBreakdown.sourceDiversityCount} source types ·{' '}
                  {confidenceBreakdown.citationCount} verified citations
                  {confidenceBreakdown.contradictionPenalty > 0
                    ? ` · -${Math.round(confidenceBreakdown.contradictionPenalty * 100)}% penalty`
                    : ''}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] text-sky-400 underline decoration-sky-400/40 underline-offset-2 hover:text-sky-300">
                {showConfidenceDetail ? 'Hide math' : 'Formula'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAuditProof}
              title="Interactive validator test: injects a synthetic line 999 citation and runs validator.ts + confidence.ts live"
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors duration-150',
                auditProofActive
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                  : 'border-slate-400/[0.18] bg-[#0f131a] text-slate-300 hover:border-slate-400/[0.3] hover:bg-[#151b26] hover:text-[#f8fafc]'
              )}
            >
              <FlaskConical className="h-3 w-3" />
              <span>
                {auditProofActive ? 'Clear Audit Proof' : 'Audit Proof: Inject Bad Citation'}
              </span>
            </button>
          </div>

          {auditProofActive && auditRejectedCitations.length > 0 && (
            <div className="rounded border border-amber-500/35 bg-amber-500/[0.08] p-2 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  <span>Interactive Validator Test (Live Guardrail Check)</span>
                </span>
                <Badge variant="red">
                  {auditRejectedCitations.length} citation rejected — fail-closed
                </Badge>
              </div>
              {auditRejectedCitations.map((rej, idx) => (
                <p key={idx} className="font-mono text-[10px] text-amber-200/90 tabular-nums">
                  Stripped <code>{rej.id}</code>: {rej.reason}
                </p>
              ))}
            </div>
          )}

          {showConfidenceDetail && (
            <div className="mt-2 rounded border border-slate-400/[0.14] bg-[#090b0f] p-2 font-mono text-[10px] text-slate-400 tabular-nums space-y-1">
              <div className="grid grid-cols-2 gap-1">
                <span>
                  Diversity ({confidenceBreakdown.sourceDiversityCount}/3):{' '}
                  <strong className="text-slate-100">
                    +{confidenceBreakdown.diversityScore.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Citations ({confidenceBreakdown.citationCount}/5):{' '}
                  <strong className="text-slate-100">
                    +{confidenceBreakdown.citationCoverageScore.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Verification:{' '}
                  <strong className="text-slate-100">
                    +{confidenceBreakdown.verificationFactor.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Contradiction/Gap:{' '}
                  <strong className="text-amber-300">
                    -{confidenceBreakdown.contradictionPenalty.toFixed(2)}
                  </strong>
                </span>
              </div>
              <div className="border-t border-slate-400/[0.14] pt-1 text-slate-300">
                {confidenceBreakdown.rationale}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Trace Cards */}
      <div className="flex-1 overflow-y-auto p-3 xl:p-4 space-y-3">
        {!isAnalyzing && refutedHypotheses && refutedHypotheses.length > 0 && (
          <div className="rounded-md border border-rose-500/30 bg-rose-500/[0.06] p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-rose-400">
              <XCircle className="h-3.5 w-3.5" />
              <span>Refuted Hypotheses ({refutedHypotheses.length})</span>
            </div>
            {refutedHypotheses.map((item, i) => (
              <p key={i} className="text-[11px] leading-relaxed text-slate-300">
                <strong className="text-[#f8fafc]">{item.hypothesis}:</strong>{' '}
                {item.counterEvidence}
              </p>
            ))}
          </div>
        )}

        {!isAnalyzing && missingEvidence && missingEvidence.length > 0 && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.06] p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Missing Evidence Gate</span>
            </div>
            <p className="font-mono text-[11px] text-amber-200/90">
              Required before root-cause confirmation: {missingEvidence.join(', ')}
            </p>
          </div>
        )}

        {steps.length === 0 ? (
          <div className="rounded-md border border-slate-400/[0.14] bg-[#090b0f] p-3.5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-400/[0.14] pb-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Execution Pipeline
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {isAnalyzing ? 'Running' : '5 stages ready'}
              </span>
            </div>

            <div className="relative space-y-1">
              {EMPTY_STAGES.map((stage, idx) => {
                const meta = STAGE_META[stage];
                const isLast = idx === EMPTY_STAGES.length - 1;
                const isStarting = isAnalyzing && idx === 0;
                return (
                  <div
                    key={stage}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-[4px] px-2 py-2 transition-colors duration-150',
                      isStarting ? 'bg-[#151b26]' : 'hover:bg-[#151b26]/70'
                    )}
                  >
                    {!isLast && (
                      <div
                        aria-hidden="true"
                        className="absolute left-[18px] top-7 -bottom-1 w-px bg-slate-400/[0.18]"
                      />
                    )}
                    <span
                      className={cn(
                        'relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border font-mono text-[10px] font-semibold tabular-nums transition-colors duration-150',
                        isStarting
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-400/[0.2] bg-[#0f131a] text-slate-300 group-hover:border-slate-400/[0.35] group-hover:text-[#f8fafc]'
                      )}
                    >
                      0{idx + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span
                        className={cn(
                          'truncate font-sans text-xs font-medium',
                          isStarting ? 'text-emerald-300' : 'text-slate-200 group-hover:text-[#f8fafc]'
                        )}
                      >
                        {meta.tag}
                      </span>
                      {isStarting && (
                        <span className="shrink-0 font-mono text-[10px] text-emerald-400 tabular-nums">
                          Active
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          steps.map((step, idx) => {
            const meta = STAGE_META[step.stage];
            const Icon = meta.icon;
            const isFinished =
              step.status === 'completed' ||
              step.status === 'refuted' ||
              step.status === 'insufficient_evidence';
            const isExpanded =
              expandedSteps[step.id] ??
              (step.stage === 'ROOT_CAUSE_HYPOTHESIS' ||
                step.stage === 'VERIFICATION_CHECK' ||
                step.stage === 'ACTIONABLE_MITIGATION');

            return (
              <div key={step.id} className="relative">
                {idx < steps.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="absolute left-[19px] top-10 -bottom-3 w-px bg-slate-400/[0.16]"
                  />
                )}

                <div
                  className={cn(
                    'rounded-md border transition-colors duration-150',
                    step.status === 'running'
                      ? 'border-emerald-400/45 bg-[#151b26]'
                      : step.status === 'refuted'
                        ? 'border-rose-500/35 bg-rose-950/15'
                        : step.status === 'insufficient_evidence'
                          ? 'border-dashed border-amber-500/40 bg-amber-950/10'
                          : step.status === 'completed'
                            ? 'border-slate-400/[0.14] bg-[#090b0f] hover:border-slate-400/[0.25]'
                            : 'border-slate-400/[0.08] bg-[#090b0f] opacity-60'
                  )}
                >
                  {/* Card Header */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(step.id)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <div
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded border',
                          step.status === 'completed'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                            : step.status === 'refuted'
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                              : step.status === 'insufficient_evidence'
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                                : step.status === 'running'
                                  ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                                  : 'border-slate-400/[0.16] bg-[#0f131a] text-slate-400'
                        )}
                      >
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : step.status === 'refuted' ? (
                          <XCircle className="h-3.5 w-3.5" />
                        ) : step.status === 'insufficient_evidence' ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : step.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Icon className="h-3.5 w-3.5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            0{step.stepOrder}
                          </span>
                          <span className="truncate font-sans text-xs font-semibold text-[#f8fafc]">
                            {step.title}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isFinished ? (
                        <>
                          {(step.status === 'refuted' ||
                            step.status === 'insufficient_evidence') && (
                            <StepStatusBadge status={step.status} />
                          )}
                          <LatencyBadge ms={step.latencyMs} />
                          <ConfidenceBadge score={step.confidence} />
                        </>
                      ) : (
                        <StepStatusBadge status={step.status} />
                      )}
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {/* Card Summary */}
                  <div className="border-t border-slate-400/[0.12] px-3 py-2 font-sans text-xs leading-relaxed text-slate-300">
                    {step.summary}
                  </div>

                  {/* Expanded Evidence & Findings */}
                  {isExpanded && isFinished && (
                    <div className="border-t border-slate-400/[0.12] bg-[#0f131a]/70 px-3 py-2.5 space-y-2.5">
                      {step.findings.length > 0 && (
                        <ul className="space-y-1">
                          {step.findings.map((finding, fIdx) => (
                            <li
                              key={fIdx}
                              className="flex items-start gap-2 font-mono text-[11px] text-slate-300"
                            >
                              <span
                                className={
                                  step.status === 'refuted'
                                    ? 'text-rose-400'
                                    : step.status === 'insufficient_evidence'
                                      ? 'text-amber-400'
                                      : 'text-emerald-400'
                                }
                              >
                                ›
                              </span>
                              <span>{finding}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {step.details && (
                        <pre className="overflow-x-auto rounded border border-slate-400/[0.14] bg-[#090b0f] p-2 font-mono text-[10.5px] leading-relaxed text-slate-300 whitespace-pre-wrap">
                          {step.details}
                        </pre>
                      )}

                      {step.citations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-slate-400">
                            Evidence:
                          </span>
                          {step.citations.map((cit) => (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => onOpenCitation(cit.id)}
                              className="rounded-[4px] border border-slate-400/[0.18] bg-[#0f131a] px-1.5 py-0.5 font-mono text-[10px] text-slate-200 tabular-nums transition-colors duration-150 hover:border-sky-400/50 hover:bg-[#151b26] hover:text-sky-200"
                            >
                              {cit.fileName}:L{cit.startLine}-{cit.endLine}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
