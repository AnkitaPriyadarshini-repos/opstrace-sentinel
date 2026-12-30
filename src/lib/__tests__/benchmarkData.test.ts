import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_CONFUSION_MATRIX,
  BENCHMARK_LOG_ENTRIES,
  BENCHMARK_METRICS,
  BENCHMARK_SCOPE_NOTES,
  DNS_CORRELATION_HOLDOUT_CASES,
  DNS_CORRELATION_HOLDOUT_SUMMARY,
  EVIDENCE_LOOP_STAGES,
  FALSE_REASSURANCE_METRICS,
  HELD_OUT_ENTRIES,
  HELD_OUT_METRICS,
  HELD_OUT_V2_FROZEN_ROWS,
  HELD_OUT_V2_SUMMARY,
  THREE_WAY_CASE_COMPARISON,
  THREE_WAY_PRE_REGISTERED_META,
  THREE_WAY_PRE_REGISTERED_SUMMARY,
} from '@/data/benchmarkScorecard';
import { HELD_OUT_V2_CASES } from '@/data/heldOutV2';
import { BENCHMARK_15_CASES, runBenchmark15 } from '../../../scripts/benchmark-15';
import { runHeldOutV2Evaluation } from '@/lib/eval/heldOutV2Runner';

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

  it('keeps pre-registered 9-case 3-way scorecard aligned with observed docs/benchmark-results.md numbers', () => {
    expect(THREE_WAY_PRE_REGISTERED_META.datasetCommit).toBe('0c1d390');
    expect(THREE_WAY_PRE_REGISTERED_META.modelId).toBe('gemini-3.5-flash-lite');
    expect(THREE_WAY_CASE_COMPARISON).toHaveLength(9);

    const [rules, ungated, gated] = THREE_WAY_PRE_REGISTERED_SUMMARY;
    expect(rules.diagnoses).toBe(1);
    expect(rules.refusals).toBe(3);
    expect(rules.wrongConfidentAnswers).toBe(0);
    expect(rules.verifiedCitations).toBe(38);

    expect(ungated.diagnoses).toBe(6);
    expect(ungated.refusals).toBe(2);
    expect(ungated.wrongConfidentAnswers).toBe(0);
    expect(ungated.verifiedCitations).toBe(24);

    expect(gated.diagnoses).toBe(6);
    expect(gated.refusals).toBe(2);
    expect(gated.wrongConfidentAnswers).toBe(1);
    expect(gated.verifiedCitations).toBe(25);
    expect(gated.unverifiedCitations).toBe(0);
  });

  it('documents ho-1 DNS holdout honestly as 4/5 passed, 1 safe false refusal, 0 wrong confident answers', () => {
    expect(DNS_CORRELATION_HOLDOUT_CASES).toHaveLength(5);
    expect(DNS_CORRELATION_HOLDOUT_SUMMARY.passedExpectedIdeal).toBe(4);
    expect(DNS_CORRELATION_HOLDOUT_SUMMARY.safeFalseRefusals).toBe(1);
    expect(DNS_CORRELATION_HOLDOUT_SUMMARY.wrongConfidentAnswers).toBe(0);
    const ho1 = DNS_CORRELATION_HOLDOUT_CASES.find((c) => c.id === 'ho-1');
    expect(ho1?.observedVerdict).toBe('insufficient_evidence');
    expect(ho1?.outcome).toBe('safe-false-refusal');
  });

  it('syncs HELD_OUT_V2_FROZEN_ROWS and data-computed false reassurance metrics with live frozen evaluation', async () => {
    const live = await runHeldOutV2Evaluation(HELD_OUT_V2_CASES);

    expect(HELD_OUT_V2_FROZEN_ROWS).toHaveLength(live.totalCases);
    expect(HELD_OUT_V2_SUMMARY.totalCases).toBe(live.totalCases);
    expect(HELD_OUT_V2_SUMMARY.exactVerdictMatches).toBe(live.exactVerdictMatches);
    expect(HELD_OUT_V2_SUMMARY.falseRefusals).toBe(live.falseRefusals);
    expect(HELD_OUT_V2_SUMMARY.wrongConfidentAnswers).toBe(live.wrongConfidentAnswers);
    expect(HELD_OUT_V2_SUMMARY.verifiedCitations).toBe(live.verifiedCitations);
    expect(HELD_OUT_V2_SUMMARY.strippedCitations).toBe(live.strippedCitations);

    const liveById = new Map(live.rows.map((r) => [r.id, r]));
    for (const row of HELD_OUT_V2_FROZEN_ROWS) {
      const actual = liveById.get(row.id);
      expect(actual).toBeDefined();
      expect(row.actualVerdict).toBe(actual?.actualVerdict);
      expect(row.verifiedCitations).toBe(actual?.verifiedCitations);
      expect(row.strippedCitations).toBe(actual?.strippedCitations);
    }

    expect(FALSE_REASSURANCE_METRICS.regression15.falseReassuranceCount).toBe(0);
    expect(FALSE_REASSURANCE_METRICS.snapshot8.falseReassuranceCount).toBe(0);
    expect(FALSE_REASSURANCE_METRICS.untuned15.falseReassuranceCount).toBe(0);
    expect(FALSE_REASSURANCE_METRICS.devSetV3.falseReassuranceCount).toBe(2);
    expect(FALSE_REASSURANCE_METRICS.heldOutV2.falseReassuranceCount).toBe(1);
    expect(FALSE_REASSURANCE_METRICS.heldOutV2.flaggedIds).toEqual([
      'hv2-02-github-oct21-symptoms',
    ]);
  });
});
