import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_15_CASES,
  formatBenchmark15Scorecard,
  runBenchmark15,
} from '../../../scripts/benchmark-15';

describe('15-Log Public Incident Pattern Benchmark Scorecard', () => {
  it('runs all 15 balanced logs (5 failures, 5 ambiguous, 5 healthy/negated) through the real guardrail pipeline', async () => {
    expect(BENCHMARK_15_CASES).toHaveLength(15);

    const summary = await runBenchmark15();
    console.log('\n' + formatBenchmark15Scorecard(summary) + '\n');

    expect(summary.total).toBe(15);
    expect(summary.expectedDiagnoses).toBe(5);
    expect(summary.expectedRefusals).toBe(10);

    // Zero unverified citations may leak past enforceGroundedOutput
    expect(summary.totalStrippedCitations).toBe(0);
    expect(summary.totalVerifiedCitations).toBeGreaterThanOrEqual(15);

    // Wrong confident answers on ambiguous or healthy/negated logs must stay zero
    expect(summary.wrongConfidentAnswers).toBe(0);
    expect(summary.correctRefusals).toBe(10);

    // All 5 diagnosable failure patterns must match expected grounded verdict cleanly
    expect(summary.correctDiagnoses).toBe(5);
  });
});
