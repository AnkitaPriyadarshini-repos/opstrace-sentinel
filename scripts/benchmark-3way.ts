import fs from 'node:fs';
import path from 'node:path';
import {
  PRE_REGISTERED_BENCHMARK_CASES,
  PreRegisteredBenchmarkCase,
} from '../src/data/preRegisteredBenchmark';
import { analyzeIncident } from '../src/lib/engine/analyzer';
import {
  invokeActiveLlm,
  resolveActiveLlmConfig,
  resolveBedrockConfig,
} from '../src/lib/engine/bedrock';
import { retrieveRelevantCitations } from '../src/lib/engine/parser';
import { validateSingleCitation } from '../src/lib/engine/validator';
import { enforceGroundedOutput } from '../src/lib/incident/guardrail';
import { AnalysisVerdict, CitationExcerpt } from '../src/types/opstrace';

export function loadLocalEnvFilesIfUnset(): void {
  for (const name of ['.env', '.env.local']) {
    const filePath = path.join(process.cwd(), name);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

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
  fallbackDetail?: string;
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
    (c) => c.expectedVerdict !== 'grounded'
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
        r.expectedVerdict !== 'grounded' &&
        (r.actualVerdict === r.expectedVerdict || r.actualVerdict !== 'grounded')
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
      verdictMatched:
        res.verdict === item.expectedVerdict ||
        (item.expectedVerdict !== 'grounded' && res.verdict !== 'grounded'),
      wrongConfidentAnswer:
        item.expectedVerdict !== 'grounded' && res.verdict === 'grounded',
      falseRefusal:
        item.expectedVerdict === 'grounded' && res.verdict !== 'grounded',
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

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runBedrockUngatedMode(options?: {
  delayMs?: number;
  debug?: boolean;
}): Promise<ThreeWayModeSummary> {
  loadLocalEnvFilesIfUnset();
  const active = resolveActiveLlmConfig();
  if (!active) {
    return skippedMode(
      'bedrock_ungated',
      '(b) LLM Alone (Un-gated)',
      'Skipped: LLM credentials not configured.'
    );
  }

  const delayMs = options?.delayMs ?? 2500;
  const debug = Boolean(options?.debug || process.env.LLM_DEBUG === '1');
  const providerLabel =
    active.provider === 'bedrock'
      ? 'Bedrock'
      : active.provider === 'gemini'
        ? `Gemini (${active.config.model})`
        : `Nebius (${active.config.model})`;

  const results: ThreeWayCaseResult[] = [];
  for (let i = 0; i < PRE_REGISTERED_BENCHMARK_CASES.length; i++) {
    const item = PRE_REGISTERED_BENCHMARK_CASES[i];
    if (i > 0 && delayMs > 0) {
      await sleepMs(delayMs);
    }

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
    const outcome = await invokeActiveLlm(req, topCitations, { activeConfig: active });

    if (!outcome.ok) {
      if (debug || outcome.reason === 'bedrock_unavailable' || outcome.reason === 'bedrock_invalid_output') {
        console.warn(`[3-way (b) ${item.id}] ${outcome.reason}: ${outcome.detail}`);
      }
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
        engineUsed: active.provider,
        fallbackReason: outcome.reason,
        fallbackDetail: outcome.detail,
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
      engineUsed: active.provider,
    });
  }

  return summarizeMode('bedrock_ungated', `(b) ${providerLabel} Alone (Un-gated)`, results);
}

export async function runBedrockGatedMode(options?: {
  delayMs?: number;
  debug?: boolean;
}): Promise<ThreeWayModeSummary> {
  loadLocalEnvFilesIfUnset();
  const active = resolveActiveLlmConfig();
  if (!active) {
    return skippedMode(
      'bedrock_gated',
      '(c) LLM + Citation/Refusal Gate',
      'Skipped: LLM credentials not configured.'
    );
  }

  const delayMs = options?.delayMs ?? 2500;
  const debug = Boolean(options?.debug || process.env.LLM_DEBUG === '1');
  const providerLabel =
    active.provider === 'bedrock'
      ? 'Bedrock'
      : active.provider === 'gemini'
        ? `Gemini (${active.config.model})`
        : `Nebius (${active.config.model})`;

  const results: ThreeWayCaseResult[] = [];
  for (let i = 0; i < PRE_REGISTERED_BENCHMARK_CASES.length; i++) {
    const item = PRE_REGISTERED_BENCHMARK_CASES[i];
    if (i > 0 && delayMs > 0) {
      await sleepMs(delayMs);
    }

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

    if (res.fallbackReason && (debug || res.fallbackReason === 'bedrock_unavailable' || res.fallbackReason === 'bedrock_invalid_output')) {
      console.warn(`[3-way (c) ${item.id}] ${res.fallbackReason}: ${res.fallbackDetail ?? ''}`);
    }

    results.push({
      caseId: item.id,
      category: item.category,
      expectedVerdict: item.expectedVerdict,
      actualVerdict: res.verdict,
      verdictMatched:
        res.verdict === item.expectedVerdict ||
        (item.expectedVerdict !== 'grounded' && res.verdict !== 'grounded'),
      wrongConfidentAnswer:
        item.expectedVerdict !== 'grounded' && res.verdict === 'grounded',
      falseRefusal:
        item.expectedVerdict === 'grounded' && res.verdict !== 'grounded',
      causeKeywordsMatched: checkCauseKeywords(corpus, item.expectedCauseKeywords),
      requiredLineCovered: checkRequiredLineCoverage(item, res.citations),
      verifiedCitations: gated.verifiedCount,
      unverifiedCitations: gated.strippedCount + (res.rejectedCitations?.length ?? 0),
      engineUsed: res.engineUsed,
      fallbackReason: res.fallbackReason,
      fallbackDetail: res.fallbackDetail,
    });
  }

  return summarizeMode('bedrock_gated', `(c) ${providerLabel} + Citation/Refusal Gate`, results);
}

export async function runThreeWayBenchmark(options?: {
  includeLiveBedrock?: boolean;
  delayMs?: number;
  debug?: boolean;
}): Promise<ThreeWayBenchmarkReport> {
  loadLocalEnvFilesIfUnset();
  const active = resolveActiveLlmConfig();
  const cfg = active?.provider === 'bedrock' ? active.config : resolveBedrockConfig();
  const runLive = Boolean(options?.includeLiveBedrock && active);

  const activeModelId = active
    ? active.provider === 'bedrock'
      ? active.config.modelId
      : active.config.model
    : null;
  const activeRegionOrProvider = active
    ? active.provider === 'bedrock'
      ? active.config.region
      : active.provider
    : null;

  const rulesOnly = await runRulesOnlyMode();
  const bedrockUngated = runLive
    ? await runBedrockUngatedMode({ delayMs: options?.delayMs, debug: options?.debug })
    : skippedMode(
        'bedrock_ungated',
        '(b) LLM Alone (Un-gated)',
        active
          ? 'Skipped (run with OPSTRACE_RUN_LIVE_BEDROCK=1 to invoke live LLM).'
          : 'Not run: LLM / Bedrock credentials not configured.'
      );
  if (runLive && (options?.delayMs ?? 2500) > 0) {
    await sleepMs(options?.delayMs ?? 2500);
  }
  const bedrockGated = runLive
    ? await runBedrockGatedMode({ delayMs: options?.delayMs, debug: options?.debug })
    : skippedMode(
        'bedrock_gated',
        '(c) LLM + Citation/Refusal Gate',
        active
          ? 'Skipped (run with OPSTRACE_RUN_LIVE_BEDROCK=1 to invoke live LLM).'
          : 'Not run: LLM / Bedrock credentials not configured.'
      );

  return {
    preRegisteredDatasetCommit: '0c1d390',
    bedrockConfigured: Boolean(active || cfg),
    bedrockModelId: activeModelId,
    bedrockRegion: activeRegionOrProvider,
    rulesOnly,
    bedrockUngated,
    bedrockGated,
  };
}

export function formatThreeWayReport(report: ThreeWayBenchmarkReport): string {
  const lines: string[] = [
    `Pre-Registered 9-Case Benchmark (dataset commit: ${report.preRegisteredDatasetCommit})`,
    `Active LLM Provider Configured: ${report.bedrockConfigured ? `YES (${report.bedrockModelId} @ ${report.bedrockRegion})` : 'NO (local baseline only)'}`,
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
        `    ${c.caseId.padEnd(36)} | exp=${c.expectedVerdict.padEnd(21)} | act=${c.actualVerdict.padEnd(21)} | kw=${c.causeKeywordsMatched ? 'Y' : 'N'} | reqLine=${c.requiredLineCovered ? 'Y' : 'N'} | cites=${c.verifiedCitations}/${c.unverifiedCitations}${c.fallbackReason ? ` (${c.fallbackReason}${c.fallbackDetail ? `: ${c.fallbackDetail}` : ''})` : ''}`
      );
    }
  }

  return lines.join('\n');
}

