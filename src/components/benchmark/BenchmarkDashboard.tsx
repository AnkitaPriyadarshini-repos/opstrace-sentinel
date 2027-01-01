'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  BENCHMARK_CONFUSION_MATRIX,
  BENCHMARK_LOG_ENTRIES,
  BENCHMARK_METRICS,
  BENCHMARK_SCOPE_NOTES,
  BenchmarkLogEntry,
  DNS_CORRELATION_HOLDOUT_CASES,
  DNS_CORRELATION_HOLDOUT_SUMMARY,
  EVIDENCE_LOOP_STAGES,
  HELD_OUT_ENTRIES,
  HELD_OUT_METRICS,
  PRE_REGISTERED_15_BASELINE_META,
  PRE_REGISTERED_15_BASELINE_ROWS,
  DEV_SET_V3_TUNED_META,
  DEV_SET_V3_TUNED_ROWS,
  DEV_SET_V3_1_META,
  HELD_OUT_V2_FROZEN_ROWS,
  HELD_OUT_V2_SUMMARY,
  FALSE_REASSURANCE_METRICS,
  THREE_WAY_CASE_COMPARISON,
  THREE_WAY_PRE_REGISTERED_META,
  THREE_WAY_PRE_REGISTERED_SUMMARY,
} from '@/data/benchmarkScorecard';
import { HELD_OUT_V2_CASES } from '@/data/heldOutV2';
import type { RealModelGateReport } from '@/lib/verify/realModelGate';
import { TOTAL_VITEST_SUITES, TOTAL_VITEST_TESTS } from '@/lib/verify/testCounts';
import { useIsHydrated } from '@/lib/useIsHydrated';
import { cn } from '@/lib/utils';

type FilterMode = 'all' | 'diagnosed' | 'refused' | 'negation';

