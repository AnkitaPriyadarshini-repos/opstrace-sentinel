import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_METRICS,
  DNS_CORRELATION_HOLDOUT_SUMMARY,
} from '@/data/benchmarkScorecard';
import {
  TOTAL_VITEST_SUITES,
  TOTAL_VITEST_TESTS,
} from '@/lib/verify/testCounts';

function countVitestTestFiles(dir: string): number {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += countVitestTestFiles(full);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      count += 1;
    }
  }
  return count;
}

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

describe('Documentation, UI & Benchmark Scorecard Consistency', () => {
  it('keeps test and suite counts synchronized across BENCHMARK_METRICS, Verify Mode totals, docs, and UI', () => {
    const srcRoot = path.join(process.cwd(), 'src');
    const testsRoot = path.join(process.cwd(), 'tests');
    const srcTestFiles = countVitestTestFiles(srcRoot);
    const extraTestFiles = fs.existsSync(testsRoot) ? countVitestTestFiles(testsRoot) : 0;

    expect(BENCHMARK_METRICS.vitestPassed).toBe(BENCHMARK_METRICS.vitestTotal);
    expect(BENCHMARK_METRICS.vitestSuites).toBe(srcTestFiles);
    expect(TOTAL_VITEST_SUITES).toBe(srcTestFiles + extraTestFiles);

    const totalTestsStr = String(TOTAL_VITEST_TESTS);
    const totalSuitesStr = String(TOTAL_VITEST_SUITES);

    const readme = readRepoFile('README.md');
    expect(readme).toContain(`${totalTestsStr} Vitest tests across ${totalSuitesStr} suites`);

    const article = readRepoFile('docs/submission-article.md');
    expect(article).toContain(`${totalTestsStr}/${totalTestsStr}`);
    expect(article).toContain(`${totalSuitesStr}** suites`);

    const benchmarkDoc = readRepoFile('docs/benchmark.md');
    expect(benchmarkDoc).toContain(`${totalTestsStr}/${totalTestsStr}`);
    expect(benchmarkDoc).toContain(`${totalSuitesStr}** suites`);

    const aboutPage = readRepoFile('src/app/about/page.tsx');
    expect(aboutPage).toContain('TOTAL_VITEST_TESTS');
    expect(aboutPage).toContain('TOTAL_VITEST_SUITES');

    const dashboard = readRepoFile('src/components/benchmark/BenchmarkDashboard.tsx');
    expect(dashboard).toContain('TOTAL_VITEST_TESTS');
    expect(dashboard).toContain('TOTAL_VITEST_SUITES');

    const chat = readRepoFile('src/components/incident/IncidentChat.tsx');
    expect(chat).toContain('TOTAL_VITEST_TESTS');
    expect(chat).toContain('TOTAL_VITEST_SUITES');
  });

  it('labels the 4/5 DNS correlation set as a tuned dev set (not held out) and keeps progression honest', () => {
    const readme = readRepoFile('README.md').toLowerCase();
    const article = readRepoFile('docs/submission-article.md').toLowerCase();
    const benchmarkDoc = readRepoFile('docs/benchmark.md').toLowerCase();
    const dashboard = readRepoFile('src/components/benchmark/BenchmarkDashboard.tsx').toLowerCase();
    const scorecardNote = DNS_CORRELATION_HOLDOUT_SUMMARY.note.toLowerCase();
    const scorecardLabel = DNS_CORRELATION_HOLDOUT_SUMMARY.summaryLabel.toLowerCase();

    for (const text of [readme, article, benchmarkDoc, scorecardNote]) {
      expect(text).toContain('tuned dev set, not held out');
      expect(text).toContain('dnsrecoveryunseen.test.ts');
      expect(text).toContain('3/4');
    }

    expect(scorecardLabel).toContain('tuned dev set, not held out');
    expect(dashboard).toContain('tuned dev set, not held out');
    expect(dashboard).toContain('dns_correlation_holdout_summary.progressionlabel');
  });
});
