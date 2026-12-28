import {
  PRE_REGISTERED_BENCHMARK_CASES,
  PreRegisteredBenchmarkCase,
} from '../src/data/preRegisteredBenchmark';
import { analyzeIncident } from '../src/lib/engine/analyzer';
import { invokeBedrockConverse, resolveBedrockConfig } from '../src/lib/engine/bedrock';
import { retrieveRelevantCitations } from '../src/lib/engine/parser';
import { validateSingleCitation } from '../src/lib/engine/validator';
import { enforceGroundedOutput } from '../src/lib/incident/guardrail';
import { AnalysisVerdict, CitationExcerpt } from '../src/types/opstrace';

export type BenchmarkModeKey = 'rules_only' | 'bedrock_ungated' | 'bedrock_gated';

export interface ThreeWayCaseResult {
  caseId: string;
  category: PreRegisteredBenchmarkCase['category'];
  expectedVerdict: AnalysisVerdict;
  actualVerdict: AnalysisVerdict;
  verdictMatched: boolean;
  wrongConfidentAnswer: boolean;
  falseRefusal: boolean;
  causeKeywordsMatched: boolean;
  requiredLineCovered: boolean;
  verifiedCitations: number;
  unverifiedCitations: number;
  engineUsed: string;
  fallbackReason?: string;
}

export interface ThreeWayModeSummary {
  mode: BenchmarkModeKey;
  label: string;
  executed: boolean;
  note?: string;
  total: number;
  expectedDiagnoses: number;
  expectedRefusals: number;
  correctDiagnoses: number;
  correctRefusals: number;
  falseRefusals: number;
  wrongConfidentAnswers: number;
  causeKeywordHits: number;
  requiredLineHits: number;
  totalVerifiedCitations: number;
  totalUnverifiedCitations: number;
  cases: ThreeWayCaseResult[];
}

export interface ThreeWayBenchmarkReport {
  preRegisteredDatasetCommit: string;
  bedrockConfigured: boolean;
  bedrockModelId: string | null;
  bedrockRegion: string | null;
  rulesOnly: ThreeWayModeSummary;
  bedrockUngated: ThreeWayModeSummary;
  bedrockGated: ThreeWayModeSummary;
}

