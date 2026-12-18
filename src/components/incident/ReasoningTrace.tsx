'use client';

import { useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileSearch,
  GitBranch,
  Loader2,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  ConfidenceBadge,
  LatencyBadge,
  StepStatusBadge,
} from '@/components/ui/Badge';
import { cn, formatLatency } from '@/lib/utils';
import { TraceStage, TraceStep } from '@/types/opstrace';

interface ReasoningTraceProps {
  steps: TraceStep[];
  totalLatencyMs: number;
  liveElapsedMs: number;
  overallConfidence: number;
  engineUsed: string;
  isAnalyzing: boolean;
  onOpenCitation: (citationId: string) => void;
}

const STAGE_META: Record<
  TraceStage,
  { tag: string; icon: React.ComponentType<{ className?: string }> }
> = {
  LOG_PARSING: { tag: 'Log Parsing', icon: FileSearch },
  RUNBOOK_RETRIEVAL: { tag: 'Runbook Retrieval', icon: BookMarked },
  ROOT_CAUSE_HYPOTHESIS: { tag: 'Root Cause Hypothesis', icon: GitBranch },
  VERIFICATION_CHECK: { tag: 'Verification Check', icon: ShieldCheck },
  ACTIONABLE_MITIGATION: { tag: 'Actionable Mitigation Plan', icon: Wrench },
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
  engineUsed,
  isAnalyzing,
  onOpenCitation,
}: ReasoningTraceProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  function toggleExpand(stepId: string) {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  }

  const completedSteps = steps.filter((s) => s.status === 'completed');
  const completedCount = completedSteps.length;
  const rollingConfidence =
    completedCount > 0
      ? completedSteps.reduce((acc, s) => acc + s.confidence, 0) / completedCount
      : overallConfidence;

  const displayedDurationMs = isAnalyzing ? liveElapsedMs : totalLatencyMs;

  return (
    <section className="flex h-full w-[42%] min-w-[320px] xl:min-w-[380px] max-w-[560px] shrink-0 flex-col bg-zinc-950 overflow-hidden">
      {/* Header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-3 xl:px-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <Cpu
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              isAnalyzing ? 'animate-pulse text-sky-400' : 'text-emerald-400'
            )}
          />
          <span className="truncate text-xs font-semibold text-zinc-100">Reasoning Trace</span>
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
            <ConfidenceBadge score={rollingConfidence} />
          )}

          <Badge variant="default" className="hidden 2xl:inline-flex">
            {engineUsed}
          </Badge>
        </div>
      </div>

      {/* Pipeline Bar */}
      <div className="border-b border-zinc-800 bg-zinc-900/30 px-3 py-2 xl:px-4">
        <div className="flex items-center gap-1 font-mono text-[10px] text-zinc-500 overflow-x-auto">
          {EMPTY_STAGES.map((stage, idx) => {
            const matched = steps.find((s) => s.stage === stage);
            const active = matched?.status === 'running';
            const done = matched?.status === 'completed';

            return (
              <div key={stage} className="flex items-center gap-1 shrink-0">
                <span
                  className={cn(
                    'rounded border px-1.5 py-0.5 transition-colors',
                    done
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : active
                        ? 'border-sky-500/45 bg-sky-500/15 text-sky-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-500'
                  )}
                >
                  {STAGE_META[stage].tag}
                </span>
                {idx < EMPTY_STAGES.length - 1 && <span className="text-zinc-700">→</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Trace Cards */}
      <div className="flex-1 overflow-y-auto p-3 xl:p-4 space-y-3">
        {steps.length === 0 ? (
          <div className="space-y-2.5">
            {EMPTY_STAGES.map((stage, idx) => {
              const meta = STAGE_META[stage];
              const Icon = meta.icon;
              return (
                <div
                  key={stage}
                  className="rounded-lg border border-dashed border-zinc-800/90 bg-zinc-900/20 p-3 opacity-80"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-zinc-600">0{idx + 1}</span>
                      <Icon className="h-3.5 w-3.5 text-zinc-500" />
                      <span className="text-xs font-medium text-zinc-400">{meta.tag}</span>
                    </div>
                    <StepStatusBadge status={isAnalyzing && idx === 0 ? 'running' : 'pending'} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          steps.map((step, idx) => {
            const meta = STAGE_META[step.stage];
            const Icon = meta.icon;
            const isExpanded =
              expandedSteps[step.id] ??
              (step.stage === 'ROOT_CAUSE_HYPOTHESIS' || step.stage === 'ACTIONABLE_MITIGATION');

            return (
              <div key={step.id} className="relative">
                {idx < steps.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="absolute left-[19px] top-10 -bottom-3 w-px bg-zinc-800"
                  />
                )}

                <div
                  className={cn(
                    'rounded-lg border transition-all duration-200',
                    step.status === 'running'
                      ? 'border-sky-500/50 bg-zinc-900/80 ring-1 ring-sky-500/20'
                      : step.status === 'completed'
                        ? 'border-zinc-800 bg-zinc-900/40'
                        : 'border-zinc-800/60 bg-zinc-950 opacity-55'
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
                            : step.status === 'running'
                              ? 'border-sky-500/40 bg-sky-500/10 text-sky-400'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-500'
                        )}
                      >
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : step.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Icon className="h-3.5 w-3.5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-zinc-500">
                            0{step.stepOrder}
                          </span>
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {step.title}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {step.status === 'completed' ? (
                        <>
                          <LatencyBadge ms={step.latencyMs} />
                          <ConfidenceBadge score={step.confidence} />
                        </>
                      ) : (
                        <StepStatusBadge status={step.status} />
                      )}
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                      )}
                    </div>
                  </button>

                  {/* Card Summary */}
                  <div className="border-t border-zinc-800/70 px-3 py-2 text-xs leading-relaxed text-zinc-300">
                    {step.summary}
                  </div>

                  {/* Expanded Evidence & Findings */}
                  {isExpanded && step.status === 'completed' && (
                    <div className="border-t border-zinc-800/70 bg-zinc-950/60 px-3 py-2.5 space-y-2.5">
                      {step.findings.length > 0 && (
                        <ul className="space-y-1">
                          {step.findings.map((finding, fIdx) => (
                            <li
                              key={fIdx}
                              className="flex items-start gap-2 font-mono text-[11px] text-zinc-400"
                            >
                              <span className="text-emerald-400">›</span>
                              <span>{finding}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {step.details && (
                        <pre className="overflow-x-auto rounded border border-zinc-800/80 bg-zinc-950 p-2 font-mono text-[10.5px] leading-relaxed text-zinc-400 whitespace-pre-wrap">
                          {step.details}
                        </pre>
                      )}

                      {step.citations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="font-mono text-[10px] text-zinc-500">Evidence:</span>
                          {step.citations.map((cit) => (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => onOpenCitation(cit.id)}
                              className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 hover:border-sky-500/40 hover:bg-sky-500/10"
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
