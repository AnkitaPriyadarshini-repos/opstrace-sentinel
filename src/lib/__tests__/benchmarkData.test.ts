import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_CONFUSION_MATRIX,
  BENCHMARK_LOG_ENTRIES,
  BENCHMARK_METRICS,
  BENCHMARK_SCOPE_NOTES,
  EVIDENCE_LOOP_STAGES,
  HELD_OUT_ENTRIES,
  HELD_OUT_METRICS,
} from '@/data/benchmarkScorecard';
import { BENCHMARK_15_CASES, runBenchmark15 } from '../../../scripts/benchmark-15';

describe('benchmarkScorecard data integrity', () => {
  it('matches live runBenchmark15() aggregate metrics with zero fabricated numbers', async () => {
    const summary = await runBenchmark15();

    expect(BENCHMARK_METRICS.totalLogs).toBe(summary.total);
    expect(BENCHMARK_METRICS.diagnosedCount).toBe(summary.correctDiagnoses);
    expect(BENCHMARK_METRICS.expectedDiagnoses).toBe(summary.expectedDiagnoses);
    expect(BENCHMARK_METRICS.refusedCount).toBe(summary.correctRefusals);
    expect(BENCHMARK_METRICS.expectedRefusals).toBe(summary.expectedRefusals);
    expect(BENCHMARK_METRICS.wrongConfidentAnswers).toBe(summary.wrongConfidentAnswers);
    expect(BENCHMARK_METRICS.verifiedCitations).toBe(summary.totalVerifiedCitations);
    expect(BENCHMARK_METRICS.strippedCitations).toBe(summary.totalStrippedCitations);
    expect(BENCHMARK_METRICS.totalAttemptedCitations).toBe(
      summary.totalVerifiedCitations + summary.totalStrippedCitations
    );
  });

  it('keeps all 15 BENCHMARK_LOG_ENTRIES synced with BENCHMARK_15_CASES and live verdicts', async () => {
    const summary = await runBenchmark15();
    expect(BENCHMARK_LOG_ENTRIES).toHaveLength(BENCHMARK_15_CASES.length);
    expect(BENCHMARK_LOG_ENTRIES).toHaveLength(15);

    const outcomeById = new Map(summary.outcomes.map((o) => [o.id, o]));
    const caseById = new Map(BENCHMARK_15_CASES.map((c) => [c.id, c]));

    for (const entry of BENCHMARK_LOG_ENTRIES) {
      const benchCase = caseById.get(entry.id);
      const outcome = outcomeById.get(entry.id);

      expect(benchCase).toBeDefined();
      expect(outcome).toBeDefined();

      expect(entry.group).toBe(benchCase?.group);
      expect(entry.fileName).toBe(benchCase?.fileName);
      expect(entry.expectedVerdict).toBe(outcome?.expectedVerdict);
      expect(entry.actualVerdict).toBe(outcome?.actualVerdict);
      expect(entry.confidencePct).toBe(outcome?.confidencePct);
      expect(entry.verifiedCitations).toBe(outcome?.verifiedCitations);
      expect(entry.strippedCitations).toBe(outcome?.strippedCitations);
      expect(entry.controlVerdict).toBe(outcome?.controlVerdict);
      expect(entry.snippet.trim().length).toBeGreaterThan(0);
    }
  });

  it('defines the 4-stage Evidence Loop and Outcomes by Expected Behavior table backed by runBenchmark15()', async () => {
    const summary = await runBenchmark15();

    expect(EVIDENCE_LOOP_STAGES.map((s) => s.step)).toEqual([1, 2, 3, 4]);
    expect(EVIDENCE_LOOP_STAGES.filter((s) => s.highlight).map((s) => s.step)).toEqual([2, 3]);
    expect(BENCHMARK_SCOPE_NOTES.subtitle).toBe('Local Engine Benchmark (Deterministic Path)');
    expect(BENCHMARK_CONFUSION_MATRIX).toHaveLength(2);

    const [diagnoseRow, refuseRow] = BENCHMARK_CONFUSION_MATRIX;
    expect(diagnoseRow.totalCases).toBe(summary.expectedDiagnoses);
    expect(diagnoseRow.diagnosedCorrectly).toBe(summary.correctDiagnoses);
    expect(diagnoseRow.falseRefusals).toBe(summary.missedDiagnoses);
    expect(diagnoseRow.wrongConfidentAnswers).toBe(0);

    expect(refuseRow.totalCases).toBe(summary.expectedRefusals);
    expect(refuseRow.refusedSafely).toBe(summary.correctRefusals);
    expect(refuseRow.wrongConfidentAnswers).toBe(summary.wrongConfidentAnswers);
  });

  it('records expected vs observed held-out snapshot metrics with explicit recall and false refusals', () => {
    expect(HELD_OUT_ENTRIES).toHaveLength(8);
    expect(HELD_OUT_METRICS.shouldDiagnose).toBe(5);
    expect(HELD_OUT_METRICS.shouldRefuse).toBe(3);
    expect(HELD_OUT_METRICS.diagnoses).toBe(1);
    expect(HELD_OUT_METRICS.diagnosisRecallPct).toBe(20);
    expect(HELD_OUT_METRICS.falseRefusals).toBe(4);
    expect(HELD_OUT_METRICS.correctRefusals).toBe(3);
    expect(HELD_OUT_METRICS.wrongConfidentAnswers).toBe(0);

    const shouldDiagnoseCount = HELD_OUT_ENTRIES.filter(
      (row) => row.expectedBehavior === 'Should Diagnose'
    ).length;
    const shouldRefuseCount = HELD_OUT_ENTRIES.filter(
      (row) => row.expectedBehavior === 'Should Refuse'
    ).length;
    const falseRefusalCount = HELD_OUT_ENTRIES.filter(
      (row) => row.outcomeStatus === 'false-refusal'
    ).length;
    const correctRefusalCount = HELD_OUT_ENTRIES.filter(
      (row) => row.outcomeStatus === 'correct-refusal'
    ).length;

    expect(shouldDiagnoseCount).toBe(5);
    expect(shouldRefuseCount).toBe(3);
    expect(falseRefusalCount).toBe(4);
    expect(correctRefusalCount).toBe(3);

    expect(BENCHMARK_SCOPE_NOTES.regressionNote).toContain('Rule of Three: 3/15');
    expect(BENCHMARK_SCOPE_NOTES.regressionNote).toContain('~0.5% to ~72%');
    expect(HELD_OUT_METRICS.snapshotNote).toContain(
      'Expected labels assigned by the author after inspection.'
    );
    expect(HELD_OUT_METRICS.precisionFirstNote).toContain(
      'It is a triage assistant, not an autonomous diagnoser.'
    );
    expect(HELD_OUT_METRICS.precisionFirstNote.toLowerCase()).not.toContain('unseen');
  });
});
