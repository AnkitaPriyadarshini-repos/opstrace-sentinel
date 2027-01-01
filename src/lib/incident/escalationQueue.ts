import {
  EscalationQueueItem,
  EscalationReviewStatus,
  IncidentSession,
  RunbookGapSummary,
} from '@/types/opstrace';
import type { VerifyAnswerResult } from '@/lib/verify/verifyAnswer';

export const ESCALATION_QUEUE_STORAGE_KEY = 'opstrace:escalation_queue:v1';
const MAX_QUEUE_ITEMS = 40;

export function shouldAutoEscalateSession(
  session: Pick<
    IncidentSession,
    'verdict' | 'overallConfidence' | 'rejectedCitations'
  >
): boolean {
  if (session.verdict !== 'grounded') return true;
  if (session.overallConfidence < 0.5) return true;
  return (session.rejectedCitations?.length ?? 0) > 0;
}

function inferPrimaryGapTopic(missingEvidence: string[], query: string): string {
  const firstMissing = missingEvidence.find((m) => m.trim().length > 0)?.trim();
  if (firstMissing) return firstMissing;
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return 'missing-telemetry-runbook';
  return trimmedQuery.slice(0, 64);
}

export function buildEscalationItemFromSession(
  session: IncidentSession
): EscalationQueueItem {
  const now = new Date().toISOString();
  const missing = (session.missingEvidence ?? []).filter((m) => m.trim().length > 0);
  const refuted = (session.refutedHypotheses ?? []).map(
    (item) => `${item.hypothesis}: ${item.counterEvidence}`
  );
  return {
    id: `esc_${session.id}`,
    source: 'workspace',
    sessionId: session.id,
    workspaceId: session.workspaceId,
    title: session.title,
    query: session.query,
    verdict: session.verdict,
    confidenceScore: session.overallConfidence,
    missingEvidence: missing,
    refutedSummary: refuted,
    trailSteps: session.traceSteps.map((step) => ({
      stepOrder: step.stepOrder,
      title: step.title,
      status: step.status,
      summary: step.summary,
    })),
    runbookGapTopic: inferPrimaryGapTopic(missing, session.query),
    reviewStatus: 'needs_review',
    createdAt: session.createdAt || now,
    updatedAt: now,
  };
}

