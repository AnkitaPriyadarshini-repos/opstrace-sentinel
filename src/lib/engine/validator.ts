import {
  AnalysisVerdict,
  CitationExcerpt,
  ConfidenceBreakdown,
  KnowledgeDocument,
  RefutedHypothesis,
  RejectedCitation,
  TraceStep,
} from '@/types/opstrace';
import { computeEvidenceConfidence } from './confidence';

export type SourceDocumentInput = Pick<
  KnowledgeDocument,
  'id' | 'title' | 'fileName' | 'category' | 'content'
>;

export interface ValidationOutcome {
  validCitations: CitationExcerpt[];
  validatedSteps: Omit<TraceStep, 'id' | 'sessionId'>[];
  rejectedCitations: RejectedCitation[];
}

function normalizeText(value: string): string {
  return value.replace(/\r\n/g, '\n').trim();
}

export function validateSingleCitation(
  citation: CitationExcerpt,
  docMap: Map<string, SourceDocumentInput>
): { valid: true; citation: CitationExcerpt } | { valid: false; rejection: RejectedCitation } {
  const doc = docMap.get(citation.documentId);
  if (!doc) {
    return {
      valid: false,
      rejection: {
        id: citation.id,
        documentId: citation.documentId,
        fileName: citation.fileName,
        startLine: citation.startLine,
        endLine: citation.endLine,
        reason: `Unknown source documentId "${citation.documentId}".`,
      },
    };
  }

  const lines = doc.content.split(/\r?\n/);
  const totalLines = lines.length;

  if (
    !Number.isInteger(citation.startLine) ||
    !Number.isInteger(citation.endLine) ||
    citation.startLine < 1 ||
    citation.startLine > citation.endLine ||
    citation.endLine > totalLines
  ) {
    return {
      valid: false,
      rejection: {
        id: citation.id,
        documentId: citation.documentId,
        fileName: doc.fileName,
        startLine: citation.startLine,
        endLine: citation.endLine,
        reason: `Invalid line range L${citation.startLine}-L${citation.endLine} for ${doc.fileName} (${totalLines} total lines).`,
      },
    };
  }

  const actualSlice = normalizeText(lines.slice(citation.startLine - 1, citation.endLine).join('\n'));
  const claimedExcerpt = normalizeText(citation.excerpt);

  if (!claimedExcerpt || actualSlice !== claimedExcerpt) {
    return {
      valid: false,
      rejection: {
        id: citation.id,
        documentId: citation.documentId,
        fileName: doc.fileName,
        startLine: citation.startLine,
        endLine: citation.endLine,
        reason: `Excerpt text does not match ${doc.fileName}:L${citation.startLine}-L${citation.endLine}.`,
      },
    };
  }

  return {
    valid: true,
    citation: {
      ...citation,
      documentTitle: doc.title,
      fileName: doc.fileName,
      category: doc.category,
      excerpt: actualSlice,
    },
  };
}

/**
 * Fail-closed citation validator: strips any citation whose documentId,
 * 1-based line range, or excerpt text fails exact verification against
 * the workspace source documents.
 */
export function validateAnalysisCitations(
  citations: CitationExcerpt[],
  steps: Omit<TraceStep, 'id' | 'sessionId'>[],
  documents: SourceDocumentInput[]
): ValidationOutcome {
  const docMap = new Map<string, SourceDocumentInput>();
  for (const doc of documents) {
    docMap.set(doc.id, doc);
  }

  const rejections = new Map<string, RejectedCitation>();
  const validTopLevel: CitationExcerpt[] = [];
  const seenTopIds = new Set<string>();

  const recordRejection = (r: RejectedCitation) => {
    const key = `${r.documentId}:${r.startLine}:${r.endLine}:${r.reason}`;
    if (!rejections.has(key)) {
      rejections.set(key, r);
    }
  };

  for (const cit of citations) {
    const res = validateSingleCitation(cit, docMap);
    if (res.valid) {
      if (!seenTopIds.has(res.citation.id)) {
        seenTopIds.add(res.citation.id);
        validTopLevel.push(res.citation);
      }
    } else {
      recordRejection(res.rejection);
    }
  }

  const validatedSteps = steps.map((step) => {
    const validStepCitations: CitationExcerpt[] = [];
    const seenStepIds = new Set<string>();

    for (const cit of step.citations) {
      const res = validateSingleCitation(cit, docMap);
      if (res.valid) {
        if (!seenStepIds.has(res.citation.id)) {
          seenStepIds.add(res.citation.id);
          validStepCitations.push(res.citation);
        }
        if (!seenTopIds.has(res.citation.id)) {
          seenTopIds.add(res.citation.id);
          validTopLevel.push(res.citation);
        }
      } else {
        recordRejection(res.rejection);
      }
    }

    return {
      ...step,
      citations: validStepCitations,
    };
  });

  return {
    validCitations: validTopLevel,
    validatedSteps,
    rejectedCitations: Array.from(rejections.values()),
  };
}

export interface CitationAuditProofResult {
  injectedCitation: CitationExcerpt;
  validCitations: CitationExcerpt[];
  rejectedCitations: RejectedCitation[];
  confidenceBreakdown: ConfidenceBreakdown;
  verdict: AnalysisVerdict;
}

/**
 * Interactive validator self-test: appends a synthetic out-of-bounds citation (L999)
 * to a copy of the current result and executes the real fail-closed validator
 * and evidence-confidence pipeline live.
 */
export function runCitationAuditProof(params: {
  citations: CitationExcerpt[];
  steps: Omit<TraceStep, 'id' | 'sessionId'>[];
  documents: SourceDocumentInput[];
  verdict: AnalysisVerdict;
  refutedHypotheses: RefutedHypothesis[];
  missingEvidence: string[];
}): CitationAuditProofResult {
  const targetDoc = params.documents[0];
  const injectedCitation: CitationExcerpt = {
    id: 'audit_bad_cit_999',
    documentId: targetDoc?.id ?? 'audit_missing_doc',
    documentTitle: targetDoc?.title ?? 'Synthetic Unverified Source',
    fileName: targetDoc?.fileName ?? 'unverified-log.log',
    category: targetDoc?.category ?? 'log',
    startLine: 999,
    endLine: 999,
    excerpt: 'Synthetic fabricated error at line 999: OOMKilled container restart',
    relevanceScore: 0.99,
    reason: 'Interactive validator test: synthetic out-of-bounds line 999',
  };

  const augmentedCitations = [...params.citations, injectedCitation];
  const augmentedSteps = params.steps.map((step) =>
    step.stage === 'ROOT_CAUSE_HYPOTHESIS'
      ? { ...step, citations: [...step.citations, injectedCitation] }
      : step
  );

  const outcome = validateAnalysisCitations(
    augmentedCitations,
    augmentedSteps,
    params.documents
  );
  const verdict: AnalysisVerdict =
    outcome.validCitations.length === 0 ? 'insufficient_evidence' : params.verdict;
  const confidenceBreakdown = computeEvidenceConfidence({
    validCitations: outcome.validCitations,
    verdict,
    verificationChecksPassed:
      outcome.validCitations.length === 0 ? 0 : verdict === 'grounded' ? 2 : 1,
    refutedHypotheses: params.refutedHypotheses,
    missingEvidence: params.missingEvidence,
  });

  return {
    injectedCitation,
    validCitations: outcome.validCitations,
    rejectedCitations: outcome.rejectedCitations,
    confidenceBreakdown,
    verdict,
  };
}
