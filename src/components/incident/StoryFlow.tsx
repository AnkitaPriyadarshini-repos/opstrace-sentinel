'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  Loader2,
  Terminal,
} from 'lucide-react';
import { AUTH_TIMEOUT_DOCUMENTS, AUTH_TIMEOUT_WORKSPACE } from '@/data/demoIncident';
import { AnswerTrail } from '@/components/incident/AnswerTrail';
import { isReadOnlyCommandAllowed } from '@/lib/engine/bedrockContract';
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
  NO_FAILURE_SIGNATURE_MESSAGE,
} from '@/lib/utils';
import {
  AnalyzeIncidentResponse,
  CitationExcerpt,
  IncidentSession,
  KnowledgeDocument,
} from '@/types/opstrace';

export type StoryStepId = 'alert' | 'evidence' | 'answer' | 'report';

interface StoryFlowProps {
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
  onOpenWorkspaceFromReport: () => void;
  onResetStory: () => void;
  onTryCheckout502: () => void;
  onUploadCustomLog: (files: FileList) => Promise<void>;
}

const STEP_INDEX: Record<StoryStepId, number> = {
  alert: 1,
  evidence: 2,
  answer: 3,
  report: 4,
};

const INITIAL_ALERT_DOC = AUTH_TIMEOUT_DOCUMENTS[0];
const INITIAL_ALERT_LINES = INITIAL_ALERT_DOC.content.split(/\r?\n/);

function sanitizePlainWords(text: string): string {
  return text
    .replace(/\binsufficient_evidence\b/gi, 'not enough evidence')
    .replace(/\bno_failure_signature_found\b/gi, 'no known signature matched')
    .replace(/\brefuted_alternative\b/gi, 'alternative hypothesis')
    .replace(/\bgrounded\b/gi, 'likely cause')
    .replace(/\s*\(\d+(?:\.\d+)?%[^)]*\)/g, '')
    .replace(/\b\d+(?:\.\d+)?%/g, '');
}

function toPlainConfidenceWords(result: AnalyzeIncidentResponse): string | null {
  if (typeof result.overallConfidence !== 'number' || !Number.isFinite(result.overallConfidence)) {
    return null;
  }
  if (result.verdict === 'grounded') {
    return result.overallConfidence >= 0.7
      ? 'High certainty across the attached logs — still verify before acting.'
      : 'Moderate certainty from matching log lines — confirm manually before acting.';
  }
  if (result.verdict === 'no_failure_signature_found') {
    return 'No failure signature matched in the attached logs.';
  }
  return 'Low certainty — key upstream logs are missing.';
}

function toFriendlyCheckTitle(hypothesis: string): string {
  const lower = hypothesis.toLowerCase();
  if (lower.includes('db') || lower.includes('database') || lower.includes('pool')) {
    return 'Database pool normal';
  }
  if (lower.includes('redis') || lower.includes('cache')) {
    return 'Cache healthy';
  }
  return sanitizePlainWords(hypothesis);
}

function formatLineLabel(cit: CitationExcerpt): string {
  const range =
    cit.startLine === cit.endLine
      ? `Line ${cit.startLine}`
      : `Lines ${cit.startLine}–${cit.endLine}`;
  return `${cit.fileName} · ${range}`;
}