export function buildEscalationItemFromVerify(params: {
  fileName: string;
  question: string;
  result: VerifyAnswerResult;
}): EscalationQueueItem {
  const now = new Date().toISOString();
  const strippedReasons = params.result.claims
    .filter((c) => c.status === 'stripped')
    .map((c) => `Claim #${c.index} (${c.reasonCode}): ${c.reasonDetail}`);
  const missing: string[] = [];
  if (params.result.strippedCount > 0) {
    missing.push(`${params.result.strippedCount}-unverified-ai-claims`);
  }
  if (params.result.finalVerdict === 'insufficient_evidence') {
    missing.push('grounded-log-citations');
  }
  if (params.result.finalVerdict === 'no_failure_signature_found') {
    missing.push('failure-signature-verification');
  }

  return {
    id: `esc_verify_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    source: 'verify',
    title: `Verify gate: ${params.fileName || 'pasted-incident.log'}`,
    query: params.question.trim() || 'External AI verification gate escalation',
    verdict: params.result.finalVerdict,
    confidenceScore: params.result.claimedCount > 0
      ? params.result.supportedCount / params.result.claimedCount
      : 0,
    missingEvidence: missing,
    refutedSummary: strippedReasons.slice(0, 4),
    trailSteps: [
      {
        stepOrder: 1,
        title: 'Offline Citation & Hash Gate (/verify)',
        status: params.result.finalVerdict === 'grounded' ? 'completed' : 'insufficient_evidence',
        summary: `${params.result.claimedCount} claimed · ${params.result.supportedCount} supported · ${params.result.strippedCount} stripped.`,
      },
    ],
    runbookGapTopic: missing[0] ?? 'external-ai-unverified-claim',
    reviewStatus: 'needs_review',
    createdAt: now,
    updatedAt: now,
  };
}

export function upsertEscalationItem(
  queue: EscalationQueueItem[],
  nextItem: EscalationQueueItem
): EscalationQueueItem[] {
  const existingIdx = queue.findIndex((item) =>
    nextItem.sessionId
      ? item.sessionId === nextItem.sessionId || item.id === nextItem.id
      : item.id === nextItem.id
  );

  if (existingIdx >= 0) {
    const existing = queue[existingIdx];
    const preserveReviewedState = existing.reviewStatus !== 'needs_review';
    const merged: EscalationQueueItem = {
      ...nextItem,
      createdAt: existing.createdAt,
      reviewStatus: preserveReviewedState ? existing.reviewStatus : 'needs_review',
      reviewerNote: existing.reviewerNote,
      runbookGapTopic: existing.runbookGapTopic ?? nextItem.runbookGapTopic,
    };
    const updated = [...queue];
    updated.splice(existingIdx, 1);
    return [merged, ...updated].slice(0, MAX_QUEUE_ITEMS);
  }

  return [nextItem, ...queue].slice(0, MAX_QUEUE_ITEMS);
}

export function updateEscalationReview(
  queue: EscalationQueueItem[],
  itemId: string,
  patch: {
    reviewStatus: EscalationReviewStatus;
    reviewerNote?: string;
    runbookGapTopic?: string;
  }
): EscalationQueueItem[] {
  const now = new Date().toISOString();
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    return {
      ...item,
      reviewStatus: patch.reviewStatus,
      reviewerNote:
        patch.reviewerNote !== undefined ? patch.reviewerNote : item.reviewerNote,
      runbookGapTopic:
        patch.runbookGapTopic !== undefined && patch.runbookGapTopic.trim()
          ? patch.runbookGapTopic.trim()
          : item.runbookGapTopic,
      updatedAt: now,
    };
  });
}

export function aggregateRunbookGaps(
  queue: EscalationQueueItem[]
): RunbookGapSummary[] {
  const map = new Map<
    string,
    { count: number; latestQuery: string; sources: Set<string>; latestAt: string }
  >();

  for (const item of queue) {
    const topics = new Set<string>();
    for (const missing of item.missingEvidence) {
      const cleaned = missing.trim();
      if (cleaned) topics.add(cleaned);
    }
    if (item.reviewStatus === 'runbook_gap' || item.runbookGapTopic) {
      const gapTopic = (item.runbookGapTopic || inferPrimaryGapTopic(item.missingEvidence, item.query)).trim();
      if (gapTopic) topics.add(gapTopic);
    }

    for (const topic of topics) {
      const weight = item.reviewStatus === 'runbook_gap' ? 2 : 1;
      const existing = map.get(topic);
      if (!existing) {
        map.set(topic, {
          count: weight,
          latestQuery: item.query,
          sources: new Set([item.title]),
          latestAt: item.updatedAt,
        });
      } else {
        existing.count += weight;
        existing.sources.add(item.title);
        if (item.updatedAt >= existing.latestAt) {
          existing.latestQuery = item.query;
          existing.latestAt = item.updatedAt;
        }
      }
    }
  }

  return Array.from(map.entries())
    .map(([topic, entry]) => ({
      topic,
      count: entry.count,
      latestQuery: entry.latestQuery,
      sources: Array.from(entry.sources).slice(0, 3),
    }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}

export function loadEscalationQueue(): EscalationQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ESCALATION_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as EscalationQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function saveEscalationQueue(queue: EscalationQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ESCALATION_QUEUE_STORAGE_KEY,
      JSON.stringify(queue.slice(0, MAX_QUEUE_ITEMS))
    );
  } catch {
    // Ignore quota errors cleanly
  }
}
