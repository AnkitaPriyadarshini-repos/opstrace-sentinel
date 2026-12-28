import { computeEvidenceConfidence } from '@/lib/engine/confidence';
import { SourceDocumentInput, validateAnalysisCitations } from '@/lib/engine/validator';
import { AnalyzeIncidentResponse, AnalysisVerdict, CitationExcerpt } from '@/types/opstrace';

export const CAUSALITY_WARNING_TEXT =
  'Verify manually — verified citations confirm log-line provenance, not causal proof.';

function ensureCausalityWarning(
  response: AnalyzeIncidentResponse
): AnalyzeIncidentResponse {
  if (response.verdict !== 'grounded') {
    return response;
  }

  const hasWarningInAnswer = /verify manually/i.test(response.answer);
  const answer = hasWarningInAnswer
    ? response.answer
    : [
        response.answer,
        '',
        `> **Causality Check**: ${CAUSALITY_WARNING_TEXT}`,
      ].join('\n');

  return {
    ...response,
    answer,
    causalityWarning: response.causalityWarning || CAUSALITY_WARNING_TEXT,
  };
}

export interface GroundedOutputGateResult {
  safeResponse: AnalyzeIncidentResponse;
  verifiedCount: number;
  strippedCount: number;
  failClosed: boolean;
}

function dedupeById(citations: CitationExcerpt[]): CitationExcerpt[] {
  const map = new Map<string, CitationExcerpt>();
  for (const c of citations) {
    if (!map.has(c.id)) map.set(c.id, c);
  }
  return Array.from(map.values());
}

/**
 * Execution-boundary citation guardrail: verifies every cited documentId,
 * 1-based line range, line_id, snippetHash, and excerpt text against the
 * workspace source artifacts before returning outputs to the UI, COE export,
 * or webhook dispatchers.
 */
export function enforceGroundedOutput(
  response: AnalyzeIncidentResponse,
  documents: SourceDocumentInput[]
): GroundedOutputGateResult {
  const stepCitations = response.traceSteps.flatMap((step) => step.citations);
  const allAttempted = dedupeById([...response.citations, ...stepCitations]);

  const outcome = validateAnalysisCitations(
    response.citations,
    response.traceSteps,
    documents
  );

  const verifiedCount = outcome.validCitations.length;
  const strippedCount = outcome.rejectedCitations.length;
  const hasTamperOrMissing = strippedCount > 0 || verifiedCount === 0;

  if (!hasTamperOrMissing) {
    return {
      safeResponse: ensureCausalityWarning(response),
      verifiedCount,
      strippedCount: 0,
      failClosed: false,
    };
  }

  const combinedRejected = [...response.rejectedCitations];
  const seenRejected = new Set(
    combinedRejected.map((r) => `${r.documentId}:${r.startLine}:${r.endLine}:${r.reason}`)
  );
  for (const rej of outcome.rejectedCitations) {
    const key = `${rej.documentId}:${rej.startLine}:${rej.endLine}:${rej.reason}`;
    if (!seenRejected.has(key)) {
      seenRejected.add(key);
      combinedRejected.push(rej);
    }
  }

  const nextVerdict: AnalysisVerdict =
    verifiedCount === 0 ? 'insufficient_evidence' : response.verdict;

  const finalSteps = outcome.validatedSteps.map((step) => {
    if (
      verifiedCount === 0 &&
      (step.stage === 'ROOT_CAUSE_HYPOTHESIS' ||
        step.stage === 'VERIFICATION_CHECK' ||
        step.stage === 'ACTIONABLE_MITIGATION')
    ) {
      return {
        ...step,
        status: 'insufficient_evidence' as const,
        confidence: 0,
      };
    }
    return step;
  });

  const verificationChecksPassed =
    verifiedCount === 0 ? 0 : nextVerdict === 'grounded' ? 2 : 1;

  const confidenceBreakdown = computeEvidenceConfidence({
    validCitations: outcome.validCitations,
    verdict: nextVerdict,
    verificationChecksPassed,
    refutedHypotheses: response.refutedHypotheses,
    missingEvidence: response.missingEvidence,
  });

  const nextAnswer =
    verifiedCount === 0
      ? [
          '### Status: Insufficient Evidence (Fail-Closed Citation Gate)',
          '',
          `Blocked ungrounded output: **${strippedCount || allAttempted.length} citation(s)** failed execution-boundary verification against workspace artifacts (invalid \`documentId\`, out-of-bounds line range, \`line_id\`, or \`snippetHash\` mismatch).`,
          '',
          'Upload or verify raw logs in this workspace before retrying root-cause synthesis.',
        ].join('\n')
      : [
          response.answer,
          '',
          `> **Guardrail Notice**: Stripped **${strippedCount}** unverified citation(s) at the execution boundary (${verifiedCount} verified citations retained).`,
        ].join('\n');

  const nextSummary =
    verifiedCount === 0
      ? `Fail-closed guardrail stripped ${strippedCount} unverified citation(s); insufficient grounded evidence remains.`
      : response.summary;

  const gatedResponse: AnalyzeIncidentResponse = {
    ...response,
    verdict: nextVerdict,
    answer: nextAnswer,
    summary: nextSummary,
    overallConfidence: confidenceBreakdown.finalScore,
    confidenceBreakdown,
    rejectedCitations: combinedRejected,
    traceSteps: finalSteps,
    citations: outcome.validCitations,
  };

  return {
    safeResponse: ensureCausalityWarning(gatedResponse),
    verifiedCount,
    strippedCount,
    failClosed: true,
  };
}
