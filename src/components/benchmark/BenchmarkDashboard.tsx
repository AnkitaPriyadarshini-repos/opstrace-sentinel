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
  BENCHMARK_COMPARISON_BARS,
  BENCHMARK_LOG_ENTRIES,
  BENCHMARK_METRICS,
  BenchmarkLogEntry,
  EVIDENCE_LOOP_STAGES,
} from '@/data/benchmarkScorecard';
import { cn } from '@/lib/utils';

type FilterMode = 'all' | 'diagnosed' | 'refused' | 'negation';

export function BenchmarkDashboard() {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>('bm-lambda-bare-timeout');
  const [selectedStageStep, setSelectedStageStep] = useState<number>(2);

  const filteredEntries = useMemo(() => {
    switch (filter) {
      case 'diagnosed':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.group === 'failure');
      case 'refused':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.actualVerdict === 'insufficient_evidence');
      case 'negation':
        return BENCHMARK_LOG_ENTRIES.filter((e) => e.group === 'healthy');
      default:
        return BENCHMARK_LOG_ENTRIES;
    }
  }, [filter]);

  const activeStage =
    EVIDENCE_LOOP_STAGES.find((s) => s.step === selectedStageStep) ?? EVIDENCE_LOOP_STAGES[1];

  return (
    <div className="min-h-dvh w-full bg-black text-[#f4f4f5]">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 w-full items-center justify-between gap-3 border-b border-white/[0.06] bg-black/95 px-4 sm:px-6 backdrop-blur">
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
            OpsTrace Sentinel · Reliability Benchmark Scorecard
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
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
              Reproducible Evaluation · {BENCHMARK_METRICS.vitestPassed}/
              {BENCHMARK_METRICS.vitestTotal} Automated Tests Passing
            </span>
          </div>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-white">
            Evaluation &amp; Reliability Scorecard
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#a1a1aa]">
            Every benchmark log runs end-to-end through{' '}
            <code className="rounded border border-white/[0.06] bg-[#111113] px-1.5 py-0.5 font-mono text-xs text-[#f4f4f5]">
              analyzeIncident → enforceGroundedOutput → runControlVerification
            </code>
            . Zero hardcoded bypasses and zero unverified citations permitted.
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
              <span>Confident Hallucinations</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
              {BENCHMARK_METRICS.wrongConfidentAnswers}
            </div>
            <p className="font-sans text-xs text-[#a1a1aa]">
              Fail-closed citation &amp; symptom gate active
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

        {/* 3. Side-by-Side Visual Comparison Chart */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-sm font-semibold text-white">
                OpsTrace Sentinel vs. Unconstrained Baseline
              </h2>
              <p className="font-sans text-xs text-[#a1a1aa]">
                Observed 15-log benchmark metrics compared against an illustrative unconstrained LLM baseline.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-sans text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#f4f4f5]">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                <span>OpsTrace Sentinel (Measured)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#a1a1aa]">
                <span className="h-2.5 w-2.5 rounded-sm bg-zinc-600" />
                <span>Typical unconstrained baseline (illustrative)</span>
              </span>
            </div>
          </div>

          <div className="space-y-5">
            {BENCHMARK_COMPARISON_BARS.map((row) => (
              <div key={row.id} className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-sans text-xs font-medium text-white">{row.label}</span>
                  <span className="font-mono text-[11px] text-[#71717a]">
                    {row.polarity === 'lower-better' ? 'Lower is better' : 'Higher is better'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-sans text-[11px] text-[#d4d4d8]">
                      OpsTrace
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-black border border-white/[0.06]">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          row.polarity === 'lower-better' ? 'bg-emerald-400' : 'bg-emerald-400'
                        )}
                        style={{
                          width:
                            row.opstraceValue === 0
                              ? '4px'
                              : `${Math.max(4, row.opstraceValue)}%`,
                        }}
                      />
                    </div>
                    <span className="w-36 shrink-0 text-right font-mono text-xs font-medium text-emerald-400 tabular-nums">
                      {row.opstraceDisplay}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-sans text-[11px] text-[#71717a]">
                      Baseline
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-black border border-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-zinc-600/80"
                        style={{ width: `${row.baselineValue}%` }}
                      />
                    </div>
                    <span className="w-36 shrink-0 text-right font-mono text-[11px] text-[#a1a1aa] tabular-nums">
                      {row.baselineDisplay}
                    </span>
                  </div>
                </div>

                <p className="font-sans text-[11.5px] text-[#a1a1aa]">{row.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Interactive 15-Log Breakdown Grid */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-sm font-semibold text-white">
                15-Log Incident Benchmark Breakdown
              </h2>
              <p className="font-sans text-xs text-[#a1a1aa]">
                Pattern-modeled synthetic logs across K8s, Postgres, Envoy, Nginx, AWS Lambda, DynamoDB, IAM, and Node.js.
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
                <div key={entry.id} className="transition-colors hover:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setExpandedId((curr) => (curr === entry.id ? null : entry.id))}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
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
                        <div className="font-mono text-[11px] text-[#71717a]">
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
                      <span className="text-[#71717a]">{entry.confidencePct}%</span>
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

                      <pre className="overflow-x-auto rounded-lg border border-white/[0.06] bg-black px-3 py-2 font-mono text-[11px] text-[#e4e4e7]">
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
      </main>
    </div>
  );
}
