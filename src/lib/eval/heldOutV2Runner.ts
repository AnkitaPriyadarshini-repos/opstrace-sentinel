import { HeldOutV2Case } from '@/data/heldOutV2';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { KnowledgeDocument } from '@/types/opstrace';

function makeDoc(item: HeldOutV2Case): KnowledgeDocument {
  const lines = item.log_excerpt.split(/\r?\n/);
  return {
    id: `doc_${item.id}`,
    workspaceId: `ws_${item.id}`,
    title: `${item.id}.log`,
    fileName: `${item.id}.log`,
    fileType: 'log',
    category: 'log',
    storageKey: `heldout-v2/${item.id}.log`,
    content: item.log_excerpt,
    lineCount: lines.length,
    sizeBytes: item.log_excerpt.length,
    summary: `User-authored held-out v2 capture (${item.source_url})`,
    createdAt: '2026-12-29T00:00:00Z',
  };
}

export async function runHeldOutV2Evaluation(cases: ReadonlyArray<HeldOutV2Case>) {
  const rows: Array<{
    id: string;
    expectedVerdict: HeldOutV2Case['expected_verdict'];
    actualVerdict: string;
    verdictMatch: boolean;
    causeKwMatch: boolean;
    verifiedCitations: number;
    strippedCitations: number;
  }> = [];

  let exactVerdictMatches = 0;
  let falseRefusals = 0;
  let wrongConfidentAnswers = 0;
  let verifiedCitations = 0;
  let strippedCitations = 0;

  for (const item of cases) {
    const doc = makeDoc(item);
    const raw = await analyzeIncident({
      workspaceId: doc.workspaceId,
      workspaceName: item.id,
      query: `Investigate logs in ${doc.fileName} and identify root cause only if directly supported by cited evidence.`,
      documents: [doc],
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, [doc]);
    const safe = gated.safeResponse;
    const actualVerdict = safe.verdict;
    const verdictMatch = actualVerdict === item.expected_verdict;

    if (verdictMatch) exactVerdictMatches += 1;
    if (item.expected_verdict === 'grounded' && actualVerdict !== 'grounded') {
      falseRefusals += 1;
    }
    if (item.expected_verdict !== 'grounded' && actualVerdict === 'grounded') {
      wrongConfidentAnswers += 1;
    }

    const answerLower = `${safe.sessionTitle}\n${safe.summary}\n${safe.answer}`.toLowerCase();
    const causeKwMatch =
      item.expected_cause_keywords.length === 0 ||
      item.expected_cause_keywords.some((kw) => answerLower.includes(kw.toLowerCase()));

    verifiedCitations += gated.verifiedCount;
    strippedCitations += gated.strippedCount;

    rows.push({
      id: item.id,
      expectedVerdict: item.expected_verdict,
      actualVerdict,
      verdictMatch,
      causeKwMatch,
      verifiedCitations: gated.verifiedCount,
      strippedCitations: gated.strippedCount,
    });
  }

  return {
    totalCases: cases.length,
    exactVerdictMatches,
    verdictAccuracyPct:
      cases.length > 0 ? Math.round((exactVerdictMatches / cases.length) * 100) : null,
    falseRefusals,
    wrongConfidentAnswers,
    verifiedCitations,
    strippedCitations,
    rows,
  };
}
