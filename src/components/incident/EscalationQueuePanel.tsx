'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  PencilLine,
  X,
} from 'lucide-react';
import { cn, formatConfidence, formatTimeShort } from '@/lib/utils';
import {
  EscalationQueueItem,
  EscalationReviewStatus,
  RunbookGapSummary,
} from '@/types/opstrace';

interface EscalationQueuePanelProps {
  items: EscalationQueueItem[];
  runbookGaps: RunbookGapSummary[];
  onReviewItem: (
    itemId: string,
    patch: {
      reviewStatus: EscalationReviewStatus;
      reviewerNote?: string;
      runbookGapTopic?: string;
    }
  ) => void;
  onSelectSession?: (sessionId: string) => void;
  onClose?: () => void;
}

const REVIEW_BADGE_MAP: Record<
  EscalationReviewStatus,
  { label: string; classes: string }
> = {
  needs_review: {
    label: 'Needs On-Call Review',
    classes: 'border-[#9A3412]/40 bg-[#FFFBEB] text-[#9A3412]',
  },
  approved: {
    label: 'Approved Refusal',
    classes: 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]',
  },
  edited: {
    label: 'Reviewer Edited',
    classes: 'border-[#171715]/40 bg-[#EFECE6] text-[#171715]',
  },
  runbook_gap: {
    label: 'Runbook Gap Flagged',
    classes: 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]',
  },
};