export function StoryFlow({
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
  onOpenWorkspaceFromReport,
  onResetStory,
  onTryCheckout502,
  onUploadCustomLog,
}: StoryFlowProps) {
  const [otherMenuOpen, setOtherMenuOpen] = useState(false);
  const [showAllLines, setShowAllLines] = useState(false);
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false);
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);
  const [evidenceText, setEvidenceText] = useState('');
  const [draftSourceKind, setDraftSourceKind] = useState<
    'simulated-dns' | 'simulated-noisy' | 'custom-paste'
  >('custom-paste');
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);
  const [coeCopied, setCoeCopied] = useState(false);

  const customFileRef = useRef<HTMLInputElement | null>(null);
  const otherMenuRef = useRef<HTMLDivElement | null>(null);
  const citationBoxRef = useRef<HTMLDivElement | null>(null);

  const controlsDisabled = isRunning || !isHydrated;
  const stepNum = STEP_INDEX[currentStep];
  const activeResult = step4Result ?? step2Result;
  const activeDocs = step4Result ? combinedDocs : AUTH_TIMEOUT_DOCUMENTS;
  const evidenceTooLarge = new Blob([evidenceText]).size > MAX_PASTED_LOG_BYTES;

  useEffect(() => {
    if (!otherMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (otherMenuRef.current && !otherMenuRef.current.contains(e.target as Node)) {
        setOtherMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOtherMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [otherMenuOpen]);

  const highlightedLines = useMemo(() => {
    const symptomRows = INITIAL_ALERT_LINES.map((text, idx) => ({
      lineNum: idx + 1,
      text,
      isSymptom: /\b(CRITICAL|ERROR|status=504)\b/.test(text),
    })).filter((row) => row.isSymptom);

    return symptomRows.slice(0, 3);
  }, []);

  const diagnosticCommands = useMemo(() => {
    const missing = activeResult?.missingEvidence ?? [];
    return buildReadOnlyDiagnosticCommands(missing, activeDocs).filter((cmd) =>
      isReadOnlyCommandAllowed(cmd.command)
    );
  }, [activeResult, activeDocs]);

  const primaryCommand =
    diagnosticCommands.find((c) => c.id === 'diag-coredns') ?? diagnosticCommands[0] ?? null;

  const activeSession: IncidentSession | null = useMemo(() => {
    if (!activeResult) return null;
    const now = new Date().toISOString();
    return {
      id: 'sess_story_linear',
      workspaceId: AUTH_TIMEOUT_WORKSPACE.id,
      title: activeResult.sessionTitle,
      severity: activeResult.severity,
      status: 'investigating',
      verdict: activeResult.verdict,
      query: 'Investigate token-service 504 surge from captured telemetry.',
      summary: activeResult.summary,
      totalLatencyMs: activeResult.totalLatencyMs,
      overallConfidence: activeResult.overallConfidence,
      confidenceBreakdown: activeResult.confidenceBreakdown,
      refutedHypotheses: activeResult.refutedHypotheses,
      missingEvidence: activeResult.missingEvidence,
      rejectedCitations: activeResult.rejectedCitations,
      traceSteps: activeResult.traceSteps.map((s, idx) => ({
        ...s,
        id: `story_step_${idx + 1}`,
        sessionId: 'sess_story_linear',
      })),
      messages: [
        {
          id: 'story_msg_1',
          role: 'assistant',
          content: activeResult.answer,
          timestamp: now,
          citations: activeResult.citations,
          sessionId: 'sess_story_linear',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  }, [activeResult]);

  const dependencyChain = useMemo(() => {
    if (!activeSession || !activeResult) return [];
    return buildDependencyChain(activeSession, activeResult.citations);
  }, [activeSession, activeResult]);

  const controlVerification = useMemo(() => {
    if (!activeSession) return null;
    return runControlVerification(activeSession);
  }, [activeSession]);

  const coeMarkdown = useMemo(() => {
    if (!activeSession || !activeResult) return '';
    return buildPostMortemMarkdown(
      activeSession,
      AUTH_TIMEOUT_WORKSPACE,
      activeResult.citations,
      {
        dependencyChain,
        controlVerification,
      }
    );
  }, [activeSession, activeResult, dependencyChain, controlVerification]);

  const newlyAddedCitations: CitationExcerpt[] = useMemo(() => {
    if (!step2Result || !step4Result) return [];
    const beforeKeys = new Set(
      step2Result.citations.map((c) => `${c.fileName}:${c.startLine}:${c.endLine}`)
    );
    return step4Result.citations.filter(
      (c) => !beforeKeys.has(`${c.fileName}:${c.startLine}:${c.endLine}`)
    );
  }, [step2Result, step4Result]);

  const inspectedCitation = useMemo(() => {
    if (!activeResult) return null;
    return (
      activeResult.citations.find((c) => c.id === selectedCitationId) ??
      activeResult.citations[0] ??
      null
    );
  }, [activeResult, selectedCitationId]);

  function handleSelectCitationChip(cit: CitationExcerpt) {
    setSelectedCitationId(cit.id);
    if (citationBoxRef.current) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      citationBoxRef.current.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }

  async function handleCopyText(text: string, onSuccess: () => void) {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[#F6F5F1] text-[#171715]">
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

      {/* Quiet linear progress strip + Other incidents menu */}
      <div className="mx-auto flex w-full max-w-[720px] shrink-0 flex-col gap-2 px-4 pt-5 sm:px-6 sm:pt-7">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-[#57554E] tabular-nums">
            Step {stepNum} of 4
          </span>

          <div ref={otherMenuRef} className="relative">
            <button
              type="button"
              disabled={controlsDisabled}
              aria-haspopup="menu"
              aria-expanded={otherMenuOpen}
              onClick={() => setOtherMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#57554E] transition-colors duration-150 hover:border-[#1D4ED8] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>Other incidents</span>
              <ChevronDown
                className={cn(
                  'h-3 w-3 transition-transform duration-150',
                  otherMenuOpen && 'rotate-180'
                )}
              />
            </button>

            {otherMenuOpen && (
              <div
                role="menu"
                aria-label="Other incidents"
                className="absolute right-0 z-20 mt-1.5 w-52 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] py-1 shadow-sm"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOtherMenuOpen(false);
                    onTryCheckout502();
                  }}
                  className="block w-full px-3 py-2 text-left font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
                >
                  Checkout 502 (PgBouncer)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOtherMenuOpen(false);
                    customFileRef.current?.click();
                  }}
                  className="block w-full px-3 py-2 text-left font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
                >
                  Upload custom log
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOtherMenuOpen(false);
                    onSkipStory();
                  }}
                  className="block w-full px-3 py-2 text-left font-sans text-xs text-[#57554E] transition-colors duration-150 hover:bg-[#F6F5F1] hover:text-[#171715] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
                >
                  Open full workspace
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={stepNum}
          aria-valuemin={1}
          aria-valuemax={4}
          aria-label="Investigation progress"
          className="h-1 w-full overflow-hidden rounded-full bg-[#E5E2DA]"
        >
          <div
            className="h-full bg-[#1D4ED8] transition-all duration-200"
            style={{ width: `${(stepNum / 4) * 100}%` }}
          />
        </div>
      </div>

      {/* Main centered linear stage */}
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-between px-4 py-8 sm:px-6 sm:py-10">
        <div className="space-y-6">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-[#B91C1C]/40 bg-[#FEF2F2] px-4 py-3 font-sans text-xs text-[#B91C1C]"
            >
              {errorMessage}
            </div>
          )}

          {/* STEP 1 OF 4: ALERT */}
          {currentStep === 'alert' && (
            <section
              key="step-alert"
              className="step-fade-in rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 sm:p-10 space-y-6"
            >
              <div>
                <span className="inline-flex items-center rounded-full bg-[#EFECE6] px-3 py-1 font-sans text-xs font-medium text-[#57554E]">
                  Simulated incident
                </span>
              </div>

              <div className="space-y-3">
                <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] leading-snug text-[#171715]">
                  auth-edge-prod: 19.2% of login requests are returning HTTP 504
                </h1>
                <p className="font-sans text-base leading-relaxed text-[#57554E]">
                  You&apos;re the only engineer on call. Restarting the database is tempting. See
                  what the evidence supports first.
                </p>
              </div>

              <div className="space-y-4 pt-2">
                <div>
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => void onStartIncident()}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-6 py-3 font-sans text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Checking telemetry...</span>
                      </>
                    ) : (
                      <>
                        <span>Investigate</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => customFileRef.current?.click()}
                    className="font-sans font-medium text-[#57554E] underline decoration-[#D6D3CB] underline-offset-4 transition-colors duration-150 hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Use your own log
                  </button>

                  <Link
                    href="/verify"
                    className="font-sans font-medium text-[#1D4ED8] underline decoration-[#1D4ED8]/40 underline-offset-4 transition-colors duration-150 hover:text-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                  >
                    Already asked an AI? Check its answer
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* STEP 2 OF 4: EVIDENCE */}
          {currentStep === 'evidence' && step2Result && (
            <section key="step-evidence" className="step-fade-in space-y-6">
              <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-[#171715]">
                    Here&apos;s what the logs say
                  </h1>
                  <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                    Key lines from the incident log alongside subsystems ruled out by the telemetry.
                  </p>
                </div>

                {/* Up to 3 highlighted "lines to check" */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                      Lines to check ({INITIAL_ALERT_DOC.fileName})
                    </h2>
                    <button
                      type="button"
                      disabled={controlsDisabled}
                      aria-expanded={showAllLines}
                      onClick={() => setShowAllLines((v) => !v)}
                      className="font-sans text-xs font-medium text-[#1D4ED8] underline underline-offset-4 hover:text-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                    >
                      {showAllLines ? 'Hide all lines' : 'Show all lines'}
                    </button>
                  </div>

                  <div className="divide-y divide-[#D6D3CB] rounded-md border border-[#D6D3CB] bg-[#F6F5F1]">
                    {(showAllLines
                      ? INITIAL_ALERT_LINES.map((text, idx) => ({
                          lineNum: idx + 1,
                          text,
                          isSymptom: /\b(CRITICAL|ERROR|status=504)\b/.test(text),
                        }))
                      : highlightedLines
                    ).map((row) => (
                      <div
                        key={`ev-line-${row.lineNum}`}
                        className={cn(
                          'flex items-baseline gap-3 px-3.5 py-2.5 font-mono text-xs leading-relaxed',
                          row.isSymptom ? 'bg-[#FFFFFF] text-[#171715]' : 'text-[#57554E]'
                        )}
                      >
                        <span className="w-7 shrink-0 select-none font-semibold text-[#625F58] tabular-nums">
                          L{row.lineNum}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {row.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Friendly ruled-out checks derived strictly from real engine refutedHypotheses */}
                {step2Result.refutedHypotheses.length > 0 && (
                  <div className="space-y-2.5">
                    <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                      Already ruled out
                    </h2>
                    <ul className="space-y-2">
                      {step2Result.refutedHypotheses.map((item, idx) => (
                        <li
                          key={`${item.hypothesis}-${idx}`}
                          className="flex items-start gap-2.5 rounded-md border border-[#166534]/30 bg-[#F0FDF4]/60 px-3.5 py-3"
                        >
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-sans text-sm font-medium text-[#171715]">
                              {toFriendlyCheckTitle(item.hypothesis)}
                            </div>
                            <p className="font-sans text-xs leading-relaxed text-[#57554E] [overflow-wrap:anywhere]">
                              {sanitizePlainWords(item.counterEvidence)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => onSelectStep('alert')}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-sans text-xs font-medium text-[#57554E] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => onSelectStep('answer')}
                    className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-5 py-2.5 font-sans text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>See the answer</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 3 OF 4: ANSWER */}
          {currentStep === 'answer' && activeResult && (
            <section key="step-answer" className="step-fade-in space-y-5">
              <div
                aria-live="polite"
                className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-6 sm:p-8 space-y-6"
              >
                {/* Plain verdict & qualitative certainty */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-3 py-1 font-sans text-xs font-medium',
                        activeResult.verdict === 'grounded'
                          ? 'bg-[#F0FDF4] text-[#166534] border border-[#166534]/35'
                          : 'bg-[#EFECE6] text-[#57554E] border border-[#D6D3CB]'
                      )}
                    >
                      {activeResult.verdict === 'grounded'
                        ? 'Likely cause found'
                        : activeResult.verdict === 'no_failure_signature_found'
                          ? 'No known signature matched'
                          : 'Not enough evidence yet'}
                    </span>
                    {(evidenceSourceKind === 'simulated-dns' ||
                      evidenceSourceKind === 'simulated-noisy') && (
                      <span className="inline-flex items-center rounded-full bg-[#EFECE6] px-2.5 py-0.5 font-sans text-xs text-[#57554E]">
                        Simulated sample
                      </span>
                    )}
                  </div>

                  <h1 className="font-sans text-xl sm:text-2xl font-semibold tracking-[-0.02em] leading-snug text-[#171715]">
                    {activeResult.verdict === 'grounded'
                      ? 'Likely cause found — verify before acting'
                      : activeResult.verdict === 'no_failure_signature_found'
                        ? NO_FAILURE_SIGNATURE_MESSAGE
                        : 'Not enough evidence yet to name a cause'}
                  </h1>

                  <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                    {sanitizePlainWords(activeResult.summary)}
                  </p>

                  {toPlainConfidenceWords(activeResult) && (
                    <p className="font-sans text-xs font-medium text-[#625F58]">
                      {toPlainConfidenceWords(activeResult)}
                    </p>
                  )}
                </div>

                {/* Clickable citation chips + highlighted line viewer */}
                {activeResult.citations.length > 0 && (
                  <div className="space-y-2.5">
                    <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                      Cited log lines
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      {activeResult.citations.map((cit) => {
                        const isSelected = inspectedCitation?.id === cit.id;
                        return (
                          <button
                            key={cit.id}
                            type="button"
                            disabled={controlsDisabled}
                            onClick={() => handleSelectCitationChip(cit)}
                            className={cn(
                              'inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60',
                              isSelected
                                ? 'border-[#1D4ED8] bg-[#EFF6FF] font-medium text-[#1E40AF]'
                                : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#1D4ED8]'
                            )}
                          >
                            {formatLineLabel(cit)}
                          </button>
                        );
                      })}
                    </div>

                    {inspectedCitation && (
                      <div
                        ref={citationBoxRef}
                        tabIndex={0}
                        aria-label={`Highlighted citation ${formatLineLabel(inspectedCitation)}`}
                        className="rounded-md border border-[#1D4ED8]/40 bg-[#EFF6FF]/40 p-3.5 space-y-1.5 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#1E40AF]">
                          <span className="font-medium">{formatLineLabel(inspectedCitation)}</span>
                          <span className="font-sans text-[#57554E]">
                            {sanitizePlainWords(inspectedCitation.reason)}
                          </span>
                        </div>
                        <pre className="overflow-x-auto rounded bg-[#FFFFFF] p-2.5 font-mono text-xs leading-relaxed text-[#171715] border border-[#D6D3CB] whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {inspectedCitation.excerpt}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                {/* One safe read-only next step */}
                {primaryCommand && (
                  <div className="space-y-2 rounded-md border border-[#D6D3CB] bg-[#F6F5F1] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-[#171715]">
                        <Terminal className="h-3.5 w-3.5 text-[#1D4ED8]" />
                        <span>Safe next step: {primaryCommand.label}</span>
                      </span>
                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() =>
                          void handleCopyText(primaryCommand.command, () => {
                            setCopiedCmdId(primaryCommand.id);
                            window.setTimeout(() => setCopiedCmdId(null), 1600);
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                      >
                        {copiedCmdId === primaryCommand.id ? (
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
                    <pre className="overflow-x-auto rounded border border-[#D6D3CB] bg-[#FFFFFF] p-2.5 font-mono text-xs leading-relaxed text-[#171715] whitespace-pre-wrap break-all">
                      <code>{primaryCommand.command}</code>
                    </pre>
                  </div>
                )}

                {/* If not grounded, what evidence to add + live follow-up check */}
                {activeResult.verdict !== 'grounded' && (
                  <div className="space-y-3 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-4">
                    <div className="space-y-1">
                      <h2 className="font-sans text-sm font-semibold text-[#171715]">
                        What evidence to add
                      </h2>
                      {activeResult.missingEvidence.length > 0 && (
                        <p className="font-sans text-xs text-[#57554E]">
                          Missing telemetry:{' '}
                          <span className="font-mono text-[#171715]">
                            {activeResult.missingEvidence.join(', ')}
                          </span>
                        </p>
                      )}
                    </div>

                    <textarea
                      aria-label="Follow-up diagnostic log output"
                      rows={3}
                      disabled={controlsDisabled}
                      value={evidenceText}
                      onChange={(e) => {
                        setEvidenceText(e.target.value);
                        setDraftSourceKind('custom-paste');
                      }}
                      placeholder="Paste diagnostic output here, or try a simulated sample below..."
                      className="w-full min-w-0 resize-y rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs text-[#171715] placeholder:text-[#625F58] focus:border-[#1D4ED8] focus:outline-none disabled:opacity-60"
                    />
                    {evidenceTooLarge && (
                      <p className="font-sans text-xs text-[#B91C1C]">
                        Diagnostic output exceeds the {Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB
                        limit.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => {
                          setEvidenceText(SAMPLE_EVIDENCE_FOLLOWUPS.dnsTimeoutOutput);
                          setDraftSourceKind('simulated-dns');
                        }}
                        className="rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                      >
                        Try DNS timeout sample (simulated)
                      </button>
                      <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => {
                          setEvidenceText(SAMPLE_EVIDENCE_FOLLOWUPS.noisyUnrelatedOutput);
                          setDraftSourceKind('simulated-noisy');
                        }}
                        className="rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs font-medium text-[#57554E] transition-colors duration-150 hover:border-[#1D4ED8] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                      >
                        Try healthy noisy sample (simulated)
                      </button>
                      <button
                        type="button"
                        disabled={controlsDisabled || !evidenceText.trim() || evidenceTooLarge}
                        onClick={() =>
                          void onRunCombinedEvidence(evidenceText.trim(), draftSourceKind)
                        }
                        className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8] bg-[#EFF6FF] px-3.5 py-1.5 font-sans text-xs font-medium text-[#1E40AF] transition-colors duration-150 hover:bg-[#DBEAFE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isRunning ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Re-checking...</span>
                          </>
                        ) : (
                          <span>Re-check with new logs</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => onSelectStep('evidence')}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-sans text-xs font-medium text-[#57554E] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => onSelectStep('report')}
                    className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-5 py-2.5 font-sans text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>Prepare report</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Collapsed "How did it decide?" depth drawer */}
              <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF]">
                <button
                  type="button"
                  disabled={controlsDisabled}
                  aria-expanded={decisionOpen}
                  onClick={() => setDecisionOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left font-sans text-sm font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                >
                  <span>How did it decide?</span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 text-[#57554E] transition-transform duration-150',
                      decisionOpen && 'rotate-180'
                    )}
                  />
                </button>

                {decisionOpen && (
                  <div className="space-y-5 border-t border-[#D6D3CB] p-5 sm:p-6">
                    <AnswerTrail
                      combinedDocs={activeDocs}
                      step2Result={step2Result}
                      step4Result={activeResult}
                      newlyAddedCitations={newlyAddedCitations}
                    />

                    {/* 5-stage reasoning trace */}
                    <div className="space-y-2">
                      <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                        5-stage check trace ({activeResult.traceSteps.length} stages)
                      </h2>
                      <ol className="space-y-1.5">
                        {activeResult.traceSteps.map((step, idx) => (
                          <li
                            key={`${step.stage}-${idx}`}
                            className="rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-[#171715]">
                              <span>
                                {idx + 1}. {step.title}
                              </span>
                              <span className="font-mono text-[11px] text-[#625F58]">
                                {step.latencyMs}ms
                              </span>
                            </div>
                            <p className="mt-1 text-[#57554E] [overflow-wrap:anywhere]">
                              {step.summary}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Rejected citations & refuted hypotheses */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-md border border-[#D6D3CB] bg-[#F6F5F1] p-3.5 space-y-1">
                        <div className="font-semibold text-[#171715]">
                          Rejected citations ({activeResult.rejectedCitations.length})
                        </div>
                        <p className="text-[#57554E]">
                          {activeResult.rejectedCitations.length === 0
                            ? '0 unverified or mismatched citations removed.'
                            : activeResult.rejectedCitations
                                .map((r) => `${r.fileName} L${r.startLine}: ${r.reason}`)
                                .join('; ')}
                        </p>
                      </div>
                      <div className="rounded-md border border-[#D6D3CB] bg-[#F6F5F1] p-3.5 space-y-1">
                        <div className="font-semibold text-[#171715]">
                          Refuted hypotheses ({activeResult.refutedHypotheses.length})
                        </div>
                        <p className="text-[#57554E]">
                          {activeResult.refutedHypotheses.length === 0
                            ? 'None recorded for this input.'
                            : activeResult.refutedHypotheses
                                .map((h) => h.hypothesis)
                                .join(', ')}
                        </p>
                      </div>
                    </div>

                    {/* Links to benchmark and limits */}
                    <div className="flex flex-wrap items-center gap-4 border-t border-[#D6D3CB] pt-3 text-xs">
                      <Link
                        href="/benchmark"
                        className="font-medium text-[#1D4ED8] underline underline-offset-4 hover:text-[#1E40AF]"
                      >
                        {BENCHMARK_SCORECARD_LINK_LABEL}
                      </Link>
                      <Link
                        href="/about#limits"
                        className="font-medium text-[#57554E] underline underline-offset-4 hover:text-[#171715]"
                      >
                        Architecture &amp; limits
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* STEP 4 OF 4: REPORT */}
          {currentStep === 'report' && activeSession && activeResult && (
            <section
              key="step-report"
              className="step-fade-in rounded-md border border-[#166534]/35 bg-[#FFFFFF] p-6 sm:p-8 space-y-6"
            >
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#166534]/35 bg-[#F0FDF4] px-3 py-1 font-sans text-xs font-medium text-[#166534]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Report ready</span>
                </span>
                <h1 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-[#171715]">
                  Incident report
                </h1>
                <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                  {activeDocs.length} artifacts checked, {activeResult.citations.length} verified
                  line citations included, and ruled-out checks documented for handoff.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() =>
                    void handleCopyText(sanitizePlainWords(coeMarkdown), () => {
                      setCoeCopied(true);
                      window.setTimeout(() => setCoeCopied(false), 1800);
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3.5 py-2 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                >
                  {coeCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#166534]" />
                      <span className="text-[#166534]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#57554E]" />
                      <span>Copy report</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() =>
                    downloadPostMortemMarkdown(
                      activeSession,
                      AUTH_TIMEOUT_WORKSPACE,
                      activeResult.citations,
                      {
                        dependencyChain,
                        controlVerification,
                      }
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#F6F5F1] px-3.5 py-2 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5 text-[#57554E]" />
                  <span>Download report (.md)</span>
                </button>

                <button
                  type="button"
                  disabled={controlsDisabled}
                  aria-expanded={reportPreviewOpen}
                  onClick={() => setReportPreviewOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 font-sans text-xs font-medium text-[#57554E] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{reportPreviewOpen ? 'Hide report text' : 'Show report text'}</span>
                </button>
              </div>

              {reportPreviewOpen && (
                <pre
                  tabIndex={0}
                  aria-label="Incident report markdown preview"
                  className="max-h-96 overflow-y-auto rounded-md border border-[#D6D3CB] bg-[#F6F5F1] p-4 font-mono text-xs leading-relaxed text-[#171715] whitespace-pre-wrap break-words focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {sanitizePlainWords(coeMarkdown)}
                </pre>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6D3CB] pt-4">
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={onOpenWorkspaceFromReport}
                  className="font-sans text-xs font-medium text-[#57554E] underline decoration-[#D6D3CB] underline-offset-4 hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60"
                >
                  Open full workspace
                </button>

                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() => {
                    setShowAllLines(false);
                    setDecisionOpen(false);
                    setReportPreviewOpen(false);
                    setEvidenceText('');
                    setSelectedCitationId(null);
                    onResetStory();
                  }}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-5 py-2.5 font-sans text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>Try another incident</span>
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Quiet one-line footer with accurate privacy note */}
        <footer className="pt-8 text-center">
          <p className="font-sans text-xs text-[#625F58]">
            Logs are analysed on our server over HTTPS; guest logs are stored only in this browser.
          </p>
        </footer>
      </div>
    </div>
  );
}
