'use client';

import {
  AnalyzeIncidentResponse,
  AnalysisVerdict,
  CitationExcerpt,
  KnowledgeDocument,
} from '@/types/opstrace';

interface AnswerTrailProps {
  combinedDocs: KnowledgeDocument[];
  step2Result?: AnalyzeIncidentResponse | null;
  step4Result: AnalyzeIncidentResponse;
  newlyAddedCitations: CitationExcerpt[];
}

function toPlainOutcome(verdict: AnalysisVerdict): string {
  switch (verdict) {
    case 'grounded':
      return 'Likely cause identified (verify manually)';
    case 'no_failure_signature_found':
      return 'No known failure pattern matched';
    case 'refuted_alternative':
      return 'Alternative cause identified';
    case 'insufficient_evidence':
    default:
      return 'Not enough evidence yet to name a cause';
  }
}

function sanitizePlainText(text: string): string {
  return text
    .replace(/\binsufficient_evidence\b/gi, 'not enough evidence')
    .replace(/\bno_failure_signature_found\b/gi, 'no known failure pattern matched')
    .replace(/\brefuted_alternative\b/gi, 'ruled-out alternative')
    .replace(/\bgrounded\b/gi, 'likely cause');
}

function formatRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}–L${endLine}`;
}

export function AnswerTrail({
  combinedDocs,
  step2Result,
  step4Result,
  newlyAddedCitations,
}: AnswerTrailProps) {
  const docNames = combinedDocs.map((d) => d.fileName);
  const firstPassResult = step2Result ?? step4Result;
  const firstPassMissing = firstPassResult.missingEvidence ?? [];
  const ruledOut = step4Result.refutedHypotheses ?? [];
  const keptCount = step4Result.citations.length;
  const removedCount = step4Result.rejectedCitations.length;
  const checkedCount = keptCount + removedCount;
  const remainingMissing = step4Result.missingEvidence ?? [];
  const citedList = step2Result ? newlyAddedCitations : step4Result.citations;

  const nextStepText =
    step4Result.verdict === 'grounded'
      ? 'Confirm the cited lines directly against live systems before changing anything in production.'
      : remainingMissing.length > 0
        ? `Collect the missing evidence (${remainingMissing.join(', ')}) and re-run the check before acting.`
        : 'Collect additional logs covering the failing host and incident window, then re-run the check.';

  const items: Array<{ key: string; title: string; body: React.ReactNode }> = [
    {
      key: 'files-read',
      title: `Files read (${combinedDocs.length})`,
      body: (
        <p className="font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
          {docNames.length > 0 ? docNames.join(', ') : 'No files attached.'}
        </p>
      ),
    },
    {
      key: 'first-pass',
      title: step2Result
        ? 'What the first pass found & what was missing'
        : 'What this check found & what was missing',
      body: (
        <div className="space-y-1 font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
          <p>
            <span className="font-medium text-[#f4f4f5]">
              {toPlainOutcome(firstPassResult.verdict)}:
            </span>{' '}
            {sanitizePlainText(firstPassResult.summary)}
          </p>
          <p className="text-[#a1a1aa]">
            Missing evidence:{' '}
            <span className="text-[#e4e4e7]">
              {firstPassMissing.length > 0 ? firstPassMissing.join(', ') : 'None recorded'}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'new-citations',
      title: step2Result ? 'New cited lines added' : 'Cited lines matched',
      body: (
        <p className="font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
          {citedList.length > 0 ? (
            <>
              <span className="font-medium text-[#f4f4f5]">
                {citedList.length} {step2Result ? 'new ' : ''}line
                {citedList.length === 1 ? '' : 's'}
              </span>{' '}
              (
              {citedList
                .map((c) => `${c.fileName} ${formatRange(c.startLine, c.endLine)}`)
                .join(', ')}
              )
            </>
          ) : step2Result ? (
            '0 new cited lines added from the follow-up output.'
          ) : (
            '0 cited lines matched from uploaded files.'
          )}
        </p>
      ),
    },
    ...(ruledOut.length > 0
      ? [
          {
            key: 'ruled-out',
            title: 'Causes ruled out',
            body: (
              <ul className="space-y-1 font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
                {ruledOut.map((item, idx) => (
                  <li key={`${item.hypothesis}-${idx}`}>
                    <span className="font-medium text-[#f4f4f5]">{item.hypothesis}:</span>{' '}
                    {sanitizePlainText(item.counterEvidence)}
                  </li>
                ))}
              </ul>
            ),
          },
        ]
      : []),
    {
      key: 'citations-checked',
      title: 'Citations checked against the files',
      body: (
        <p className="font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
          {checkedCount} line citation{checkedCount === 1 ? '' : 's'} checked against the uploaded
          files;{' '}
          <span className="font-medium text-[#f4f4f5]">
            {removedCount} removed
          </span>
          {removedCount > 0 && step4Result.rejectedCitations[0]?.reason
            ? ` (${sanitizePlainText(step4Result.rejectedCitations[0].reason)})`
            : '.'}
        </p>
      ),
    },
    {
      key: 'next-step',
      title: 'Next step',
      body: (
        <p className="font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
          {sanitizePlainText(nextStepText)}
        </p>
      ),
    },
  ];

  return (
    <section
      aria-label="How this answer was reached"
      className="min-w-0 rounded-xl border border-white/[0.08] bg-black/75 p-4 space-y-3"
    >
      <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.05em] text-[#e4e4e7]">
        How this answer was reached
      </h3>

      <ol className="space-y-3">
        {items.map((item, idx) => (
          <li key={item.key} className="flex min-w-0 items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/[0.12] bg-[#111113] font-mono text-[11px] font-medium text-[#f4f4f5] tabular-nums"
            >
              {idx + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-sans text-xs font-medium text-[#f4f4f5]">{item.title}</div>
              {item.body}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
