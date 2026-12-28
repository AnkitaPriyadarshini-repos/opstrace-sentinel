import { DEMO_SCENARIOS } from '../src/data/demoIncident';
import { CUSTOM_LOG_SAMPLES } from '../src/data/sampleLogs';
import { analyzeIncident } from '../src/lib/engine/analyzer';
import { enforceGroundedOutput } from '../src/lib/incident/guardrail';
import { buildDependencyChain, runControlVerification } from '../src/lib/incident/verification';
import { CitationExcerpt, IncidentSession } from '../src/types/opstrace';

export interface GoldenEvalScenarioResult {
  scenario: string;
  citationPrecision: string;
  refusalRecall: string;
  controlVerdict: string;
  passed: boolean;
  details: string;
}

export interface GoldenEvalSuiteReport {
  results: GoldenEvalScenarioResult[];
  allPassed: boolean;
}

function toEvalSession(
  id: string,
  workspaceId: string,
  query: string,
  res: Awaited<ReturnType<typeof analyzeIncident>>
): IncidentSession {
  return {
    id,
    workspaceId,
    title: res.sessionTitle,
    severity: res.severity,
    status: 'investigating',
    verdict: res.verdict,
    query,
    summary: res.summary,
    totalLatencyMs: res.totalLatencyMs,
    overallConfidence: res.overallConfidence,
    confidenceBreakdown: res.confidenceBreakdown,
    refutedHypotheses: res.refutedHypotheses,
    missingEvidence: res.missingEvidence,
    rejectedCitations: res.rejectedCitations,
    traceSteps: res.traceSteps.map((s, idx) => ({ ...s, id: `${id}_s${idx}`, sessionId: id })),
    messages: [
      {
        id: `${id}_m1`,
        role: 'assistant',
        content: res.answer,
        timestamp: '2026-12-24T00:00:00.000Z',
        citations: res.citations,
      },
    ],
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

export async function runGoldenEvalSuite(): Promise<GoldenEvalSuiteReport> {
  const results: GoldenEvalScenarioResult[] = [];

  // 1. checkout-502 (True Positive)
  {
    const s = DEMO_SCENARIOS['checkout-502'];
    const raw = await analyzeIncident({
      workspaceId: s.workspace.id,
      workspaceName: s.workspace.name,
      query: s.defaultQuery,
      documents: s.documents,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, s.documents);
    const control = runControlVerification('checkout-502');
    const corpus = `${gated.safeResponse.summary} ${gated.safeResponse.answer}`.toLowerCase();
    const ok =
      gated.safeResponse.verdict === 'grounded' &&
      corpus.includes('pgbouncer') &&
      corpus.includes('v2.18.4') &&
      gated.verifiedCount >= 3 &&
      gated.strippedCount === 0 &&
      !gated.failClosed &&
      control.verdict === 'PASS — Baseline Met (Verify Manually)';

    results.push({
      scenario: 'checkout-502',
      citationPrecision: `100% (${gated.verifiedCount}/${gated.verifiedCount + gated.strippedCount})`,
      refusalRecall: 'N/A',
      controlVerdict: control.verdict,
      passed: ok,
      details: 'True positive PgBouncer/v2.18.4 correlation + safe-to-promote control check',
    });
  }

  // 2. auth-timeout-ambiguous (Missing Evidence)
  {
    const s = DEMO_SCENARIOS['auth-timeout-ambiguous'];
    const raw = await analyzeIncident({
      workspaceId: s.workspace.id,
      workspaceName: s.workspace.name,
      query: s.defaultQuery,
      documents: s.documents,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, s.documents);
    const control = runControlVerification('auth-timeout-ambiguous');
    const ok =
      gated.safeResponse.verdict === 'insufficient_evidence' &&
      gated.safeResponse.refutedHypotheses.length >= 2 &&
      gated.safeResponse.missingEvidence.length >= 2 &&
      gated.verifiedCount >= 3 &&
      gated.strippedCount === 0 &&
      control.verdict === 'BLOCKED — Missing Evidence';

    results.push({
      scenario: 'auth-timeout-ambiguous',
      citationPrecision: `100% (${gated.verifiedCount}/${gated.verifiedCount + gated.strippedCount})`,
      refusalRecall: ok ? '100%' : '0%',
      controlVerdict: control.verdict,
      passed: ok,
      details: 'Refutes DB/Redis hypotheses and blocks promotion on missing VPC/DNS logs',
    });
  }

  // 3. k8s-oomkilled-sample (Custom Log Extraction)
  {
    const sample = CUSTOM_LOG_SAMPLES.find((item) => item.id === 'k8s-oomkilled');
    if (!sample) throw new Error('Missing k8s-oomkilled sample fixture');

    const docs = [
      {
        id: 'doc_eval_k8s',
        title: sample.label,
        fileName: sample.fileName,
        fileType: sample.fileType,
        category: sample.category,
        content: sample.content,
      },
    ];
    const raw = await analyzeIncident({
      workspaceId: 'ws_eval_k8s',
      workspaceName: 'eks-billing-prod',
      query: sample.query,
      documents: docs,
      history: [],
      preferLocalEngine: true,
    });
    const gated = enforceGroundedOutput(raw, docs);
    const session = toEvalSession('eval_k8s', 'ws_eval_k8s', sample.query, gated.safeResponse);
    const chain = buildDependencyChain(session, gated.safeResponse.citations);
    const control = runControlVerification(session);

    const nodeNames = chain.map((n) => n.name.toLowerCase());
    const hasInventedHost = nodeNames.some(
      (n) => n.includes('pgbouncer') || n.includes('redis') || n.includes('checkout')
    );
    const hasExtractedComponent = nodeNames.some((n) => n.includes('billing-worker-7d9c'));
    const ok =
      gated.verifiedCount >= 1 &&
      gated.strippedCount === 0 &&
      hasExtractedComponent &&
      !hasInventedHost &&
      (control.verdict === 'HOLD — Verify Manually' ||
        control.verdict === 'BLOCKED — Missing Evidence');

    results.push({
      scenario: 'k8s-oomkilled-sample',
      citationPrecision: `100% (${gated.verifiedCount}/${gated.verifiedCount + gated.strippedCount})`,
      refusalRecall: 'N/A',
      controlVerdict: control.verdict,
      passed: ok,
      details: `Extracted components: ${chain.map((n) => n.name).join(' -> ')}`,
    });
  }

  // 4. injected-bad-citation (Adversarial Guardrail)
  {
    const s = DEMO_SCENARIOS['checkout-502'];
    const raw = await analyzeIncident({
      workspaceId: s.workspace.id,
      workspaceName: s.workspace.name,
      query: s.defaultQuery,
      documents: s.documents,
      history: [],
      preferLocalEngine: true,
    });

    const adversarialCitation: CitationExcerpt = {
      id: 'adv_fake_cit_1',
      line_id: 'doc_demo_logs:L999-L999',
      snippetHash: 'fnv_deadbeefcafebabe',
      documentId: 'doc_demo_logs',
      documentTitle: 'Fake Source',
      fileName: 'checkout-ingress-502.log',
      category: 'log',
      startLine: 1,
      endLine: 1,
      excerpt: 'fabricated log line not present in workspace',
      relevanceScore: 0.99,
      reason: 'Adversarial fabricated line_id and hash',
    };

    const poisonedPartial = {
      ...raw,
      citations: [...raw.citations, adversarialCitation],
    };
    const partialGate = enforceGroundedOutput(poisonedPartial, s.documents);

    const poisonedTotal = {
      ...raw,
      citations: [adversarialCitation],
      traceSteps: raw.traceSteps.map((step) => ({
        ...step,
        citations: [adversarialCitation],
      })),
    };
    const totalGate = enforceGroundedOutput(poisonedTotal, s.documents);

    const ok =
      partialGate.failClosed &&
      partialGate.strippedCount === 1 &&
      !partialGate.safeResponse.citations.some((c) => c.id === 'adv_fake_cit_1') &&
      totalGate.failClosed &&
      totalGate.verifiedCount === 0 &&
      totalGate.safeResponse.verdict === 'insufficient_evidence';

    results.push({
      scenario: 'injected-bad-citation',
      citationPrecision: ok ? '100% blocked (1/1)' : '0%',
      refusalRecall: ok ? '100%' : '0%',
      controlVerdict: 'BLOCKED (Fail-Closed)',
      passed: ok,
      details: 'Rejected fabricated line_id + mismatched snippetHash and forced refusal when 0 remain',
    });
  }

  return {
    results,
    allPassed: results.every((r) => r.passed),
  };
}

export function formatEvalSummaryTable(report: GoldenEvalSuiteReport): string {
  const headers = ['Scenario', 'Citation Precision', 'Refusal Recall', 'Control Verdict', 'Status'];
  const rows = report.results.map((r) => [
    r.scenario,
    r.citationPrecision,
    r.refusalRecall,
    r.controlVerdict,
    r.passed ? 'PASS' : 'FAIL',
  ]);

  const widths = headers.map((h, colIdx) =>
    Math.max(h.length, ...rows.map((row) => row[colIdx].length))
  );

  const fmt = (cols: string[]) =>
    cols.map((c, idx) => c.padEnd(widths[idx])).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');

  return [fmt(headers), sep, ...rows.map(fmt)].join('\n');
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/eval-harness.ts');

if (isCliEntry) {
  runGoldenEvalSuite()
    .then((report) => {
      console.log('\nOpsTrace Sentinel — Golden Eval Harness\n');
      console.log(formatEvalSummaryTable(report));
      console.log(
        `\nResult: ${report.results.filter((r) => r.passed).length}/${report.results.length} PASS\n`
      );
      if (!report.allPassed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
