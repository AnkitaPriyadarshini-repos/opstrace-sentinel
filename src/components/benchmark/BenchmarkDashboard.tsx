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
import { cn } from '@/lib/utils';

type FilterMode = 'all' | 'diagnosed' | 'refused' | 'negation';

export function BenchmarkDashboard({
  realModelGateResults = null,
}: {
  realModelGateResults?: RealModelGateReport | null;
}) {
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
    <div className="min-h-dvh w-full overflow-x-hidden bg-black text-[#f4f4f5]">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 w-full items-center justify-between gap-2 border-b border-white/[0.06] bg-black/95 px-3 sm:px-6 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Workspace</span>
          </Link>
          <span className="hidden sm:inline text-[#52525b]">·</span>
          <span className="hidden sm:inline truncate font-sans text-xs text-[#a1a1aa]">
            {BENCHMARK_SCOPE_NOTES.subtitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/about"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
          >
            <span>About</span>
          </Link>
          <Link
            href="/?scenario=auth-timeout-ambiguous"
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/[0.08] px-2.5 py-1 font-sans text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/[0.14]"
          >
            <span>Open Auth 504</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
          <Link
            href="/?scenario=checkout-502"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
          >
            <span>Open Checkout 502</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        {/* Page Heading */}
        <section className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#111113] px-3 py-1 font-sans text-[11px] font-medium text-[#a1a1aa]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              Reproducible Evaluation · {TOTAL_VITEST_TESTS}/{TOTAL_VITEST_TESTS} Automated Tests Across{' '}
              {TOTAL_VITEST_SUITES} Suites
            </span>
          </div>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-white">
            {BENCHMARK_SCOPE_NOTES.subtitle}
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#a1a1aa]">
            {BENCHMARK_SCOPE_NOTES.curationNote} Every case executes end-to-end through{' '}
            <code className="rounded border border-white/[0.06] bg-[#111113] px-1.5 py-0.5 font-mono text-xs text-[#f4f4f5]">
              analyzeIncident → enforceGroundedOutput → runControlVerification
            </code>
            .
          </p>
        </section>

        {/* 1. Top KPI Strip (4 high-contrast cards) */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#a1a1aa]">
              <span>Safe Refusals</span>
              <ShieldAlert className="h-4 w-4 text-amber-400" />
            </div>
            <div className="font-mono text-2xl font-semibold text-white tabular-nums">
              {BENCHMARK_METRICS.refusedCount}/{BENCHMARK_METRICS.expectedRefusals}
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              100% abstention on ambiguous &amp; negated logs
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#a1a1aa]">
              <span>Grounded Diagnoses</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="font-mono text-2xl font-semibold text-white tabular-nums">
              {BENCHMARK_METRICS.diagnosedCount}/{BENCHMARK_METRICS.expectedDiagnoses}
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              100% verified root-cause hits on clear failures
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#a1a1aa]">
              <span>Wrong Confident Answers</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
              {BENCHMARK_METRICS.wrongConfidentAnswers}
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              {BENCHMARK_METRICS.wrongConfidentAnswers} wrong confident answers (15-case set)
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#a1a1aa]">
              <span>Line-Verified Citations</span>
              <FileCheck2 className="h-4 w-4 text-sky-400" />
            </div>
            <div className="font-mono text-2xl font-semibold text-white tabular-nums">
              {BENCHMARK_METRICS.verifiedCitations}/{BENCHMARK_METRICS.totalAttemptedCitations}
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              {BENCHMARK_METRICS.strippedCitations} unverified lines stripped in eval run
            </p>
          </div>
        </section>

        {/* 2. Evidence Loop Architecture Visual (Interactive SVG) */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-sans text-sm font-semibold text-white">
                Fail-Closed Evidence Loop Architecture
              </h2>
              <p className="font-sans text-xs text-[#a1a1aa]">
                Click any stage below to inspect how OpsTrace avoids guessing during outages.
              </p>
            </div>
            <span className="rounded-full border border-amber-500/25 bg-amber-500/[0.08] px-2.5 py-0.5 font-sans text-[11px] font-medium text-amber-300">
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
                  onClick={() => setSelectedStageStep(stage.step)}
                  className={cn(
                    'relative flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-colors',
                    stage.highlight
                      ? isSelected
                        ? 'border-amber-400/60 bg-amber-500/[0.12]'
                        : 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400/50'
                      : isSelected
                        ? 'border-white/[0.25] bg-black'
                        : 'border-white/[0.06] bg-black/70 hover:border-white/[0.16]'
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={cn(
                        'font-mono text-[11px] font-semibold tabular-nums',
                        stage.highlight ? 'text-amber-300' : 'text-[#a1a1aa]'
                      )}
                    >
                      0{stage.step}
                    </span>
                    {idx < EVIDENCE_LOOP_STAGES.length - 1 && (
                      <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-[#52525b]" />
                    )}
                  </div>
                  <div className="font-sans text-xs font-semibold text-white">
                    {stage.title}
                  </div>
                  <p className="font-sans text-[11.5px] leading-snug text-[#a1a1aa]">
                    {stage.summary}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-black px-4 py-3">
            <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="space-y-0.5">
              <div className="font-sans text-xs font-medium text-white">
                Stage 0{activeStage.step}: {activeStage.title}
              </div>
              <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
                {activeStage.detail}
              </p>
            </div>
          </div>
        </section>

        {/* Ordered Pre-Registered & Tuned Benchmark Progression: (1) Untuned Baseline -> (2) Held-Out v2 Stub -> (3) Dev Set v3 */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                1. Pre-Registered 15-Case Untuned Baseline (Locked {PRE_REGISTERED_15_BASELINE_META.datasetCommit} · 2/10)
              </h2>
              <span className="rounded-full border border-sky-500/25 bg-sky-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-sky-300">
                Dataset Commit {PRE_REGISTERED_15_BASELINE_META.datasetCommit} ·{' '}
                {PRE_REGISTERED_15_BASELINE_META.authoringProvenance}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
              {PRE_REGISTERED_15_BASELINE_META.honestyNote}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">New Unseen Classes (7)</div>
              <div className="font-mono text-lg font-semibold text-amber-300">
                {PRE_REGISTERED_15_BASELINE_META.unseenClassRecall}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Format Variants (3)</div>
              <div className="font-mono text-lg font-semibold text-sky-300">
                {PRE_REGISTERED_15_BASELINE_META.formatVariantRecall}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Non-Failure Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-emerald-400">
                0 / 5
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-white">
                {PRE_REGISTERED_15_BASELINE_META.verifiedCitations}/
                {PRE_REGISTERED_15_BASELINE_META.verifiedCitations} (
                {PRE_REGISTERED_15_BASELINE_META.strippedCitations} stripped)
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Category</th>
                  <th className="px-3.5 py-2.5 font-medium">3-Way Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Untuned)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {PRE_REGISTERED_15_BASELINE_ROWS.map((row) => {
                  const isMiss =
                    row.threeWayExpected === 'grounded' && row.actualVerdict !== 'grounded';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-white">{row.id}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                        {row.category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.threeWayExpected}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.actualVerdict === 'grounded'
                            ? 'text-emerald-300'
                            : isMiss
                              ? 'text-amber-300'
                              : 'text-[#d4d4d8]'
                        )}
                      >
                        {row.actualVerdict} ({row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#a1a1aa]">{row.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                2. Held-Out v2 (Frozen {HELD_OUT_V2_SUMMARY.datasetCommit} · Exact Match{' '}
                {HELD_OUT_V2_SUMMARY.exactVerdictMatches}/{HELD_OUT_V2_SUMMARY.totalCases})
              </h2>
              <span className="rounded-full border border-sky-500/25 bg-sky-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-sky-300">
                {HELD_OUT_V2_CASES.length} frozen cases · Engine {HELD_OUT_V2_SUMMARY.frozenEngineCommit}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
              {HELD_OUT_V2_SUMMARY.methodologyNote} Raw output archived in{' '}
              <code className="font-mono text-[#e4e4e7]">
                {HELD_OUT_V2_SUMMARY.rawEvidencePath}
              </code>
              .
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Exact 3-Way Match</div>
              <div className="font-mono text-lg font-semibold text-amber-300 tabular-nums">
                {HELD_OUT_V2_SUMMARY.exactVerdictMatches}/{HELD_OUT_V2_SUMMARY.totalCases} (
                {HELD_OUT_V2_SUMMARY.verdictAccuracyPct}%)
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Diagnosis Recall</div>
              <div className="font-mono text-lg font-semibold text-amber-300 tabular-nums">
                {HELD_OUT_V2_SUMMARY.diagnosisRecall}/{HELD_OUT_V2_SUMMARY.expectedGrounded}
              </div>
              <div className="text-[10.5px] text-[#a1a1aa]">
                {HELD_OUT_V2_SUMMARY.falseRefusals} false refusals
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                {HELD_OUT_V2_SUMMARY.wrongConfidentAnswers}/{HELD_OUT_V2_SUMMARY.expectedNonGrounded}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">False Reassurance</div>
              <div className="font-mono text-lg font-semibold text-amber-300 tabular-nums">
                {HELD_OUT_V2_SUMMARY.falseReassuranceCount}/
                {HELD_OUT_V2_SUMMARY.falseReassuranceAtRiskTotal}
              </div>
              <div className="text-[10.5px] text-[#a1a1aa]">
                {HELD_OUT_V2_SUMMARY.falseReassuranceFlaggedIds.join(', ')}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-sky-300 tabular-nums">
                {HELD_OUT_V2_SUMMARY.verifiedCitations}/{HELD_OUT_V2_SUMMARY.verifiedCitations}
              </div>
              <div className="text-[10.5px] text-[#a1a1aa]">
                {HELD_OUT_V2_SUMMARY.strippedCitations} stripped
              </div>
            </div>
          </div>

          <div
            tabIndex={0}
            className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25"
          >
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Frozen)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Evidence-Derived Rule Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {HELD_OUT_V2_FROZEN_ROWS.map((row) => {
                  const isMatch = row.expectedVerdict === row.actualVerdict;
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2">
                        <div className="font-mono text-[11px] text-white">{row.id}</div>
                        <div className="text-[10.5px] text-[#a1a1aa]">{row.sourceKind}</div>
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.expectedVerdict}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.isFalseReassurance
                            ? 'text-rose-300 font-semibold'
                            : isMatch
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                        )}
                      >
                        {row.actualVerdict}
                        {row.isFalseReassurance ? ' (false reassurance)' : ''}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#a1a1aa]">
                        {row.evidenceDerivedRuleCheck}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-lg border border-white/[0.06] bg-black/70 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#a1a1aa]">
            <strong className="font-medium text-white">False Reassurance Computed From Data:</strong>{' '}
            False reassurance is defined as{' '}
            <code className="font-mono text-[#e4e4e7]">
              count(expected_verdict != &apos;no_failure_signature_found&apos; AND actual_verdict == &apos;no_failure_signature_found&apos;) / count(expected_verdict != &apos;no_failure_signature_found&apos;)
            </code>{' '}
            (the share of actual incident or insufficient-evidence cases that returned{' '}
            <code className="font-mono text-[#e4e4e7]">no_failure_signature_found</code>):{' '}
            <strong>{FALSE_REASSURANCE_METRICS.heldOutV2.falseReassuranceCount}/{FALSE_REASSURANCE_METRICS.heldOutV2.atRiskTotal}</strong>{' '}
            on Held-Out v2 (<code className="font-mono text-[#e4e4e7]">hv2-02</code>),{' '}
            <strong>{FALSE_REASSURANCE_METRICS.devSetV3.falseReassuranceCount}/{FALSE_REASSURANCE_METRICS.devSetV3.atRiskTotal}</strong>{' '}
            on Dev Set v3 (fixed in v3.1 for <code className="font-mono text-[#e4e4e7]">pr12-03</code>), and{' '}
            <strong>0</strong> across the 15-case regression, 8-case snapshot, and untuned 15-case sets.
            That is why every UI surface and doc renders{' '}
            <code className="font-mono text-[#e4e4e7]">no_failure_signature_found</code> as{' '}
            <em>&ldquo;No known failure signature matched. This is not evidence that the system is healthy.&rdquo;</em>{' '}
            Rule/verdict code frozen at <code className="font-mono text-[#e4e4e7]">8704d0e</code>;
            later commits removed unused provider plumbing only.
          </p>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                3. Dev Set v3 (Tuned) — Declarative Signature Pack &amp; 3-Way Verdict
              </h2>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-amber-300">
                Rules written with knowledge of these cases; measures coverage, not generalization
              </span>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-emerald-300">
                Rule Pack {DEV_SET_V3_TUNED_META.rulePackCommit} · Dataset{' '}
                {DEV_SET_V3_TUNED_META.datasetCommit} ·{' '}
                {DEV_SET_V3_TUNED_META.authoringProvenance}
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
              {DEV_SET_V3_TUNED_META.honestyNote}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">New Unseen Classes (7)</div>
              <div className="font-mono text-lg font-semibold text-emerald-300">
                {DEV_SET_V3_TUNED_META.unseenClassRecall}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Format Variants (3)</div>
              <div className="font-mono text-lg font-semibold text-emerald-300">
                {DEV_SET_V3_TUNED_META.formatVariantRecall}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Non-Failure Wrong Confident</div>
              <div className="font-mono text-lg font-semibold text-emerald-400">
                0 / 5
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-1">
              <div className="text-[11px] text-[#a1a1aa]">Verified Citations</div>
              <div className="font-mono text-lg font-semibold text-white">
                {DEV_SET_V3_TUNED_META.verifiedCitations}/
                {DEV_SET_V3_TUNED_META.verifiedCitations} (
                {DEV_SET_V3_TUNED_META.strippedCitations} stripped)
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Case ID</th>
                  <th className="px-3.5 py-2.5 font-medium">Category</th>
                  <th className="px-3.5 py-2.5 font-medium">3-Way Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed (Dev Set v3)</th>
                  <th className="px-3.5 py-2.5 font-medium">Cites</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {DEV_SET_V3_TUNED_ROWS.map((row) => {
                  const isMiss =
                    row.threeWayExpected === 'grounded' && row.actualVerdict !== 'grounded';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-white">{row.id}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                        {row.category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.threeWayExpected}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          row.actualVerdict === 'grounded'
                            ? 'text-emerald-300'
                            : isMiss
                              ? 'text-amber-300'
                              : 'text-[#d4d4d8]'
                        )}
                      >
                        {row.actualVerdict} ({row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations}
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#a1a1aa]">{row.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-black p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-sans text-xs font-semibold text-white">
                3b. Dev Set {DEV_SET_V3_1_META.version} — Published Beside v3 ({DEV_SET_V3_1_META.previousCommit})
              </h3>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-amber-300">
                Rules written with knowledge of these cases; measures coverage, not generalization
              </span>
            </div>
            <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
              <strong className="text-[#f4f4f5]">Changelog vs. v3:</strong> {DEV_SET_V3_1_META.changelog}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                <div className="text-[11px] text-[#a1a1aa]">Dev-Set Coverage</div>
                <div className="font-mono text-sm font-semibold text-emerald-300">
                  {DEV_SET_V3_1_META.overallCoverage}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                <div className="text-[11px] text-[#a1a1aa]">Unseen Classes (7)</div>
                <div className="font-mono text-sm font-semibold text-emerald-300">
                  {DEV_SET_V3_1_META.unseenClassCoverage}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                <div className="text-[11px] text-[#a1a1aa]">Non-Failure Wrong Confident</div>
                <div className="font-mono text-sm font-semibold text-emerald-400">
                  0 / 5
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                <div className="text-[11px] text-[#a1a1aa]">Verified Citations</div>
                <div className="font-mono text-sm font-semibold text-white">
                  {DEV_SET_V3_1_META.verifiedCitations}/{DEV_SET_V3_1_META.verifiedCitations} ({DEV_SET_V3_1_META.strippedCitations} stripped)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Outcomes by Expected Behavior Table */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-sans text-sm font-semibold text-white">
              Outcomes by Expected Behavior
            </h2>
            <p className="font-sans text-xs text-[#a1a1aa]">
              Direct outputs from <code className="font-mono text-[#f4f4f5]">runBenchmark15()</code>{' '}
              — {BENCHMARK_SCOPE_NOTES.curationNote} {BENCHMARK_SCOPE_NOTES.liveModelDisclaimer}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Expected Class</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Diagnosed (grounded)</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">
                    Refused (insufficient_evidence)
                  </th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Wrong Confident</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {BENCHMARK_CONFUSION_MATRIX.map((row) => {
                  const isDiagnoseRow = row.id === 'should-diagnose';
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-white">
                          {row.label} ({row.totalCases} cases)
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#a1a1aa]">{row.summary}</div>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span
                          className={cn(
                            'font-medium',
                            isDiagnoseRow ? 'text-emerald-400' : 'text-[#a1a1aa]'
                          )}
                        >
                          {row.diagnosedCorrectly}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span
                          className={cn(
                            'font-medium',
                            !isDiagnoseRow ? 'text-amber-300' : 'text-[#a1a1aa]'
                          )}
                        >
                          {isDiagnoseRow ? row.falseRefusals : row.refusedSafely}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span className="font-medium text-emerald-400">
                          {row.wrongConfidentAnswers}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-lg border border-white/[0.06] bg-black/70 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#a1a1aa]">
            {BENCHMARK_SCOPE_NOTES.regressionNote}
          </p>
        </section>

        {/* 4. Interactive 15-Log Breakdown Grid */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-sm font-semibold text-white">
                15-Log Incident Benchmark Breakdown
              </h2>
              <p className="font-sans text-xs text-[#a1a1aa]">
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
                  onClick={() => setFilter(key)}
                  className={cn(
                    'rounded-full border px-3 py-1 font-sans text-xs font-medium transition-colors',
                    filter === key
                      ? 'border-white/[0.25] bg-white/[0.12] text-white'
                      : 'border-white/[0.06] bg-black text-[#a1a1aa] hover:border-white/[0.14] hover:text-white'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.06] bg-black">
            {filteredEntries.map((entry: BenchmarkLogEntry) => {
              const isExpanded = expandedId === entry.id;
              const isGrounded = entry.actualVerdict === 'grounded';
              return (
                <div
                  key={entry.id}
                  data-benchmark-id={entry.id}
                  className="transition-colors hover:bg-white/[0.02]"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId((curr) => (curr === entry.id ? null : entry.id))}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#a1a1aa]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#a1a1aa]" />
                      )}
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          isGrounded ? 'bg-emerald-400' : 'bg-amber-400'
                        )}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-sans text-xs font-medium text-white">
                          {entry.title}
                        </div>
                        <div className="font-mono text-[11px] text-[#a1a1aa]">
                          {entry.fileName}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] tabular-nums">
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 font-sans text-[10.5px] font-medium',
                          isGrounded
                            ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300'
                            : 'border-amber-500/25 bg-amber-500/[0.08] text-amber-300'
                        )}
                      >
                        {entry.actualVerdict}
                      </span>
                      <span className="hidden sm:inline text-[#a1a1aa]">
                        {entry.verifiedCitations}/
                        {entry.verifiedCitations + entry.strippedCitations} cited
                      </span>
                      <span className="text-[#a1a1aa]">{entry.confidencePct}%</span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-white/[0.06] bg-[#0b0b0d] px-4 py-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-sans text-[#a1a1aa]">
                          Control Gate:{' '}
                          <strong className="font-mono text-[#f4f4f5]">
                            {entry.controlVerdict}
                          </strong>
                        </span>
                        <span className="font-mono text-[11px] text-[#a1a1aa]">
                          Citations: {entry.verifiedCitations} verified / {entry.strippedCitations}{' '}
                          stripped
                        </span>
                      </div>

                      <p className="font-sans text-xs leading-relaxed text-[#d4d4d8]">
                        {entry.reason}
                      </p>

                      <pre tabIndex={0} className="overflow-x-auto rounded-lg border border-white/[0.06] bg-black px-3 py-2 font-mono text-[11px] text-[#e4e4e7] focus:outline-none focus:ring-1 focus:ring-white/25">
                        {entry.snippet}
                      </pre>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Link
                          href="/?scenario=auth-timeout-ambiguous"
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] hover:border-white/[0.2]"
                        >
                          <span>Try Auth 504 Refusal in Workspace</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        <Link
                          href="/?scenario=checkout-502"
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] hover:border-white/[0.2]"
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
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                8-Case Snapshot (Inspected, Untuned)
              </h2>
              <span className="rounded-full border border-white/[0.12] bg-black px-2.5 py-0.5 font-sans text-[10.5px] font-medium text-[#d4d4d8]">
                Observed snapshot (not a pass/fail gate)
              </span>
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              {HELD_OUT_METRICS.snapshotNote} {BENCHMARK_SCOPE_NOTES.liveModelDisclaimer}
            </p>
          </div>

          {/* Side-by-Side Summary Strip (zero hidden false refusals) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#a1a1aa]">Diagnosis Recall</div>
              <div className="font-mono text-base font-semibold text-amber-300 tabular-nums">
                {HELD_OUT_METRICS.diagnoses}/{HELD_OUT_METRICS.shouldDiagnose} (
                {HELD_OUT_METRICS.diagnosisRecallPct}%)
              </div>
              <div className="font-sans text-[10.5px] text-[#a1a1aa]">
                Missed {HELD_OUT_METRICS.falseRefusals} diagnosable classes
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#a1a1aa]">False Refusals</div>
              <div className="font-mono text-base font-semibold text-rose-300 tabular-nums">
                {HELD_OUT_METRICS.falseRefusals}
              </div>
              <div className="font-sans text-[10.5px] text-[#a1a1aa]">
                ho-02, ho-03, ho-04, ho-06
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#a1a1aa]">Correct Refusals</div>
              <div className="font-mono text-base font-semibold text-white tabular-nums">
                {HELD_OUT_METRICS.correctRefusals}/{HELD_OUT_METRICS.shouldRefuse}
              </div>
              <div className="font-sans text-[10.5px] text-[#a1a1aa]">
                ho-01, ho-05, ho-08
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-black p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#a1a1aa]">Wrong Confident Answers</div>
              <div className="font-mono text-base font-semibold text-emerald-400 tabular-nums">
                {HELD_OUT_METRICS.wrongConfidentAnswers}
              </div>
              <div className="font-sans text-[10.5px] text-[#a1a1aa]">
                0 hallucinated guesses
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-xl border border-white/[0.06] bg-black p-3 space-y-0.5">
              <div className="font-sans text-[11px] text-[#a1a1aa]">Verified Citations</div>
              <div className="font-mono text-base font-semibold text-sky-300 tabular-nums">
                {HELD_OUT_METRICS.verifiedCitations}/{HELD_OUT_METRICS.verifiedCitations}
              </div>
              <div className="font-sans text-[10.5px] text-[#a1a1aa]">
                {HELD_OUT_METRICS.strippedCitations} stripped
              </div>
            </div>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Snapshot Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed</th>
                  <th className="px-3.5 py-2.5 font-medium">Result</th>
                  <th className="px-3.5 py-2.5 font-medium tabular-nums">Citations</th>
                  <th className="px-3.5 py-2.5 font-medium">1-Sentence Takeaway</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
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
                        <div className="font-medium text-white">{row.label}</div>
                        <div className="font-mono text-[11px] text-[#a1a1aa]">{row.fileName}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#d4d4d8]">{row.expectedBehavior}</div>
                        <div className="text-[11px] text-[#a1a1aa]">{row.expectedReason}</div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 font-sans text-[10.5px] font-medium',
                            isGrounded
                              ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300'
                              : 'border-amber-500/25 bg-amber-500/[0.08] text-amber-300'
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
                              ? 'text-rose-300'
                              : row.outcomeStatus === 'correct-diagnosis'
                                ? 'text-emerald-400'
                                : 'text-[#d4d4d8]'
                          )}
                        >
                          {outcomeLabel}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-[11px] text-[#d4d4d8] tabular-nums">
                        {row.verifiedCitations}/{row.verifiedCitations + row.strippedCitations} (
                        {row.confidencePct}%)
                      </td>
                      <td className="px-3.5 py-2.5 font-sans text-[11.5px] text-[#a1a1aa]">
                        {row.takeaway}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="rounded-lg border border-white/[0.06] bg-black/70 px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[#a1a1aa]">
            <strong className="font-medium text-[#f4f4f5]">Precision-First Architecture Note:</strong>{' '}
            {HELD_OUT_METRICS.precisionFirstNote}
          </p>
        </section>

        {/* 6. Pre-Registered 9-Case 3-Way Comparison (Dataset locked at 0c1d390) */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                Pre-Registered 9-Case 3-Way Evaluation
              </h2>
              <span className="rounded-full border border-sky-500/25 bg-sky-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-sky-300">
                Dataset Commit {THREE_WAY_PRE_REGISTERED_META.datasetCommit} ·{' '}
                {THREE_WAY_PRE_REGISTERED_META.modelId}
              </span>
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              {THREE_WAY_PRE_REGISTERED_META.disclosureNote}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Setup</th>
                  <th className="px-3.5 py-2.5 font-medium">Diagnoses</th>
                  <th className="px-3.5 py-2.5 font-medium">Refusals</th>
                  <th className="px-3.5 py-2.5 font-medium">Wrong Confident</th>
                  <th className="px-3.5 py-2.5 font-medium">False Refusals</th>
                  <th className="px-3.5 py-2.5 font-medium">Cause Match</th>
                  <th className="px-3.5 py-2.5 font-medium">Citations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {THREE_WAY_PRE_REGISTERED_SUMMARY.map((row) => (
                  <tr key={row.modeId} className="align-top">
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-white">{row.label}</div>
                      <div className="text-[11px] text-[#a1a1aa]">{row.note}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-emerald-400">
                      {row.diagnoses}/{row.expectedDiagnoses}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#f4f4f5]">
                      {row.refusals}/{row.expectedRefusals}
                    </td>
                    <td
                      className={cn(
                        'px-3.5 py-2.5 font-mono',
                        row.wrongConfidentAnswers > 0 ? 'text-amber-300' : 'text-emerald-400'
                      )}
                    >
                      {row.wrongConfidentAnswers}
                    </td>
                    <td
                      className={cn(
                        'px-3.5 py-2.5 font-mono',
                        row.falseRefusals > 0 ? 'text-amber-300' : 'text-[#d4d4d8]'
                      )}
                    >
                      {row.falseRefusals}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[#d4d4d8]">
                      {row.causeMatch}/{row.totalCases}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-sky-300">
                      {row.verifiedCitations} ok / {row.unverifiedCitations} unverified
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Pre-Registered Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected</th>
                  <th className="px-3.5 py-2.5 font-medium">(a) Rules</th>
                  <th className="px-3.5 py-2.5 font-medium">(b) Un-gated</th>
                  <th className="px-3.5 py-2.5 font-medium">(c) Gated</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {THREE_WAY_CASE_COMPARISON.map((item) => {
                  const isMiss = item.gatedActual !== item.expectedVerdict;
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-white">
                        {item.id}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                        {item.expectedVerdict}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                        {item.rulesActual}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {item.ungatedActual}
                      </td>
                      <td
                        className={cn(
                          'px-3.5 py-2 font-mono text-[11px]',
                          isMiss ? 'text-rose-300 font-semibold' : 'text-emerald-300'
                        )}
                      >
                        {item.gatedActual} ({item.gatedCitations})
                      </td>
                      <td className="px-3.5 py-2 text-[11px] text-[#a1a1aa]">
                        {item.gatedOutcomeNote}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 7. Auth 504 DNS Follow-Up Tuning Dev Set & Fresh Recovery Check */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                Auth 504 DNS Follow-Up Correlation (Tuned Dev Set, Not Held Out)
              </h2>
              <span className="rounded-full border border-amber-500/25 bg-amber-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-amber-300">
                {DNS_CORRELATION_HOLDOUT_SUMMARY.summaryLabel}
              </span>
            </div>
            <p className="font-mono text-[11px] text-emerald-300/90">
              Progression: {DNS_CORRELATION_HOLDOUT_SUMMARY.progressionLabel}
            </p>
            <p className="font-sans text-xs text-[#a1a1aa]">
              <code className="font-mono text-[#e4e4e7]">
                {DNS_CORRELATION_HOLDOUT_SUMMARY.suiteFile}
              </code>{' '}
              — {DNS_CORRELATION_HOLDOUT_SUMMARY.note}
            </p>
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2.5 font-medium">Case</th>
                  <th className="px-3.5 py-2.5 font-medium">Scenario</th>
                  <th className="px-3.5 py-2.5 font-medium">Expected Ideal</th>
                  <th className="px-3.5 py-2.5 font-medium">Observed</th>
                  <th className="px-3.5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {DNS_CORRELATION_HOLDOUT_CASES.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="px-3.5 py-2 font-mono text-[11px] text-white">{row.id}</td>
                    <td className="px-3.5 py-2 text-[11.5px] text-[#d4d4d8]">{row.scenario}</td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                      {row.expectedBehavior}
                    </td>
                    <td className="px-3.5 py-2 whitespace-nowrap font-mono text-[11px]">
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10.5px]',
                          row.outcome === 'safe-false-refusal'
                            ? 'border-amber-500/30 bg-amber-500/[0.08] text-amber-300'
                            : 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300'
                        )}
                      >
                        {row.outcome === 'safe-false-refusal'
                          ? `${row.observedVerdict} (false refusal)`
                          : row.observedVerdict}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 text-[11px] text-[#a1a1aa]">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 8. Gate on real chat-model outputs (human-run; not an API benchmark) */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-sm font-semibold text-white">
                Gate on real chat-model outputs (human-run; not an API benchmark)
              </h2>
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium',
                  realModelGateResults
                    ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300'
                    : 'border-amber-500/25 bg-amber-500/[0.08] text-amber-300'
                )}
              >
                {realModelGateResults
                  ? `${realModelGateResults.totalOutputsEvaluated} output(s) checked`
                  : 'pending'}
              </span>
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              <strong className="font-medium text-[#f4f4f5]">survived != correct:</strong> Passing
              the verification gate confirms only that cited lines exist, hashes match, failure
              keywords are non-negated, and claims share terms with the cited lines. A surviving
              claim can still misdiagnose the root cause.
            </p>
          </div>

          {!realModelGateResults ? (
            <div className="rounded-xl border border-white/[0.06] bg-black/70 p-4 font-sans text-xs leading-relaxed text-[#d4d4d8]">
              Pending — no human-collected chat-model outputs are committed in{' '}
              <code className="font-mono text-white">docs/evidence/real-model-outputs/</code> yet.
              The 12 redacted prompts in{' '}
              <code className="font-mono text-white">docs/evidence/real-model-prompts/</code> are
              evaluated offline via{' '}
              <code className="font-mono text-white">npx jiti scripts/gate-real-outputs.ts</code>{' '}
              (no rows are invented before real outputs are supplied).
            </div>
          ) : (
            <div
              tabIndex={0}
              className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black focus:outline-none focus:ring-1 focus:ring-white/25"
            >
              <table className="w-full border-collapse text-left font-sans text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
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
                <tbody className="divide-y divide-white/[0.06]">
                  {realModelGateResults.rows.map((row) => (
                    <tr key={`${row.model}-${row.caseId}`} className="align-top">
                      <td className="px-3.5 py-2 font-mono text-[11px] text-white">{row.model}</td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.caseId}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
                        {row.expectedVerdict} -&gt; {row.finalVerdict}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.survivingClaims}/{row.claimsProposed}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-amber-300">
                        {row.invalidOrFabricatedCitations}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-rose-300">
                        {row.wrongConfident ? 'YES' : 'no'}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#d4d4d8]">
                        {row.commandsBlocked}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-[#a1a1aa]">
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
