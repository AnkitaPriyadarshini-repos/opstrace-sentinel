import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_METRICS,
  DNS_CORRELATION_HOLDOUT_SUMMARY,
} from '@/data/benchmarkScorecard';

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
  it('keeps test and suite counts synchronized across BENCHMARK_METRICS, docs, and UI', () => {
    const root = path.join(process.cwd(), 'src');
    const actualTestFiles = countVitestTestFiles(root);

    expect(BENCHMARK_METRICS.vitestPassed).toBe(BENCHMARK_METRICS.vitestTotal);
    expect(BENCHMARK_METRICS.vitestSuites).toBe(actualTestFiles);

    const testCountStr = String(BENCHMARK_METRICS.vitestPassed);
    const suiteCountStr = String(BENCHMARK_METRICS.vitestSuites);

    const readme = readRepoFile('README.md');
    expect(readme).toContain(`${testCountStr} Vitest tests across ${suiteCountStr} suites`);

    const article = readRepoFile('docs/submission-article.md');
    expect(article).toContain(`${testCountStr}/${testCountStr}`);
    expect(article).toContain(`${suiteCountStr}** suites`);

    const benchmarkDoc = readRepoFile('docs/benchmark.md');
    expect(benchmarkDoc).toContain(`${testCountStr}/${testCountStr}`);
    expect(benchmarkDoc).toContain(`${suiteCountStr}** suites`);

    const dashboard = readRepoFile('src/components/benchmark/BenchmarkDashboard.tsx');
    expect(dashboard).toContain('BENCHMARK_METRICS.vitestPassed');
    expect(dashboard).toContain('BENCHMARK_METRICS.vitestSuites');

    const chat = readRepoFile('src/components/incident/IncidentChat.tsx');
    expect(chat).toContain('BENCHMARK_METRICS.vitestPassed');
    expect(chat).toContain('BENCHMARK_METRICS.vitestSuites');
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
