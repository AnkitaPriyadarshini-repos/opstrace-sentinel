'use client';

import { DataSafetyNotice } from './DataSafetyNotice';
import { AnswerTrail } from './AnswerTrail';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  FileUp,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Terminal,
} from 'lucide-react';
import { AUTH_TIMEOUT_DOCUMENTS, AUTH_TIMEOUT_WORKSPACE } from '@/data/demoIncident';
import {
  buildReadOnlyDiagnosticCommands,
  SAMPLE_EVIDENCE_FOLLOWUPS,
} from '@/lib/engine/evidenceLoop';
import { buildPostMortemMarkdown, downloadPostMortemMarkdown } from '@/lib/exportPostMortem';
import { buildDependencyChain, runControlVerification } from '@/lib/incident/verification';
import { MAX_PASTED_LOG_BYTES } from '@/lib/security/limits';
import {
  BENCHMARK_SCORECARD_LINK_LABEL,
  cn,
  formatConfidence,
  NO_FAILURE_SIGNATURE_MESSAGE,
} from '@/lib/utils';
import {
  AnalyzeIncidentResponse,
  CitationExcerpt,
  IncidentSession,
  KnowledgeDocument,
} from '@/types/opstrace';

export type StoryStepId = 'alert' | 'investigate' | 'add-evidence' | 'verdict' | 'report';

interface StoryFlowProps {
  isSignedIn?: boolean;
  currentStep: StoryStepId;
  isRunning: boolean;
  errorMessage: string | null;
  step2Result: AnalyzeIncidentResponse | null;
  step4Result: AnalyzeIncidentResponse | null;
  combinedDocs: KnowledgeDocument[];
  evidenceSourceKind: 'simulated-dns' | 'simulated-noisy' | 'custom-paste' | null;
  onStartIncident: () => Promise<void>;
  onSelectStep: (step: StoryStepId) => void;
  onRunCombinedEvidence: (
    rawOutput: string,
    sourceKind: 'simulated-dns' | 'simulated-noisy' | 'custom-paste'
  ) => Promise<void>;
  onSkipStory: () => void;
  onFinishStory: () => void;
  onTryCheckout502: () => void;
  onUploadCustomLog: (files: FileList) => Promise<void>;
}

const STORY_STEPS: Array<{ id: StoryStepId; num: number; label: string }> = [
  { id: 'alert', num: 1, label: 'Alert' },
  { id: 'investigate', num: 2, label: 'Investigate' },
  { id: 'add-evidence', num: 3, label: 'Add evidence' },
  { id: 'verdict', num: 4, label: 'Verdict' },
  { id: 'report', num: 5, label: 'Report' },
];

