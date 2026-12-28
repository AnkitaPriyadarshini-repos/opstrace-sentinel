import { describe, expect, it } from 'vitest';
import {
  formatThreeWayReport,
  runRulesOnlyMode,
  runThreeWayBenchmark,
} from '../../../scripts/benchmark-3way';
import { PRE_REGISTERED_BENCHMARK_CASES } from '@/data/preRegisteredBenchmark';

describe('Pre-Registered 9-Case Benchmark — (a) Rules Only Baseline', () => {
  it('verifies dataset invariants and records untuned (a) Rules Only baseline without false confident answers', async () => {
    expect(PRE_REGISTERED_BENCHMARK_CASES).toHaveLength(9);

    const rulesSummary = await runRulesOnlyMode();
    const report = await runThreeWayBenchmark({
      includeLiveBedrock: process.env.OPSTRACE_RUN_LIVE_BEDROCK === '1',
    });

    console.log('\n' + formatThreeWayReport(report) + '\n');

    expect(rulesSummary.executed).toBe(true);
    expect(rulesSummary.total).toBe(9);
    expect(rulesSummary.expectedDiagnoses).toBe(6);
    expect(rulesSummary.expectedRefusals).toBe(3);

    // Zero unverified citations and zero wrong confident answers on the 3 refusal cases
    expect(rulesSummary.totalUnverifiedCitations).toBe(0);
    expect(rulesSummary.wrongConfidentAnswers).toBe(0);
    expect(rulesSummary.correctRefusals).toBe(3);
  });
});
