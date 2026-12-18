import {
  CitationExcerpt,
  KnowledgeDocument,
  RejectedCitation,
  TraceStep,
} from '@/types/opstrace';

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
