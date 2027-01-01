'use client';

import { DataSafetyNotice } from './DataSafetyNotice';
import { LogLineTokens } from './LogLineTokens';

import Link from 'next/link';
import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Loader2,
  Lock,
  Mail,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  PencilLine,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { AnswerTrail } from '@/components/incident/AnswerTrail';
import { CitationDrawer } from '@/components/incident/CitationDrawer';
import { CoeDispatchModal } from '@/components/incident/CoeDispatchModal';
import { CoeEditorModal } from '@/components/incident/CoeEditorModal';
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
  CoeSectionOverrides,
  EscalationQueueItem,
  EscalationReviewStatus,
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
  escalationItem?: EscalationQueueItem | null;
  pendingEscalationsCount?: number;
  coeSectionOverrides?: CoeSectionOverrides;
  onChangeCoeOverrides?: (next: CoeSectionOverrides) => void;
  onReviewEscalation?: (
    itemId: string,
    patch: {
      reviewStatus: EscalationReviewStatus;
      reviewerNote?: string;
      runbookGapTopic?: string;
    }
  ) => void;
  onOpenEscalationQueue?: () => void;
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
  if (status === 'healthy') return 'bg-[#166534]';
  if (status === 'saturated') return 'bg-[#B91C1C]';
  if (status === 'unknown') return 'bg-[#625F58]';
  return 'bg-[#9A3412]';
}

function dependencyNodeBadgeClass(status: DependencyNodeStatus): string {
  if (status === 'healthy') {
    return 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]';
  }
  if (status === 'saturated') {
    return 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]';
  }
  if (status === 'unknown') {
    return 'border-[#D6D3CB] bg-[#EFECE6] text-[#57554E]';
  }
  return 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]';
}

function dependencyStatusTextClass(status: DependencyNodeStatus): string {
  if (status === 'healthy') return 'text-[#166534]';
  if (status === 'saturated') return 'text-[#B91C1C]';
  if (status === 'unknown') return 'text-[#625F58]';
  return 'text-[#9A3412]';
}

