'use client';

import { DataSafetyNotice } from './DataSafetyNotice';

import Link from 'next/link';
import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Loader2,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { AnswerTrail } from '@/components/incident/AnswerTrail';
import { CitationDrawer } from '@/components/incident/CitationDrawer';
import { CopyableCodeBlock, IncidentMarkdown } from '@/components/incident/IncidentMarkdown';
import { TelemetrySparkline } from '@/components/incident/TelemetrySparkline';
import { TOTAL_VITEST_SUITES, TOTAL_VITEST_TESTS } from '@/lib/verify/testCounts';
import { DemoScenarioId } from '@/data/demoIncident';
import { CustomLogSample } from '@/data/sampleLogs';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import {
  buildReadOnlyDiagnosticCommands,
  SAMPLE_EVIDENCE_FOLLOWUPS,
} from '@/lib/engine/evidenceLoop';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import { MAX_PASTED_LOG_BYTES } from '@/lib/security/limits';
import {
  ControlVerificationResult,
  DependencyNode,
  DependencyNodeStatus,
  EpisodicRecallItem,
} from '@/lib/incident/verification';
import { cn, formatTimeShort, NO_FAILURE_SIGNATURE_MESSAGE, resolveUiVerdictLabel } from '@/lib/utils';
import {
  AnalyzeIncidentResponse,
  AnalysisVerdict,
  CitationExcerpt,
  IncidentMessage,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  Workspace,
} from '@/types/opstrace';

export interface RecheckDeltaSummary {
  outcome: 'stayed_refused' | 'upgraded';
  previousVerdict: AnalysisVerdict;
  nextVerdict: AnalysisVerdict;
  previousConfidence: number;
  nextConfidence: number;
  addedArtifactName: string;
  newCitationsCount: number;
  newCitations: CitationExcerpt[];
  explanation: string;
}

interface IncidentChatProps {
  isSignedIn?: boolean;
  workspace: Workspace | null;
  session: IncidentSession | null;
  engineUsed?: string;
  fallbackReason?: string;
  messages: IncidentMessage[];
  allCitations: CitationExcerpt[];
  selectedCitationId: string | null;
  citationFocusSeq: number;
  isDrawerOpen: boolean;
  isTraceOpen: boolean;
  isAnalyzing: boolean;
  documentCount: number;
  documents?: KnowledgeDocument[];
  selectedDocumentId?: string | null;
  dependencyChain?: DependencyNode[];
  episodicRecall?: EpisodicRecallItem[];
  controlVerification?: ControlVerificationResult | null;
  recheckOutcome?: 'stayed_refused' | 'upgraded' | null;
  recheckDelta?: RecheckDeltaSummary | null;
  followupPrompts: string[];
  onSendQuery: (query: string, pastedLog?: string) => Promise<void>;
  onRecheckEvidence?: (pastedOutput: string) => Promise<void>;
  onUploadFiles?: (files: FileList) => Promise<void>;
  onUpdateStatus: (status: IncidentStatus) => Promise<void>;
  onOpenCitation: (citationId: string) => void;
  onReturnToLogs?: () => void;
  onToggleDrawer: () => void;
  onToggleTrace: () => void;
  onRunBaselineCheck?: () => void;
  onExportPostMortem: () => void;
  onLaunchScenario: (scenarioId: DemoScenarioId) => void;
  onRunSampleLog: (sample: CustomLogSample) => void;
}

const STATUS_LABELS: Record<IncidentStatus, string> = {
  investigating: 'Investigating',
  mitigated: 'Mitigated',
  resolved: 'Resolved',
};

const CHECKOUT_REMEDIATION_CODE = `# 1. Roll back checkout-api to last known good revision
kubectl argo rollouts undo checkout-api -n prod-checkout
kubectl argo rollouts status checkout-api -n prod-checkout --watch

# 2. Relieve PgBouncer pool & cap runaway sequential scans (SQL)
SET default_pool_size = 40;
RELOAD;
ALTER DATABASE checkout_primary SET statement_timeout = '1500ms';`;

function isInitialCheckoutBrief(content: string): boolean {
  return content.includes('### Incident Assessment: SEV-1 — Checkout API 502');
}

function dependencyDotClass(status: DependencyNodeStatus): string {
  if (status === 'healthy') return 'bg-emerald-400';
  if (status === 'saturated') return 'bg-rose-400';
  if (status === 'unknown') return 'bg-zinc-500';
  return 'bg-amber-400';
}

function dependencyNodeBadgeClass(status: DependencyNodeStatus): string {
  if (status === 'healthy') {
    return 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-200';
  }
  if (status === 'saturated') {
    return 'border-rose-500/35 bg-rose-500/[0.10] text-rose-200';
  }
  if (status === 'unknown') {
    return 'border-zinc-700/80 bg-zinc-900/90 text-zinc-300';
  }
  return 'border-amber-500/30 bg-amber-500/[0.08] text-amber-200';
}

function dependencyStatusTextClass(status: DependencyNodeStatus): string {
  if (status === 'healthy') return 'text-emerald-300/90';
  if (status === 'saturated') return 'text-rose-300/90';
  if (status === 'unknown') return 'text-zinc-400';
  return 'text-amber-300/90';
}

