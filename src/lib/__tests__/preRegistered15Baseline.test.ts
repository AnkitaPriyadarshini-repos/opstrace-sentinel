import { describe, expect, it } from 'vitest';
import {
  PRE_REGISTERED_12_BENCHMARK_CASES,
  PRE_REGISTERED_15_DATASET_META,
} from '@/data/preRegisteredBenchmark12';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';

describe('Pre-Registered 15-Case Baseline — Untuned Local Engine (Dataset 2cc05f3)', () => {
  it('runs all 15 locked cases once through the untuned local engine and prints exact raw metrics', async () => {
    expect(PRE_REGISTERED_12_BENCHMARK_CASES).toHaveLength(15);
    expect(PRE_REGISTERED_15_DATASET_META.authoringProvenance).toBe(
      'AI-generated draft reviewed by project owner'
    );

    let diagExpected = 0;
    let diagCorrect = 0;
    let newClassExp = 0;
    let newClassHit = 0;
    let varExp = 0;
    let varHit = 0;
    let refExpected = 0;
    let refNonGrounded = 0;
    let falseRefusals = 0;
    let wrongConfident = 0;
    let verifiedCites = 0;
    let strippedCites = 0;
    let kwHits = 0;

    const rows: Array<Record<string, unknown>> = [];

    for (const c of PRE_REGISTERED_12_BENCHMARK_CASES) {
      const raw = await analyzeIncident({
        workspaceId: c.workspaceId,
        workspaceName: c.workspaceName,
        query: c.query,
        documents: c.documents,
        history: [],
        preferLocalEngine: true,
      });
      const gated = enforceGroundedOutput(raw, c.documents);
      const actual = gated.safeResponse.verdict;
      const expected3Way = c.threeWayVerdict ?? c.expectedVerdict;
      const textForKw = `${gated.safeResponse.summary} ${gated.safeResponse.answer}`.toLowerCase();
      const kwMatched = c.expectedCauseKeywords.some((k) =>
        textForKw.includes(k.toLowerCase())
      );
      if (kwMatched) kwHits += 1;
      verifiedCites += gated.verifiedCount;
      strippedCites += gated.strippedCount;

      const expectsGrounded = expected3Way === 'grounded';
      if (expectsGrounded) {
        diagExpected += 1;
        if (actual === 'grounded') diagCorrect += 1;
        else falseRefusals += 1;

        if (c.category === 'format_variant') {
          varExp += 1;
          if (actual === 'grounded') varHit += 1;
        } else {
          newClassExp += 1;
          if (actual === 'grounded') newClassHit += 1;
        }
      } else {
        refExpected += 1;
        if (actual === 'grounded') wrongConfident += 1;
        else refNonGrounded += 1;
      }

      rows.push({
        id: c.id,
        category: c.category,
        threeWayExpected: expected3Way,
        actualVerdict: actual,
        confidencePct: Math.round(gated.safeResponse.overallConfidence * 100),
        kwMatched,
        verified: gated.verifiedCount,
        stripped: gated.strippedCount,
      });
    }

    console.log(
      JSON.stringify(
        {
          datasetCommit: '2cc05f3',
          total: PRE_REGISTERED_12_BENCHMARK_CASES.length,
          diagExpected,
          diagCorrect,
          newClassExp,
          newClassHit,
          varExp,
          varHit,
          refExpected,
          refNonGrounded,
          falseRefusals,
          wrongConfident,
          kwHits,
          verifiedCites,
          strippedCites,
          rows,
        },
        null,
        2
      )
    );

    expect(strippedCites).toBe(0);
    expect(wrongConfident).toBe(0);
  });
});