function DependencyChainStrip({ nodes }: { nodes: DependencyNode[] }) {
  if (nodes.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#57554E]">
          Dependency Path
        </span>
        <div className="flex flex-wrap items-center gap-3 font-sans text-[10px] text-[#57554E]">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 bg-[#B91C1C]" />
            saturated
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 bg-[#9A3412]" />
            degraded
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 bg-[#166534]" />
            healthy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 bg-[#625F58]" />
            missing logs
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3">
        {nodes.map((node, idx) => (
          <div key={`${node.name}-${idx}`} className="inline-flex items-center gap-2">
            <div
              className={cn(
                'inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1.5 transition-colors',
                dependencyNodeBadgeClass(node.status)
              )}
            >
              <span
                className={cn('h-2 w-2 shrink-0', dependencyDotClass(node.status))}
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
              <span aria-hidden="true" className="font-mono text-xs text-[#625F58]">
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
      <span className="block font-sans text-xs font-medium text-[#57554E]">
        Matched Runbook &amp; Change Context
      </span>
      <ul className="space-y-1.5 font-sans text-xs text-[#57554E]">
        {items.map((item) => (
          <li key={item.fileName} className="leading-relaxed">
            <code className="font-mono text-[11.5px] text-[#171715]">{item.fileName}</code>
            <span className="text-[#57554E]"> — {item.note}</span>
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
  const verdictDot = isPass ? 'bg-[#166534]' : isBlocked ? 'bg-[#9A3412]' : 'bg-[#625F58]';
  const verdictLabel = isPass
    ? 'Baseline Thresholds Met (Simulated demo data — verify manually)'
    : isBlocked
      ? 'Blocked — Missing Evidence'
      : 'Hold — Verify Manually';

  return (
    <div className="mt-3 overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#EFECE6] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2', verdictDot)} />
          <span className="font-sans text-xs font-semibold text-[#171715]">{verdictLabel}</span>
          {result.isSimulatedBaseline && (
            <span className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#57554E]">
              Simulated demo data
            </span>
          )}
        </div>
        <span className="font-mono text-xs text-[#57554E]">{result.verdict}</span>
      </div>

      <div className="overflow-x-auto px-1">
        <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
          <thead>
            <tr className="border-b border-[#D6D3CB] text-[#57554E]">
              <th className="px-3 py-2 font-medium">Metric</th>
              <th className="px-3 py-2 font-medium">Current</th>
              <th className="px-3 py-2 font-medium">Post-Fix Control</th>
              <th className="px-3 py-2 font-medium">Target</th>
              <th className="px-3 py-2 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D6D3CB] text-[#57554E]">
            {result.checks.map((item) => (
              <tr key={item.metric}>
                <td className="px-3 py-2.5 font-mono text-[11.5px] font-medium text-[#171715]">
                  {item.metric}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#57554E]">
                  {item.current}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#171715]">
                  {item.postFixControl}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#57554E]">
                  {item.target}
                </td>
                <td className="px-3 py-2.5 text-right font-sans text-[11px] font-medium">
                  <span
                    className={cn(
                      'uppercase tracking-[0.04em]',
                      item.status === 'pass'
                        ? 'text-[#166534]'
                        : item.status === 'blocked'
                          ? 'text-[#9A3412]'
                          : 'text-[#57554E]'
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
      <ol className="list-decimal space-y-2 pl-5 font-sans text-sm leading-relaxed text-[#57554E] marker:text-[#625F58]">
        <li>
          Roll back{' '}
          <code className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[12px] text-[#171715]">
            checkout-api
          </code>{' '}
          to <span className="font-semibold text-[#171715]">v2.18.3</span> immediately.
        </li>
        <li>
          Raise PgBouncer pool ceiling temporarily (20 → 40) and enforce a 1500ms statement
          timeout.
        </li>
        <li>
          Add the composite index{' '}
          <code className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[12px] text-[#171715]">
            CONCURRENTLY
          </code>{' '}
          on{' '}
          <code className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[12px] text-[#171715]">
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
  escalationItem,
  pendingEscalationsCount = 0,
  coeSectionOverrides,
  onChangeCoeOverrides,
  onReviewEscalation,
  onOpenEscalationQueue,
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
  const [coeDispatchOpen, setCoeDispatchOpen] = useState(false);
  const [inlineReviewEditOpen, setInlineReviewEditOpen] = useState(false);
  const [inlineReviewNote, setInlineReviewNote] = useState('');
  const [inlineGapTopic, setInlineGapTopic] = useState('');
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
    if (!coePreviewOpen && !coeDispatchOpen && !webhookModalOpen && !exportMenuOpen) return;
    function handleEsc(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setCoePreviewOpen(false);
        setCoeDispatchOpen(false);
        setWebhookModalOpen(false);
      }
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [coePreviewOpen, coeDispatchOpen, webhookModalOpen, exportMenuOpen]);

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
      ? 'bg-[#166534]'
      : currentStatus === 'mitigated'
        ? 'bg-[#9A3412]'
        : 'bg-[#B91C1C]';

  return (
    <div className="flex h-full w-full max-w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#F6F5F1] text-[#171715]">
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
        <div className="flex min-h-11 min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 lg:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {onReturnToLogs && (
              <button
                type="button"
                onClick={onReturnToLogs}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-sans text-xs font-medium text-[#57554E] transition-colors hover:text-[#171715]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}
            <span className="text-[#D6D3CB]">·</span>
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
            <code className="truncate font-mono text-xs text-[#171715]">
              {inspectedDoc.fileName}
            </code>
            <span className="shrink-0 font-mono text-xs text-[#625F58] tabular-nums">
              {inspectedDocLines.length} lines
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
              className="inline-flex items-center whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] disabled:opacity-50"
            >
              Auth 504 Refusal
            </button>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('checkout-502')}
              className="inline-flex items-center whitespace-nowrap rounded-[2px] border border-[#171715] bg-[#171715] px-3 py-1 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] disabled:opacity-50"
            >
              Checkout 502
            </button>
          </div>
        </div>
      ) : (
        messages.length > 0 && (
          <div className="relative flex min-h-11 w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              {onReturnToLogs && (
                <button
                  type="button"
                  onClick={onReturnToLogs}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-sans text-xs font-medium text-[#57554E] transition-colors hover:text-[#171715]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>
                    <span className="hidden xl:inline">New </span>Session
                  </span>
                </button>
              )}

              <span className="text-[#D6D3CB]">·</span>

              {session && (
                <div className="relative inline-flex shrink-0 items-center">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute left-2.5 h-1.5 w-1.5',
                      statusDotClass
                    )}
                  />
                  <select
                    value={currentStatus}
                    onChange={(e) => void onUpdateStatus(e.target.value as IncidentStatus)}
                    aria-label="Incident status"
                    className="appearance-none rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] py-1 pl-5 pr-6 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus:outline-none"
                  >
                    {(Object.keys(STATUS_LABELS) as IncidentStatus[]).map((status) => (
                      <option key={status} value={status} className="bg-[#FFFFFF] text-[#171715]">
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-[#57554E]" />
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
                      'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border px-2 py-1 font-sans text-xs font-medium transition-colors duration-150',
                      exportMenuOpen
                        ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                        : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#171715]'
                    )}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>

                  {exportMenuOpen && (
                    <div className="absolute right-0 top-9 z-30 w-52 overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] py-1 shadow-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setCoePreviewOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#171715] hover:bg-[#EFECE6]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#57554E]" />
                        <span>Preview COE Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          onExportPostMortem();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#171715] hover:bg-[#EFECE6]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#57554E]" />
                        <span>Download Markdown (.md)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setCoeDispatchOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#166534] hover:bg-[#F0FDF4]"
                      >
                        <Mail className="h-3.5 w-3.5 text-[#166534]" />
                        <span>Dispatch Verified COE...</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setDispatchResult(null);
                          setWebhookModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#171715] hover:bg-[#EFECE6]"
                      >
                        <Send className="h-3.5 w-3.5 text-[#57554E]" />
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
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border px-2.5 py-1 font-sans text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-40',
                  isTraceOpen
                    ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                    : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#171715]'
                )}
              >
                <PanelRight className="h-3.5 w-3.5" />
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
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F5F0]"
      >
        {isWelcomeIdle ? (
          <div className="mx-auto flex min-h-full w-full min-w-0 max-w-2xl flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
            <h1 className="text-center font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#171715]">
              What incident are we investigating?
            </h1>
            <p className="mt-2.5 max-w-lg text-center font-sans text-sm leading-relaxed text-[#57554E]">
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
                'mt-6 flex w-full min-w-0 flex-col gap-3 rounded-[2px] border bg-[#FFFFFF] p-4 transition-colors duration-150',
                isDraggingOverComposer
                  ? 'border-[#171715] bg-[#EFECE6]'
                  : 'border-[#D6D3CB] focus-within:border-[#171715]'
              )}
            >
              {attachFeedback && (
                <div
                  className={cn(
                    'rounded-[2px] border px-3 py-1.5 font-sans text-xs',
                    attachFeedback.startsWith('Error:')
                      ? 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                      : 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]'
                  )}
                >
                  {attachFeedback}
                </div>
              )}

              {pastedLogBuffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-3 py-1.5 font-sans text-xs">
                  <span className="text-[#171715]">
                    Pasted log detected (
                    <span className="font-mono text-[#171715] tabular-nums">
                      {pastedLogBuffer.split(/\r?\n/).length} lines
                    </span>
                    ) · Will analyze as a workspace file
                  </span>
                  <button
                    type="button"
                    onClick={() => setPastedLogBuffer(null)}
                    className="inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[11px] text-[#57554E] hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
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
                className="min-h-[112px] max-h-56 w-full min-w-0 resize-y rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3.5 py-3 font-sans text-sm leading-relaxed text-[#171715] placeholder:text-[#625F58] focus-visible:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-60"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isAnalyzing || !onUploadFiles}
                    onClick={() => attachFileInputRef.current?.click()}
                    title="Attach .md, .txt, .json, or .log file"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Attach file</span>
                  </button>
                  <span className="font-mono text-xs text-[#625F58] tabular-nums">
                    {documentCount} {documentCount === 1 ? 'file' : 'files'} ready
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={(!input.trim() && !pastedLogBuffer) || isAnalyzing}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-[2px] px-4 py-1.5 font-sans text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] disabled:cursor-not-allowed disabled:opacity-40',
                    (input.trim() || pastedLogBuffer) && !isAnalyzing
                      ? 'bg-[#1E3A5F] text-[#F6F5F1] hover:bg-[#162C49]'
                      : 'border border-[#D6D3CB] bg-[#EFECE6] text-[#57554E]'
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
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3.5 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#B45309] hover:bg-amber-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-[#B45309]" />
                <span>Example: Auth 504 refusal</span>
              </button>

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('checkout-502')}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3.5 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#B91C1C] hover:bg-red-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5 text-[#B91C1C]" />
                <span>Example: Checkout 502</span>
              </button>
            </div>

            <Link
              href="/benchmark"
              className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-3 py-1 font-sans text-xs text-[#57554E] transition-colors hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F]"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0F766E]">
                <BarChart3 className="h-3 w-3" />
                <span>Refuses to guess without evidence</span>
              </span>
              <span aria-hidden="true" className="text-[#625F58]">·</span>
              <span className="font-mono text-[#171715] tabular-nums">
                {TOTAL_VITEST_TESTS}/{TOTAL_VITEST_TESTS} tests (
                {TOTAL_VITEST_SUITES} suites)
              </span>
              <span aria-hidden="true" className="text-[#625F58]">·</span>
              <span className="underline decoration-[#D6D3CB] underline-offset-2">
                Benchmark Scorecard
              </span>
            </Link>
          </div>
        ) : isDocInspectIdle && inspectedDoc ? (
          <div className="mx-auto w-full min-w-0 max-w-4xl py-3 font-mono text-[12px] leading-[1.65]">
            <div className="mx-4 border border-[#D6D3CB] bg-[#FFFFFF] py-2">
            {inspectedDocLines.map((line, index) => {
              const lineNum = index + 1;
              const isErrorLine =
                /\b(ERROR|CRITICAL|OOMKilled|502|504|PGPoolExhaustedError|JWKSFetchTimeout)\b/i.test(
                  line
                );
              const isWarnLine = !isErrorLine && /\bWARN\b/.test(line);
              return (
                <div
                  key={`${inspectedDoc.id}-L${lineNum}`}
                  className={cn(
                    'flex min-w-0 items-baseline px-4 py-0.5 transition-colors hover:bg-[#F7F5F0]',
                    isErrorLine && 'border-l-2 border-l-[#B91C1C] bg-red-50/45',
                    isWarnLine && 'border-l-2 border-l-[#B45309]/60 bg-amber-50/35'
                  )}
                >
                  <span className="w-10 shrink-0 select-none pr-4 text-right text-[11px] text-[#625F58] tabular-nums">
                    {lineNum}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]',
                      isErrorLine ? 'text-[#171715]' : 'text-[#57554E]'
                    )}
                  >
                    <LogLineTokens line={line} />
                  </span>
                </div>
              );
            })}
            </div>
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
                    className="flex flex-wrap items-baseline justify-between gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/70 px-4 py-2.5"
                  >
                    <p className="min-w-0 flex-1 font-sans text-sm font-normal text-[#171715] [overflow-wrap:anywhere]">
                      {msg.content}
                    </p>
                    <span className="shrink-0 font-mono text-xs text-[#625F58] tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>
                );
              }

              const isVerifiedGrounded =
                !isInsufficient &&
                !isNoSignature &&
                (session?.verdict ?? 'grounded') === 'grounded' &&
                !isHoldSingleSource;
              const isNeedsEscalation =
                isInsufficient ||
                isNoSignature ||
                (session != null && session.overallConfidence < 0.5);

              const dotColor =
                isInsufficient || isNoSignature
                  ? 'bg-[#B45309]'
                  : isVerifiedGrounded
                    ? 'bg-[#0F766E]'
                    : 'bg-[#1E3A5F]';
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
                  ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                  : isVerifiedGrounded
                    ? 'border-emerald-200 bg-emerald-50/70 text-[#0F766E]'
                    : 'border-[#D6D3CB] bg-[#F7F5F0] text-[#171715]';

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
                    className="w-full min-w-0 overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-5 sm:px-7 sm:py-6 space-y-6"
                  >
                    {/* 1. Answer First */}
                    <section aria-label="Answer" className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1 font-mono text-[11px] font-medium',
                              verdictPillClasses
                            )}
                          >
                            <span className={cn('h-1.5 w-1.5', dotColor)} />
                            <span>{verdictPillLabel}</span>
                          </span>
                          {isVerifiedGrounded && msg.citations.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#166534]/35 bg-[#F0FDF4] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#166534] tabular-nums">
                              <Lock className="h-3 w-3" />
                              <span>Audit-Proof Locked ({msg.citations.length})</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 font-mono text-xs text-[#625F58] tabular-nums">
                          {session && session.overallConfidence > 0 && isLastAssistant && (
                            <span>{Math.round(session.overallConfidence * 100)}% confidence</span>
                          )}
                          <span>{formatTimeShort(msg.timestamp)}</span>
                        </div>
                      </div>

                      <h2 className="font-sans text-base sm:text-lg font-semibold leading-snug text-[#171715] [overflow-wrap:anywhere]">
                        {takeawayHeadline}
                      </h2>

                      {isNoSignature && (
                        <p className="font-sans text-xs leading-relaxed text-[#9A3412]">
                          {NO_FAILURE_SIGNATURE_MESSAGE}
                        </p>
                      )}

                      {isLastAssistant && recheckDelta && (
                        <div
                          className={cn(
                            'rounded-[2px] border p-3.5 space-y-1.5',
                            recheckDelta.outcome === 'upgraded'
                              ? 'border-[#166534]/40 bg-[#F0FDF4]'
                              : 'border-[#9A3412]/35 bg-[#FFFBEB]'
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={cn(
                                'font-sans text-xs font-semibold',
                                recheckDelta.outcome === 'upgraded'
                                  ? 'text-[#166534]'
                                  : 'text-[#9A3412]'
                              )}
                            >
                              Evidence update:{' '}
                              {recheckDelta.outcome === 'upgraded'
                                ? 'Upgraded to likely cause (verify manually)'
                                : 'Remained not enough evidence'}
                            </span>
                            <span className="font-mono text-[11px] text-[#171715] tabular-nums">
                              {Math.round(recheckDelta.previousConfidence * 100)}% →{' '}
                              {Math.round(recheckDelta.nextConfidence * 100)}%
                            </span>
                          </div>
                          <p className="font-sans text-xs leading-relaxed text-[#57554E] [overflow-wrap:anywhere]">
                            {recheckDelta.explanation}{' '}
                            <code className="font-mono text-[11px] text-[#171715]">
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
                          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#57554E]">
                            Summary (written):
                          </h3>
                          <ul className="list-disc space-y-1.5 pl-5 font-sans text-sm leading-relaxed text-[#57554E] marker:text-[#166534]">
                            {keyEvidenceBullets.map((bullet, idx) => (
                              <li key={idx}>{bullet}</li>
                            ))}
                          </ul>
                        </div>
                      ) : isInsufficient && isLastAssistant ? (
                        <div className="space-y-2 pt-1">
                          <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                            Missing evidence:{' '}
                            <span className="font-mono text-[#171715]">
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
                      className="space-y-2.5 border-t border-[#D6D3CB] pt-5"
                    >
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#57554E]">
                        Next step
                      </h3>

                      {isInitialCheckoutBrief(msg.content) ? (
                        <CheckoutNextStepsBody />
                      ) : isInsufficient && isLastAssistant ? (
                        diagnosticCommands.length > 0 ? (
                          <div className="space-y-2.5">
                            <p className="font-sans text-xs text-[#57554E]">
                              Run one of these read-only checks and paste the output below:
                            </p>
                            {diagnosticCommands.map((cmdItem) => (
                              <div
                                key={cmdItem.id}
                                className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 px-3.5 py-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-[#171715]">
                                    <Terminal className="h-3.5 w-3.5 text-[#57554E]" />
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
                                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-sans text-[11px] text-[#57554E] transition-colors hover:border-[#171715] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                                  >
                                    {copiedCmdId === cmdItem.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-[#166534]" />
                                        <span className="text-[#166534]">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <pre className="overflow-x-auto border border-[#D6D3CB] bg-[#FFFFFF] p-2 font-mono text-[11.5px] leading-relaxed text-[#171715]">
                                  <code>{cmdItem.command}</code>
                                </pre>
                                <p className="font-sans text-[11px] text-[#57554E]">
                                  {cmdItem.note}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="font-sans text-xs leading-relaxed text-[#57554E]">
                            Collect additional logs covering the failing host and incident window,
                            then re-run the check.
                          </p>
                        )
                      ) : (
                        <p className="font-sans text-sm leading-relaxed text-[#57554E]">
                          Confirm the cited log lines against live telemetry before taking action in
                          production.
                        </p>
                      )}
                    </section>

                    {/* 3. How this answer was reached (reusing AnswerTrail) */}
                    {session && (
                      <div className="border-t border-[#D6D3CB] pt-5">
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
                    <div className="space-y-3 border-t border-[#D6D3CB] pt-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-expanded={citationsExpanded}
                          onClick={() =>
                            setExpandedCitationsMsgId((curr) => (curr === msg.id ? null : msg.id))
                          }
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-sans text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]',
                            citationsExpanded
                              ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                              : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#171715]'
                          )}
                        >
                          {citationsExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          <BookOpen className="h-3.5 w-3.5" />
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
                              'inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-sans text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]',
                              reasoningExpanded
                                ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                                : 'border-[#D6D3CB] bg-[#F6F5F1] text-[#171715] hover:border-[#171715]'
                            )}
                          >
                            {reasoningExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            <GitBranch className="h-3.5 w-3.5" />
                            <span>Reasoning details</span>
                          </button>
                        )}
                      </div>

                      {citationsExpanded && (
                        <div className="space-y-3 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4">
                          {msg.citations.length === 0 ? (
                            <p className="font-sans text-xs text-[#625F58]">
                              No line citations were attached to this message.
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-sans text-xs font-semibold text-[#171715]">
                                  Verified log citations
                                </span>
                                <button
                                  type="button"
                                  onClick={onToggleDrawer}
                                  className="font-sans text-xs font-medium text-[#171715] underline decoration-[#D6D3CB] underline-offset-2 hover:decoration-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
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
                                        'inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-sans text-xs tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]',
                                        isInlineOpen || selectedCitationId === cit.id
                                          ? 'border-[#171715] bg-[#171715] text-[#F6F5F1]'
                                          : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] hover:border-[#171715]'
                                      )}
                                    >
                                      <span className="font-mono text-[11px]">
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
                                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-3 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-mono text-[#171715] [overflow-wrap:anywhere]">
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
                                        className="font-sans text-xs font-medium text-[#171715] underline decoration-[#D6D3CB] underline-offset-2 hover:decoration-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                                      >
                                        Open in Sources →
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setInlinePreviewCitationId(null)}
                                        aria-label="Close inline citation preview"
                                        className="rounded-[2px] p-0.5 text-[#57554E] hover:bg-[#EFECE6] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                  <p className="font-sans text-xs text-[#57554E]">
                                    {inlinePreviewCitation.reason}
                                  </p>
                                  <pre className="overflow-x-auto rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#171715]">
                                    {inlinePreviewCitation.excerpt}
                                  </pre>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {reasoningExpanded && isLastAssistant && session && (
                        <div className="space-y-4 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans text-xs font-semibold text-[#171715]">
                              Reasoning &amp; verification details
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {onRunBaselineCheck && (
                                <button
                                  type="button"
                                  onClick={onRunBaselineCheck}
                                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#166534]" />
                                  <span>Baseline Check</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onToggleTrace}
                                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                              >
                                <PanelRight className="h-3.5 w-3.5 text-[#57554E]" />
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

                      {isLastAssistant && session && isVerifiedGrounded && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                          <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-[#0F766E]">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Verified timeline &amp; citations locked — ready for COE handoff
                            </span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCoePreviewOpen(true)}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-200 bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#0F766E]"
                            >
                              <FileText className="h-3 w-3 text-[#57554E]" />
                              <span>Edit / Preview COE</span>
                            </button>
                            <button
                              type="button"
                              onClick={onExportPostMortem}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#1E3A5F]"
                            >
                              <Download className="h-3 w-3 text-[#57554E]" />
                              <span>Download .md</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCoeDispatchOpen(true)}
                              className="inline-flex items-center gap-1 rounded-[2px] bg-[#0F766E] px-2.5 py-1 font-sans text-xs font-medium text-[#FFFFFF] hover:bg-[#0D5F59]"
                            >
                              <Send className="h-3 w-3" />
                              <span>Dispatch Verified COE</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isLastAssistant && session && isNeedsEscalation && escalationItem && (
                        <div className="rounded-[2px] border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <AlertTriangle className="h-4 w-4 text-[#B45309]" />
                              <span className="font-sans text-xs font-semibold text-[#B45309]">
                                Needs On-Call Review / Escalated
                              </span>
                              <span className="rounded-[2px] border border-amber-200 bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10.5px] text-[#B45309]">
                                {escalationItem.reviewStatus === 'needs_review'
                                  ? 'Pending Review'
                                  : escalationItem.reviewStatus === 'approved'
                                    ? 'Approved Refusal'
                                    : escalationItem.reviewStatus === 'runbook_gap'
                                      ? 'Runbook Gap'
                                      : 'Reviewer Edited'}
                              </span>
                            </div>
                            {onOpenEscalationQueue && (
                              <button
                                type="button"
                                onClick={onOpenEscalationQueue}
                                className="font-sans text-xs font-medium text-[#B45309] underline decoration-amber-300 underline-offset-2 hover:text-[#171715]"
                              >
                                Open On-Call Queue ({pendingEscalationsCount})
                              </button>
                            )}
                          </div>

                          <p className="font-sans text-xs text-[#57554E]">
                            Partial reasoning trail ({escalationItem.trailSteps.length} stages) and{' '}
                            {escalationItem.missingEvidence.length} missing telemetry signal(s) saved
                            for reviewer sign-off.
                          </p>

                          {inlineReviewEditOpen && onReviewEscalation && (
                            <div className="space-y-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                              <input
                                type="text"
                                value={inlineReviewNote}
                                onChange={(e) => setInlineReviewNote(e.target.value)}
                                placeholder="Reviewer handoff note..."
                                className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-xs text-[#171715]"
                              />
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={inlineGapTopic}
                                  onChange={(e) => setInlineGapTopic(e.target.value)}
                                  placeholder="Runbook gap topic (e.g., coredns-metrics)"
                                  className="min-w-0 flex-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-mono text-xs text-[#171715]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    onReviewEscalation(escalationItem.id, {
                                      reviewStatus: 'edited',
                                      reviewerNote: inlineReviewNote.trim(),
                                      runbookGapTopic: inlineGapTopic.trim(),
                                    });
                                    setInlineReviewEditOpen(false);
                                  }}
                                  className="rounded-[2px] bg-[#1E3A5F] px-2.5 py-1 font-sans text-xs font-medium text-[#F6F5F1] hover:bg-[#162C49]"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          )}

                          {onReviewEscalation && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onReviewEscalation(escalationItem.id, { reviewStatus: 'approved' })
                                }
                                className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-200 bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#0F766E] hover:border-[#0F766E]"
                              >
                                <Check className="h-3 w-3" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineReviewEditOpen((v) => !v);
                                  setInlineReviewNote(escalationItem.reviewerNote ?? '');
                                  setInlineGapTopic(
                                    escalationItem.runbookGapTopic ??
                                      escalationItem.missingEvidence[0] ??
                                      ''
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] hover:border-[#171715]"
                              >
                                <PencilLine className="h-3 w-3 text-[#57554E]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onReviewEscalation(escalationItem.id, {
                                    reviewStatus: 'runbook_gap',
                                    runbookGapTopic:
                                      escalationItem.runbookGapTopic ??
                                      escalationItem.missingEvidence[0] ??
                                      escalationItem.title,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#B91C1C]/40 bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#B91C1C] hover:border-[#B91C1C]"
                              >
                                <BookOpenCheck className="h-3 w-3" />
                                <span>Mark Runbook Gap</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </article>

                  {/* Inline "Paste output to re-check" Evidence Loop Box */}
                  {isLastAssistant && isInsufficient && onRecheckEvidence && (
                    <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sans text-xs font-semibold text-[#171715]">
                          Paste output to re-check
                        </span>
                        {recheckOutcome === 'stayed_refused' && (
                          <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-sans text-[11px] text-[#9A3412]">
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
                        className="w-full min-w-0 resize-y rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs leading-relaxed text-[#171715] placeholder:text-[#625F58] focus-visible:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-60"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3 font-sans text-[11px] text-[#57554E]">
                          <button
                            type="button"
                            disabled={isAnalyzing}
                            onClick={() => {
                              const sample = SAMPLE_EVIDENCE_FOLLOWUPS.dnsTimeoutOutput;
                              setRecheckInput(sample);
                              void onRecheckEvidence(sample);
                            }}
                            className="rounded-[2px] underline decoration-[#D6D3CB] underline-offset-2 transition-colors hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-50"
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
                            className="rounded-[2px] underline decoration-[#D6D3CB] underline-offset-2 transition-colors hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-50"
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
                          className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#171715] px-3.5 py-1.5 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40"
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
                className="flex items-center gap-3 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-5 py-4 font-sans text-sm text-[#171715]"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#171715]" />
                <span>Analyzing logs and verifying citations...</span>
              </div>
            )}

            {!isAnalyzing && followupPrompts.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                  Suggested follow-ups
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {followupPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onSendQuery(prompt)}
                      className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-left font-sans text-xs text-[#57554E] transition-colors duration-150 hover:border-[#171715] hover:text-[#171715]"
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
        <div className="min-w-0 shrink-0 border-t border-[#D6D3CB] bg-[#EFECE6] px-4 py-3">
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
                'flex w-full min-w-0 flex-col gap-1.5 rounded-[2px] border bg-[#FFFFFF] px-3 py-2 transition-colors duration-150',
                isDraggingOverComposer
                  ? 'border-[#171715] bg-[#EFECE6]'
                  : 'border-[#D6D3CB] focus-within:border-[#171715]'
              )}
            >
              {attachFeedback && (
                <div
                  className={cn(
                    'rounded-[2px] border px-2.5 py-1 font-sans text-[11px]',
                    attachFeedback.startsWith('Error:')
                      ? 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                      : 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]'
                  )}
                >
                  {attachFeedback}
                </div>
              )}

              {pastedLogBuffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-[11px]">
                  <span className="text-[#171715]">
                    Pasted log ({pastedLogBuffer.split(/\r?\n/).length} lines) · Will auto-index on
                    send
                  </span>
                  <button
                    type="button"
                    onClick={() => setPastedLogBuffer(null)}
                    className="rounded-[2px] px-1.5 py-0.5 text-[#57554E] hover:bg-[#EFECE6] hover:text-[#171715]"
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
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] text-[#57554E] transition-colors hover:border-[#171715] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-40"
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
                  className="max-h-36 min-h-[24px] min-w-0 flex-1 resize-none rounded-[2px] bg-transparent px-1 py-0.5 font-sans text-xs leading-relaxed text-[#171715] placeholder:text-[#625F58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-60"
                />

                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[#625F58] tabular-nums">
                    {documentCount} docs
                  </span>
                  <button
                    type="submit"
                    disabled={(!input.trim() && !pastedLogBuffer) || isAnalyzing}
                    aria-label="Run incident query"
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-[2px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40',
                      (input.trim() || pastedLogBuffer) && !isAnalyzing
                        ? 'bg-[#171715] text-[#F6F5F1] hover:bg-[#2F2E2A]'
                        : 'border border-[#D6D3CB] bg-[#EFECE6] text-[#57554E]'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 p-4"
          onClick={() => setFullFileTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Full Artifact Line View"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#EFECE6] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="h-4 w-4 shrink-0 text-[#171715]" />
                <code className="truncate font-mono text-xs text-[#171715]">
                  {fullFileModalDoc.fileName}
                </code>
                <span className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] text-[#171715]">
                  {formatLineRange(fullFileTarget.startLine, fullFileTarget.endLine)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFullFileTarget(null)}
                className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#FFFFFF] hover:text-[#171715]"
                aria-label="Close full file view"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#FFFFFF] py-3 font-mono text-[12px] leading-[1.65]">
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
                        ? 'border-l-2 border-[#0F766E] bg-emerald-50/70 text-[#171715]'
                        : 'text-[#57554E] hover:bg-[#F7F5F0]'
                    )}
                  >
                    <span
                      className={cn(
                        'w-10 shrink-0 select-none pr-4 text-right text-[11px] tabular-nums',
                        isHighlighted ? 'font-semibold text-[#0F766E]' : 'text-[#625F58]'
                      )}
                    >
                      {lineNum}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                      <LogLineTokens line={line} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Checkpointed, Section-Editable COE Modal */}
      {coePreviewOpen && session && (
        <CoeEditorModal
          session={session}
          workspace={workspace}
          citations={allCitations}
          options={{
            dependencyChain,
            controlVerification,
          }}
          sectionOverrides={coeSectionOverrides ?? {}}
          onChangeOverrides={(next) => onChangeCoeOverrides?.(next)}
          onDownload={() => onExportPostMortem()}
          onOpenDispatchCoe={() => setCoeDispatchOpen(true)}
          onClose={() => setCoePreviewOpen(false)}
        />
      )}

      {/* Brevo Dispatch Verified COE Modal */}
      {coeDispatchOpen && session && (
        <CoeDispatchModal
          session={session}
          workspace={workspace}
          citations={allCitations}
          exportOptions={{
            dependencyChain,
            controlVerification,
            sectionOverrides: coeSectionOverrides,
          }}
          onClose={() => setCoeDispatchOpen(false)}
        />
      )}

      {/* Webhook Dispatch Modal */}
      {webhookModalOpen && session && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 p-4"
          onClick={() => setWebhookModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Send COE to Webhook"
        >
          <form
            onSubmit={handleDispatchWebhook}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 text-[#171715] shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-sans text-xs font-semibold text-[#171715]">
                Send COE Report to Webhook
              </span>
              <button
                type="button"
                onClick={() => setWebhookModalOpen(false)}
                className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#EFECE6] hover:text-[#171715]"
                aria-label="Close webhook modal"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="font-sans text-xs leading-relaxed text-[#57554E]">
              Send the formatted Correction of Errors summary to Slack, Discord, Telegram, or any
              HTTPS endpoint.
            </p>

            <input
              type="url"
              required
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs text-[#171715] placeholder:text-[#625F58] focus:border-[#171715] focus:outline-none"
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
                className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1.5 font-sans text-xs text-[#171715] focus:outline-none"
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
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#171715] px-3 py-1.5 font-sans text-xs font-medium text-[#F6F5F1] transition-colors duration-150 hover:bg-[#2F2E2A] disabled:opacity-50"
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
                  'flex items-center gap-1.5 rounded-[2px] border px-3 py-2 font-sans text-xs tabular-nums',
                  dispatchResult.ok
                    ? 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]'
                    : 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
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
