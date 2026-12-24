import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { CitationExcerpt } from '@/types/opstrace';
import { formatEvalSummaryTable, runGoldenEvalSuite } from '../../../scripts/eval-harness';

describe('Execution-Boundary Citation Guardrail (enforceGroundedOutput)', () => {
  it('passes valid grounded citations unchanged with failClosed=false', async () => {
    const scenario = DEMO_SCENARIOS['checkout-502'];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    const gated = enforceGroundedOutput(raw, scenario.documents);
    expect(gated.failClosed).toBe(false);
    expect(gated.strippedCount).toBe(0);
    expect(gated.verifiedCount).toBe(raw.citations.length);
    expect(gated.safeResponse).toEqual(raw);
  });

  it('strips tampered citations and forces insufficient_evidence when zero valid citations remain', async () => {
    const scenario = DEMO_SCENARIOS['checkout-502'];
    const raw = await analyzeIncident({
      workspaceId: scenario.workspace.id,
      workspaceName: scenario.workspace.name,
      query: scenario.defaultQuery,
      documents: scenario.documents,
      history: [],
      preferLocalEngine: true,
    });

    const tamperedCitation: CitationExcerpt = {
      ...raw.citations[0],
      id: 'tampered_cit_hash',
      snippetHash: 'fnv_00000000deadbeef',
    };

    const partialPoisoned = {
      ...raw,
      citations: [...raw.citations.slice(0, 2), tamperedCitation],
      traceSteps: raw.traceSteps.map((s) => ({
        ...s,
        citations: s.citations.filter((c) => c.id !== raw.citations[0].id),
      })),
    };

    const partialResult = enforceGroundedOutput(partialPoisoned, scenario.documents);
    expect(partialResult.failClosed).toBe(true);
    expect(partialResult.strippedCount).toBe(1);
    expect(partialResult.safeResponse.citations.some((c) => c.id === 'tampered_cit_hash')).toBe(
      false
    );
    expect(partialResult.safeResponse.answer).toContain('Guardrail Notice');

    const fullyPoisoned = {
      ...raw,
      citations: [tamperedCitation],
      traceSteps: raw.traceSteps.map((s) => ({
        ...s,
        citations: [tamperedCitation],
      })),
    };

    const totalResult = enforceGroundedOutput(fullyPoisoned, scenario.documents);
    expect(totalResult.failClosed).toBe(true);
    expect(totalResult.verifiedCount).toBe(0);
    expect(totalResult.strippedCount).toBe(1);
    expect(totalResult.safeResponse.verdict).toBe('insufficient_evidence');
    expect(totalResult.safeResponse.overallConfidence).toBeLessThanOrEqual(0.15);
    expect(totalResult.safeResponse.answer).toContain('Insufficient Evidence');
  });
});

describe('Golden Eval Harness (4/4 Scenarios)', () => {
  it('passes all 4 golden scenarios with 100% citation precision and refusal recall', async () => {
    const report = await runGoldenEvalSuite();
    const table = formatEvalSummaryTable(report);
    console.log('\n' + table);

    expect(report.results).toHaveLength(4);
    expect(report.allPassed).toBe(true);
    expect(table).toContain('checkout-502');
    expect(table).toContain('auth-timeout-ambiguous');
    expect(table).toContain('k8s-oomkilled-sample');
    expect(table).toContain('injected-bad-citation');
  });
});
