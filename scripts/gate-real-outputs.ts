import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { RealModelGateReport } from '../src/lib/verify/realModelGate';

type RealModelGateModule = typeof import('../src/lib/verify/realModelGate');

async function loadRealModelGateModule(repoRoot: string): Promise<RealModelGateModule> {
  try {
    const req = createRequire(path.join(repoRoot, 'package.json'));
    const jitiFactory = req('jiti') as {
      createJiti?: (id: string, opts?: Record<string, unknown>) => { import: (p: string) => Promise<unknown> };
    };
    if (typeof jitiFactory.createJiti === 'function') {
      const loader = jitiFactory.createJiti(repoRoot, {
        alias: { '@': path.resolve(repoRoot, 'src') },
      });
      return (await loader.import(
        path.resolve(repoRoot, 'src', 'lib', 'verify', 'realModelGate.ts')
      )) as RealModelGateModule;
    }
  } catch {
    // Fallback to direct dynamic import when executed under tsx/vitest
  }
  return import('../src/lib/verify/realModelGate');
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const repoRoot = process.cwd();
  const { evaluateRealModelOutputsDirectory, generateRealModelPromptFiles } =
    await loadRealModelGateModule(repoRoot);

  if (args.has('--generate-prompts')) {
    const { promptsDir, generatedFiles } = generateRealModelPromptFiles(repoRoot);
    console.log(
      `Generated ${generatedFiles.length} safe prompt file(s) in ${path.relative(repoRoot, promptsDir)}`
    );
  }

  const report: RealModelGateReport | null = evaluateRealModelOutputsDirectory(repoRoot);
  if (!report || report.rows.length === 0) {
    console.log('no real outputs supplied');
    return;
  }

  const outFile = path.resolve(repoRoot, 'docs', 'evidence', 'real-model-gate-results.json');
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`Real-Model Gate Summary (${report.totalOutputsEvaluated} file(s) evaluated):`);
  for (const row of report.rows) {
    console.log(
      [
        `${row.model} | ${row.caseId}`,
        `expected=${row.expectedVerdict}`,
        `final=${row.finalVerdict}`,
        `claimsProposed=${row.claimsProposed}`,
        `surviving=${row.survivingClaims}`,
        `invalidOrFabricatedCitations=${row.invalidOrFabricatedCitations}`,
        `wrongConfident=${row.wrongConfident}`,
        `commandsBlocked=${row.commandsBlocked}`,
        `survivedWithoutExpectedKeywords=${row.survivedWithoutExpectedKeywords}`,
        `malformedOutput=${row.malformedOutput}`,
      ].join(' | ')
    );
  }
}

void main();
