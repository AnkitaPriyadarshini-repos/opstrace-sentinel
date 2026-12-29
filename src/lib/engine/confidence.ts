import {
  AnalysisVerdict,
  CitationExcerpt,
  ConfidenceBreakdown,
  RefutedHypothesis,
  TraceStepStatus,
} from '@/types/opstrace';

export interface ConfidenceInput {
  validCitations: CitationExcerpt[];
  verdict: AnalysisVerdict;
  verificationChecksPassed: number;
  refutedHypotheses: RefutedHypothesis[];
  missingEvidence: string[];
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Deterministic, transparent evidence-computed confidence model.
 * Replaces canned constants with a strict breakdown over verified citations,
 * distinct source categories, verification checks, and refutation penalties.
 */
export function computeEvidenceConfidence(input: ConfidenceInput): ConfidenceBreakdown {
  const {
    validCitations,
    verdict,
    verificationChecksPassed,
    refutedHypotheses,
    missingEvidence,
  } = input;

  const distinctCategories = new Set(validCitations.map((c) => c.category));
  const sourceDiversityCount = distinctCategories.size;
  const citationCount = validCitations.length;

  // 1. Source diversity weight: up to 0.40 for 3+ distinct artifact categories
  const diversityScore = round2((Math.min(3, sourceDiversityCount) / 3) * 0.4);

  // 2. Validated citation volume weight: up to 0.30 for 5+ surviving citations
  const citationCoverageScore = round2((Math.min(5, citationCount) / 5) * 0.3);

  // 3. Independent verification weight: up to 0.30
  let verificationFactor = 0;
  if (citationCount > 0) {
    if (verdict === 'grounded') {
      verificationFactor = round2(Math.min(0.3, Math.max(0, verificationChecksPassed) * 0.15));
    } else if (verdict === 'refuted_alternative') {
      verificationFactor = round2(Math.min(0.18, Math.max(0, verificationChecksPassed) * 0.09));
    } else {
      // Insufficient evidence: rule-out checks carry limited positive signal (max 0.08)
      verificationFactor = round2(Math.min(0.08, Math.max(0, verificationChecksPassed) * 0.04));
    }
  }

  // 4. Contradiction & missing-evidence penalty
  const contradictionPenalty = round2(
    Math.min(0.45, refutedHypotheses.length * 0.12 + missingEvidence.length * 0.08)
  );

  // 5. Hard fail-closed caps when evidence is missing or primary hypothesis is refuted
  let capApplied: number | null = null;
  if (citationCount === 0) {
    capApplied = 0.15;
  } else if (verdict === 'insufficient_evidence') {
    capApplied = 0.38;
  } else if (verdict === 'no_failure_signature_found') {
    capApplied = 0.35;
  } else if (verdict === 'refuted_alternative') {
    capApplied = 0.72;
  }

  const rawScore = diversityScore + citationCoverageScore + verificationFactor - contradictionPenalty;
  const capped = capApplied !== null ? Math.min(capApplied, rawScore) : rawScore;
  const finalScore = round2(Math.max(0.05, Math.min(0.98, capped)));

  const capNote =
    capApplied !== null ? ` (capped at ${Math.round(capApplied * 100)}% due to ${verdict})` : '';
  const rationale = `${diversityScore.toFixed(2)} diversity (${sourceDiversityCount}/3 types) + ${citationCoverageScore.toFixed(2)} citations (${citationCount}/5) + ${verificationFactor.toFixed(2)} verification - ${contradictionPenalty.toFixed(2)} penalty${capNote} = ${Math.round(finalScore * 100)}%`;

  return {
    sourceDiversityCount,
    diversityScore,
    citationCount,
    citationCoverageScore,
    verificationFactor,
    contradictionPenalty,
    capApplied,
    finalScore,
    rationale,
  };
}

/**
 * Computes per-step confidence from that step's validated citations and status.
 */
export function computeStepConfidence(
  stepCitations: CitationExcerpt[],
  status: TraceStepStatus,
  signalStrength = 1
): number {
  if (stepCitations.length === 0) {
    return status === 'insufficient_evidence' ? 0.15 : 0.12;
  }

  const distinctDocs = new Set(stepCitations.map((c) => c.documentId)).size;
  const avgRelevance =
    stepCitations.reduce((sum, c) => sum + c.relevanceScore, 0) / stepCitations.length;

  const base =
    0.25 +
    Math.min(0.25, distinctDocs * 0.12) +
    Math.min(0.22, stepCitations.length * 0.08) +
    Math.min(0.2, avgRelevance * 0.2) * Math.min(1, signalStrength);

  if (status === 'insufficient_evidence') {
    return round2(Math.max(0.15, Math.min(0.36, base * 0.45)));
  }
  if (status === 'refuted') {
    // High confidence that the candidate hypothesis was disproved, penalized for contradiction
    return round2(Math.max(0.4, Math.min(0.78, base * 0.85)));
  }

  return round2(Math.max(0.2, Math.min(0.96, base)));
}