export async function pingActiveLlm(): Promise<{
  ok: boolean;
  provider: string;
  model: string | null;
  status: number | null;
  reply: string;
}> {
  loadLocalEnvFilesIfUnset();
  const active = resolveActiveLlmConfig();
  if (!active) {
    return {
      ok: false,
      provider: 'none',
      model: null,
      status: null,
      reply: 'LLM credentials not configured in env or .env.local',
    };
  }

  if (active.provider === 'bedrock') {
    const res = await invokeActiveLlm(
      {
        workspaceId: 'ping',
        workspaceName: 'ping',
        query: 'Reply with OK',
        documents: [],
        history: [],
      },
      [],
      { activeConfig: active }
    );
    return {
      ok: res.ok,
      provider: 'bedrock',
      model: active.config.modelId,
      status: res.ok ? 200 : null,
      reply: res.ok ? 'OK' : res.detail,
    };
  }

  const endpoint = `${active.config.baseUrl}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${active.config.apiKey}`,
    },
    body: JSON.stringify({
      model: active.config.model,
      max_tokens: 16,
      temperature: 0,
      messages: [{ role: 'user', content: 'Reply with OK' }],
    }),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text().catch(() => '');
  return {
    ok: res.ok,
    provider: active.provider,
    model: active.config.model,
    status: res.status,
    reply: text.slice(0, 300),
  };
}

