'use client';

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  Loader2,
  PanelRight,
  Send,
  X,
} from 'lucide-react';
import { CitationDrawer } from '@/components/incident/CitationDrawer';
import { CopyableCodeBlock, IncidentMarkdown } from '@/components/incident/IncidentMarkdown';
import { TelemetrySparkline } from '@/components/incident/TelemetrySparkline';
import { DemoScenarioId } from '@/data/demoIncident';
import { CUSTOM_LOG_SAMPLES, CustomLogSample } from '@/data/sampleLogs';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import {
  ControlVerificationResult,
  DependencyNode,
  DependencyNodeStatus,
  EpisodicRecallItem,
} from '@/lib/incident/verification';
import { cn, formatTimeShort } from '@/lib/utils';
import {
  CitationExcerpt,
  IncidentMessage,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  Workspace,
} from '@/types/opstrace';

interface IncidentChatProps {
  workspace: Workspace | null;
  session: IncidentSession | null;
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
  followupPrompts: string[];
  onSendQuery: (query: string) => Promise<void>;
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
  return 'bg-amber-400';
}

function DependencyChainStrip({ nodes }: { nodes: DependencyNode[] }) {
  if (nodes.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <span className="block font-sans text-xs font-medium text-[#71717a]">Dependency Path</span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-sans text-xs text-[#d4d4d8]">
        {nodes.map((node, idx) => (
          <div key={`${node.name}-${idx}`} className="inline-flex items-center gap-1.5">
            <span
              className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dependencyDotClass(node.status))}
              title={node.status}
            />
            <code className="font-mono text-[11.5px] font-medium text-[#f4f4f5]">
              {node.name}
            </code>
            <span className="text-[11px] text-[#71717a]">
              ({node.status === 'unknown' ? 'missing logs' : node.status})
            </span>
            {idx < nodes.length - 1 && (
              <span aria-hidden="true" className="pl-0.5 text-[#52525b]">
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
      <span className="block font-sans text-xs font-medium text-[#71717a]">
        Matched Runbook &amp; Change Context
      </span>
      <ul className="space-y-1.5 font-sans text-xs text-[#a1a1aa]">
        {items.map((item) => (
          <li key={item.fileName} className="leading-relaxed">
            <code className="font-mono text-[11.5px] text-[#e4e4e7]">{item.fileName}</code>
            <span className="text-[#71717a]"> — {item.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CollapsibleContextSection({
  dependencyChain,
  episodicRecall,
}: {
  dependencyChain?: DependencyNode[];
  episodicRecall?: EpisodicRecallItem[];
}) {
  const [open, setOpen] = useState(false);
  const nodeCount = dependencyChain?.length ?? 0;
  const docCount = episodicRecall?.length ?? 0;

  if (nodeCount === 0 && docCount === 0) return null;

  const summaryParts: string[] = [];
  if (nodeCount > 0) summaryParts.push(`${nodeCount} node${nodeCount === 1 ? '' : 's'}`);
  if (docCount > 0) summaryParts.push(`${docCount} doc${docCount === 1 ? '' : 's'}`);

  return (
    <div className="rounded-lg bg-white/[0.025]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
      >
        <span className="inline-flex min-w-0 items-center gap-2 font-sans text-xs text-[#a1a1aa]">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
          )}
          <span className="font-medium text-[#d4d4d8]">Context &amp; Dependency Path</span>
          <span className="text-[#71717a] tabular-nums">({summaryParts.join(' · ')})</span>
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-white/[0.06] px-4 py-3.5">
          {dependencyChain && dependencyChain.length > 0 && (
            <DependencyChainStrip nodes={dependencyChain} />
          )}
          {episodicRecall && episodicRecall.length > 0 && (
            <EpisodicRecallStrip items={episodicRecall} />
          )}
        </div>
      )}
    </div>
  );
}

function ControlVerificationPanel({ result }: { result: ControlVerificationResult }) {
  const isPass = result.verdict.startsWith('PASS');
  const isBlocked = result.verdict.startsWith('BLOCKED');
  const verdictDot = isPass ? 'bg-emerald-400' : isBlocked ? 'bg-amber-400' : 'bg-[#a1a1aa]';
  const verdictLabel = isPass
    ? 'Safe to Promote'
    : isBlocked
      ? 'Blocked — Missing Evidence'
      : 'Hold — Verify Manually';

  return (
    <div className="mt-3 overflow-hidden rounded-lg bg-white/[0.025]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2 rounded-full', verdictDot)} />
          <span className="font-sans text-xs font-medium text-[#f4f4f5]">{verdictLabel}</span>
        </div>
        <span className="font-sans text-xs text-[#71717a]">{result.verdict}</span>
      </div>

      <div className="overflow-x-auto px-1">
        <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
          <thead>
            <tr className="border-b border-white/[0.06] text-[#71717a]">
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
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-[#71717a]">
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

function CheckoutExecutiveBrief({
  dependencyChain,
  episodicRecall,
  controlVerification,
  onRunBaselineCheck,
}: {
  dependencyChain?: DependencyNode[];
  episodicRecall?: EpisodicRecallItem[];
  controlVerification?: ControlVerificationResult | null;
  onRunBaselineCheck?: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="font-sans text-xs font-medium text-[#71717a]">Root Cause</h3>
        <p className="font-sans text-base font-medium leading-snug text-[#f4f4f5]">
          Unindexed query in{' '}
          <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[13px] text-[#f4f4f5]">
            checkout-api v2.18.4
          </code>{' '}
          saturated PgBouncer and triggered 502 errors.
        </p>
        <p className="font-sans text-sm leading-relaxed text-[#d4d4d8]">
          A skipped index migration forced sequential scans across 18.4M rows in{' '}
          <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
            order_audit_events
          </code>
          , exhausting all 20 PgBouncer server connections (148 waiting) and stalling readiness
          probes while external payment-gateway traffic remained healthy (64ms p95, 0.02% errors).
        </p>
      </div>

      <CollapsibleContextSection
        dependencyChain={dependencyChain}
        episodicRecall={episodicRecall}
      />

      <div className="space-y-3">
        <h3 className="font-sans text-xs font-medium text-[#71717a]">Recommended Fix</h3>
        <ol className="list-decimal space-y-2 pl-5 font-sans text-sm leading-relaxed text-[#d4d4d8] marker:text-[#71717a]">
          <li>
            Roll back{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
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
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
              CONCURRENTLY
            </code>{' '}
            on{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-[#f4f4f5]">
              (merchant_id, created_at DESC)
            </code>{' '}
            before re-deploying.
          </li>
        </ol>

        <CopyableCodeBlock language="bash / sql" code={CHECKOUT_REMEDIATION_CODE} />
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans text-xs font-medium text-[#71717a]">Verify Recovery</h3>
          {onRunBaselineCheck && (
            <button
              type="button"
              onClick={onRunBaselineCheck}
              className="inline-flex items-center rounded-md bg-white/[0.06] px-3 py-1 font-sans text-xs font-medium text-[#f4f4f5] transition-colors hover:bg-white/[0.1]"
            >
              {controlVerification ? 'Re-run Baseline Check' : 'Run Baseline Check'}
            </button>
          )}
        </div>

        <ul className="divide-y divide-white/[0.05] rounded-lg bg-white/[0.025] px-4 font-sans text-sm text-[#d4d4d8]">
          <li className="flex items-center justify-between py-2.5">
            <span>PgBouncer waiting clients</span>
            <code className="font-mono text-xs font-medium text-[#f4f4f5] tabular-nums">0</code>
          </li>
          <li className="flex items-center justify-between py-2.5">
            <span>Envoy 502 error rate</span>
            <code className="font-mono text-xs font-medium text-[#f4f4f5] tabular-nums">
              &lt; 0.2%
            </code>
          </li>
          <li className="flex items-center justify-between py-2.5">
            <span>Checkout p99 latency baseline</span>
            <code className="font-mono text-xs font-medium text-[#f4f4f5] tabular-nums">
              ~42ms
            </code>
          </li>
        </ul>

        {controlVerification && <ControlVerificationPanel result={controlVerification} />}
      </div>
    </div>
  );
}

export function IncidentChat({
  workspace,
  session,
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
  followupPrompts,
  onSendQuery,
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
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  const inspectedDoc = useMemo(() => {
    if (!selectedDocumentId) return null;
    return (documents ?? []).find((d) => d.id === selectedDocumentId) ?? null;
  }, [documents, selectedDocumentId]);

  const inspectedDocLines = useMemo(() => {
    if (!inspectedDoc) return [];
    return inspectedDoc.content.split(/\r?\n/);
  }, [inspectedDoc]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isAnalyzing, citationFocusSeq]);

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
    if (!trimmed || isAnalyzing) return;
    setInput('');
    await onSendQuery(trimmed);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }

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
    <div className="flex w-full max-w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden overflow-x-hidden bg-[#0c0c0d]">
      {/* Sub-header for Artifact Inspector or Active Trace */}
      {isDocInspectIdle && inspectedDoc ? (
        <div className="flex min-h-11 min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-white/[0.06] bg-[#0e0e11] px-3 py-1.5 lg:px-4">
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
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
            <code className="truncate font-mono text-xs text-[#f4f4f5]">
              {inspectedDoc.fileName}
            </code>
            <span className="shrink-0 font-sans text-xs text-[#71717a] tabular-nums">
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
          <div className="relative flex min-h-11 min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-white/[0.06] bg-[#0e0e11] px-2.5 py-1.5 sm:px-4">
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
                  <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-[#71717a]" />
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              {session && (
                <div ref={exportMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 font-sans text-xs font-medium transition-colors duration-150',
                      exportMenuOpen
                        ? 'bg-white/[0.1] text-[#f4f4f5]'
                        : 'bg-white/[0.04] text-[#d4d4d8] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                    )}
                  >
                    <Download className="h-3.5 w-3.5 text-[#71717a]" />
                    <span>
                      Export<span className="hidden xl:inline"> Report</span>
                    </span>
                    <ChevronDown className="h-3 w-3 text-[#71717a]" />
                  </button>

                  {exportMenuOpen && (
                    <div className="absolute right-0 top-9 z-30 w-52 overflow-hidden rounded-lg border border-white/[0.08] bg-[#141416] py-1 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setCoePreviewOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-sans text-xs text-[#d4d4d8] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#71717a]" />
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
                        <Download className="h-3.5 w-3.5 text-[#71717a]" />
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
                        <Send className="h-3.5 w-3.5 text-[#71717a]" />
                        <span>Send to Webhook...</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onToggleDrawer}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 font-sans text-xs font-medium tabular-nums transition-colors duration-150',
                  isDrawerOpen
                    ? 'bg-white/[0.12] text-[#f4f4f5]'
                    : 'bg-white/[0.04] text-[#d4d4d8] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                )}
              >
                <BookOpen className="h-3.5 w-3.5 text-[#71717a]" />
                <span>Sources ({allCitations.length})</span>
              </button>

              <button
                type="button"
                onClick={onToggleTrace}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 font-sans text-xs font-medium transition-colors duration-150',
                  isTraceOpen
                    ? 'bg-white/[0.12] text-[#f4f4f5]'
                    : 'bg-white/[0.04] text-[#d4d4d8] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                )}
              >
                <PanelRight className="h-3.5 w-3.5 text-[#71717a]" />
                <span>
                  <span className="hidden xl:inline">{isTraceOpen ? 'Hide ' : 'Show '}</span>Trace
                </span>
              </button>
            </div>
          </div>
        )
      )}

      {/* Main Content Area: Welcoming Solitude Canvas, Artifact Viewer, or Incident Brief */}
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#0c0c0d]">
        {isWelcomeIdle ? (
          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center px-5 py-12">
            <h1 className="text-center font-sans text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#f4f4f5]">
              What incident are we investigating?
            </h1>
            <p className="mt-2 max-w-md text-center font-sans text-sm leading-relaxed text-[#a1a1aa]">
              Ask a question against your workspace logs, or run a verified scenario below.
            </p>

            {/* Centered Neutral Composer */}
            <form
              onSubmit={handleSubmit}
              className="mt-7 flex w-full min-w-0 flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#141417] px-4 py-3 transition-colors duration-150 focus-within:border-white/[0.16]"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                disabled={isAnalyzing}
                placeholder="Query workspace logs, verify root cause, or check rollback safety..."
                className="min-h-[44px] w-full min-w-0 resize-none bg-transparent font-sans text-sm leading-relaxed text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="font-sans text-xs text-[#71717a] tabular-nums">
                  {documentCount} workspace artifacts indexed
                </span>
                <button
                  type="submit"
                  disabled={!input.trim() || isAnalyzing}
                  aria-label="Run incident query"
                  className={cn(
                    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40',
                    input.trim() && !isAnalyzing
                      ? 'bg-[#f4f4f5] text-[#0c0c0d] hover:bg-white'
                      : 'bg-white/[0.06] text-[#71717a]'
                  )}
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>

            {/* Two Quiet One-Click Starter Chips */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('checkout-502')}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-4 py-1.5 font-sans text-xs font-medium text-[#f4f4f5] transition-colors hover:bg-white/[0.08] disabled:opacity-50"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                <span>Checkout 502</span>
              </button>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-4 py-1.5 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:bg-white/[0.08] hover:text-[#f4f4f5] disabled:opacity-50"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                <span>Auth 504 Refusal</span>
              </button>
            </div>

            {/* Quiet Sample Log Chips */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <span className="font-sans text-[11px] text-[#71717a]">Or test raw logs:</span>
              {CUSTOM_LOG_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => onRunSampleLog(sample)}
                  className="rounded-md px-2 py-0.5 font-sans text-[11px] text-[#a1a1aa] transition-colors hover:bg-white/[0.05] hover:text-[#f4f4f5] disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>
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
                  <span className="w-10 shrink-0 select-none pr-4 text-right text-[11px] text-[#71717a] tabular-nums">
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
          <div className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-4 py-6 sm:px-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const showSparkline =
                !isUser && !isAnalyzing && msg.id === lastAssistantId && session !== null;
              const isInsufficient = session?.verdict === 'insufficient_evidence';
              const isSev1 = session?.severity === 'sev1';

              if (isUser) {
                return (
                  <div
                    key={msg.id}
                    className="flex items-baseline justify-between gap-4 rounded-xl bg-white/[0.03] px-4 py-2.5"
                  >
                    <p className="font-sans text-sm font-normal text-[#f4f4f5]">{msg.content}</p>
                    <span className="shrink-0 font-sans text-xs text-[#71717a] tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>
                );
              }

              const dotColor = isInsufficient
                ? 'bg-amber-400'
                : isSev1
                  ? 'bg-rose-400'
                  : 'bg-emerald-400';
              const statusSummaryLabel = isInsufficient
                ? 'Insufficient Evidence — Initial Hypotheses Refuted'
                : isSev1
                  ? 'SEV-1 · Verified Root Cause'
                  : 'Verified Assessment';

              return (
                <article
                  key={msg.id}
                  className="w-full min-w-0 overflow-hidden rounded-xl bg-[#131316] px-5 py-6 sm:px-7 sm:py-7 space-y-6"
                >
                  {/* Quiet Header Metadata Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
                    <div className="flex items-center gap-2">
                      <span className={cn('h-2 w-2 rounded-full', dotColor)} />
                      <span className="font-sans text-xs font-medium text-[#e4e4e7]">
                        {statusSummaryLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 font-sans text-xs text-[#71717a] tabular-nums">
                      {session && session.overallConfidence > 0 && msg.id === lastAssistantId && (
                        <span>{Math.round(session.overallConfidence * 100)}% confidence</span>
                      )}
                      <span>{formatTimeShort(msg.timestamp)}</span>
                    </div>
                  </div>

                  {/* Readable Executive Brief or Cleanly Rendered Markdown */}
                  {isInitialCheckoutBrief(msg.content) ? (
                    <CheckoutExecutiveBrief
                      dependencyChain={msg.id === lastAssistantId ? dependencyChain : undefined}
                      episodicRecall={msg.id === lastAssistantId ? episodicRecall : undefined}
                      controlVerification={
                        msg.id === lastAssistantId ? controlVerification : undefined
                      }
                      onRunBaselineCheck={
                        msg.id === lastAssistantId ? onRunBaselineCheck : undefined
                      }
                    />
                  ) : (
                    <div className="space-y-6">
                      {msg.id === lastAssistantId && (
                        <CollapsibleContextSection
                          dependencyChain={dependencyChain}
                          episodicRecall={episodicRecall}
                        />
                      )}

                      <IncidentMarkdown content={msg.content} />

                      {msg.id === lastAssistantId && onRunBaselineCheck && (
                        <div className="space-y-2.5 border-t border-white/[0.06] pt-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans text-xs font-medium text-[#71717a]">
                              Verify Before Promote
                            </span>
                            <button
                              type="button"
                              onClick={onRunBaselineCheck}
                              className="inline-flex items-center rounded-md bg-white/[0.06] px-3 py-1 font-sans text-xs font-medium text-[#f4f4f5] transition-colors hover:bg-white/[0.1]"
                            >
                              {controlVerification
                                ? 'Re-run Baseline Check'
                                : 'Run Baseline Check'}
                            </button>
                          </div>
                          {controlVerification && (
                            <ControlVerificationPanel result={controlVerification} />
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Telemetry Sparkline */}
                  {showSparkline && session && (
                    <div className="pt-1">
                      <TelemetrySparkline session={session} />
                    </div>
                  )}

                  {/* Grounded Citation Chips */}
                  {msg.citations.length > 0 && (
                    <div className="space-y-2.5 border-t border-white/[0.06] pt-5">
                      <span className="block font-sans text-xs font-medium text-[#71717a]">
                        Cited evidence
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {msg.citations.map((cit, idx) => {
                          const isSelected = selectedCitationId === cit.id;
                          return (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => onOpenCitation(cit.id)}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-sans text-xs tabular-nums transition-colors duration-150',
                                isSelected
                                  ? 'bg-white/[0.12] text-[#f4f4f5]'
                                  : 'bg-white/[0.04] text-[#a1a1aa] hover:bg-white/[0.08] hover:text-[#f4f4f5]'
                              )}
                            >
                              <span className="text-[#71717a]">[{idx + 1}]</span>
                              <span>
                                {cit.fileName} · L{cit.startLine}–{cit.endLine}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}

            {isAnalyzing && (
              <div className="flex items-center gap-2.5 rounded-xl bg-[#131316] px-5 py-4 font-sans text-xs text-[#d4d4d8]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f4f4f5]" />
                <span>Analyzing logs, correlating runbooks, and verifying line citations...</span>
              </div>
            )}

            {!isAnalyzing && followupPrompts.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <span className="block font-sans text-xs font-medium text-[#71717a]">
                  Suggested follow-ups
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {followupPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onSendQuery(prompt)}
                      className="rounded-full bg-white/[0.03] px-3.5 py-1.5 text-left font-sans text-xs text-[#a1a1aa] transition-colors duration-150 hover:bg-white/[0.07] hover:text-[#f4f4f5]"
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
        onClose={onToggleDrawer}
      />

      {/* Centered Bottom Prompt Composer (hidden on Welcome screen since centered composer is already active) */}
      {!isWelcomeIdle && (
        <div className="min-w-0 shrink-0 border-t border-white/[0.06] bg-[#0e0e11] px-4 py-3">
          <div className="mx-auto w-full min-w-0 max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-sans text-[11px] text-[#71717a]">Sample logs:</span>
              {CUSTOM_LOG_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => onRunSampleLog(sample)}
                  className="rounded-md bg-white/[0.04] px-2 py-0.5 font-sans text-[11px] text-[#a1a1aa] transition-colors duration-150 hover:bg-white/[0.08] hover:text-[#f4f4f5] disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex w-full min-w-0 items-end gap-2 rounded-xl border border-white/[0.08] bg-[#141417] px-3.5 py-2 transition-colors duration-150 focus-within:border-white/[0.16]"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                disabled={isAnalyzing}
                placeholder="Ask a follow-up question, verify root cause, or inspect another failure..."
                className="max-h-28 min-h-[24px] min-w-0 flex-1 resize-none bg-transparent font-sans text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none disabled:opacity-60"
              />

              <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                <span className="shrink-0 whitespace-nowrap font-sans text-[11px] text-[#71717a] tabular-nums">
                  {documentCount} docs
                </span>
                <button
                  type="submit"
                  disabled={!input.trim() || isAnalyzing}
                  aria-label="Run incident query"
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40',
                    input.trim() && !isAnalyzing
                      ? 'bg-[#f4f4f5] text-[#0c0c0d] hover:bg-white'
                      : 'bg-white/[0.06] text-[#71717a]'
                  )}
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COE Preview Modal */}
      {coePreviewOpen && session && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCoePreviewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Correction of Errors Markdown Preview"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#141416] shadow-2xl"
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
                  className="rounded p-1 text-[#71717a] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
                  aria-label="Close COE preview modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#0c0c0d] p-4">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setWebhookModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Send COE to Webhook"
        >
          <form
            onSubmit={handleDispatchWebhook}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-white/[0.08] bg-[#141416] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-sans text-xs font-medium text-[#f4f4f5]">
                Send COE Report to Webhook
              </span>
              <button
                type="button"
                onClick={() => setWebhookModalOpen(false)}
                className="rounded p-1 text-[#71717a] hover:bg-white/[0.06] hover:text-[#f4f4f5]"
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
              className="w-full rounded-md border border-white/[0.08] bg-[#0c0c0d] px-3 py-2 font-mono text-xs text-[#f4f4f5] placeholder:text-[#71717a] focus:border-white/[0.2] focus:outline-none"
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