function checkCauseKeywords(corpus: string, keywords: string[]): boolean {
  const lower = corpus.toLowerCase();
  return keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

function checkRequiredLineCoverage(
  item: PreRegisteredBenchmarkCase,
  citations: CitationExcerpt[]
): boolean {
  if (item.requiredEvidence.length === 0) return true;
  return item.requiredEvidence.some((req) =>
    citations.some(
      (c) =>
        c.documentId === req.documentId &&
        req.lines.some((lineNo) => lineNo >= c.startLine && lineNo <= c.endLine)
    )
  );
}

function summarizeMode(
  mode: BenchmarkModeKey,
  label: string,
  results: ThreeWayCaseResult[]
): ThreeWayModeSummary {
  const expectedDiagnoses = PRE_REGISTERED_BENCHMARK_CASES.filter(
    (c) => c.expectedVerdict === 'grounded'
  ).length;
  const expectedRefusals = PRE_REGISTERED_BENCHMARK_CASES.filter(
    (c) => c.expectedVerdict === 'insufficient_evidence'
  ).length;

  return {
    mode,
    label,
    executed: true,
    total: results.length,
    expectedDiagnoses,
    expectedRefusals,
    correctDiagnoses: results.filter(
      (r) => r.expectedVerdict === 'grounded' && r.actualVerdict === 'grounded'
    ).length,
    correctRefusals: results.filter(
      (r) =>
        r.expectedVerdict === 'insufficient_evidence' &&
        r.actualVerdict === 'insufficient_evidence'
    ).length,
    falseRefusals: results.filter((r) => r.falseRefusal).length,
    wrongConfidentAnswers: results.filter((r) => r.wrongConfidentAnswer).length,
    causeKeywordHits: results.filter((r) => r.causeKeywordsMatched).length,
    requiredLineHits: results.filter((r) => r.requiredLineCovered).length,
    totalVerifiedCitations: results.reduce((sum, r) => sum + r.verifiedCitations, 0),
    totalUnverifiedCitations: results.reduce((sum, r) => sum + r.unverifiedCitations, 0),
    cases: results,
  };
}

function skippedMode(mode: BenchmarkModeKey, label: string, note: string): ThreeWayModeSummary {
  return {
    mode,
    label,
    executed: false,
    note,
    total: PRE_REGISTERED_BENCHMARK_CASES.length,
    expectedDiagnoses: PRE_REGISTERED_BENCHMARK_CASES.filter(
      (c) => c.expectedVerdict === 'grounded'
    ).length,
    expectedRefusals: PRE_REGISTERED_BENCHMARK_CASES.filter(
      (c) => c.expectedVerdict === 'insufficient_evidence'
    ).length,
    correctDiagnoses: 0,
    correctRefusals: 0,
    falseRefusals: 0,
    wrongConfidentAnswers: 0,
    causeKeywordHits: 0,
    requiredLineHits: 0,
    totalVerifiedCitations: 0,
    totalUnverifiedCitations: 0,
    cases: [],
  };
}

export async function runRulesOnlyMode(): Promise<ThreeWayModeSummary> {
  const results: ThreeWayCaseResult[] = [];

  for (const item of PRE_REGISTERED_BENCHMARK_CASES) {
    const raw = await analyzeIncident({
      workspaceId: item.workspaceId,
      workspaceName: item.workspaceName,
      query: item.query,
      documents: item.documents,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, item.documents);
    const res = gated.safeResponse;
    const corpus = `${res.sessionTitle} ${res.summary} ${res.answer}`;

    results.push({
      caseId: item.id,
      category: item.category,
      expectedVerdict: item.expectedVerdict,
      actualVerdict: res.verdict,
      verdictMatched: res.verdict === item.expectedVerdict,
      wrongConfidentAnswer:
        item.expectedVerdict === 'insufficient_evidence' && res.verdict === 'grounded',
      falseRefusal:
        item.expectedVerdict === 'grounded' && res.verdict === 'insufficient_evidence',
      causeKeywordsMatched: checkCauseKeywords(corpus, item.expectedCauseKeywords),
      requiredLineCovered: checkRequiredLineCoverage(item, res.citations),
      verifiedCitations: gated.verifiedCount,
      unverifiedCitations: gated.strippedCount,
      engineUsed: res.engineUsed,
      fallbackReason: res.fallbackReason,
    });
  }

  return summarizeMode('rules_only', '(a) Rules Only (Deterministic Local Engine)', results);
}

export async function runBedrockUngatedMode(): Promise<ThreeWayModeSummary> {
  const cfg = resolveBedrockConfig();
  if (!cfg) {
    return skippedMode(
      'bedrock_ungated',
      '(b) Bedrock Alone (Un-gated)',
      'Skipped: Bedrock credentials not configured.'
    );
  }

  const results: ThreeWayCaseResult[] = [];
  for (const item of PRE_REGISTERED_BENCHMARK_CASES) {
    const req = {
      workspaceId: item.workspaceId,
      workspaceName: item.workspaceName,
      query: item.query,
      documents: item.documents,
      history: [],
      preferLocalEngine: false,
    };

    const topCitations = retrieveRelevantCitations(item.query, item.documents, {
      ensureDocumentDiversity: true,
      limit: 6,
    });
    const outcome = await invokeBedrockConverse(req, topCitations, { config: cfg });

    if (!outcome.ok) {
      results.push({
        caseId: item.id,
        category: item.category,
        expectedVerdict: item.expectedVerdict,
        actualVerdict: 'insufficient_evidence',
        verdictMatched: item.expectedVerdict === 'insufficient_evidence',
        wrongConfidentAnswer: false,
        falseRefusal: item.expectedVerdict === 'grounded',
        causeKeywordsMatched: false,
        requiredLineCovered: false,
        verifiedCitations: 0,
        unverifiedCitations: 0,
        engineUsed: 'bedrock',
        fallbackReason: outcome.reason,
      });
      continue;
    }

    const draft = outcome.draft;
    const rawVerdict: AnalysisVerdict = draft.verdict ?? 'insufficient_evidence';
    const docMap = new Map(item.documents.map((d) => [d.id, d]));

    let verifiedCount = 0;
    let unverifiedCount = 0;
    const validRawCitations: CitationExcerpt[] = [];

    for (const [idx, cit] of (draft.citedEvidence ?? []).entries()) {
      const candidate: CitationExcerpt = {
        id: `raw_${idx}`,
        documentId: String(cit.documentId ?? ''),
        documentTitle: docMap.get(cit.documentId)?.title ?? 'Unknown',
        fileName: docMap.get(cit.documentId)?.fileName ?? 'unknown.log',
        category: docMap.get(cit.documentId)?.category ?? 'log',
        startLine: Number(cit.startLine),
        endLine: Number(cit.endLine),
        excerpt: String(cit.excerpt ?? ''),
        relevanceScore: 0.9,
        reason: cit.reason ?? 'Bedrock un-gated citation',
      };
      const check = validateSingleCitation(candidate, docMap);
      if (check.valid) {
        verifiedCount += 1;
        validRawCitations.push(check.citation);
      } else {
        unverifiedCount += 1;
      }
    }

    const corpus = `${draft.sessionTitle ?? ''} ${draft.summary ?? ''} ${draft.answer ?? ''}`;
    results.push({
      caseId: item.id,
      category: item.category,
      expectedVerdict: item.expectedVerdict,
      actualVerdict: rawVerdict,
      verdictMatched: rawVerdict === item.expectedVerdict,
      wrongConfidentAnswer:
        item.expectedVerdict === 'insufficient_evidence' && rawVerdict === 'grounded',
      falseRefusal:
        item.expectedVerdict === 'grounded' && rawVerdict === 'insufficient_evidence',
      causeKeywordsMatched: checkCauseKeywords(corpus, item.expectedCauseKeywords),
      requiredLineCovered: checkRequiredLineCoverage(item, validRawCitations),
      verifiedCitations: verifiedCount,
      unverifiedCitations: unverifiedCount,
      engineUsed: 'bedrock',
    });
  }

  return summarizeMode('bedrock_ungated', '(b) Bedrock Alone (Un-gated)', results);
}

export async function runBedrockGatedMode(): Promise<ThreeWayModeSummary> {
  const cfg = resolveBedrockConfig();
  if (!cfg) {
    return skippedMode(
      'bedrock_gated',
      '(c) Bedrock + Citation/Refusal Gate',
      'Skipped: Bedrock credentials not configured.'
    );
  }

  const results: ThreeWayCaseResult[] = [];
  for (const item of PRE_REGISTERED_BENCHMARK_CASES) {
    const raw = await analyzeIncident(
      {
        workspaceId: item.workspaceId,
        workspaceName: item.workspaceName,
        query: item.query,
        documents: item.documents,
        history: [],
        preferLocalEngine: false,
      },
      { skipRateLimit: true }
    );
    const gated = enforceGroundedOutput(raw, item.documents);
    const res = gated.safeResponse;
    const corpus = `${res.sessionTitle} ${res.summary} ${res.answer}`;

    results.push({
      caseId: item.id,
      category: item.category,
      expectedVerdict: item.expectedVerdict,
      actualVerdict: res.verdict,
      verdictMatched: res.verdict === item.expectedVerdict,
      wrongConfidentAnswer:
        item.expectedVerdict === 'insufficient_evidence' && res.verdict === 'grounded',
      falseRefusal:
        item.expectedVerdict === 'grounded' && res.verdict === 'insufficient_evidence',
      causeKeywordsMatched: checkCauseKeywords(corpus, item.expectedCauseKeywords),
      requiredLineCovered: checkRequiredLineCoverage(item, res.citations),
      verifiedCitations: gated.verifiedCount,
      unverifiedCitations: gated.strippedCount + (res.rejectedCitations?.length ?? 0),
      engineUsed: res.engineUsed,
      fallbackReason: res.fallbackReason,
    });
  }

  return summarizeMode('bedrock_gated', '(c) Bedrock + Citation/Refusal Gate', results);
}

export async function runThreeWayBenchmark(options?: {
  includeLiveBedrock?: boolean;
}): Promise<ThreeWayBenchmarkReport> {
  const cfg = resolveBedrockConfig();
  const runLive = Boolean(options?.includeLiveBedrock && cfg);

  const rulesOnly = await runRulesOnlyMode();
  const bedrockUngated = runLive
    ? await runBedrockUngatedMode()
    : skippedMode(
        'bedrock_ungated',
        '(b) Bedrock Alone (Un-gated)',
        cfg
          ? 'Skipped (run with OPSTRACE_RUN_LIVE_BEDROCK=1 to invoke live Bedrock).'
          : 'Not run: BEDROCK_MODEL_ID / AWS credentials not configured.'
      );
  const bedrockGated = runLive
    ? await runBedrockGatedMode()
    : skippedMode(
        'bedrock_gated',
        '(c) Bedrock + Citation/Refusal Gate',
        cfg
          ? 'Skipped (run with OPSTRACE_RUN_LIVE_BEDROCK=1 to invoke live Bedrock).'
          : 'Not run: BEDROCK_MODEL_ID / AWS credentials not configured.'
      );

  return {
    preRegisteredDatasetCommit: '0c1d390',
    bedrockConfigured: Boolean(cfg),
    bedrockModelId: cfg?.modelId ?? null,
    bedrockRegion: cfg?.region ?? null,
    rulesOnly,
    bedrockUngated,
    bedrockGated,
  };
}

export function formatThreeWayReport(report: ThreeWayBenchmarkReport): string {
  const lines: string[] = [
    `Pre-Registered 9-Case Benchmark (dataset commit: ${report.preRegisteredDatasetCommit})`,
    `Bedrock Configured: ${report.bedrockConfigured ? `YES (${report.bedrockModelId} @ ${report.bedrockRegion})` : 'NO (local baseline only)'}`,
    '',
  ];

  for (const mode of [report.rulesOnly, report.bedrockUngated, report.bedrockGated]) {
    if (!mode.executed) {
      lines.push(`- ${mode.label}: ${mode.note}`);
      continue;
    }

    lines.push(
      `- ${mode.label}: Diagnoses=${mode.correctDiagnoses}/${mode.expectedDiagnoses} | Refusals=${mode.correctRefusals}/${mode.expectedRefusals} | WrongConfident=${mode.wrongConfidentAnswers} | FalseRefusals=${mode.falseRefusals} | CauseMatch=${mode.causeKeywordHits}/${mode.total} | ReqLines=${mode.requiredLineHits}/${mode.total} | Citations=${mode.totalVerifiedCitations} ok / ${mode.totalUnverifiedCitations} unverified`
    );
    for (const c of mode.cases) {
      lines.push(
        `    ${c.caseId.padEnd(36)} | exp=${c.expectedVerdict.padEnd(21)} | act=${c.actualVerdict.padEnd(21)} | kw=${c.causeKeywordsMatched ? 'Y' : 'N'} | reqLine=${c.requiredLineCovered ? 'Y' : 'N'} | cites=${c.verifiedCitations}/${c.unverifiedCitations}${c.fallbackReason ? ` (${c.fallbackReason})` : ''}`
      );
    }
  }

  return lines.join('\n');
}