function DependencyChainStrip({ nodes }: { nodes: DependencyNode[] }) {
  if (nodes.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-sans text-xs font-medium uppercase tracking-[0.05em] text-[#a1a1aa]">
          Dependency Path
        </span>
        <div className="flex flex-wrap items-center gap-3 font-sans text-[10px] text-[#a1a1aa]">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
            saturated
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            degraded
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            healthy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
            missing logs
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-black/75 p-3">
        {nodes.map((node, idx) => (
          <div key={`${node.name}-${idx}`} className="inline-flex items-center gap-2">
            <div
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors',
                dependencyNodeBadgeClass(node.status)
              )}
            >
              <span
                className={cn('h-2 w-2 shrink-0 rounded-full', dependencyDotClass(node.status))}
                title={node.status}
              />
              <code className="font-mono text-[11.5px] font-medium">{node.name}</code>
              <span
                className={cn(
                  'font-sans text-[10.5px] font-medium',
                  dependencyStatusTextClass(node.status)
                )}
              >
                {node.status === 'unknown' ? 'missing logs' : node.status}
              </span>
            </div>
            {idx < nodes.length - 1 && (
              <span aria-hidden="true" className="font-mono text-xs text-[#a1a1aa]">
                →
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function EpisodicRecallStrip({ items }: { items: EpisodicRecallItem[] }) {
  if (items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <span className="block font-sans text-xs font-medium text-[#a1a1aa]">
        Matched Runbook &amp; Change Context
      </span>
      <ul className="space-y-1.5 font-sans text-xs text-[#a1a1aa]">
        {items.map((item) => (
          <li key={item.fileName} className="leading-relaxed">
            <code className="font-mono text-[11.5px] text-[#e4e4e7]">{item.fileName}</code>
            <span className="text-[#a1a1aa]"> — {item.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function looksLikeRawLogPaste(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return false;
  const logPattern =
    /(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}|ERROR|WARN|CRITICAL|FATAL|INFO|OOMKilled|Task timed out|REPORT RequestId|Exception|deadlock|502|504|^\s*\{".*"\}\s*$)/i;
  return lines.some((l) => logPattern.test(l)) || lines.length >= 4;
}

function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}–${endLine}`;
}

function getTakeawayHeadline(session: IncidentSession | null, content: string): string {
  if (isInitialCheckoutBrief(content)) {
    return 'Unindexed query in checkout-api v2.18.4 saturated PgBouncer and triggered Envoy 502s.';
  }
  if (session?.summary && session.summary.trim().length > 0) {
    return session.summary;
  }
  const firstPlainLine = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('- ') && !/^\d+\./.test(l));
  return firstPlainLine
    ? firstPlainLine.replace(/\*\*/g, '').replace(/`/g, '')
    : 'Incident analysis completed against indexed workspace artifacts.';
}

function stripDuplicateSummaryHeading(content: string): string {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim().startsWith('###')) {
    return lines.slice(1).join('\n').trim();
  }
  return content;
}

function ControlVerificationPanel({ result }: { result: ControlVerificationResult }) {
  const isPass = result.verdict.startsWith('PASS');
  const isBlocked = result.verdict.startsWith('BLOCKED');
  const verdictDot = isPass ? 'bg-emerald-400' : isBlocked ? 'bg-amber-400' : 'bg-[#a1a1aa]';
  const verdictLabel = isPass
    ? 'Baseline Thresholds Met (Simulated demo data — verify manually)'
    : isBlocked
      ? 'Blocked — Missing Evidence'
      : 'Hold — Verify Manually';

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.06] bg-black/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2 rounded-full', verdictDot)} />
          <span className="font-sans text-xs font-medium text-[#f4f4f5]">{verdictLabel}</span>
          {result.isSimulatedBaseline && (
            <span className="rounded border border-white/[0.06] bg-[#111113] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#a1a1aa]">
              Simulated demo data
            </span>
          )}
        </div>
        <span className="font-sans text-xs text-[#a1a1aa]">{result.verdict}</span>
      </div>

      <div className="overflow-x-auto px-1">
        <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
          <thead>
            <tr className="border-b border-white/[0.06] text-[#a1a1aa]">
              <th className="px-3 py-2 font-medium">Metric</th>
              <th className="px-3 py-2 font-medium">Current</th>
              <th className="px-3 py-2 font-medium">Post-Fix Control</th>
              <th className="px-3 py-2 font-medium">Target</th>
              <th className="px-3 py-2 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] text-[#d4d4d8]">
            {result.checks.map((item) => (
              <tr key={item.metric}>
                <td className="px-3 py-2.5 font-mono text-[11.5px] font-medium text-[#f4f4f5]">
                  {item.metric}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#a1a1aa]">
                  {item.current}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#f4f4f5]">
                  {item.postFixControl}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#a1a1aa]">
                  {item.target}
                </td>
                <td className="px-3 py-2.5 text-right font-sans text-[11px] font-medium">
                  <span
                    className={cn(
                      'uppercase tracking-[0.04em]',
                      item.status === 'pass'
                        ? 'text-emerald-400'
                        : item.status === 'blocked'
                          ? 'text-amber-400'
                          : 'text-[#a1a1aa]'
                    )}
                  >
                    {item.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CheckoutNextStepsBody() {
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-2 pl-5 font-sans text-sm leading-relaxed text-[#d4d4d8] marker:text-[#a1a1aa]">
        <li>
          Roll back{' '}
          <code className="rounded border border-white/[0.06] bg-black px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
            checkout-api
          </code>{' '}
          to <span className="font-medium text-[#f4f4f5]">v2.18.3</span> immediately.
        </li>
        <li>
          Raise PgBouncer pool ceiling temporarily (20 → 40) and enforce a 1500ms statement
          timeout.
        </li>
        <li>
          Add the composite index{' '}
          <code className="rounded border border-white/[0.06] bg-black px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
            CONCURRENTLY
          </code>{' '}
          on{' '}
          <code className="rounded border border-white/[0.06] bg-black px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
            (merchant_id, created_at DESC)
          </code>{' '}
          before re-deploying.
        </li>
      </ol>

      <CopyableCodeBlock language="bash / sql" code={CHECKOUT_REMEDIATION_CODE} />
    </div>
  );
}

export function IncidentChat({
  isSignedIn = false,
  workspace,
  session,
  engineUsed = 'local-engine',
  fallbackReason,
  messages,
  allCitations,
  selectedCitationId,
  citationFocusSeq,
  isDrawerOpen,
  isTraceOpen,
  isAnalyzing,
  documentCount,
  documents,
  selectedDocumentId,
  dependencyChain,
  episodicRecall,
  controlVerification,
  recheckOutcome,
  recheckDelta,
  followupPrompts,
  onSendQuery,
  onRecheckEvidence,
  onUploadFiles,
  onUpdateStatus,
  onOpenCitation,
  onReturnToLogs,
  onToggleDrawer,
  onToggleTrace,
  onRunBaselineCheck,
  onExportPostMortem,
  onLaunchScenario,
  onRunSampleLog,
}: IncidentChatProps) {
  const [input, setInput] = useState('');
  const [recheckInput, setRecheckInput] = useState('');
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);
  const [fullFileTarget, setFullFileTarget] = useState<{
    documentId: string;
    startLine: number;
    endLine: number;
  } | null>(null);
  const [pastedLogBuffer, setPastedLogBuffer] = useState<string | null>(null);
  const [isDraggingOverComposer, setIsDraggingOverComposer] = useState(false);
  const [attachFeedback, setAttachFeedback] = useState<string | null>(null);
  const [expandedCitationsMsgId, setExpandedCitationsMsgId] = useState<string | null>(null);
  const [expandedReasoningMsgId, setExpandedReasoningMsgId] = useState<string | null>(null);
  const [inlinePreviewCitationId, setInlinePreviewCitationId] = useState<string | null>(null);
  void onRunSampleLog;
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [coePreviewOpen, setCoePreviewOpen] = useState(false);
  const [coeCopied, setCoeCopied] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookFormat, setWebhookFormat] = useState<
    'auto' | 'slack' | 'discord' | 'telegram' | 'generic'
  >('auto');
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastAssistantCardRef = useRef<HTMLElement | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const prevSessionIdRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef<number>(0);
  const attachFileInputRef = useRef<HTMLInputElement | null>(null);
  const welcomeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const diagnosticCommands = useMemo(() => {
    if (session?.verdict !== 'insufficient_evidence') return [];
    return buildReadOnlyDiagnosticCommands(session.missingEvidence ?? [], documents ?? []);
  }, [session, documents]);

  const inspectedDoc = useMemo(() => {
    if (!selectedDocumentId) return null;
    return (documents ?? []).find((d) => d.id === selectedDocumentId) ?? null;
  }, [documents, selectedDocumentId]);

  const inspectedDocLines = useMemo(() => {
    if (!inspectedDoc) return [];
    return inspectedDoc.content.split(/\r?\n/);
  }, [inspectedDoc]);

  const fullFileModalDoc = useMemo(() => {
    if (!fullFileTarget) return null;
    return (documents ?? []).find((d) => d.id === fullFileTarget.documentId) ?? null;
  }, [documents, fullFileTarget]);

  const fullFileLineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!fullFileTarget || !fullFileModalDoc) return;
    const timer = window.setTimeout(() => {
      fullFileLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [fullFileTarget, fullFileModalDoc]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    const currentSessionId = session?.id ?? null;
    const sessionChanged = prevSessionIdRef.current !== currentSessionId;
    const isInitialTurn = messages.length <= 2;
    const prevCount = prevMessageCountRef.current;

    prevSessionIdRef.current = currentSessionId;
    prevMessageCountRef.current = messages.length;

    if (!container) return;

    if (sessionChanged || isInitialTurn || prevCount === 0) {
      container.scrollTop = 0;
      return;
    }

    if (messages.length > prevCount) {
      if (lastAssistantCardRef.current) {
        lastAssistantCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [session?.id, messages.length, isAnalyzing, recheckOutcome]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!coePreviewOpen && !webhookModalOpen && !exportMenuOpen) return;
    function handleEsc(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setCoePreviewOpen(false);
        setWebhookModalOpen(false);
      }
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [coePreviewOpen, webhookModalOpen, exportMenuOpen]);

  async function handleCopyCoe(markdown: string) {
    try {
      await navigator.clipboard.writeText(markdown);
      setCoeCopied(true);
      window.setTimeout(() => setCoeCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  async function handleSubmit(e?: FormEvent) {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    const rawPaste = pastedLogBuffer?.trim() || null;
    if ((!trimmed && !rawPaste) || isAnalyzing) return;

    let finalQuery = trimmed;
    let finalPastedLog = rawPaste ?? undefined;

    if (!finalPastedLog && trimmed && looksLikeRawLogPaste(trimmed)) {
      finalPastedLog = trimmed;
      finalQuery = 'Analyze these pasted log lines and identify any supported root cause or missing evidence.';
    } else if (finalPastedLog && !finalQuery) {
      finalQuery = 'Analyze these attached log lines and identify any supported root cause or missing evidence.';
    }

    if (finalPastedLog && new Blob([finalPastedLog]).size > MAX_PASTED_LOG_BYTES) {
      setAttachFeedback(
        `Error: Pasted log exceeds the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
      );
      window.setTimeout(() => setAttachFeedback(null), 3600);
      return;
    }

    setInput('');
    setPastedLogBuffer(null);
    await onSendQuery(finalQuery, finalPastedLog);
  }

  function handleComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = e.clipboardData.getData('text');
    if (pasted && new Blob([pasted]).size > MAX_PASTED_LOG_BYTES) {
      e.preventDefault();
      setAttachFeedback(
        `Error: Pasted log exceeds the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
      );
      window.setTimeout(() => setAttachFeedback(null), 3600);
      return;
    }
    if (pasted && looksLikeRawLogPaste(pasted) && !input.trim()) {
      e.preventDefault();
      setPastedLogBuffer(pasted.trim());
    }
  }

  async function handleComposerFileUpload(files: FileList | null) {
    if (isAnalyzing || !files || files.length === 0 || !onUploadFiles) return;
    setAttachFeedback(null);
    try {
      await onUploadFiles(files);
      setAttachFeedback(`Attached ${files.length} file${files.length > 1 ? 's' : ''}`);
      window.setTimeout(() => setAttachFeedback(null), 2400);
    } catch (err) {
      setAttachFeedback(err instanceof Error ? `Error: ${err.message}` : 'Error: Unsupported file type');
      window.setTimeout(() => setAttachFeedback(null), 3600);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }

  useEffect(() => {
    for (const ref of [welcomeTextareaRef.current, bottomTextareaRef.current]) {
      if (!ref) continue;
      ref.style.height = 'auto';
      ref.style.height = `${Math.min(160, Math.max(24, ref.scrollHeight))}px`;
    }
  }, [input]);

  async function handleDispatchWebhook(e: FormEvent) {
    e.preventDefault();
    if (!session || !webhookUrl.trim() || isDispatching) return;

    setIsDispatching(true);
    setDispatchResult(null);
    try {
      const markdown = buildPostMortemMarkdown(session, workspace, allCitations, {
        dependencyChain,
        controlVerification,
      });
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim(),
          title: session.title,
          markdown,
          format: webhookFormat,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        format?: string;
        status?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setDispatchResult({
          ok: false,
          message: data.error || `Dispatch failed (HTTP ${res.status})`,
        });
      } else {
        setDispatchResult({
          ok: true,
          message: `Dispatched to ${data.format ?? webhookFormat} (HTTP ${data.status ?? 200})`,
        });
      }
    } catch (err) {
      setDispatchResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error dispatching webhook',
      });
    } finally {
      setIsDispatching(false);
    }
  }

  const lastAssistantId = [...messages]
    .reverse()
    .find((msg) => msg.role === 'assistant')?.id;

  const isWelcomeIdle = messages.length === 0 && !inspectedDoc;
  const isDocInspectIdle = messages.length === 0 && Boolean(inspectedDoc);
  const currentStatus: IncidentStatus = session?.status ?? 'investigating';
  const statusDotClass =
    currentStatus === 'resolved'
      ? 'bg-emerald-400'
      : currentStatus === 'mitigated'
        ? 'bg-amber-400'
        : 'bg-rose-400';

  return (
    <div className="flex h-full w-full max-w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
      <input
        ref={attachFileInputRef}
        type="file"
        multiple
        accept=".md,.txt,.json,.log"
        onChange={(e) => {
          void handleComposerFileUpload(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Sub-header for Artifact Inspector or Active Trace */}
      {isDocInspectIdle && inspectedDoc ? (
        <div className="flex min-h-11 min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-white/[0.06] bg-black px-3 py-1.5 lg:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {onReturnToLogs && (
              <button
                type="button"
                onClick={onReturnToLogs}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-sans text-xs font-medium text-[#a1a1aa] transition-colors hover:text-[#f4f4f5]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}
            <span className="text-[#3f3f46]">·</span>
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#a1a1aa]" />
            <code className="truncate font-mono text-xs text-[#f4f4f5]">
              {inspectedDoc.fileName}
            </code>
            <span className="shrink-0 font-sans text-xs text-[#a1a1aa] tabular-nums">
              {inspectedDocLines.length} lines
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
              className="inline-flex items-center whitespace-nowrap rounded-md bg-white/[0.05] px-2.5 py-1 font-sans text-xs font-medium text-[#e4e4e7] transition-colors hover:bg-white/[0.09] disabled:opacity-50"
            >
              Auth 504 Refusal
            </button>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('checkout-502')}
              className="inline-flex items-center whitespace-nowrap rounded-md bg-[#f4f4f5] px-3 py-1 font-sans text-xs font-medium text-[#0c0c0d] transition-colors hover:bg-white disabled:opacity-50"
            >
              Checkout 502
            </button>
          </div>
        </div>
      ) : (
        messages.length > 0 && (
          <div className="relative flex min-h-11 w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-black px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              {onReturnToLogs && (
                <button
                  type="button"
                  onClick={onReturnToLogs}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-sans text-xs font-medium text-[#a1a1aa] transition-colors hover:text-[#f4f4f5]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>
                    <span className="hidden xl:inline">New </span>Session
                  </span>
                </button>
              )}

              <span className="text-[#3f3f46]">·</span>

              {session && (
                <div className="relative inline-flex shrink-0 items-center">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute left-2.5 h-1.5 w-1.5 rounded-full',
                      statusDotClass
                    )}
                  />
                  <select
                    value={currentStatus}
                    onChange={(e) => void onUpdateStatus(e.target.value as IncidentStatus)}
                    aria-label="Incident status"
                    className="appearance-none rounded-md bg-white/[0.04] py-1 pl-5 pr-6 font-sans text-xs font-medium text-[#f4f4f5] transition-colors hover:bg-white/[0.08] focus:outline-none"
                  >
                    {(Object.keys(STATUS_LABELS) as IncidentStatus[]).map((status) => (
                      <option key={status} value={status} className="bg-[#141416] text-[#f4f4f5]">
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-[#a1a1aa]" />
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              {session && (
                <div ref={exportMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    aria-label="More actions"
                    title="Export report & webhooks"
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 font-sans text-xs font-medium transition-colors duration-150',
                      exportMenuOpen
                        ? 'bg-white/[0.1] text-[#f4f4f5]'
                        : 'bg-white/[0.04] text-[#d4d4d8] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                    )}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5 text-[#a1a1aa]" />
                  </button>

                  {exportMenuOpen && (
                    <div className="absolute right-0 top-9 z-30 w-52 overflow-hidden rounded-xl border border-white/[0.08] bg-[#111113] py-1 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setCoePreviewOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#d4d4d8] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#a1a1aa]" />
                        <span>Preview COE Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          onExportPostMortem();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#d4d4d8] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#a1a1aa]" />
                        <span>Download Markdown (.md)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setDispatchResult(null);
                          setWebhookModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#d4d4d8] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                      >
                        <Send className="h-3.5 w-3.5 text-[#a1a1aa]" />
                        <span>Send to Webhook...</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={onToggleTrace}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 font-sans text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-40',
                  isTraceOpen
                    ? 'bg-white/[0.12] text-[#f4f4f5]'
                    : 'bg-white/[0.04] text-[#d4d4d8] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                )}
              >
                <PanelRight className="h-3.5 w-3.5 text-[#a1a1aa]" />
                <span>
                  <span className="hidden xl:inline">{isTraceOpen ? 'Hide ' : 'Show '}</span>Trace
                </span>
              </button>
            </div>
          </div>
        )
      )}

      {/* Main Content Area: Clean Centered Workspace */}
      <div
        ref={scrollContainerRef}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-black"
      >
        {isWelcomeIdle ? (
          <div className="mx-auto flex min-h-full w-full min-w-0 max-w-2xl flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
            <h1 className="text-center font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#f4f4f5]">
              What incident are we investigating?
            </h1>
            <p className="mt-2.5 max-w-lg text-center font-sans text-sm leading-relaxed text-[#a1a1aa]">
              Paste raw logs or drop a file to verify the root cause against cited lines.
            </p>

            {/* One Large Input Accepting Pasted Logs or a File */}
            <form
              onSubmit={handleSubmit}
              onDragOver={(e) => {
                e.preventDefault();
                if (isAnalyzing) return;
                setIsDraggingOverComposer(true);
              }}
              onDragLeave={() => setIsDraggingOverComposer(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOverComposer(false);
                if (isAnalyzing) return;
                void handleComposerFileUpload(e.dataTransfer.files);
              }}
              className={cn(
                'mt-6 flex w-full min-w-0 flex-col gap-3 rounded-2xl border bg-[#111113] p-4 transition-colors duration-150',
                isDraggingOverComposer
                  ? 'border-white/[0.35] bg-[#16161a]'
                  : 'border-white/[0.1] focus-within:border-white/[0.24]'
              )}
            >
              {attachFeedback && (
                <div
                  className={cn(
                    'rounded-lg border px-3 py-1.5 font-sans text-xs',
                    attachFeedback.startsWith('Error:')
                      ? 'border-rose-500/30 bg-rose-500/[0.08] text-rose-200'
                      : 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300'
                  )}
                >
                  {attachFeedback}
                </div>
              )}

              {pastedLogBuffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/80 px-3 py-1.5 font-sans text-xs">
                  <span className="text-[#d4d4d8]">
                    Pasted log detected (
                    <span className="font-mono text-[#f4f4f5] tabular-nums">
                      {pastedLogBuffer.split(/\r?\n/).length} lines
                    </span>
                    ) · Will analyze as a workspace file
                  </span>
                  <button
                    type="button"
                    onClick={() => setPastedLogBuffer(null)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <X className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              <DataSafetyNotice isSignedIn={isSignedIn} compact />

              <textarea
                ref={welcomeTextareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handleComposerPaste}
                onKeyDown={handleKeyDown}
                rows={4}
                disabled={isAnalyzing}
                aria-label="Paste logs or ask an incident question"
                placeholder="Paste raw error logs, ask a triage question, or drag and drop a .log / .json / .txt / .md file..."
                className="min-h-[112px] max-h-56 w-full min-w-0 resize-y rounded-xl border border-white/[0.06] bg-black/70 px-3.5 py-3 font-sans text-sm leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus-visible:border-white/[0.24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-60"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isAnalyzing || !onUploadFiles}
                    onClick={() => attachFileInputRef.current?.click()}
                    title="Attach .md, .txt, .json, or .log file"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-black px-3 py-1.5 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.22] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Attach file</span>
                  </button>
                  <span className="font-sans text-xs text-[#a1a1aa] tabular-nums">
                    {documentCount} {documentCount === 1 ? 'file' : 'files'} ready
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={(!input.trim() && !pastedLogBuffer) || isAnalyzing}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-1.5 font-sans text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40',
                    (input.trim() || pastedLogBuffer) && !isAnalyzing
                      ? 'bg-[#f4f4f5] text-black hover:bg-white'
                      : 'bg-white/[0.08] text-[#a1a1aa]'
                  )}
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5" />
                  )}
                  <span>Analyze logs</span>
                </button>
              </div>
            </form>

            {/* Two Example Chips Below */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#111113] px-3.5 py-1.5 font-sans text-xs font-medium text-[#e4e4e7] transition-colors hover:border-white/[0.24] hover:bg-[#16161a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                <span>Example: Auth 504 refusal</span>
              </button>

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('checkout-502')}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#111113] px-3.5 py-1.5 font-sans text-xs font-medium text-[#e4e4e7] transition-colors hover:border-white/[0.24] hover:bg-[#16161a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5 text-rose-400" />
                <span>Example: Checkout 502</span>
              </button>
            </div>

            <Link
              href="/benchmark"
              className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full px-3 py-1 font-sans text-xs text-[#a1a1aa] transition-colors hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                <BarChart3 className="h-3 w-3" />
                <span>Refuses to guess without evidence</span>
              </span>
              <span aria-hidden="true" className="text-[#a1a1aa]">·</span>
              <span className="font-mono text-[#d4d4d8] tabular-nums">
                {TOTAL_VITEST_TESTS}/{TOTAL_VITEST_TESTS} tests (
                {TOTAL_VITEST_SUITES} suites)
              </span>
              <span aria-hidden="true" className="text-[#a1a1aa]">·</span>
              <span className="underline decoration-white/20 underline-offset-2">
                Benchmark Scorecard
              </span>
            </Link>
          </div>
        ) : isDocInspectIdle && inspectedDoc ? (
          <div className="mx-auto w-full min-w-0 max-w-4xl py-3 font-mono text-[12px] leading-[1.65]">
            {inspectedDocLines.map((line, index) => {
              const lineNum = index + 1;
              const isErrorLine =
                /\b(ERROR|CRITICAL|OOMKilled|502|504|PGPoolExhaustedError|JWKSFetchTimeout)\b/i.test(
                  line
                );
              return (
                <div
                  key={`${inspectedDoc.id}-L${lineNum}`}
                  className={cn(
                    'flex min-w-0 items-baseline px-4 py-0.5 transition-colors hover:bg-white/[0.025]',
                    isErrorLine && 'bg-rose-500/[0.04]'
                  )}
                >
                  <span className="w-10 shrink-0 select-none pr-4 text-right text-[11px] text-[#a1a1aa] tabular-nums">
                    {lineNum}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]',
                      isErrorLine ? 'text-rose-200' : 'text-[#d4d4d8]'
                    )}
                  >
                    {line.length > 0 ? line : ' '}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5 px-4 py-6 sm:px-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && msg.id === lastAssistantId;
              const isInsufficient = session?.verdict === 'insufficient_evidence';
              const isNoSignature = session?.verdict === 'no_failure_signature_found';
              const isHoldSingleSource =
                !isInsufficient &&
                !isNoSignature &&
                session?.verdict === 'grounded' &&
                !isInitialCheckoutBrief(msg.content) &&
                (controlVerification?.verdict.startsWith('HOLD') ||
                  (session?.overallConfidence ?? 0) < 0.7);

              if (isUser) {
                return (
                  <div
                    key={msg.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111113] px-4 py-2.5"
                  >
                    <p className="min-w-0 flex-1 font-sans text-sm font-normal text-[#f4f4f5] [overflow-wrap:anywhere]">
                      {msg.content}
                    </p>
                    <span className="shrink-0 font-sans text-xs text-[#a1a1aa] tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>
                );
              }

              const dotColor =
                isInsufficient || isNoSignature
                  ? 'bg-amber-400'
                  : engineUsed === 'bedrock' || (engineUsed !== 'local-engine' && !isHoldSingleSource)
                    ? 'bg-emerald-400'
                    : 'bg-sky-400';
              const verdictPillLabel = resolveUiVerdictLabel({
                verdict: session?.verdict ?? 'grounded',
                engineUsed,
                fallbackReason,
                recheckOutcome,
                isLastAssistant,
                isHoldSingleSource,
              });
              const verdictPillClasses =
                isInsufficient || isNoSignature
                  ? 'border-amber-500/20 bg-amber-500/[0.08] text-amber-300'
                  : engineUsed === 'bedrock' || (engineUsed !== 'local-engine' && !isHoldSingleSource)
                    ? 'border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300'
                    : 'border-sky-500/20 bg-sky-500/[0.08] text-sky-300';

              const takeawayHeadline = getTakeawayHeadline(session, msg.content);
              const missingBullets = (session?.missingEvidence ?? []).slice(0, 3);
              const keyEvidenceBullets = isInitialCheckoutBrief(msg.content)
                ? [
                    'PR #4821 runs an unindexed sequential scan on 18.4M rows in order_audit_events (~4.38s/query).',
                    'PgBouncer checkout_primary saturated all 20 connections (148 waiting), timing out /readyz and causing Envoy 502s.',
                    'External payment-gateway remained healthy (64ms p95, 0.02% errors), ruling out a Stripe/Adyen outage.',
                  ]
                : msg.citations
                    .slice(0, 3)
                    .map(
                      (cit) =>
                        `${cit.fileName} (${formatLineRange(cit.startLine, cit.endLine)}): ${cit.reason}`
                    );

              const citationsExpanded = expandedCitationsMsgId === msg.id;
              const reasoningExpanded = expandedReasoningMsgId === msg.id;
              const inlinePreviewCitation =
                msg.citations.find((c) => c.id === inlinePreviewCitationId) ?? null;

              const trailResult: AnalyzeIncidentResponse = {
                sessionTitle: session?.title ?? 'Incident Analysis',
                severity: session?.severity ?? 'sev2',
                verdict:
                  session?.verdict ??
                  (isInsufficient ? 'insufficient_evidence' : 'grounded'),
                summary: session?.summary?.trim() || takeawayHeadline,
                answer: msg.content,
                totalLatencyMs: session?.totalLatencyMs ?? 0,
                overallConfidence: session?.overallConfidence ?? 0,
                confidenceBreakdown: session?.confidenceBreakdown ?? {
                  sourceDiversityCount: documents?.length ?? 0,
                  diversityScore: 0,
                  citationCount: msg.citations.length,
                  citationCoverageScore: 0,
                  verificationFactor: 1,
                  contradictionPenalty: 0,
                  capApplied: null,
                  finalScore: session?.overallConfidence ?? 0,
                  rationale: session?.summary?.trim() || takeawayHeadline,
                },
                refutedHypotheses: session?.refutedHypotheses ?? [],
                missingEvidence: session?.missingEvidence ?? [],
                citations: msg.citations,
                rejectedCitations: session?.rejectedCitations ?? [],
                traceSteps: session?.traceSteps ?? [],
                engineUsed: engineUsed === 'bedrock' ? 'bedrock' : 'local-engine',
                fallbackReason,
              };

              const strippedMarkdown = stripDuplicateSummaryHeading(msg.content);

              return (
                <div key={msg.id} className="space-y-4">
                  <article
                    ref={isLastAssistant ? lastAssistantCardRef : undefined}
                    className="w-full min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113] px-4 py-5 sm:px-7 sm:py-6 space-y-6"
                  >
                    {/* 1. Answer First */}
                    <section aria-label="Answer" className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-2 rounded-full border px-3 py-1 font-sans text-xs font-medium',
                            verdictPillClasses
                          )}
                        >
                          <span className={cn('h-1.5 w-1.5 rounded-full', dotColor)} />
                          <span>{verdictPillLabel}</span>
                        </span>

                        <div className="flex items-center gap-3 font-sans text-xs text-[#a1a1aa] tabular-nums">
                          {session && session.overallConfidence > 0 && isLastAssistant && (
                            <span>{Math.round(session.overallConfidence * 100)}% confidence</span>
                          )}
                          <span>{formatTimeShort(msg.timestamp)}</span>
                        </div>
                      </div>

                      <h2 className="font-sans text-base sm:text-lg font-semibold leading-snug text-[#f4f4f5] [overflow-wrap:anywhere]">
                        {takeawayHeadline}
                      </h2>

                      {isNoSignature && (
                        <p className="font-sans text-xs leading-relaxed text-amber-200/90">
                          {NO_FAILURE_SIGNATURE_MESSAGE}
                        </p>
                      )}

                      {isLastAssistant && recheckDelta && (
                        <div
                          className={cn(
                            'rounded-xl border p-3.5 space-y-1.5',
                            recheckDelta.outcome === 'upgraded'
                              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                              : 'border-amber-500/30 bg-amber-500/[0.06]'
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={cn(
                                'font-sans text-xs font-semibold',
                                recheckDelta.outcome === 'upgraded'
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                              )}
                            >
                              Evidence update:{' '}
                              {recheckDelta.outcome === 'upgraded'
                                ? 'Upgraded to likely cause (verify manually)'
                                : 'Remained not enough evidence'}
                            </span>
                            <span className="font-mono text-[11px] text-[#d4d4d8] tabular-nums">
                              {Math.round(recheckDelta.previousConfidence * 100)}% →{' '}
                              {Math.round(recheckDelta.nextConfidence * 100)}%
                            </span>
                          </div>
                          <p className="font-sans text-xs leading-relaxed text-[#d4d4d8] [overflow-wrap:anywhere]">
                            {recheckDelta.explanation}{' '}
                            <code className="font-mono text-[11px] text-[#f4f4f5]">
                              {recheckDelta.addedArtifactName}
                            </code>
                            {recheckDelta.newCitationsCount > 0 &&
                              ` (+${recheckDelta.newCitationsCount} verified line citation${recheckDelta.newCitationsCount > 1 ? 's' : ''})`}
                            .
                          </p>
                        </div>
                      )}

                      {isInitialCheckoutBrief(msg.content) ? (
                        <div className="space-y-2 pt-1">
                          <h3 className="font-sans text-xs font-medium uppercase tracking-[0.05em] text-[#a1a1aa]">
                            Summary (written):
                          </h3>
                          <ul className="list-disc space-y-1.5 pl-5 font-sans text-sm leading-relaxed text-[#d4d4d8] marker:text-emerald-400/70">
                            {keyEvidenceBullets.map((bullet, idx) => (
                              <li key={idx}>{bullet}</li>
                            ))}
                          </ul>
                        </div>
                      ) : isInsufficient && isLastAssistant ? (
                        <div className="space-y-2 pt-1">
                          <p className="font-sans text-xs leading-relaxed text-[#d4d4d8]">
                            Missing evidence:{' '}
                            <span className="text-[#f4f4f5]">
                              {(missingBullets.length > 0
                                ? session?.missingEvidence ?? []
                                : ['Corroborating upstream logs or telemetry metrics']
                              ).join(', ')}
                            </span>
                          </p>
                        </div>
                      ) : strippedMarkdown.trim() &&
                        strippedMarkdown.trim() !== takeawayHeadline.trim() ? (
                        <div className="pt-1">
                          <IncidentMarkdown content={strippedMarkdown} />
                        </div>
                      ) : null}
                    </section>

                    {/* 2. Next Step */}
                    <section
                      aria-label="Next step"
                      className="space-y-2.5 border-t border-white/[0.06] pt-5"
                    >
                      <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.05em] text-[#e4e4e7]">
                        Next step
                      </h3>

                      {isInitialCheckoutBrief(msg.content) ? (
                        <CheckoutNextStepsBody />
                      ) : isInsufficient && isLastAssistant ? (
                        diagnosticCommands.length > 0 ? (
                          <div className="space-y-2.5">
                            <p className="font-sans text-xs text-[#a1a1aa]">
                              Run one of these read-only checks and paste the output below:
                            </p>
                            {diagnosticCommands.map((cmdItem) => (
                              <div
                                key={cmdItem.id}
                                className="rounded-xl border border-white/[0.06] bg-black px-3.5 py-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-[#d4d4d8]">
                                    <Terminal className="h-3.5 w-3.5 text-sky-400/80" />
                                    <span>{cmdItem.label}</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(cmdItem.command);
                                        setCopiedCmdId(cmdItem.id);
                                        window.setTimeout(() => setCopiedCmdId(null), 1600);
                                      } catch {
                                        // ignore
                                      }
                                    }}
                                    className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 font-sans text-[11px] text-[#a1a1aa] transition-colors hover:bg-white/[0.06] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                  >
                                    {copiedCmdId === cmdItem.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-400" />
                                        <span className="text-emerald-400">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <pre className="overflow-x-auto font-mono text-[11.5px] leading-relaxed text-[#e4e4e7]">
                                  <code>{cmdItem.command}</code>
                                </pre>
                                <p className="font-sans text-[11px] text-[#a1a1aa]">
                                  {cmdItem.note}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="font-sans text-xs leading-relaxed text-[#d4d4d8]">
                            Collect additional logs covering the failing host and incident window,
                            then re-run the check.
                          </p>
                        )
                      ) : (
                        <p className="font-sans text-sm leading-relaxed text-[#d4d4d8]">
                          Confirm the cited log lines against live telemetry before taking action in
                          production.
                        </p>
                      )}
                    </section>

                    {/* 3. How this answer was reached (reusing AnswerTrail) */}
                    {session && (
                      <div className="border-t border-white/[0.06] pt-5">
                        <AnswerTrail
                          combinedDocs={documents ?? []}
                          step2Result={null}
                          step4Result={trailResult}
                          newlyAddedCitations={
                            isLastAssistant ? recheckDelta?.newCitations ?? [] : []
                          }
                        />
                      </div>
                    )}

                    {/* 4. Collapsed Citations and Reasoning Details */}
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-expanded={citationsExpanded}
                          onClick={() =>
                            setExpandedCitationsMsgId((curr) => (curr === msg.id ? null : msg.id))
                          }
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-sans text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                            citationsExpanded
                              ? 'border-white/[0.22] bg-white/[0.1] text-[#f4f4f5]'
                              : 'border-white/[0.08] bg-black text-[#d4d4d8] hover:border-white/[0.18] hover:text-white'
                          )}
                        >
                          {citationsExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[#a1a1aa]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#a1a1aa]" />
                          )}
                          <BookOpen className="h-3.5 w-3.5 text-[#a1a1aa]" />
                          <span>Citations ({msg.citations.length})</span>
                        </button>

                        {isLastAssistant && session && (
                          <button
                            type="button"
                            aria-expanded={reasoningExpanded}
                            onClick={() =>
                              setExpandedReasoningMsgId((curr) =>
                                curr === msg.id ? null : msg.id
                              )
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-sans text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                              reasoningExpanded
                                ? 'border-white/[0.22] bg-white/[0.1] text-[#f4f4f5]'
                                : 'border-white/[0.08] bg-black text-[#d4d4d8] hover:border-white/[0.18] hover:text-white'
                            )}
                          >
                            {reasoningExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5 text-[#a1a1aa]" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-[#a1a1aa]" />
                            )}
                            <GitBranch className="h-3.5 w-3.5 text-[#a1a1aa]" />
                            <span>Reasoning details</span>
                          </button>
                        )}
                      </div>

                      {citationsExpanded && (
                        <div className="space-y-3 rounded-xl border border-white/[0.06] bg-black/70 p-4">
                          {msg.citations.length === 0 ? (
                            <p className="font-sans text-xs text-[#a1a1aa]">
                              No line citations were attached to this message.
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-sans text-xs font-medium text-[#e4e4e7]">
                                  Verified log citations
                                </span>
                                <button
                                  type="button"
                                  onClick={onToggleDrawer}
                                  className="font-sans text-xs font-medium text-[#d4d4d8] underline decoration-white/25 underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                >
                                  {isDrawerOpen ? 'Hide Sources drawer' : `Open Sources drawer (${allCitations.length})`}
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {msg.citations.map((cit, idx) => {
                                  const isInlineOpen = inlinePreviewCitationId === cit.id;
                                  return (
                                    <button
                                      key={cit.id}
                                      type="button"
                                      onClick={() => {
                                        setInlinePreviewCitationId(
                                          isInlineOpen ? null : cit.id
                                        );
                                        onOpenCitation(cit.id);
                                      }}
                                      className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-xs tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                                        isInlineOpen || selectedCitationId === cit.id
                                          ? 'border-white/[0.24] bg-white/[0.1] text-[#f4f4f5]'
                                          : 'border-white/[0.08] bg-black text-[#d4d4d8] hover:border-white/[0.2] hover:text-white'
                                      )}
                                    >
                                      <span className="font-mono text-[11px] text-[#a1a1aa]">
                                        [{idx + 1}]
                                      </span>
                                      <span className="[overflow-wrap:anywhere]">
                                        {cit.fileName} · {formatLineRange(cit.startLine, cit.endLine)}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              {inlinePreviewCitation && (
                                <div className="rounded-xl border border-white/[0.08] bg-black p-3 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-mono text-[#d4d4d8] [overflow-wrap:anywhere]">
                                      {inlinePreviewCitation.fileName}:
                                      {formatLineRange(
                                        inlinePreviewCitation.startLine,
                                        inlinePreviewCitation.endLine
                                      )}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => onOpenCitation(inlinePreviewCitation.id)}
                                        className="font-sans text-xs font-medium text-[#f4f4f5] underline decoration-white/30 underline-offset-2 hover:decoration-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                      >
                                        Open in Sources →
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setInlinePreviewCitationId(null)}
                                        aria-label="Close inline citation preview"
                                        className="rounded p-0.5 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                  <p className="font-sans text-xs text-[#a1a1aa]">
                                    {inlinePreviewCitation.reason}
                                  </p>
                                  <pre className="overflow-x-auto rounded-lg bg-[#0d0d0f] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#e4e4e7]">
                                    {inlinePreviewCitation.excerpt}
                                  </pre>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {reasoningExpanded && isLastAssistant && session && (
                        <div className="space-y-4 rounded-xl border border-white/[0.06] bg-black/70 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans text-xs font-medium text-[#e4e4e7]">
                              Reasoning &amp; verification details
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {onRunBaselineCheck && (
                                <button
                                  type="button"
                                  onClick={onRunBaselineCheck}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs text-[#d4d4d8] transition-colors hover:border-white/[0.2] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#a1a1aa]" />
                                  <span>Baseline Check</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onToggleTrace}
                                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs text-[#d4d4d8] transition-colors hover:border-white/[0.2] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                              >
                                <PanelRight className="h-3.5 w-3.5 text-[#a1a1aa]" />
                                <span>{isTraceOpen ? 'Hide Trace' : 'Open Trace'}</span>
                              </button>
                            </div>
                          </div>

                          {dependencyChain && dependencyChain.length > 0 && (
                            <DependencyChainStrip nodes={dependencyChain} />
                          )}
                          {episodicRecall && episodicRecall.length > 0 && (
                            <EpisodicRecallStrip items={episodicRecall} />
                          )}
                          <TelemetrySparkline session={session} />
                          {controlVerification && (
                            <ControlVerificationPanel result={controlVerification} />
                          )}
                        </div>
                      )}
                    </div>
                  </article>

                  {/* Inline "Paste output to re-check" Evidence Loop Box */}
                  {isLastAssistant && isInsufficient && onRecheckEvidence && (
                    <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                          Paste output to re-check
                        </span>
                        {recheckOutcome === 'stayed_refused' && (
                          <span className="rounded-full border border-amber-500/20 bg-amber-500/[0.08] px-2.5 py-0.5 font-sans text-[11px] text-amber-300">
                            Still insufficient evidence — missing signals remain unresolved
                          </span>
                        )}
                      </div>

                      <DataSafetyNotice isSignedIn={isSignedIn} compact />

                      <textarea
                        value={recheckInput}
                        onChange={(e) => setRecheckInput(e.target.value)}
                        rows={3}
                        disabled={isAnalyzing}
                        placeholder="Paste command output (dig, kubectl logs, pg_stat_activity, or VPC flow logs) to verify fail-closed..."
                        className="w-full min-w-0 resize-y rounded-xl border border-white/[0.08] bg-black px-3 py-2 font-mono text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus-visible:border-white/[0.24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-60"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3 font-sans text-[11px] text-[#a1a1aa]">
                          <button
                            type="button"
                            disabled={isAnalyzing}
                            onClick={() => {
                              const sample = SAMPLE_EVIDENCE_FOLLOWUPS.dnsTimeoutOutput;
                              setRecheckInput(sample);
                              void onRecheckEvidence(sample);
                            }}
                            className="rounded underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#e4e4e7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
                          >
                            Try sample DNS timeout output
                          </button>
                          <button
                            type="button"
                            disabled={isAnalyzing}
                            onClick={() => {
                              const sample = SAMPLE_EVIDENCE_FOLLOWUPS.noisyUnrelatedOutput;
                              setRecheckInput(sample);
                              void onRecheckEvidence(sample);
                            }}
                            className="rounded underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#e4e4e7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
                          >
                            Try noisy unrelated output
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={!recheckInput.trim() || isAnalyzing}
                          onClick={() => {
                            const payload = recheckInput.trim();
                            if (!payload) return;
                            if (new Blob([payload]).size > MAX_PASTED_LOG_BYTES) {
                              setAttachFeedback(
                                `Error: Follow-up output exceeds the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
                              );
                              window.setTimeout(() => setAttachFeedback(null), 3600);
                              return;
                            }
                            setRecheckInput('');
                            void onRecheckEvidence(payload);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3.5 py-1.5 font-sans text-xs font-medium text-black transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {isAnalyzing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          )}
                          <span>Re-check Verdict</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isAnalyzing && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#111113] px-5 py-4 font-sans text-sm text-[#d4d4d8]"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#f4f4f5]" />
                <span>Analyzing logs and verifying citations...</span>
              </div>
            )}

            {!isAnalyzing && followupPrompts.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <span className="block font-sans text-xs font-medium text-[#a1a1aa]">
                  Suggested follow-ups
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {followupPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onSendQuery(prompt)}
                      className="rounded-full border border-white/[0.06] bg-[#111113] px-3.5 py-1.5 text-left font-sans text-xs text-[#a1a1aa] transition-colors duration-150 hover:border-white/[0.14] hover:text-[#f4f4f5]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={endOfMessagesRef} />
          </div>
        )}
      </div>

      {/* Cited Source Excerpts Drawer */}
      <CitationDrawer
        isOpen={isDrawerOpen}
        citations={allCitations}
        selectedCitationId={selectedCitationId}
        citationFocusSeq={citationFocusSeq}
        onSelectCitation={onOpenCitation}
        onInspectDocumentLine={(documentId, startLine, endLine) =>
          setFullFileTarget({ documentId, startLine, endLine })
        }
        onClose={onToggleDrawer}
      />

      {/* Centered Bottom Prompt Composer */}
      {!isWelcomeIdle && (
        <div className="min-w-0 shrink-0 border-t border-white/[0.06] bg-black px-4 py-3">
          <div className="mx-auto w-full min-w-0 max-w-3xl">
            <form
              onSubmit={handleSubmit}
              onDragOver={(e) => {
                e.preventDefault();
                if (isAnalyzing) return;
                setIsDraggingOverComposer(true);
              }}
              onDragLeave={() => setIsDraggingOverComposer(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOverComposer(false);
                if (isAnalyzing) return;
                void handleComposerFileUpload(e.dataTransfer.files);
              }}
              className={cn(
                'flex w-full min-w-0 flex-col gap-1.5 rounded-2xl border bg-[#111113] px-3 py-2 transition-colors duration-150',
                isDraggingOverComposer
                  ? 'border-white/[0.3] bg-[#16161a]'
                  : 'border-white/[0.08] focus-within:border-white/[0.18]'
              )}
            >
              {attachFeedback && (
                <div
                  className={cn(
                    'rounded-lg border px-2.5 py-1 font-sans text-[11px]',
                    attachFeedback.startsWith('Error:')
                      ? 'border-rose-500/30 bg-rose-500/[0.08] text-rose-200'
                      : 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300'
                  )}
                >
                  {attachFeedback}
                </div>
              )}

              {pastedLogBuffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/80 px-2.5 py-1 font-sans text-[11px]">
                  <span className="text-[#d4d4d8]">
                    Pasted log ({pastedLogBuffer.split(/\r?\n/).length} lines) · Will auto-index on
                    send
                  </span>
                  <button
                    type="button"
                    onClick={() => setPastedLogBuffer(null)}
                    className="rounded px-1.5 py-0.5 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                  >
                    Clear
                  </button>
                </div>
              )}

              <DataSafetyNotice isSignedIn={isSignedIn} compact className="mb-1.5" />

              <div className="flex w-full min-w-0 items-end gap-2">
                <button
                  type="button"
                  disabled={isAnalyzing || !onUploadFiles}
                  onClick={() => attachFileInputRef.current?.click()}
                  title="Attach .md, .txt, .json, or .log file"
                  aria-label="Attach log file"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-black text-[#a1a1aa] transition-colors hover:border-white/[0.18] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-40"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>

                <textarea
                  ref={bottomTextareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPaste={handleComposerPaste}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  disabled={isAnalyzing}
                  aria-label="Follow-up incident query or log paste"
                  placeholder="Ask a follow-up question, attach a file, or paste raw logs..."
                  className="max-h-36 min-h-[24px] min-w-0 flex-1 resize-none rounded bg-transparent px-1 py-0.5 font-sans text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-60"
                />

                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <span className="shrink-0 whitespace-nowrap font-sans text-[11px] text-[#a1a1aa] tabular-nums">
                    {documentCount} docs
                  </span>
                  <button
                    type="submit"
                    disabled={(!input.trim() && !pastedLogBuffer) || isAnalyzing}
                    aria-label="Run incident query"
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40',
                      (input.trim() || pastedLogBuffer) && !isAnalyzing
                        ? 'bg-[#f4f4f5] text-black hover:bg-white'
                        : 'bg-white/[0.08] text-[#a1a1aa]'
                    )}
                  >
                    {isAnalyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArrowUp className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full-File Exact Line Highlight Modal */}
      {fullFileTarget && fullFileModalDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setFullFileTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Full Artifact Line View"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="h-4 w-4 shrink-0 text-sky-400" />
                <code className="truncate font-mono text-xs text-[#f4f4f5]">
                  {fullFileModalDoc.fileName}
                </code>
                <span className="rounded bg-sky-500/[0.12] px-2 py-0.5 font-mono text-[11px] text-sky-300">
                  {formatLineRange(fullFileTarget.startLine, fullFileTarget.endLine)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFullFileTarget(null)}
                className="rounded p-1 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                aria-label="Close full file view"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-black py-3 font-mono text-[12px] leading-[1.65]">
              {fullFileModalDoc.content.split(/\r?\n/).map((line, idx) => {
                const lineNum = idx + 1;
                const isHighlighted =
                  lineNum >= fullFileTarget.startLine && lineNum <= fullFileTarget.endLine;
                const isAnchor = lineNum === fullFileTarget.startLine;
                return (
                  <div
                    key={`${fullFileModalDoc.id}-full-L${lineNum}`}
                    ref={isAnchor ? fullFileLineRef : undefined}
                    className={cn(
                      'flex min-w-0 items-baseline px-4 py-0.5',
                      isHighlighted
                        ? 'border-l-2 border-sky-400 bg-sky-500/[0.14] text-[#f4f4f5]'
                        : 'text-[#d4d4d8] hover:bg-white/[0.025]'
                    )}
                  >
                    <span
                      className={cn(
                        'w-10 shrink-0 select-none pr-4 text-right text-[11px] tabular-nums',
                        isHighlighted ? 'font-semibold text-sky-300' : 'text-[#a1a1aa]'
                      )}
                    >
                      {lineNum}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {line.length > 0 ? line : ' '}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* COE Preview Modal */}
      {coePreviewOpen && session && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setCoePreviewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Correction of Errors Markdown Preview"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#a1a1aa]" />
                <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                  Correction of Errors (COE) Preview
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyCoe(
                      buildPostMortemMarkdown(session, workspace, allCitations, {
                        dependencyChain,
                        controlVerification,
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#f4f4f5] px-2.5 py-1 font-sans text-[11px] font-medium text-[#0c0c0d] transition-colors duration-150 hover:bg-white"
                >
                  {coeCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy Markdown</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onExportPostMortem}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:bg-white/[0.1]"
                >
                  <Download className="h-3 w-3 text-[#a1a1aa]" />
                  <span>Download .md</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoePreviewOpen(false)}
                  className="rounded p-1 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                  aria-label="Close COE preview modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-black p-4">
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#d4d4d8]">
                {buildPostMortemMarkdown(session, workspace, allCitations, {
                  dependencyChain,
                  controlVerification,
                })}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Webhook Dispatch Modal */}
      {webhookModalOpen && session && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setWebhookModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Send COE to Webhook"
        >
          <form
            onSubmit={handleDispatchWebhook}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#111113] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                Send COE Report to Webhook
              </span>
              <button
                type="button"
                onClick={() => setWebhookModalOpen(false)}
                className="rounded p-1 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                aria-label="Close webhook modal"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
              Send the formatted Correction of Errors summary to Slack, Discord, Telegram, or any
              HTTPS endpoint.
            </p>

            <input
              type="url"
              required
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full rounded-md border border-white/[0.08] bg-[#0c0c0d] px-3 py-2 font-mono text-xs text-[#f4f4f5] placeholder:text-[#a1a1aa] focus:border-white/[0.2] focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <select
                value={webhookFormat}
                onChange={(e) =>
                  setWebhookFormat(
                    e.target.value as 'auto' | 'slack' | 'discord' | 'telegram' | 'generic'
                  )
                }
                aria-label="Webhook payload format"
                className="rounded-md bg-white/[0.05] px-2.5 py-1.5 font-sans text-xs text-[#d4d4d8] focus:outline-none"
              >
                <option value="auto">Auto-detect</option>
                <option value="slack">Slack (text)</option>
                <option value="discord">Discord (content)</option>
                <option value="telegram">Telegram (text)</option>
                <option value="generic">Generic JSON</option>
              </select>

              <button
                type="submit"
                disabled={isDispatching || !webhookUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#f4f4f5] px-3 py-1.5 font-sans text-xs font-medium text-[#0c0c0d] transition-colors duration-150 hover:bg-white disabled:opacity-50"
              >
                {isDispatching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{isDispatching ? 'Sending...' : 'Dispatch Report'}</span>
              </button>
            </div>

            {dispatchResult && (
              <div
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-2 font-sans text-xs tabular-nums',
                  dispatchResult.ok
                    ? 'bg-emerald-500/[0.08] text-emerald-400'
                    : 'bg-rose-500/[0.08] text-rose-400'
                )}
              >
                {dispatchResult.ok && <Check className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate">{dispatchResult.message}</span>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