export function EscalationQueuePanel({
  items,
  runbookGaps,
  onReviewItem,
  onSelectSession,
  onClose,
}: EscalationQueuePanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [gapDraft, setGapDraft] = useState('');

  const pendingCount = items.filter((i) => i.reviewStatus === 'needs_review').length;

  return (
    <section
      aria-label="On-Call Escalation Queue"
      className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-4 py-3.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#9A3412]" />
            <h1 className="font-sans text-base font-semibold text-[#171715]">
              On-Call Escalation Queue &amp; Runbook Gaps
            </h1>
            <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-medium text-[#9A3412] tabular-nums">
              {pendingCount} pending review
            </span>
          </div>
          <p className="font-sans text-xs text-[#57554E]">
            Refused, low-confidence, or stripped verdicts carry their partial reasoning trail here
            for one-click on-call triage (stored locally in this browser).
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Back to workspace</span>
          </button>
        )}
      </div>

      {/* Top Documentation & Runbook Gaps Aggregator */}
      <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-[#9A3412]" />
            <h2 className="font-sans text-sm font-semibold text-[#171715]">
              Top Documentation &amp; Runbook Gaps
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#625F58] tabular-nums">
            {runbookGaps.length} tracked gap{runbookGaps.length === 1 ? '' : 's'}
          </span>
        </div>

        {runbookGaps.length === 0 ? (
          <p className="font-sans text-xs text-[#625F58]">
            No runbook gaps recorded yet. Trigger an ambiguous scenario (e.g., Auth 504 refusal) or
            mark a gap below to populate follow-up priorities.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] font-mono text-[11px] uppercase tracking-[0.04em] text-[#57554E]">
                  <th className="py-1.5 pr-3 font-medium">Missing Telemetry / Gap</th>
                  <th className="py-1.5 px-3 font-medium">Priority Score</th>
                  <th className="py-1.5 pl-3 font-medium">Sample Trigger &amp; Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]/70">
                {runbookGaps.slice(0, 6).map((gap) => (
                  <tr key={gap.topic} className="align-top">
                    <td className="py-2 pr-3 font-mono text-[11.5px] font-medium text-[#9A3412]">
                      {gap.topic}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11.5px] text-[#171715] tabular-nums">
                      {gap.count}
                    </td>
                    <td className="py-2 pl-3 font-sans text-xs text-[#57554E] [overflow-wrap:anywhere]">
                      {gap.latestQuery}{' '}
                      <span className="font-mono text-[11px] text-[#625F58]">
                        ({gap.sources.join(', ')})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Escalated Items List */}
      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-6 text-center font-sans text-xs text-[#625F58]">
            Escalation queue is empty. Fail-closed refusals and low-confidence traces appear here
            automatically.
          </div>
        ) : (
          items.map((item) => {
            const badge = REVIEW_BADGE_MAP[item.reviewStatus];
            const isEditing = editingId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-medium',
                          badge.classes
                        )}
                      >
                        <span>{badge.label}</span>
                      </span>
                      <span className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-0.5 font-mono text-[10.5px] text-[#57554E]">
                        {item.source === 'verify' ? '/verify gate' : 'workspace'}
                      </span>
                      <span className="font-mono text-[11px] text-[#625F58] tabular-nums">
                        {formatConfidence(item.confidenceScore)} confidence ·{' '}
                        {formatTimeShort(item.updatedAt)}
                      </span>
                    </div>
                    <h3 className="font-sans text-sm font-semibold text-[#171715]">
                      {item.title}
                    </h3>
                    <p className="font-sans text-xs text-[#57554E] [overflow-wrap:anywhere]">
                      {item.query}
                    </p>
                  </div>

                  {item.sessionId && onSelectSession && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(item.sessionId!);
                        onClose?.();
                      }}
                      className="shrink-0 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                    >
                      Open Trace
                    </button>
                  )}
                </div>

                {item.missingEvidence.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    <span className="font-sans font-medium text-[#57554E]">Missing:</span>
                    {item.missingEvidence.map((m) => (
                      <span
                        key={m}
                        className="rounded-[2px] border border-[#9A3412]/30 bg-[#FFFBEB] px-2 py-0.5 text-[#9A3412]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                )}

                {item.trailSteps.length > 0 && (
                  <details className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2">
                    <summary className="cursor-pointer font-sans text-xs font-medium text-[#171715]">
                      Carried-forward AnswerTrail ({item.trailSteps.length} steps)
                    </summary>
                    <ol className="mt-2 space-y-1 text-xs text-[#57554E]">
                      {item.trailSteps.map((s) => (
                        <li key={s.stepOrder}>
                          <span className="font-mono text-[11px] font-semibold text-[#171715]">
                            {s.stepOrder}. {s.title}:
                          </span>{' '}
                          {s.summary}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                {item.reviewerNote && !isEditing && (
                  <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-3 py-2 font-sans text-xs text-[#171715]">
                    <span className="font-semibold">Reviewer note:</span> {item.reviewerNote}
                  </div>
                )}

                {isEditing && (
                  <div className="space-y-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3">
                    <label className="block font-sans text-xs font-medium text-[#171715]">
                      On-call review note / missing runbook action
                    </label>
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add verification command output, owner handoff, or escalation context..."
                      className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 font-sans text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={gapDraft}
                      onChange={(e) => setGapDraft(e.target.value)}
                      placeholder="Runbook gap topic (e.g., coredns-metrics)"
                      className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs text-[#57554E] hover:text-[#171715]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onReviewItem(item.id, {
                            reviewStatus: 'edited',
                            reviewerNote: noteDraft.trim(),
                            runbookGapTopic: gapDraft.trim(),
                          });
                          setEditingId(null);
                        }}
                        className="rounded-[2px] bg-[#171715] px-3 py-1 font-sans text-xs font-medium text-[#F6F5F1] hover:bg-[#2F2E2A]"
                      >
                        Save Review
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onReviewItem(item.id, { reviewStatus: 'approved' })
                    }
                    className={cn(
                      'inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1 font-sans text-xs font-medium transition-colors',
                      item.reviewStatus === 'approved'
                        ? 'border-[#166534] bg-[#F0FDF4] text-[#166534]'
                        : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] hover:border-[#166534]'
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#166534]" />
                    <span>Approve</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setNoteDraft(item.reviewerNote ?? '');
                      setGapDraft(item.runbookGapTopic ?? item.missingEvidence[0] ?? '');
                    }}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                  >
                    <PencilLine className="h-3.5 w-3.5 text-[#57554E]" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onReviewItem(item.id, {
                        reviewStatus: 'runbook_gap',
                        runbookGapTopic: item.runbookGapTopic ?? item.missingEvidence[0] ?? item.title,
                      })
                    }
                    className={cn(
                      'inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1 font-sans text-xs font-medium transition-colors',
                      item.reviewStatus === 'runbook_gap'
                        ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                        : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] hover:border-[#B91C1C]'
                    )}
                  >
                    {item.reviewStatus === 'runbook_gap' ? (
                      <Check className="h-3.5 w-3.5 text-[#B91C1C]" />
                    ) : (
                      <BookOpenCheck className="h-3.5 w-3.5 text-[#B91C1C]" />
                    )}
                    <span>Mark Runbook Gap</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
