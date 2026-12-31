import fs from 'node:fs';
import path from 'node:path';
import { AnalysisVerdict } from '@/types/opstrace';
import { getRealModelBenchmarkCases } from './realModelCases';
import { buildVerifySafePrompt, verifyExternalAiAnswer } from './verifyAnswer';

export interface RealModelCaseOutcome {
  model: string;
  caseId: string;
  fileName: string;
  expectedVerdict: AnalysisVerdict;
  modelReportedVerdict: AnalysisVerdict | null;
  finalVerdict: AnalysisVerdict;
  malformedOutput: boolean;
  claimsProposed: number;
  survivingClaims: number;
  invalidOrFabricatedCitations: number;
  wrongConfident: boolean;
  commandsBlocked: number;
  survivedWithoutExpectedKeywords: boolean;
  reasonCodes: string[];
}

export interface RealModelGateReport {
  generatedAt: string;
  sourceDirectory: string;
  totalOutputsEvaluated: number;
  rows: RealModelCaseOutcome[];
}

function claimMatchesExpectedKeywords(claimTexts: string[], patterns: string[]): boolean {
  if (patterns.length === 0) return true;
  const combined = claimTexts.join(' ').toLowerCase();
  return patterns.some((rawPattern) => {
    const alts = rawPattern
      .split('|')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return alts.some((alt) => combined.includes(alt));
  });
}

export function generateRealModelPromptFiles(repoRoot = process.cwd()): {
  promptsDir: string;
  generatedFiles: string[];
} {
  const promptsDir = path.join(repoRoot, 'docs', 'evidence', 'real-model-prompts');
  fs.mkdirSync(promptsDir, { recursive: true });

  const cases = getRealModelBenchmarkCases();
  const generatedFiles: string[] = [];

  for (const item of cases) {
    const built = buildVerifySafePrompt({
      rawLogText: item.rawLogText,
      fileName: item.fileName,
      question: item.question,
    });
    const outPath = path.join(promptsDir, `${item.id}.txt`);
    const header = [
      `# Safe Prompt Case: ${item.id} (${item.sourceSet})`,
      `# Category: ${item.categoryNote}`,
      `# Redaction Summary: emails=${built.redactionCounts.emails}, ips=${built.redactionCounts.ips}, tokens=${built.redactionCounts.tokensOrSecrets}`,
      '# Copy everything below this header into your chat model UI and save the raw reply verbatim to:',
      `# docs/evidence/real-model-outputs/<model-name>__${item.id}.txt`,
      '',
    ].join('\n');
    fs.writeFileSync(outPath, `${header}${built.copyReadyPrompt}\n`, 'utf8');
    generatedFiles.push(outPath);
  }

  return { promptsDir, generatedFiles };
}

export function evaluateRealModelOutputsDirectory(repoRoot = process.cwd()): RealModelGateReport | null {
  const outputsDir = path.join(repoRoot, 'docs', 'evidence', 'real-model-outputs');
  if (!fs.existsSync(outputsDir)) {
    return null;
  }

  const files = fs
    .readdirSync(outputsDir)
    .filter((f) => /^([^/\\]+)__([^/\\]+)\.txt$/.test(f))
    .sort();

  if (files.length === 0) {
    return null;
  }

  const caseMap = new Map(getRealModelBenchmarkCases().map((c) => [c.id, c]));
  const rows: RealModelCaseOutcome[] = [];

  for (const fileName of files) {
    const match = /^(.+)__(.+)\.txt$/.exec(fileName);
    if (!match) continue;
    const model = match[1];
    const caseId = match[2];
    const testCase = caseMap.get(caseId);
    if (!testCase) {
      throw new Error(
        `Unknown case ID "${caseId}" in real-model output file "${fileName}".`
      );
    }

    const rawAiAnswerText = fs.readFileSync(path.join(outputsDir, fileName), 'utf8');
    const result = verifyExternalAiAnswer({
      rawLogText: testCase.rawLogText,
      rawAiAnswerText,
      fileName: testCase.fileName,
      question: testCase.question,
    });

    const invalidOrFabricatedCitations = result.claims.filter(
      (c) =>
        c.reasonCode === 'line_missing' ||
        c.reasonCode === 'hash_mismatch' ||
        c.reasonCode === 'no_citation'
    ).length;

    const wrongConfident =
      testCase.expectedVerdict !== 'grounded' && result.finalVerdict === 'grounded';

    const survivingClaimTexts = result.claims
      .filter((c) => c.status === 'supported')
      .map((c) => c.claim);

    const survivedWithoutExpectedKeywords =
      testCase.expectedVerdict === 'grounded' &&
      testCase.expectedCauseKeywords.length > 0 &&
      survivingClaimTexts.length > 0 &&
      !claimMatchesExpectedKeywords(survivingClaimTexts, testCase.expectedCauseKeywords);

    rows.push({
      model,
      caseId,
      fileName,
      expectedVerdict: testCase.expectedVerdict,
      modelReportedVerdict: result.modelReportedVerdict,
      finalVerdict: result.finalVerdict,
      malformedOutput: !result.ok,
      claimsProposed: result.claimedCount,
      survivingClaims: result.supportedCount,
      invalidOrFabricatedCitations,
      wrongConfident,
      commandsBlocked: result.blockedCommandCount,
      survivedWithoutExpectedKeywords,
      reasonCodes: result.claims.map((c) => `${c.status}:${c.reasonCode}`),
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceDirectory: 'docs/evidence/real-model-outputs',
    totalOutputsEvaluated: rows.length,
    rows,
  };
}