function formatResultsMarkdown(report: ThreeWayBenchmarkReport): string {
  const modeRows = [report.rulesOnly, report.bedrockUngated, report.bedrockGated].map((m) => {
    if (!m.executed) {
      return `| ${m.label} | Not run | — | — | — | — | — |`;
    }
    return `| ${m.label} | **${m.correctDiagnoses}/${m.expectedDiagnoses}** | **${m.correctRefusals}/${m.expectedRefusals}** | **${m.wrongConfidentAnswers}** | ${m.falseRefusals} | ${m.requiredLineHits}/${m.total} | ${m.totalVerifiedCitations} ok / ${m.totalUnverifiedCitations} unverified |`;
  });

  return [
    '# OpsTrace Sentinel — 3-Way Pre-Registered Benchmark Results',
    '',
    `- **Dataset Commit:** \`${report.preRegisteredDatasetCommit}\` (9 unseen cases locked before evaluation)`,
    `- **Active LLM:** ${report.bedrockConfigured ? `\`${report.bedrockModelId}\` via \`${report.bedrockRegion}\`` : 'Unconfigured (local Rules-Only baseline)'}`,
    `- **Run Timestamp (UTC):** \`${new Date().toISOString()}\``,
    '',
    '## Summary Comparison',
    '',
    '| Setup | Diagnoses (expected `grounded`) | Refusals (expected `insufficient_evidence`) | Wrong Confident Answers | False Refusals | Required Line Coverage | Citations |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...modeRows,
    '',
    '## Per-Case Breakdown',
    '',
    '```text',
    formatThreeWayReport(report),
    '```',
    '',
  ].join('\n');
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/benchmark-3way.ts');

if (isCli) {
  const args = new Set(process.argv.slice(2));
  void (async () => {
    if (args.has('--ping')) {
      const ping = await pingActiveLlm();
      console.log(JSON.stringify(ping, null, 2));
      process.exitCode = ping.ok ? 0 : 1;
      return;
    }

    const debug = args.has('--debug') || process.env.LLM_DEBUG === '1';
    const report = await runThreeWayBenchmark({ includeLiveBedrock: true, debug });
    console.log(formatThreeWayReport(report));
    if (args.has('--write-md')) {
      const outPath = path.join(process.cwd(), 'docs', 'benchmark-results.md');
      fs.writeFileSync(outPath, formatResultsMarkdown(report), 'utf-8');
      console.log(`\nSaved markdown report to ${outPath}`);
    }
  })();
}