export function BenchmarkDashboard({
  realModelGateResults = null,
}: {
  realModelGateResults?: RealModelGateReport | null;
}) {
  const isHydrated = useIsHydrated();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>('bm-lambda-bare-timeout');
  const [selectedStageStep, setSelectedStageStep] = useState<number>(2);

  const filteredEntries = useMemo(() => {
    switch (filter) {
      case 'diagnosed':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.group === 'failure');
      case 'refused':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.actualVerdict !== 'grounded');
      case 'negation':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.group === 'healthy');
      default:
        return BENCHMARK_LOG_ENTRIES;
    }
  }, [filter]);

  const activeStage =
    EVIDENCE_LOOP_STAGES.find((s) => s.step === selectedStageStep) ?? EVIDENCE_LOOP_STAGES[1];

  return (
    <div
      data-hydrated={isHydrated ? 'true' : 'false'}
      className="min-h-dvh w-full overflow-x-hidden bg-[#F6F5F1] text-[#171715]"
    >
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 w-full items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#EFECE6]/95 px-3 sm:px-6 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Workspace</span>
          </Link>
          <span className="hidden sm:inline text-[#625F58]">·</span>
          <span className="hidden sm:inline truncate font-sans text-xs text-[#57554E]">
            {BENCHMARK_SCOPE_NOTES.subtitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/about"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715]"
          >
            <span>About</span>
          </Link>
          <Link
            href="/?scenario=auth-timeout-ambiguous"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2.5 py-1 font-sans text-xs font-medium text-[#9A3412] transition-colors hover:border-[#9A3412]"
          >
            <span>Open Auth 504</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
          <Link
            href="/?scenario=checkout-502"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715]"
          >
            <span>Open Checkout 502</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        {/* Page Heading */}
        <section className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1 font-mono text-[11px] font-medium text-[#57554E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#166534]" />
            <span>
              Reproducible Evaluation · {TOTAL_VITEST_TESTS}/{TOTAL_VITEST_TESTS} Automated Tests Across{' '}
              {TOTAL_VITEST_SUITES} Suites
            </span>
          </div>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#171715]">
            {BENCHMARK_SCOPE_NOTES.subtitle}
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#57554E]">
            {BENCHMARK_SCOPE_NOTES.curationNote} Every case executes end-to-end through{' '}
            <code className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-1.5 py-0.5 font-mono text-xs text-[#171715]">
              analyzeIncident → enforceGroundedOutput → runControlVerification
            </code>
            .
          </p>
        </section>

        {/* 1. Top KPI Strip (4 high-contrast cards) */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#57554E]">
              <span>Safe Refusals</span>
              <ShieldAlert className="h-4 w-4 text-[#9A3412]" />
            </div>
            <div className="font-mono text-2xl font-semibold text-[#171715] tabular-nums">
              {BENCHMARK_METRICS.refusedCount}/{BENCHMARK_METRICS.expectedRefusals}
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              100% abstention on ambiguous &amp; negated logs
            </p>
          </div>

          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#57554E]">
              <span>Grounded Diagnoses</span>
              <CheckCircle2 className="h-4 w-4 text-[#166534]" />
            </div>
            <div className="font-mono text-2xl font-semibold text-[#171715] tabular-nums">
              {BENCHMARK_METRICS.diagnosedCount}/{BENCHMARK_METRICS.expectedDiagnoses}
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              100% verified root-cause hits on clear failures
            </p>
          </div>

          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#57554E]">
              <span>Wrong Confident Answers</span>
              <Activity className="h-4 w-4 text-[#166534]" />
            </div>
            <div className="font-mono text-2xl font-semibold text-[#166534] tabular-nums">
              {BENCHMARK_METRICS.wrongConfidentAnswers}
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              {BENCHMARK_METRICS.wrongConfidentAnswers} wrong confident answers (15-case set)
            </p>
          </div>

          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#57554E]">
              <span>Line-Verified Citations</span>
              <FileCheck2 className="h-4 w-4 text-[#171715]" />
            </div>
            <div className="font-mono text-2xl font-semibold text-[#171715] tabular-nums">
              {BENCHMARK_METRICS.verifiedCitations}/{BENCHMARK_METRICS.totalAttemptedCitations}
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              {BENCHMARK_METRICS.strippedCitations} unverified lines stripped in eval run
            </p>
          </div>
        </section>

        {/* 2. Evidence Loop Architecture Visual */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                Fail-Closed Evidence Loop Architecture
              </h2>
              <p className="font-sans text-xs text-[#57554E]">
                Click any stage below to inspect how OpsTrace avoids guessing during outages.
              </p>
            </div>
            <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#9A3412]">
              Core Differentiator: Stages 2 &amp; 3
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            {EVIDENCE_LOOP_STAGES.map((stage, idx) => {
              const isSelected = selectedStageStep === stage.step;
              return (
                <button
                  key={stage.step}
                  type="button"
                  disabled={!isHydrated}
                  onClick={() => setSelectedStageStep(stage.step)}
                  className={cn(
                    'relative flex flex-col items-start gap-1.5 rounded-[2px] border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-75',
                    stage.highlight
                      ? isSelected
                        ? 'border-[#9A3412] bg-[#FFFBEB]'
                        : 'border-[#9A3412]/35 bg-[#FFFBEB]/60 hover:border-[#9A3412]'
                      : isSelected
                        ? 'border-[#171715] bg-[#EFECE6]'
                        : 'border-[#D6D3CB] bg-[#F6F5F1] hover:border-[#625F58]'
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={cn(
                        'font-mono text-[11px] font-semibold tabular-nums',
                        stage.highlight ? 'text-[#9A3412]' : 'text-[#57554E]'
                      )}
                    >
                      0{stage.step}
                    </span>
                    {idx < EVIDENCE_LOOP_STAGES.length - 1 && (
                      <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-[#625F58]" />
                    )}
                  </div>
                  <div className="font-sans text-xs font-semibold text-[#171715]">
                    {stage.title}
                  </div>
                  <p className="font-sans text-[11.5px] leading-snug text-[#57554E]">
                    {stage.summary}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-2.5 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-4 py-3">
            <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-[#9A3412]" />
            <div className="space-y-0.5">
              <div className="font-sans text-xs font-semibold text-[#171715]">
                Stage 0{activeStage.step}: {activeStage.title}
              </div>
              <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                {activeStage.detail}
              </p>
            </div>
          </div>
        </section>

        {/* Ordered Pre-Registered & Tuned Benchmark Progression */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                1. Pre-Registered 15-Case Untuned Baseline (Locked {PRE_REGISTERED_15_BASELINE_META.datasetCommit} · 2/10)
              </h2>
              <span className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#57554E]">
                Dataset Commit {PRE_REGISTERED_15_BASELINE_META.datasetCommit} ·{' '}
                {PRE_REGISTERED_15_BASELINE_META.authoringProvenance}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#57554E]">
              {PRE_REGISTERED_15_BASELINE_META.honestyNote}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">New Unseen Classes (7)</div>
              <div className="font-mono text-lg font-semibold text-[#9A3412]">
                {PRE_REGISTERED_15_BASELINE_META.unseenClassRecall}
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Format Variants (3)</div>
              <div className="font-mono text-lg font-semibold text-[#171715]">
                {PRE_REGISTERED_15_BASELINE_META.formatVariantRecall}
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Non-Failure Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-[#166534]">
                0 / 5
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-[#171715]">
                {PRE_REGISTERED_15_BASELINE_META.verifiedCitations}/
                {PRE_REGISTERED_15_BASELINE_META.verifiedCitations} (
                {PRE_REGISTERED_15_BASELINE_META.strippedCitations} stripped)
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Category</th>
                  <th className="px-3.5 py-2.5 font-medium">3-Way Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Untuned)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {PRE_REGISTERED_15_BASELINE_ROWS.map((row) => {
                  const isMiss =
                    row.threeWayExpected === 'grounded' && row.actualVerdict !== 'grounded';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">{row.id}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.threeWayExpected}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.actualVerdict === 'grounded'
                            ? 'font-medium text-[#166534]'
                            : isMiss
                              ? 'font-medium text-[#9A3412]'
                              : 'text-[#57554E]'
                        )}
                      >
                        {row.actualVerdict} ({row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715] whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#57554E]">{row.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                2. Held-Out v2 (Frozen {HELD_OUT_V2_SUMMARY.datasetCommit} · Exact Match{' '}
                {HELD_OUT_V2_SUMMARY.exactVerdictMatches}/{HELD_OUT_V2_SUMMARY.totalCases})
              </h2>
              <span className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#57554E]">
                {HELD_OUT_V2_CASES.length} frozen cases · Engine {HELD_OUT_V2_SUMMARY.frozenEngineCommit}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#57554E]">
              {HELD_OUT_V2_SUMMARY.methodologyNote} Raw output archived in{' '}
              <code className="font-mono text-[#171715]">
                {HELD_OUT_V2_SUMMARY.rawEvidencePath}
              </code>
              .
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Exact 3-Way Match</div>
              <div className="font-mono text-lg font-semibold text-[#9A3412] tabular-nums">
                {HELD_OUT_V2_SUMMARY.exactVerdictMatches}/{HELD_OUT_V2_SUMMARY.totalCases} (
                {HELD_OUT_V2_SUMMARY.verdictAccuracyPct}%)
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Diagnosis Recall</div>
              <div className="font-mono text-lg font-semibold text-[#9A3412] tabular-nums">
                {HELD_OUT_V2_SUMMARY.diagnosisRecall}/{HELD_OUT_V2_SUMMARY.expectedGrounded}
              </div>
              <div className="text-[10.5px] text-[#625F58]">
                {HELD_OUT_V2_SUMMARY.falseRefusals} false refusals
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-[#166534] tabular-nums">
                {HELD_OUT_V2_SUMMARY.wrongConfidentAnswers}/{HELD_OUT_V2_SUMMARY.expectedNonGrounded}
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">False Reassurance</div>
              <div className="font-mono text-lg font-semibold text-[#9A3412] tabular-nums">
                {HELD_OUT_V2_SUMMARY.falseReassuranceCount}/
                {HELD_OUT_V2_SUMMARY.falseReassuranceAtRiskTotal}
              </div>
              <div className="text-[10.5px] text-[#625F58]">
                {HELD_OUT_V2_SUMMARY.falseReassuranceFlaggedIds.join(', ')}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-[#171715] tabular-nums">
                {HELD_OUT_V2_SUMMARY.verifiedCitations}/{HELD_OUT_V2_SUMMARY.verifiedCitations}
              </div>
              <div className="text-[10.5px] text-[#625F58]">
                {HELD_OUT_V2_SUMMARY.strippedCitations} stripped
              </div>
            </div>
          </div>

          <div
            tabIndex={0}
            className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]"
          >
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Frozen)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Evidence-Derived Rule Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {HELD_OUT_V2_FROZEN_ROWS.map((row) => {
                  const isMatch = row.expectedVerdict === row.actualVerdict;
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2">
                        <div className="font-mono text-[11px] text-[#171715]">{row.id}</div>
                        <div className="text-[10.5px] text-[#625F58]">{row.sourceKind}</div>
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.expectedVerdict}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.isFalseReassurance
                            ? 'text-[#B91C1C] font-semibold'
                            : isMatch
                              ? 'text-[#166534] font-medium'
                              : 'text-[#9A3412]'
                        )}
                      >
                        {row.actualVerdict}
                        {row.isFalseReassurance ? ' (false reassurance)' : ''}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715] whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#57554E]">
                        {row.evidenceDerivedRuleCheck}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#57554E]">
            <strong className="font-medium text-[#171715]">False Reassurance Computed From Data:</strong>{' '}
            False reassurance is defined as{' '}
            <code className="font-mono text-[#171715]">
              count(expected_verdict != &apos;no_failure_signature_found&apos; AND actual_verdict == &apos;no_failure_signature_found&apos;) / count(expected_verdict != &apos;no_failure_signature_found&apos;)
            </code>{' '}
            (the share of actual incident or insufficient-evidence cases that returned{' '}
            <code className="font-mono text-[#171715]">no_failure_signature_found</code>):{' '}
            <strong>{FALSE_REASSURANCE_METRICS.heldOutV2.falseReassuranceCount}/{FALSE_REASSURANCE_METRICS.heldOutV2.atRiskTotal}</strong>{' '}
            on Held-Out v2 (<code className="font-mono text-[#171715]">hv2-02</code>),{' '}
            <strong>{FALSE_REASSURANCE_METRICS.devSetV3.falseReassuranceCount}/{FALSE_REASSURANCE_METRICS.devSetV3.atRiskTotal}</strong>{' '}
            on Dev Set v3 (fixed in v3.1 for <code className="font-mono text-[#171715]">pr12-03</code>), and{' '}
            <strong>0</strong> across the 15-case regression, 8-case snapshot, and untuned 15-case sets.
            That is why every UI surface and doc renders{' '}
            <code className="font-mono text-[#171715]">no_failure_signature_found</code> as{' '}
            <em>&ldquo;No known failure signature matched. This is not evidence that the system is healthy.&rdquo;</em>{' '}
            Rule/verdict code frozen at <code className="font-mono text-[#171715]">8704d0e</code>;
            later commits removed unused provider plumbing only.
          </p>
        </section>

        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                3. Dev Set v3 (Tuned) — Declarative Signature Pack &amp; 3-Way Verdict
              </h2>
              <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#9A3412]">
                Rules written with knowledge of these cases; measures coverage, not generalization
              </span>
              <span className="rounded-[2px] border border-[#166534]/35 bg-[#F0FDF4] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#166534]">
                Rule Pack {DEV_SET_V3_TUNED_META.rulePackCommit} · Dataset{' '}
                {DEV_SET_V3_TUNED_META.datasetCommit} ·{' '}
                {DEV_SET_V3_TUNED_META.authoringProvenance}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#57554E]">
              {DEV_SET_V3_TUNED_META.honestyNote}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">New Unseen Classes (7)</div>
              <div className="font-mono text-lg font-semibold text-[#166534]">
                {DEV_SET_V3_TUNED_META.unseenClassRecall}
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Format Variants (3)</div>
              <div className="font-mono text-lg font-semibold text-[#166534]">
                {DEV_SET_V3_TUNED_META.formatVariantRecall}
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Non-Failure Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-[#166534]">
                0 / 5
              </div>
            </div>
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
              <div className="text-[11px] text-[#57554E]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-[#171715]">
                {DEV_SET_V3_TUNED_META.verifiedCitations}/
                {DEV_SET_V3_TUNED_META.verifiedCitations} (
                {DEV_SET_V3_TUNED_META.strippedCitations} stripped)
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Category</th>
                  <th className="px-3.5 py-2.5 font-medium">3-Way Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Dev Set v3)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {DEV_SET_V3_TUNED_ROWS.map((row) => {
                  const isMiss =
                    row.threeWayExpected === 'grounded' && row.actualVerdict !== 'grounded';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">{row.id}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.threeWayExpected}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.actualVerdict === 'grounded'
                            ? 'font-medium text-[#166534]'
                            : isMiss
                              ? 'font-medium text-[#9A3412]'
                              : 'text-[#57554E]'
                        )}
                      >
                        {row.actualVerdict} ({row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715] whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#57554E]">{row.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-sans text-xs font-semibold text-[#171715]">
                3b. Dev Set {DEV_SET_V3_1_META.version} — Published Beside v3 ({DEV_SET_V3_1_META.previousCommit})
              </h3>
              <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#9A3412]">
                Rules written with knowledge of these cases; measures coverage, not generalization
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#57554E]">
              <strong className="text-[#171715]">Changelog vs. v3:</strong> {DEV_SET_V3_1_META.changelog}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                <div className="text-[11px] text-[#57554E]">Dev-Set Coverage</div>
                <div className="font-mono text-sm font-semibold text-[#166534]">
                  {DEV_SET_V3_1_META.overallCoverage}
                </div>
              </div>
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                <div className="text-[11px] text-[#57554E]">Unseen Classes (7)</div>
                <div className="font-mono text-sm font-semibold text-[#166534]">
                  {DEV_SET_V3_1_META.unseenClassCoverage}
                </div>
              </div>
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                <div className="text-[11px] text-[#57554E]">Non-Failure Wrong Confident</div>
                <div className="font-mono text-sm font-semibold text-[#166534]">
                  0 / 5
                </div>
              </div>
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                <div className="text-[11px] text-[#57554E]">Verified Citations</div>
                <div className="font-mono text-sm font-semibold text-[#171715]">
                  {DEV_SET_V3_1_META.verifiedCitations}/{DEV_SET_V3_1_META.verifiedCitations} ({DEV_SET_V3_1_META.strippedCitations} stripped)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Outcomes by Expected Behavior Table */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-sans text-sm font-semibold text-[#171715]">
              Outcomes by Expected Behavior
            </h2>
            <p className="font-sans text-xs text-[#57554E]">
              Direct outputs from <code className="font-mono text-[#171715]">runBenchmark15()</code>{' '}
              — {BENCHMARK_SCOPE_NOTES.curationNote} {BENCHMARK_SCOPE_NOTES.liveModelDisclaimer}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Expected Class</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Diagnosed (grounded)</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">
                    Refused (insufficient_evidence)
                  </th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Wrong Confident</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {BENCHMARK_CONFUSION_MATRIX.map((row) => {
                  const isDiagnoseRow = row.id === 'should-diagnose';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-[#171715]">
                          {row.label} ({row.totalCases} cases)
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#57554E]">{row.summary}</div>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span
                          className={cn(
                            'font-medium',
                            isDiagnoseRow ? 'text-[#166534]' : 'text-[#57554E]'
                          )}
                        >
                          {row.diagnosedCorrectly}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span
                          className={cn(
                            'font-medium',
                            !isDiagnoseRow ? 'text-[#9A3412]' : 'text-[#57554E]'
                          )}
                        >
                          {isDiagnoseRow ? row.falseRefusals : row.refusedSafely}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span className="font-medium text-[#166534]">
                          {row.wrongConfidentAnswers}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#57554E]">
            {BENCHMARK_SCOPE_NOTES.regressionNote}
          </p>
        </section>

        {/* 4. Interactive 15-Log Breakdown Grid */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                15-Log Incident Benchmark Breakdown
              </h2>
              <p className="font-sans text-xs text-[#57554E]">
                {BENCHMARK_SCOPE_NOTES.curationNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `All (${BENCHMARK_METRICS.totalLogs})`],
                  ['diagnosed', `Diagnosed (${BENCHMARK_METRICS.diagnosedCount})`],
                  ['refused', `Refused (${BENCHMARK_METRICS.refusedCount})`],
                  ['negation', `Negation Traps (${BENCHMARK_METRICS.healthyNegatedCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={!isHydrated}
                  onClick={() => setFilter(key)}
                  className={cn(
                    'rounded-[2px] border px-3 py-1 font-sans text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-75',
                    filter === key
                      ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                      : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#57554E] hover:border-[#171715] hover:text-[#171715]'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#D6D3CB] overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF]">
            {filteredEntries.map((entry: BenchmarkLogEntry) => {
              const isExpanded = expandedId === entry.id;
              const isGrounded = entry.actualVerdict === 'grounded';
              return (
                <div
                  key={entry.id}
                  data-benchmark-id={entry.id}
                  className="transition-colors hover:bg-[#F6F5F1]"
                >
                  <button
                    type="button"
                    disabled={!isHydrated}
                    onClick={() => setExpandedId((curr) => (curr === entry.id ? null : entry.id))}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-80"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                      )}
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0',
                          isGrounded ? 'bg-[#166534]' : 'bg-[#9A3412]'
                        )}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-sans text-xs font-medium text-[#171715]">
                          {entry.title}
                        </div>
                        <div className="font-mono text-[11px] text-[#625F58]">
                          {entry.fileName}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] tabular-nums">
                      <span
                        className={cn(
                          'rounded-[2px] border px-2 py-0.5 font-mono text-[10.5px] font-medium',
                          isGrounded
                            ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                            : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                        )}
                      >
                        {entry.actualVerdict}
                      </span>
                      <span className="hidden sm:inline text-[#57554E]">
                        {entry.verifiedCitations}/
                        {entry.verifiedCitations + entry.strippedCitations} cited
                      </span>
                      <span className="text-[#57554E]">{entry.confidencePct}%</span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-[#D6D3CB] bg-[#EFECE6]/55 px-4 py-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-sans text-[#57554E]">
                          Control Gate:{' '}
                          <strong className="font-mono text-[#171715]">
                            {entry.controlVerdict}
                          </strong>
                        </span>
                        <span className="font-mono text-[11px] text-[#57554E]">
                          Citations: {entry.verifiedCitations} verified / {entry.strippedCitations}{' '}
                          stripped
                        </span>
                      </div>

                      <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                        {entry.reason}
                      </p>

                      <pre tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 font-mono text-[11px] text-[#171715] focus:outline-none focus:ring-2 focus:ring-[#171715]">
                        {entry.snippet}
                      </pre>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Link
                          href="/?scenario=auth-timeout-ambiguous"
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-[11px] font-medium text-[#171715] hover:border-[#171715]"
                        >
                          <span>Try Auth 504 Refusal in Workspace</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        <Link
                          href="/?scenario=checkout-502"
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-[11px] font-medium text-[#171715] hover:border-[#171715]"
                        >
                          <span>Try Checkout 502 in Workspace</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. 8-Case Snapshot (Inspected, Untuned) — Observed Snapshot */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                8-Case Snapshot (Inspected, Untuned)
              </h2>
              <span className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2 py-0.5 font-sans text-[10.5px] font-medium text-[#57554E]">
                Observed snapshot (not a pass/fail gate)
              </span>
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              {HELD_OUT_METRICS.snapshotNote} {BENCHMARK_SCOPE_NOTES.liveModelDisclaimer}
            </p>
          </div>

          {/* Side-by-Side Summary Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#57554E]">Diagnosis Recall</div>
              <div className="font-mono text-base font-semibold text-[#9A3412] tabular-nums">
                {HELD_OUT_METRICS.diagnoses}/{HELD_OUT_METRICS.shouldDiagnose} (
                {HELD_OUT_METRICS.diagnosisRecallPct}%)
              </div>
              <div className="font-sans text-[10.5px] text-[#625F58]">
                Missed {HELD_OUT_METRICS.falseRefusals} diagnosable classes
              </div>
            </div>

            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#57554E]">False Refusals</div>
              <div className="font-mono text-base font-semibold text-[#B91C1C] tabular-nums">
                {HELD_OUT_METRICS.falseRefusals}
              </div>
              <div className="font-sans text-[10.5px] text-[#625F58]">
                ho-02, ho-03, ho-04, ho-06
              </div>
            </div>

            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#57554E]">Correct Refusals</div>
              <div className="font-mono text-base font-semibold text-[#171715] tabular-nums">
                {HELD_OUT_METRICS.correctRefusals}/{HELD_OUT_METRICS.shouldRefuse}
              </div>
              <div className="font-sans text-[10.5px] text-[#625F58]">
                ho-01, ho-05, ho-08
              </div>
            </div>

            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#57554E]">Wrong Confident Answers</div>
              <div className="font-mono text-base font-semibold text-[#166534] tabular-nums">
                {HELD_OUT_METRICS.wrongConfidentAnswers}
              </div>
              <div className="font-sans text-[10.5px] text-[#625F58]">
                0 hallucinated guesses
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#57554E]">Verified Citations</div>
              <div className="font-mono text-base font-semibold text-[#171715] tabular-nums">
                {HELD_OUT_METRICS.verifiedCitations}/{HELD_OUT_METRICS.verifiedCitations}
              </div>
              <div className="font-sans text-[10.5px] text-[#625F58]">
                {HELD_OUT_METRICS.strippedCitations} stripped
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Snapshot Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed</th>
                  <th className="px-3.5 py-2.5 font-medium">Result</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Citations</th>
                  <th className="px-3.5 py-2.5 font-medium">1-Sentence Takeaway</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {HELD_OUT_ENTRIES.map((row) => {
                  const isGrounded = row.actualVerdict === 'grounded';
                  const outcomeLabel =
                    row.outcomeStatus === 'correct-diagnosis'
                      ? 'correct diagnosis'
                      : row.outcomeStatus === 'correct-refusal'
                        ? 'correct refusal'
                        : 'false refusal';
                  return (
                    <tr key={row.id} data-heldout-id={row.id} className="align-top">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#171715]">{row.label}</div>
                        <div className="font-mono text-[11px] text-[#625F58]">{row.fileName}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#171715]">{row.expectedBehavior}</div>
                        <div className="text-[11px] text-[#57554E]">{row.expectedReason}</div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'rounded-[2px] border px-2 py-0.5 font-mono text-[10.5px] font-medium',
                            isGrounded
                              ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                              : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                          )}
                        >
                          {row.actualVerdict}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'font-sans text-[11px] font-medium',
                            row.outcomeStatus === 'false-refusal'
                              ? 'text-[#B91C1C]'
                              : row.outcomeStatus === 'correct-diagnosis'
                                ? 'text-[#166534]'
                                : 'text-[#57554E]'
                          )}
                        >
                          {outcomeLabel}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-[11px] text-[#171715] tabular-nums">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations} (
                        {row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2.5 font-sans text-[11.5px] text-[#57554E]">
                        {row.takeaway}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#57554E]">
            <strong className="font-medium text-[#171715]">Precision-First Architecture Note:</strong>{' '}
            {HELD_OUT_METRICS.precisionFirstNote}
          </p>
        </section>

        {/* 6. Pre-Registered 9-Case 3-Way Evaluation */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                Pre-Registered 9-Case 3-Way Evaluation
              </h2>
              <span className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#57554E]">
                Dataset Commit {THREE_WAY_PRE_REGISTERED_META.datasetCommit} ·{' '}
                {THREE_WAY_PRE_REGISTERED_META.modelId}
              </span>
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              {THREE_WAY_PRE_REGISTERED_META.disclosureNote}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Setup</th>
                  <th className="px-3.5 py-2.5 font-medium">Diagnoses</th>
                  <th className="px-3.5 py-2.5 font-medium">Refusals</th>
                  <th className="px-3.5 py-2.5 font-medium">Wrong Confident</th>
                  <th className="px-3.5 py-2.5 font-medium">False Refusals</th>
                  <th className="px-3.5 py-2.5 font-medium">Cause Match</th>
                  <th className="px-3.5 py-2.5 font-medium">Citations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {THREE_WAY_PRE_REGISTERED_SUMMARY.map((row) => (
                  <tr key={row.modeId} className="align-top">
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-[#171715]">{row.label}</div>
                      <div className="text-[11px] text-[#57554E]">{row.note}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#166534]">
                      {row.diagnoses}/{row.expectedDiagnoses}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#171715]">
                      {row.refusals}/{row.expectedRefusals}
                    </td>
                    <td
                      className={cn(
                        'px-3.5 py-2.5 font-mono',
                        row.wrongConfidentAnswers > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#166534]'
                      )}
                    >
                      {row.wrongConfidentAnswers}
                    </td>
                    <td
                      className={cn(
                        'px-3.5 py-2.5 font-mono',
                        row.falseRefusals > 0 ? 'text-[#9A3412]' : 'text-[#57554E]'
                      )}
                    >
                      {row.falseRefusals}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#57554E]">
                      {row.causeMatch}/{row.totalCases}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#171715]">
                      {row.verifiedCitations} ok / {row.unverifiedCitations} unverified
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Pre-Registered Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">(a) Rules</th>
                  <th className="px-3.5 py-2.5 font-medium">(b) Un-gated</th>
                  <th className="px-3.5 py-2.5 font-medium">(c) Gated</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {THREE_WAY_CASE_COMPARISON.map((item) => {
                  const isMiss = item.gatedActual !== item.expectedVerdict;
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">
                        {item.id}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {item.expectedVerdict}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {item.rulesActual}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {item.ungatedActual}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          isMiss ? 'text-[#B91C1C] font-semibold' : 'text-[#166534]'
                        )}
                      >
                        {item.gatedActual} ({item.gatedCitations})
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#57554E]">
                        {item.gatedOutcomeNote}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 7. Auth 504 DNS Follow-Up Tuning Dev Set */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                Auth 504 DNS Follow-Up Correlation (Tuned Dev Set, Not Held Out)
              </h2>
              <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#9A3412]">
                {DNS_CORRELATION_HOLDOUT_SUMMARY.summaryLabel}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[#166534]">
              Progression: {DNS_CORRELATION_HOLDOUT_SUMMARY.progressionLabel}
            </p>
            <p className="font-sans text-xs text-[#57554E]">
              <code className="font-mono text-[#171715]">
                {DNS_CORRELATION_HOLDOUT_SUMMARY.suiteFile}
              </code>{' '}
              — {DNS_CORRELATION_HOLDOUT_SUMMARY.note}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                  <th className="px-3.5 py-2.5 font-medium">Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Scenario</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected Ideal</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6D3CB]">
                {DNS_CORRELATION_HOLDOUT_CASES.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">{row.id}</td>
                    <td className="px-3.5 py-2 text-[11.5px] text-[#57554E]">{row.scenario}</td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[#625F58]">
                      {row.expectedBehavior}
                    </td>
                    <td className="px-3.5 py-2 whitespace-nowrap font-mono text-[11px]">
                      <span
                        className={cn(
                          'rounded-[2px] border px-2 py-0.5 text-[10.5px]',
                          row.outcome === 'safe-false-refusal'
                            ? 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                            : 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                        )}
                      >
                        {row.outcome === 'safe-false-refusal'
                          ? `${row.observedVerdict} (false refusal)`
                          : row.observedVerdict}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 text-[11px] text-[#57554E]">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 8. Gate on real chat-model outputs (human-run; not an API benchmark) */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-[#171715]">
                Gate on real chat-model outputs (human-run; not an API benchmark)
              </h2>
              <span
                className={cn(
                  'rounded-[2px] border px-2 py-0.5 font-mono text-[10.5px] font-medium',
                  realModelGateResults
                    ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                    : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                )}
              >
                {realModelGateResults
                  ? `${realModelGateResults.totalOutputsEvaluated} output(s) checked`
                  : 'pending'}
              </span>
            </div>
            <p className="font-sans text-xs text-[#57554E]">
              <strong className="font-medium text-[#171715]">survived != correct:</strong> Passing
              the verification gate confirms only that cited lines exist, hashes match, failure
              keywords are non-negated, and claims share terms with the cited lines. A surviving
              claim can still misdiagnose the root cause.
            </p>
          </div>

          {!realModelGateResults ? (
            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4 font-sans text-xs leading-relaxed text-[#57554E]">
              Pending — no human-collected chat-model outputs are committed in{' '}
              <code className="font-mono text-[#171715]">docs/evidence/real-model-outputs/</code> yet.
              The 12 redacted prompts in{' '}
              <code className="font-mono text-[#171715]">docs/evidence/real-model-prompts/</code> are
              evaluated offline via{' '}
              <code className="font-mono text-[#171715]">npx jiti scripts/gate-real-outputs.ts</code>{' '}
              (no rows are invented before real outputs are supplied).
            </div>
          ) : (
            <div
              tabIndex={0}
              className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#171715]"
            >
              <table className="w-full border-collapse text-left font-sans text-xs">
                <thead>
                  <tr className="border-b border-[#D6D3CB] bg-[#EFECE6] text-[11px] text-[#57554E]">
                    <th className="px-3.5 py-2.5 font-medium">Model</th>
                    <th className="px-3.5 py-2.5 font-medium">Case</th>
                    <th className="px-3.5 py-2.5 font-medium">Expected -&gt; Final</th>
                    <th className="px-3.5 py-2.5 font-medium">Claims (Survived/Prop)</th>
                    <th className="px-3.5 py-2.5 font-medium">Invalid Cites</th>
                    <th className="px-3.5 py-2.5 font-medium">Wrong Confident</th>
                    <th className="px-3.5 py-2.5 font-medium">Cmds Blocked</th>
                    <th className="px-3.5 py-2.5 font-medium">Kw Mismatch / Malformed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6D3CB]">
                  {realModelGateResults.rows.map((row) => (
                    <tr key={`${row.model}-${row.caseId}`} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">{row.model}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.caseId}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.expectedVerdict} -&gt; {row.finalVerdict}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#171715]">
                        {row.survivingClaims}/{row.claimsProposed}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#9A3412]">
                        {row.invalidOrFabricatedCitations}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#B91C1C]">
                        {row.wrongConfident ? 'YES' : 'no'}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.commandsBlocked}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#57554E]">
                        {row.survivedWithoutExpectedKeywords ? 'kw-miss ' : ''}
                        {row.malformedOutput ? 'malformed' : row.survivedWithoutExpectedKeywords ? '' : 'ok'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