function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}–${endLine}`;
}

function sanitizePlainStoryText(text: string): string {
  return text
    .replace(/\binsufficient_evidence\b/gi, 'not enough evidence')
    .replace(/\bno_failure_signature_found\b/gi, 'no known failure pattern matched')
    .replace(/\brefuted_alternative\b/gi, 'ruled-out alternative');
}

export function StoryFlow({
  isSignedIn = false,
  currentStep,
  isRunning,
  errorMessage,
  step2Result,
  step4Result,
  combinedDocs,
  evidenceSourceKind,
  onStartIncident,
  onSelectStep,
  onRunCombinedEvidence,
  onSkipStory,
  onFinishStory,
  onTryCheckout502,
  onUploadCustomLog,
}: StoryFlowProps) {
  const [restartPoolExplained, setRestartPoolExplained] = useState(false);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);
  const [evidenceText, setEvidenceText] = useState('');
  const [draftSourceKind, setDraftSourceKind] = useState<
    'simulated-dns' | 'simulated-noisy' | 'custom-paste'
  >('custom-paste');
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);
  const [step2DetailsOpen, setStep2DetailsOpen] = useState(false);
  const [step3DetailsOpen, setStep3DetailsOpen] = useState(false);
  const [step4DetailsOpen, setStep4DetailsOpen] = useState(false);
  const [reportPreviewVisible, setReportPreviewVisible] = useState(false);
  const [coeCopied, setCoeCopied] = useState(false);
  const customFileRef = useRef<HTMLInputElement | null>(null);

  const activeStepIdx = STORY_STEPS.findIndex((s) => s.id === currentStep);

  const evidenceTooLarge = new Blob([evidenceText]).size > MAX_PASTED_LOG_BYTES;

  const diagnosticCommands = useMemo(() => {
    const missing = step2Result?.missingEvidence ?? [
      'coredns-metrics',
      'vpc-flow-logs',
      'idp-jwks-server-logs',
    ];
    return buildReadOnlyDiagnosticCommands(missing, AUTH_TIMEOUT_DOCUMENTS);
  }, [step2Result]);

  const dnsCommand =
    diagnosticCommands.find((c) => c.id === 'diag-coredns') ??
    diagnosticCommands[0] ?? {
      id: 'diag-coredns',
      label: 'Check CoreDNS & lookup latency (read-only)',
      targetEvidence: 'coredns-metrics',
      command:
        'dig +time=2 idp-jwks.internal && kubectl logs -n kube-system -l k8s-app=kube-dns --tail=100',
      note: 'Verifies DNS resolution and CoreDNS forwarder timeouts without restarting pods.',
    };

  const step4Session: IncidentSession | null = useMemo(() => {
    if (!step4Result) return null;
    const now = new Date().toISOString();
    return {
      id: 'sess_story_verdict',
      workspaceId: AUTH_TIMEOUT_WORKSPACE.id,
      title: step4Result.sessionTitle,
      severity: step4Result.severity,
      status: 'investigating',
      verdict: step4Result.verdict,
      query: 'Investigate token-service 504 surge with follow-up diagnostic output.',
      summary: step4Result.summary,
      totalLatencyMs: step4Result.totalLatencyMs,
      overallConfidence: step4Result.overallConfidence,
      confidenceBreakdown: step4Result.confidenceBreakdown,
      refutedHypotheses: step4Result.refutedHypotheses,
      missingEvidence: step4Result.missingEvidence,
      rejectedCitations: step4Result.rejectedCitations,
      traceSteps: step4Result.traceSteps.map((s, idx) => ({
        ...s,
        id: `story_step_${idx + 1}`,
        sessionId: 'sess_story_verdict',
      })),
      messages: [
        {
          id: 'story_msg_1',
          role: 'assistant',
          content: step4Result.answer,
          timestamp: now,
          citations: step4Result.citations,
          sessionId: 'sess_story_verdict',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  }, [step4Result]);

  const dependencyChain = useMemo(() => {
    if (!step4Session || !step4Result) return [];
    return buildDependencyChain(step4Session, step4Result.citations);
  }, [step4Session, step4Result]);

  const controlVerification = useMemo(() => {
    if (!step4Session) return null;
    return runControlVerification(step4Session);
  }, [step4Session]);

  const coeMarkdown = useMemo(() => {
    if (!step4Session || !step4Result) return '';
    return buildPostMortemMarkdown(
      step4Session,
      AUTH_TIMEOUT_WORKSPACE,
      step4Result.citations,
      {
        dependencyChain,
        controlVerification,
      }
    );
  }, [step4Session, step4Result, dependencyChain, controlVerification]);

  const newlyAddedCitations: CitationExcerpt[] = useMemo(() => {
    if (!step2Result || !step4Result) return [];
    const beforeKeys = new Set(
      step2Result.citations.map((c) => `${c.fileName}:${c.startLine}:${c.endLine}`)
    );
    return step4Result.citations.filter(
      (c) => !beforeKeys.has(`${c.fileName}:${c.startLine}:${c.endLine}`)
    );
  }, [step2Result, step4Result]);

  const dbPoolCitation = useMemo(() => {
    return (
      step2Result?.citations.find(
        (c) =>
          c.excerpt.includes('auth-db-pool') ||
          c.excerpt.includes('db_pool_utilization_pct')
      ) ?? null
    );
  }, [step2Result]);

  const inspectedCitation = useMemo(() => {
    const pool = [...(step4Result?.citations ?? []), ...(step2Result?.citations ?? [])];
    return pool.find((c) => c.id === selectedCitationId) ?? null;
  }, [selectedCitationId, step2Result, step4Result]);

  function canJumpTo(idx: number): boolean {
    if (isRunning) return false;
    if (idx === 0) return true;
    if (idx === 1) return Boolean(step2Result);
    if (idx === 2) return Boolean(step2Result);
    if (idx >= 3) return Boolean(step4Result);
    return false;
  }

  async function handleCopyText(text: string, onSuccess: () => void) {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
      <input
        ref={customFileRef}
        type="file"
        multiple
        accept=".md,.txt,.json,.log"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) {
            void onUploadCustomLog(files);
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Slim, mobile-responsive 5-step progress bar + permanent Skip story button */}
      <nav
        aria-label="Guided incident story progress"
        className="flex w-full max-w-full min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/[0.06] bg-[#0a0a0c] px-3 py-2 sm:px-5"
      >
        <ol className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
          {STORY_STEPS.map((step, idx) => {
            const isActive = idx === activeStepIdx;
            const isCompleted = idx < activeStepIdx;
            const clickable = canJumpTo(idx);

            return (
              <li key={step.id} className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onSelectStep(step.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-sans text-[11px] font-medium transition-colors whitespace-nowrap',
                    isActive
                      ? 'border-white/[0.28] bg-[#f4f4f5] text-black'
                      : isCompleted
                        ? 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-300 hover:border-emerald-400/50'
                        : 'border-white/[0.1] bg-[#111113] text-[#b4b4bd]',
                    !clickable && !isActive && 'cursor-default'
                  )}
                >
                  {isCompleted ? (
                    <Check className="h-3 w-3 shrink-0" />
                  ) : (
                    <span className="font-mono text-[10px] tabular-nums">{step.num}.</span>
                  )}
                  <span>{step.label}</span>
                </button>

                {idx < STORY_STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline font-mono text-[11px] text-[#8e8e98]"
                  >
                    →
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <button
          type="button"
          onClick={onSkipStory}
          className="ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 font-sans text-[11px] font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:bg-white/[0.08] hover:text-white"
        >
          <SkipForward className="h-3 w-3 text-[#b4b4bd]" />
          <span>Skip story</span>
        </button>
      </nav>

      {/* Scrollable centered story stage */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto w-full max-w-2xl space-y-6">
          {errorMessage && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 font-sans text-xs text-rose-200">
              {errorMessage}
            </div>
          )}

          {/* STEP 1: ALERT (Main Entry) */}
          {currentStep === 'alert' && (
            <div className="space-y-8 pt-2 sm:pt-6">
              <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#b4b4bd]">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/[0.1] px-2.5 py-0.5 font-sans font-medium text-rose-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                    03:00 UTC Alert · SEV-2
                  </span>
                  <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-0.5 font-sans text-[11px] font-medium text-amber-200">
                    Simulated incident
                  </span>
                  <span>auth-edge-prod</span>
                  <span className="text-[#8e8e98]">·</span>
                  <span>19.2% HTTP 504 timeouts</span>
                </div>

                <div className="space-y-2.5">
                  <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#f4f4f5]">
                    Logins are timing out. Don&apos;t guess.
                  </h1>
                  <p className="font-sans text-sm leading-relaxed text-[#b4b4bd]">
                    You&apos;re the only engineer on call. Customers can&apos;t log in, and
                    restarting the database is tempting. See what the evidence supports first.
                  </p>
                  <p className="font-sans text-xs font-medium text-[#d4d4d8]">
                    Get a cause with cited log lines, or a clear &apos;not enough evidence&apos;.
                  </p>
                </div>

                <div tabIndex={0} className="rounded-xl border border-white/[0.06] bg-black/80 px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-[#d4d4d8] overflow-x-auto focus:outline-none focus:ring-1 focus:ring-white/25">
                  <div>
                    CRITICAL pagerduty-alert service=token-service sev=SEV-2 current_504_rate=19.2%
                  </div>
                  <div className="text-amber-300/90">
                    ERROR token-service err=&quot;JWKSFetchTimeout: TLS handshake timeout connecting
                    to idp-jwks.internal:443 after 8000ms&quot;
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => void onStartIncident()}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#f4f4f5] px-5 py-2.5 font-sans text-sm font-medium text-black transition-colors hover:bg-white disabled:opacity-50"
                    >
                      {isRunning ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Running 5-stage line-verified check...</span>
                        </>
                      ) : (
                        <>
                          <span>Start the 3 a.m. incident</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                    <p className="font-sans text-xs text-[#b4b4bd]">No sign-up needed.</p>
                    <p className="pt-0.5 font-sans text-xs text-[#d4d4d8]">
                      <Link
                        href="/verify"
                        className="underline decoration-white/30 underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-sm"
                      >
                        Already asked an AI? Check its answer against your logs
                      </Link>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-[#b4b4bd]">
                    <Link
                      href="/benchmark"
                      className="underline decoration-white/30 underline-offset-4 transition-colors hover:text-[#f4f4f5]"
                    >
                      {BENCHMARK_SCORECARD_LINK_LABEL}
                    </Link>
                    <Link
                      href="/about"
                      className="underline decoration-white/30 underline-offset-4 transition-colors hover:text-[#f4f4f5]"
                    >
                      Architecture &amp; limits
                    </Link>
                  </div>
                </div>
              </section>

              <p className="px-1 font-sans text-xs leading-relaxed text-[#b4b4bd]">
                Built on AWS Amplify Gen 3 · Postgres with row-level security · deterministic rules
                engine, no LLM in production
              </p>

              {/* Secondary Paths: Or try your own */}
              <section className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/[0.06]" />
                  <span className="font-sans text-xs font-medium uppercase tracking-[0.06em] text-[#b4b4bd]">
                    Or try your own
                  </span>
                  <div className="h-px flex-1 bg-white/[0.06]" />
                </div>

                <DataSafetyNotice isSignedIn={isSignedIn} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={onTryCheckout502}
                    className="flex flex-col items-start gap-1.5 rounded-xl border border-white/[0.08] bg-[#111113] p-4 text-left transition-colors hover:border-white/[0.18] hover:bg-[#16161a] disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-rose-400" />
                      <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                        Checkout 502 (PgBouncer)
                      </span>
                    </div>
                    <p className="font-sans text-xs leading-relaxed text-[#b4b4bd]">
                      Jump to a complete multi-file incident correlating rollout v2.18.4 and slow SQL.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => customFileRef.current?.click()}
                    className="flex flex-col items-start gap-1.5 rounded-xl border border-white/[0.08] bg-[#111113] p-4 text-left transition-colors hover:border-white/[0.18] hover:bg-[#16161a] disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2">
                      <FileUp className="h-4 w-4 text-sky-400" />
                      <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                        Upload custom log (.log, .json, .txt)
                      </span>
                    </div>
                    <p className="font-sans text-xs leading-relaxed text-[#b4b4bd]">
                      Analyze your own logs directly in the open workbench with fail-closed citations.
                    </p>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* STEP 2: INVESTIGATE */}
          {currentStep === 'investigate' && step2Result && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
                  <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/[0.08] px-3 py-1 font-sans text-xs font-medium text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Refused — Missing Evidence</span>
                  </span>
                  <span className="font-mono text-xs text-[#a1a1aa] tabular-nums">
                    {formatConfidence(step2Result.overallConfidence)} confidence ·{' '}
                    {step2Result.citations.length} verified citations
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h1 className="font-sans text-lg font-medium text-[#f4f4f5]">
                    Why OpsTrace stopped before naming a cause
                  </h1>
                  <p className="font-sans text-sm leading-relaxed text-[#d4d4d8]">
                    Healthy database pool and cache metrics ruled out a database-pool outage, and
                    upstream DNS/VPC logs are still missing.
                  </p>
                </div>

                {/* Missing evidence */}
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4 space-y-2">
                  <span className="block font-sans text-xs font-semibold uppercase tracking-[0.05em] text-amber-300">
                    Missing evidence needed before mitigating
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {step2Result.missingEvidence.map((item) => (
                      <code
                        key={item}
                        className="rounded-md border border-amber-500/25 bg-black/70 px-2 py-0.5 font-mono text-[11px] text-amber-200"
                      >
                        {item}
                      </code>
                    ))}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setStep2DetailsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-black px-3 py-1.5 font-sans text-xs text-[#d4d4d8] transition-colors hover:border-white/[0.2] hover:text-white"
                  >
                    <span>{step2DetailsOpen ? 'Hide details' : 'Show details'}</span>
                  </button>

                  {step2DetailsOpen && (
                    <div className="mt-3 space-y-3 rounded-xl border border-white/[0.06] bg-black/70 p-4">
                      <p className="font-sans text-xs leading-relaxed text-[#d4d4d8]">
                        {sanitizePlainStoryText(step2Result.summary)}
                      </p>
                      <div className="space-y-2 border-t border-white/[0.06] pt-3">
                        <span className="block font-sans text-xs font-semibold uppercase tracking-[0.05em] text-emerald-300">
                          Ruled out by uploaded telemetry
                        </span>
                        <ul className="space-y-1.5 font-sans text-xs leading-relaxed text-[#d4d4d8]">
                          {step2Result.refutedHypotheses.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                              <span>
                                <strong className="font-medium text-[#f4f4f5]">
                                  {item.hypothesis}:
                                </strong>{' '}
                                {sanitizePlainStoryText(item.counterEvidence)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {/* Tempting wrong action test: Restart DB pool */}
                <div className="rounded-xl border border-white/[0.08] bg-black/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="block font-sans text-xs font-medium text-[#f4f4f5]">
                        Test an unverified mitigation at 3 a.m.
                      </span>
                      <span className="block font-sans text-xs text-[#a1a1aa]">
                        What happens if you restart the database pool anyway?
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRestartPoolExplained((v) => !v)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-sans text-xs font-medium transition-colors',
                        restartPoolExplained
                          ? 'border-rose-500/40 bg-rose-500/[0.12] text-rose-200'
                          : 'border-white/[0.14] bg-[#16161a] text-[#f4f4f5] hover:border-rose-500/40 hover:bg-rose-500/[0.08]'
                      )}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      <span>Restart DB pool</span>
                    </button>
                  </div>

                  {restartPoolExplained && (
                    <div className="rounded-lg border border-rose-500/25 bg-rose-500/[0.06] p-3.5 space-y-2">
                      <div className="font-sans text-xs font-semibold text-rose-200">
                        Not supported by cited evidence — restart avoided
                      </div>
                      <p className="font-sans text-xs leading-relaxed text-[#e4e4e7]">
                        Current cited logs show <code className="font-mono">auth-db-pool</code> is
                        healthy (<code className="font-mono">active_conns=12/50</code>,{' '}
                        <code className="font-mono">wait_ms=4</code>,{' '}
                        <code className="font-mono">db_pool_utilization_pct=24.0%</code>, well below
                        the <code className="font-mono">85%</code> saturation threshold in{' '}
                        <code className="font-mono">runbook-auth-504.md</code>). Restarting{' '}
                        <code className="font-mono">auth-db-pool</code> drops active login database
                        connections without addressing the{' '}
                        <code className="font-mono">idp-jwks.internal:443</code> timeout.
                      </p>
                      {dbPoolCitation && (
                        <div className="rounded border border-white/[0.06] bg-black/80 px-2.5 py-1.5 font-mono text-[11px] text-[#d4d4d8]">
                          {dbPoolCitation.fileName} (
                          {formatLineRange(dbPoolCitation.startLine, dbPoolCitation.endLine)}):{' '}
                          {dbPoolCitation.excerpt.split('\n')[0]}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Primary next action */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectStep('alert')}
                    className="font-sans text-xs text-[#a1a1aa] hover:text-[#f4f4f5]"
                  >
                    ← Back to Alert
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectStep('add-evidence')}
                    className="inline-flex items-center gap-2 rounded-full bg-[#f4f4f5] px-4 py-2 font-sans text-xs font-medium text-black transition-colors hover:bg-white"
                  >
                    <span>Continue to Add evidence</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: ADD EVIDENCE */}
          {currentStep === 'add-evidence' && step2Result && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-5">
              <div className="space-y-1.5">
                <h1 className="font-sans text-lg font-medium text-[#f4f4f5]">
                  Collect one missing read-only diagnostic check
                </h1>
                <p className="font-sans text-sm leading-relaxed text-[#a1a1aa]">
                  Run this read-only DNS command in your terminal, or load the simulated sample DNS
                  output below to test how the real analyzer responds.
                </p>
              </div>

              {/* Read-only DNS command box */}
              <div className="rounded-xl border border-sky-500/25 bg-black/80 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-sky-300">
                    <Terminal className="h-3.5 w-3.5" />
                    <span>{dnsCommand.label}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(dnsCommand.command, () => {
                        setCopiedCmdId(dnsCommand.id);
                        window.setTimeout(() => setCopiedCmdId(null), 1600);
                      })
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-sans text-[11px] text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                  >
                    {copiedCmdId === dnsCommand.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy command</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-[#f4f4f5]">
                  <code>{dnsCommand.command}</code>
                </pre>
                <button
                  type="button"
                  onClick={() => setStep3DetailsOpen((v) => !v)}
                  className="font-sans text-[11px] text-[#a1a1aa] underline decoration-white/20 underline-offset-4 hover:text-[#f4f4f5]"
                >
                  {step3DetailsOpen ? 'Hide details' : 'Show details'}
                </button>
                {step3DetailsOpen && (
                  <p className="font-sans text-[11px] text-[#a1a1aa]">{dnsCommand.note}</p>
                )}
              </div>

              {/* Simulated sample data loader + custom paste textarea */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="story-evidence-input"
                    className="font-sans text-xs font-medium text-[#e4e4e7]"
                  >
                    Diagnostic output to add to `auth-edge-prod`
                  </label>
                  {(draftSourceKind === 'simulated-dns' || draftSourceKind === 'simulated-noisy') && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.1] px-2.5 py-0.5 font-sans text-[11px] font-medium text-amber-300">
                      Simulated sample data
                    </span>
                  )}
                </div>

                <DataSafetyNotice isSignedIn={isSignedIn} />
                <textarea
                  id="story-evidence-input"
                  rows={4}
                  disabled={isRunning}
                  value={evidenceText}
                  onChange={(e) => {
                    setEvidenceText(e.target.value);
                    setDraftSourceKind('custom-paste');
                  }}
                  placeholder="Paste dig / CoreDNS / kubectl logs here, or click a simulated sample below..."
                  className="w-full min-w-0 resize-y rounded-xl border border-white/[0.1] bg-black px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus:border-white/[0.25] focus:outline-none disabled:opacity-60"
                />

                {evidenceTooLarge && (
                  <p className="font-sans text-xs text-rose-300">
                    Pasted diagnostic output exceeds the{' '}
                    {Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB per-artifact limit. Trim lines
                    before running.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setEvidenceText(SAMPLE_EVIDENCE_FOLLOWUPS.dnsTimeoutOutput);
                      setDraftSourceKind('simulated-dns');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-1.5 font-sans text-xs text-amber-200 transition-colors hover:border-amber-400/50 hover:bg-amber-500/[0.12] disabled:opacity-50"
                  >
                    <span>Load DNS timeout sample</span>
                    <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-amber-300">
                      Simulated sample data
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      setEvidenceText(SAMPLE_EVIDENCE_FOLLOWUPS.noisyUnrelatedOutput);
                      setDraftSourceKind('simulated-noisy');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-black px-3 py-1.5 font-sans text-xs text-[#a1a1aa] transition-colors hover:border-white/[0.2] hover:text-[#f4f4f5] disabled:opacity-50"
                  >
                    <span>Load healthy/noisy sample</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[#a1a1aa]">
                      Simulated sample data
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onSelectStep('investigate')}
                  className="font-sans text-xs text-[#a1a1aa] hover:text-[#f4f4f5]"
                >
                  ← Back to Investigate
                </button>

                <button
                  type="button"
                  disabled={!evidenceText.trim() || evidenceTooLarge || isRunning}
                  onClick={() => void onRunCombinedEvidence(evidenceText.trim(), draftSourceKind)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#f4f4f5] px-4 py-2 font-sans text-xs font-medium text-black transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Re-running engine on combined logs...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Run engine on combined logs</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: VERDICT */}
          {currentStep === 'verdict' && step2Result && step4Result && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-2 rounded-full border px-3 py-1 font-sans text-xs font-medium',
                        step4Result.verdict === 'grounded'
                          ? 'border-sky-500/25 bg-sky-500/[0.08] text-sky-300'
                          : 'border-amber-500/25 bg-amber-500/[0.08] text-amber-300'
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          step4Result.verdict === 'grounded' ? 'bg-sky-400' : 'bg-amber-400'
                        )}
                      />
                      <span>
                        {step4Result.verdict === 'grounded'
                          ? 'Likely cause, verify manually'
                          : step4Result.verdict === 'no_failure_signature_found'
                            ? NO_FAILURE_SIGNATURE_MESSAGE
                            : 'Refused — Missing Evidence'}
                      </span>
                    </span>

                    {(evidenceSourceKind === 'simulated-dns' ||
                      evidenceSourceKind === 'simulated-noisy') && (
                      <span className="rounded-full border border-amber-500/25 bg-amber-500/[0.08] px-2.5 py-0.5 font-sans text-[11px] text-amber-300">
                        Simulated sample data
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-xs text-[#a1a1aa] tabular-nums">
                    {combinedDocs.length} artifacts analyzed · {step4Result.citations.length}{' '}
                    citations
                  </span>
                </div>

                {/* Diagnosis headline */}
                <h1 className="font-sans text-lg font-medium text-[#f4f4f5]">
                  {step4Result.verdict === 'grounded'
                    ? 'Combined telemetry points to a likely cause (verify manually)'
                    : 'Engine stayed refused — evidence still insufficient'}
                </h1>

                {/* Real-engine numbered answer trail */}
                <AnswerTrail
                  combinedDocs={combinedDocs}
                  step2Result={step2Result}
                  step4Result={step4Result}
                  newlyAddedCitations={newlyAddedCitations}
                />

                {/* Expandable long details */}
                <div>
                  <button
                    type="button"
                    onClick={() => setStep4DetailsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-black px-3 py-1.5 font-sans text-xs text-[#d4d4d8] transition-colors hover:border-white/[0.2] hover:text-white"
                  >
                    <span>{step4DetailsOpen ? 'Hide details' : 'Show details'}</span>
                  </button>
                </div>

                {step4DetailsOpen && (
                  <div className="space-y-4 border-t border-white/[0.06] pt-4">
                    <p className="font-sans text-sm leading-relaxed text-[#d4d4d8]">
                      {sanitizePlainStoryText(step4Result.summary)}
                    </p>

                    {/* Dependency chain */}
                    {dependencyChain.length > 0 && (
                      <div className="space-y-2">
                        <span className="block font-sans text-xs font-medium uppercase tracking-[0.05em] text-[#a1a1aa]">
                          Dependency Path
                        </span>
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-black/75 p-3">
                          {dependencyChain.map((node, idx) => (
                            <div key={`${node.name}-${idx}`} className="inline-flex items-center gap-2">
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11.5px]',
                                  node.status === 'healthy'
                                    ? 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-200'
                                    : node.status === 'saturated'
                                      ? 'border-rose-500/35 bg-rose-500/[0.1] text-rose-200'
                                      : 'border-amber-500/30 bg-amber-500/[0.08] text-amber-200'
                                )}
                              >
                                <span>{node.name}</span>
                                <span className="text-[10px]">({node.status})</span>
                              </span>
                              {idx < dependencyChain.length - 1 && (
                                <span className="font-mono text-xs text-[#a1a1aa]">→</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Clickable Citations */}
                    {step4Result.citations.length > 0 && (
                      <div className="space-y-2.5">
                        <span className="block font-sans text-xs font-medium text-[#a1a1aa]">
                          Verified Citations (click to inspect exact lines)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {step4Result.citations.map((cit, idx) => {
                            const isNew = newlyAddedCitations.some((n) => n.id === cit.id);
                            return (
                              <button
                                key={cit.id}
                                type="button"
                                onClick={() =>
                                  setSelectedCitationId((curr) => (curr === cit.id ? null : cit.id))
                                }
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-sans text-xs transition-colors',
                                  selectedCitationId === cit.id
                                    ? 'border-white/[0.28] bg-white/[0.12] text-white'
                                    : isNew
                                      ? 'border-emerald-500/35 bg-emerald-500/[0.08] text-emerald-200 hover:border-emerald-400'
                                      : 'border-white/[0.08] bg-black text-[#a1a1aa] hover:text-[#f4f4f5]'
                                )}
                              >
                                <span className="font-mono text-[11px] text-[#d4d4d8]">
                                  [{idx + 1}]
                                </span>
                                <span>
                                  {cit.fileName} · {formatLineRange(cit.startLine, cit.endLine)}
                                </span>
                                {isNew && (
                                  <span className="rounded bg-emerald-500/20 px-1 text-[10px] text-emerald-300">
                                    NEW
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {inspectedCitation && (
                          <div className="rounded-xl border border-white/[0.08] bg-black p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono text-[#e4e4e7]">
                                {inspectedCitation.fileName}:
                                {formatLineRange(
                                  inspectedCitation.startLine,
                                  inspectedCitation.endLine
                                )}
                              </span>
                              <span className="font-sans text-[#a1a1aa]">
                                {inspectedCitation.reason}
                              </span>
                            </div>
                            <pre
                              tabIndex={0}
                              className="overflow-x-auto rounded-lg bg-[#0d0d0f] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#f4f4f5] focus:outline-none focus:ring-1 focus:ring-white/25"
                            >
                              {inspectedCitation.excerpt}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectStep('add-evidence')}
                    className="inline-flex items-center gap-1.5 font-sans text-xs text-[#a1a1aa] hover:text-[#f4f4f5]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Try different evidence</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectStep('report')}
                    className="inline-flex items-center gap-2 rounded-full bg-[#f4f4f5] px-4 py-2 font-sans text-xs font-medium text-black transition-colors hover:bg-white"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Continue to Report</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: REPORT */}
          {currentStep === 'report' && step4Session && step4Result && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-4">
                <div className="space-y-1">
                  <h1 className="font-sans text-lg font-medium text-[#f4f4f5]">
                    Correction of Errors (COE) Report Ready
                  </h1>
                  <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
                    Includes the refusal-first audit trail, telemetry-ruled-out checks,{' '}
                    {step4Result.citations.length} verified line citations, and manual verification
                    notes.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReportPreviewVisible((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-black px-2.5 py-1.5 font-sans text-xs text-[#e4e4e7] hover:border-white/[0.2]"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-[#a1a1aa]" />
                    <span>{reportPreviewVisible ? 'Hide details' : 'Show details'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(sanitizePlainStoryText(coeMarkdown), () => {
                        setCoeCopied(true);
                        window.setTimeout(() => setCoeCopied(false), 1800);
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.06] px-2.5 py-1.5 font-sans text-xs font-medium text-[#f4f4f5] hover:bg-white/[0.1]"
                  >
                    {coeCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#a1a1aa]" />
                        <span>Copy Markdown</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      downloadPostMortemMarkdown(
                        step4Session,
                        AUTH_TIMEOUT_WORKSPACE,
                        step4Result.citations,
                        {
                          dependencyChain,
                          controlVerification,
                        }
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.06] px-3 py-1.5 font-sans text-xs font-medium text-[#f4f4f5] hover:bg-white/[0.1]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#a1a1aa]" />
                    <span>Download .md</span>
                  </button>
                </div>
              </div>

              {reportPreviewVisible && (
                <div
                  tabIndex={0}
                  aria-label="Correction of Errors report markdown preview"
                  className="max-h-[420px] overflow-y-auto rounded-xl border border-white/[0.08] bg-black p-4 focus:outline-none focus:ring-1 focus:ring-white/25"
                >
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#d4d4d8]">
                    {sanitizePlainStoryText(coeMarkdown)}
                  </pre>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                <button
                  type="button"
                  onClick={() => onSelectStep('verdict')}
                  className="font-sans text-xs text-[#a1a1aa] hover:text-[#f4f4f5]"
                >
                  ← Back to Verdict
                </button>

                <button
                  type="button"
                  onClick={onFinishStory}
                  className="inline-flex items-center gap-2 rounded-full bg-[#f4f4f5] px-4 py-2 font-sans text-xs font-medium text-black transition-colors hover:bg-white"
                >
                  <span>Finish story &amp; open workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
