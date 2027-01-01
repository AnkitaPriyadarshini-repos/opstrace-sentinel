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
  isHydrated?: boolean;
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

const INITIAL_ALERT_DOC = AUTH_TIMEOUT_DOCUMENTS[0];
const INITIAL_ALERT_LINES = INITIAL_ALERT_DOC.content.split(/\r?\n/);

function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}–${endLine}`;
}

function sanitizePlainStoryText(text: string): string {
  return text
    .replace(/\binsufficient_evidence\b/gi, 'not enough evidence')
    .replace(/\bno_failure_signature_found\b/gi, 'no known failure pattern matched')
    .replace(/\brefuted_alternative\b/gi, 'ruled-out alternative');
}

function renderHighlightedAlertLine(line: string): React.ReactNode {
  const match = /\b(CRITICAL|ERROR|status=504)\b/.exec(line);
  if (!match || match.index === undefined) {
    return line;
  }
  const token = match[0];
  const before = line.slice(0, match.index);
  const after = line.slice(match.index + token.length);
  return (
    <>
      {before}
      <mark className="rounded-[2px] bg-[#B91C1C]/15 px-1 py-0.5 font-semibold text-[#B91C1C]">
        {token}
      </mark>
      {after}
    </>
  );
}

export function StoryFlow({
  isSignedIn = false,
  isHydrated = true,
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

  const controlsDisabled = isRunning || !isHydrated;

  function canJumpTo(idx: number): boolean {
    if (controlsDisabled) return false;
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
    <div className="flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#F6F5F1] text-[#171715]">
      <input
        ref={customFileRef}
        type="file"
        multiple
        disabled={controlsDisabled}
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

      {/* Crisp horizontal 5-step progress strip + Skip story button */}
      <nav
        aria-label="Guided incident story progress"
        className="flex w-full max-w-full min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[#D6D3CB] bg-[#EFECE6] px-3 py-2 sm:px-5"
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
                    'inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-0.5 font-sans text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]',
                    isActive
                      ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                      : isCompleted
                        ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534] hover:border-[#166534]'
                        : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#57554E]',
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
                    className="hidden sm:inline font-mono text-[11px] text-[#625F58]"
                  >
                    /
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <button
          type="button"
          disabled={controlsDisabled}
          onClick={onSkipStory}
          className="ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-[11px] font-medium text-[#171715] transition-colors hover:bg-[#F6F5F1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SkipForward className="h-3 w-3 text-[#57554E]" />
          <span>Skip story</span>
        </button>
      </nav>

      {/* Scrollable workspace stage */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 sm:px-6 sm:py-7">
        <div className="mx-auto w-full max-w-5xl space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] px-4 py-3 font-sans text-xs text-[#B91C1C]"
            >
              {errorMessage}
            </div>
          )}

          {/* STEP 1: ALERT (Two-Column Engineering Incident Notebook Split) */}
          {currentStep === 'alert' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] border border-[#D6D3CB] bg-[#FFFFFF] divide-y lg:divide-y-0 lg:divide-x divide-[#D6D3CB]">
                {/* Left Column: Raw alert log excerpt with line numbers */}
                <div className="flex min-w-0 flex-col justify-between bg-[#EFECE6]/55 p-4 sm:p-5">
                  <div className="space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] pb-2 font-mono text-[11px] text-[#625F58]">
                      <span className="font-medium text-[#171715]">
                        {INITIAL_ALERT_DOC.fileName}
                      </span>
                      <span className="tabular-nums">
                        {INITIAL_ALERT_LINES.length} lines · raw capture
                      </span>
                    </div>

                    <div
                      tabIndex={0}
                      aria-label="Captured auth-edge-prod alert log lines"
                      className="overflow-x-auto bg-[#FFFFFF] border border-[#D6D3CB] py-2 font-mono text-[11.5px] leading-[1.65] text-[#171715] focus:outline-none focus:ring-2 focus:ring-[#171715]"
                    >
                      {INITIAL_ALERT_LINES.map((line, idx) => {
                        const lineNum = idx + 1;
                        const isFailureLine =
                          line.includes('JWKSFetchTimeout') ||
                          line.includes('CRITICAL') ||
                          line.includes('ERROR');
                        const isWarnLine = !isFailureLine && line.includes('WARN');
                        return (
                          <div
                            key={`alert-line-${lineNum}`}
                            className={cn(
                              'flex min-w-0 items-baseline px-3 py-0.5',
                              isFailureLine && 'bg-[#B91C1C]/[0.05]'
                            )}
                          >
                            <span className="w-6 shrink-0 select-none pr-3 text-right text-[11px] text-[#625F58] tabular-nums">
                              {String(lineNum).padStart(2, '0')}
                            </span>
                            <span
                              className={cn(
                                'min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]',
                                isFailureLine
                                  ? 'text-[#171715]'
                                  : isWarnLine
                                    ? 'text-[#57554E]'
                                    : 'text-[#57554E]'
                              )}
                            >
                              {renderHighlightedAlertLine(line)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6D3CB] pt-2.5 font-mono text-[11px] text-[#625F58]">
                    <span>svc=token-service · db_pool=12/50 · redis_p99=1.8ms</span>
                    <span>lines to check</span>
                  </div>
                </div>

                {/* Right Column: Incident summary, primary action, and secondary paths */}
                <div className="flex min-w-0 flex-col justify-between bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
                  <div className="space-y-4">
                    <div className="border-l-2 border-[#B91C1C] pl-2.5 font-mono text-[11px] text-[#57554E]">
                      auth-edge-prod | <span className="font-semibold text-[#B91C1C]">SEV-2</span> |{' '}
                      03:00 UTC | simulated fixture
                    </div>

                    <div className="space-y-2.5">
                      <h1 className="font-sans text-xl sm:text-2xl font-semibold tracking-[-0.02em] leading-snug text-[#171715]">
                        auth-edge-prod: 19.2% of login requests are returning HTTP 504
                      </h1>
                      <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                        You&apos;re the only engineer on call. Restarting the database is tempting.
                        See what the evidence supports first.
                      </p>
                    </div>

                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => void onStartIncident()}
                        className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-4 py-2.5 font-sans text-sm font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isRunning ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Running 5-stage line-verified check...</span>
                          </>
                        ) : (
                          <>
                            <span>Open incident logs</span>
                            <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </button>
                      <p className="font-sans text-xs text-[#625F58]">No sign-up needed.</p>
                      <p className="pt-0.5 font-sans text-xs text-[#171715]">
                        <Link
                          href="/verify"
                          className="underline decoration-[#625F58] underline-offset-4 transition-colors hover:text-[#B91C1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                        >
                          Already asked an AI? Check its answer against your logs
                        </Link>
                      </p>
                    </div>
                  </div>

                  {/* Direct secondary workspace & custom log actions */}
                  <div className="space-y-3 border-t border-[#D6D3CB] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[#625F58]">
                      <span>Other inputs</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={onTryCheckout502}
                        className="flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 text-left font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Activity className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
                        <span>Checkout 502 (PgBouncer)</span>
                      </button>

                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => customFileRef.current?.click()}
                        className="flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 text-left font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <FileUp className="h-3.5 w-3.5 shrink-0 text-[#171715]" />
                        <span>Upload custom log</span>
                      </button>
                    </div>

                    <DataSafetyNotice isSignedIn={isSignedIn} compact />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#D6D3CB] pt-3 text-left">
                <p className="font-mono text-[11px] leading-relaxed text-[#625F58]">
                  Amplify Gen 3 · Postgres RLS · deterministic rules, no LLM in prod
                </p>
                <div className="flex flex-wrap items-center gap-4 font-sans text-xs text-[#57554E]">
                  <Link
                    href="/benchmark"
                    className="underline decoration-[#D6D3CB] underline-offset-4 transition-colors hover:text-[#171715] hover:decoration-[#171715]"
                  >
                    {BENCHMARK_SCORECARD_LINK_LABEL}
                  </Link>
                  <Link
                    href="/about"
                    className="underline decoration-[#D6D3CB] underline-offset-4 transition-colors hover:text-[#171715] hover:decoration-[#171715]"
                  >
                    Architecture &amp; limits
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: INVESTIGATE */}
          {currentStep === 'investigate' && step2Result && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] pb-4">
                  <span className="inline-flex items-center gap-2 rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2.5 py-1 font-mono text-[11px] font-medium text-[#9A3412]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Refused — Missing Evidence</span>
                  </span>
                  <span className="font-mono text-xs text-[#625F58] tabular-nums">
                    {formatConfidence(step2Result.overallConfidence)} confidence ·{' '}
                    {step2Result.citations.length} verified citations
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h1 className="font-sans text-lg font-semibold text-[#171715]">
                    Why OpsTrace stopped before naming a cause
                  </h1>
                  <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                    Healthy database pool and cache metrics ruled out a database-pool outage, and
                    upstream DNS/VPC logs are still missing.
                  </p>
                </div>

                {/* Missing evidence */}
                <div className="rounded-[2px] border border-[#9A3412]/30 bg-[#FFFBEB] p-4 space-y-2">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#9A3412]">
                    Missing evidence needed before mitigating
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {step2Result.missingEvidence.map((item) => (
                      <code
                        key={item}
                        className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] text-[#171715]"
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
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6]"
                  >
                    <span>{step2DetailsOpen ? 'Hide details' : 'Show details'}</span>
                  </button>

                  {step2DetailsOpen && (
                    <div className="mt-3 space-y-3 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4">
                      <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                        {sanitizePlainStoryText(step2Result.summary)}
                      </p>
                      <div className="space-y-2 border-t border-[#D6D3CB] pt-3">
                        <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#166534]">
                          Ruled out by uploaded telemetry
                        </span>
                        <ul className="space-y-1.5 font-sans text-xs leading-relaxed text-[#57554E]">
                          {step2Result.refutedHypotheses.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#166534]" />
                              <span>
                                <strong className="font-medium text-[#171715]">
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
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="block font-sans text-xs font-semibold text-[#171715]">
                        Test an unverified mitigation at 3 a.m.
                      </span>
                      <span className="block font-sans text-xs text-[#57554E]">
                        What happens if you restart the database pool anyway?
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRestartPoolExplained((v) => !v)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-sans text-xs font-medium transition-colors',
                        restartPoolExplained
                          ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] hover:border-[#B91C1C] hover:text-[#B91C1C]'
                      )}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-[#B91C1C]" />
                      <span>Restart DB pool</span>
                    </button>
                  </div>

                  {restartPoolExplained && (
                    <div className="rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] p-3.5 space-y-2">
                      <div className="font-sans text-xs font-semibold text-[#B91C1C]">
                        Not supported by cited evidence — restart avoided
                      </div>
                      <p className="font-sans text-xs leading-relaxed text-[#171715]">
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
                        <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-[11px] text-[#171715]">
                          {dbPoolCitation.fileName} (
                          {formatLineRange(dbPoolCitation.startLine, dbPoolCitation.endLine)}):{' '}
                          {dbPoolCitation.excerpt.split('\n')[0]}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Primary next action */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D3CB] pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectStep('alert')}
                    className="font-sans text-xs text-[#57554E] hover:text-[#171715]"
                  >
                    ← Back to Alert
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectStep('add-evidence')}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-4 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A]"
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
            <div className="mx-auto max-w-3xl">
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
                <div className="space-y-1.5">
                  <h1 className="font-sans text-lg font-semibold text-[#171715]">
                    Collect one missing read-only diagnostic check
                  </h1>
                  <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                    Run this read-only DNS command in your terminal, or load the simulated sample DNS
                    output below to test how the real analyzer responds.
                  </p>
                </div>

                {/* Read-only DNS command box */}
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#171715]">
                      <Terminal className="h-3.5 w-3.5 text-[#57554E]" />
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
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-sans text-[11px] text-[#57554E] hover:border-[#171715] hover:text-[#171715]"
                    >
                      {copiedCmdId === dnsCommand.id ? (
                        <>
                          <Check className="h-3 w-3 text-[#166534]" />
                          <span className="text-[#166534]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy command</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap break-all border border-[#D6D3CB] bg-[#FFFFFF] p-2.5 font-mono text-xs leading-relaxed text-[#171715]">
                    <code>{dnsCommand.command}</code>
                  </pre>
                  <button
                    type="button"
                    onClick={() => setStep3DetailsOpen((v) => !v)}
                    className="font-sans text-[11px] text-[#57554E] underline decoration-[#D6D3CB] underline-offset-4 hover:text-[#171715]"
                  >
                    {step3DetailsOpen ? 'Hide details' : 'Show details'}
                  </button>
                  {step3DetailsOpen && (
                    <p className="font-sans text-[11px] text-[#57554E]">{dnsCommand.note}</p>
                  )}
                </div>

                {/* Simulated sample data loader + custom paste textarea */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="story-evidence-input"
                      className="font-sans text-xs font-semibold text-[#171715]"
                    >
                      Diagnostic output to add to `auth-edge-prod`
                    </label>
                    {(draftSourceKind === 'simulated-dns' || draftSourceKind === 'simulated-noisy') && (
                      <span className="inline-flex items-center rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] font-medium text-[#9A3412]">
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
                    className="w-full min-w-0 resize-y rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#171715] placeholder:text-[#625F58] focus:border-[#171715] focus:outline-none disabled:opacity-60"
                  />

                  {evidenceTooLarge && (
                    <p className="font-sans text-xs text-[#B91C1C]">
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
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6] disabled:opacity-50"
                    >
                      <span>Load DNS timeout sample</span>
                      <span className="font-mono text-[10px] text-[#625F58]">
                        (simulated)
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => {
                        setEvidenceText(SAMPLE_EVIDENCE_FOLLOWUPS.noisyUnrelatedOutput);
                        setDraftSourceKind('simulated-noisy');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs text-[#57554E] transition-colors hover:border-[#171715] hover:text-[#171715] disabled:opacity-50"
                    >
                      <span>Load healthy/noisy sample</span>
                      <span className="font-mono text-[10px] text-[#625F58]">
                        (simulated)
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D3CB] pt-4">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => onSelectStep('investigate')}
                    className="font-sans text-xs text-[#57554E] hover:text-[#171715]"
                  >
                    ← Back to Investigate
                  </button>

                  <button
                    type="button"
                    disabled={!evidenceText.trim() || evidenceTooLarge || isRunning}
                    onClick={() => void onRunCombinedEvidence(evidenceText.trim(), draftSourceKind)}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-4 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] disabled:cursor-not-allowed disabled:opacity-40"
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
            </div>
          )}

          {/* STEP 4: VERDICT */}
          {currentStep === 'verdict' && step2Result && step4Result && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1 font-mono text-[11px] font-medium',
                        step4Result.verdict === 'grounded'
                          ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                          : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5',
                          step4Result.verdict === 'grounded' ? 'bg-[#166534]' : 'bg-[#9A3412]'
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
                      <span className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2 py-0.5 font-mono text-[11px] text-[#57554E]">
                        Simulated sample data
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-xs text-[#625F58] tabular-nums">
                    {combinedDocs.length} artifacts analyzed · {step4Result.citations.length}{' '}
                    citations
                  </span>
                </div>

                {/* Diagnosis headline */}
                <h1 className="font-sans text-lg font-semibold text-[#171715]">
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
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6]"
                  >
                    <span>{step4DetailsOpen ? 'Hide details' : 'Show details'}</span>
                  </button>
                </div>

                {step4DetailsOpen && (
                  <div className="space-y-4 border-t border-[#D6D3CB] pt-4">
                    <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                      {sanitizePlainStoryText(step4Result.summary)}
                    </p>

                    {/* Dependency chain */}
                    {dependencyChain.length > 0 && (
                      <div className="space-y-2">
                        <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#57554E]">
                          Dependency Path
                        </span>
                        <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-3">
                          {dependencyChain.map((node, idx) => (
                            <div key={`${node.name}-${idx}`} className="inline-flex items-center gap-2">
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[11.5px]',
                                  node.status === 'healthy'
                                    ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                                    : node.status === 'saturated'
                                      ? 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                                )}
                              >
                                <span>{node.name}</span>
                                <span className="text-[10px]">({node.status})</span>
                              </span>
                              {idx < dependencyChain.length - 1 && (
                                <span className="font-mono text-xs text-[#625F58]">→</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Clickable Citations */}
                    {step4Result.citations.length > 0 && (
                      <div className="space-y-2.5">
                        <span className="block font-sans text-xs font-medium text-[#57554E]">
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
                                  'inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-0.5 font-sans text-xs transition-colors',
                                  selectedCitationId === cit.id
                                    ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                                    : isNew
                                      ? 'border-[#166534]/45 bg-[#F0FDF4] text-[#166534] hover:border-[#166534]'
                                      : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#171715]'
                                )}
                              >
                                <span className="font-mono text-[11px]">
                                  [{idx + 1}]
                                </span>
                                <span>
                                  {cit.fileName} · {formatLineRange(cit.startLine, cit.endLine)}
                                </span>
                                {isNew && (
                                  <span className="font-mono text-[10px] font-semibold">
                                    NEW
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {inspectedCitation && (
                          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono text-[#171715]">
                                {inspectedCitation.fileName}:
                                {formatLineRange(
                                  inspectedCitation.startLine,
                                  inspectedCitation.endLine
                                )}
                              </span>
                              <span className="font-sans text-[#57554E]">
                                {inspectedCitation.reason}
                              </span>
                            </div>
                            <pre
                              tabIndex={0}
                              className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#171715] focus:outline-none focus:ring-2 focus:ring-[#171715]"
                            >
                              {inspectedCitation.excerpt}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D3CB] pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectStep('add-evidence')}
                    className="inline-flex items-center gap-1.5 font-sans text-xs text-[#57554E] hover:text-[#171715]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Try different evidence</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectStep('report')}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-4 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A]"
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
            <div className="mx-auto max-w-3xl">
              <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D6D3CB] pb-4">
                  <div className="space-y-1">
                    <h1 className="font-sans text-lg font-semibold text-[#171715]">
                      Correction of Errors (COE) Report Ready
                    </h1>
                    <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                      Includes the refusal-first audit trail, telemetry-ruled-out checks,{' '}
                      {step4Result.citations.length} verified line citations, and manual verification
                      notes.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReportPreviewVisible((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1.5 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-[#57554E]" />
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
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-2.5 py-1.5 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                    >
                      {coeCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#166534]" />
                          <span className="text-[#166534]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#57554E]" />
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
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-3 py-1.5 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#57554E]" />
                      <span>Download .md</span>
                    </button>
                  </div>
                </div>

                {reportPreviewVisible && (
                  <div
                    tabIndex={0}
                    aria-label="Correction of Errors report markdown preview"
                    className="max-h-[420px] overflow-y-auto rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4 focus:outline-none focus:ring-2 focus:ring-[#171715]"
                  >
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#171715]">
                      {sanitizePlainStoryText(coeMarkdown)}
                    </pre>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D3CB] pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectStep('verdict')}
                    className="font-sans text-xs text-[#57554E] hover:text-[#171715]"
                  >
                    ← Back to Verdict
                  </button>

                  <button
                    type="button"
                    onClick={onFinishStory}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-4 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A]"
                  >
                    <span>Finish story &amp; open workspace</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
