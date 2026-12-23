'use client';

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import { CitationDrawer } from '@/components/incident/CitationDrawer';
import { TelemetrySparkline } from '@/components/incident/TelemetrySparkline';
import {
  Badge,
  IncidentStatusBadge,
  SeverityBadge,
  VerdictBadge,
} from '@/components/ui/Badge';
import { DEMO_DOCUMENTS, DemoScenarioId } from '@/data/demoIncident';
import { CUSTOM_LOG_SAMPLES, CustomLogSample } from '@/data/sampleLogs';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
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
  isAnalyzing: boolean;
  documentCount: number;
  totalLines: number;
  documents?: KnowledgeDocument[];
  followupPrompts: string[];
  onSendQuery: (query: string) => Promise<void>;
  onUpdateStatus: (status: IncidentStatus) => Promise<void>;
  onOpenCitation: (citationId: string) => void;
  onInspectDocument?: (doc: KnowledgeDocument) => void;
  onToggleDrawer: () => void;
  onExportPostMortem: () => void;
  onLaunchScenario: (scenarioId: DemoScenarioId) => void;
  onRunSampleLog: (sample: CustomLogSample) => void;
}

const STATUS_OPTIONS: IncidentStatus[] = ['investigating', 'mitigated', 'resolved'];

const HIGHLIGHT_TOKEN_REGEX =
  /\b(PGPoolExhaustedError|JWKSFetchTimeout|OOMKilled|502|503|504|timeout|pool|v2\.18\.4|rollback|mitigation)\b/gi;

function pickHighSignalLine(doc: KnowledgeDocument): { lineNum: number; excerpt: string } {
  const lines = doc.content.split(/\r?\n/);
  const signalRx =
    /\b(ERROR|CRITICAL|PGPoolExhaustedError|JWKSFetchTimeout|OOMKilled|502|504|timeout|pool|v2\.18\.4|mitigation|rollback|seq_scan)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed && signalRx.test(trimmed)) {
      return { lineNum: i + 1, excerpt: trimmed };
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed) {
      return { lineNum: i + 1, excerpt: trimmed };
    }
  }

  return { lineNum: 1, excerpt: doc.summary || doc.fileName };
}

function renderHighlightedSnippet(text: string) {
  const clipped = text.length > 108 ? `${text.slice(0, 105)}...` : text;
  const parts = clipped.split(HIGHLIGHT_TOKEN_REGEX);

  return parts.map((part, idx) => {
    const lower = part.toLowerCase();
    if (
      lower === '502' ||
      lower === '503' ||
      lower === '504' ||
      lower === 'pgpoolexhaustederror' ||
      lower === 'oomkilled' ||
      lower === 'jwksfetchtimeout'
    ) {
      return (
        <span
          key={idx}
          className="rounded-[3px] border border-rose-500/30 bg-rose-500/15 px-1 py-0 text-rose-300"
        >
          {part}
        </span>
      );
    }
    if (lower === 'timeout' || lower === 'pool') {
      return (
        <span
          key={idx}
          className="rounded-[3px] border border-amber-500/30 bg-amber-500/15 px-1 py-0 text-amber-300"
        >
          {part}
        </span>
      );
    }
    if (lower === 'v2.18.4' || lower === 'rollback' || lower === 'mitigation') {
      return (
        <span
          key={idx}
          className="rounded-[3px] border border-sky-400/30 bg-sky-400/15 px-1 py-0 text-sky-300"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function IncidentChat({
  workspace,
  session,
  messages,
  allCitations,
  selectedCitationId,
  citationFocusSeq,
  isDrawerOpen,
  isAnalyzing,
  documentCount,
  totalLines,
  documents,
  followupPrompts,
  onSendQuery,
  onUpdateStatus,
  onOpenCitation,
  onInspectDocument,
  onToggleDrawer,
  onExportPostMortem,
  onLaunchScenario,
  onRunSampleLog,
}: IncidentChatProps) {
  const [input, setInput] = useState('');
  const [coePreviewOpen, setCoePreviewOpen] = useState(false);
  const [coeCopied, setCoeCopied] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookFormat, setWebhookFormat] = useState<
    'auto' | 'slack' | 'discord' | 'telegram' | 'generic'
  >('auto');
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  const previewRows = useMemo(() => {
    const sourceDocs = documents && documents.length > 0 ? documents : DEMO_DOCUMENTS;
    return sourceDocs.slice(0, 4).map((doc) => ({
      doc,
      ...pickHighSignalLine(doc),
    }));
  }, [documents]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isAnalyzing, citationFocusSeq]);

  useEffect(() => {
    if (!coePreviewOpen) return;
    function handleEsc(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setCoePreviewOpen(false);
      }
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [coePreviewOpen]);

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
      const markdown = buildPostMortemMarkdown(session, workspace, allCitations);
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

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#090b0f]">
      {/* Sub-header */}
      <div className="relative flex h-10 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-slate-400/[0.14] bg-[#0f131a]/65 px-3 lg:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate text-xs font-semibold text-[#f8fafc]">
            {session ? session.title : 'Incident Console'}
          </span>
          {session && (
            <div className="hidden sm:flex items-center gap-1.5">
              <SeverityBadge severity={session.severity} />
              <VerdictBadge verdict={session.verdict} />
              <IncidentStatusBadge status={session.status} />
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {session && (
            <div className="hidden xl:flex items-center rounded border border-slate-400/[0.14] bg-[#090b0f] p-0.5">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => void onUpdateStatus(status)}
                  className={cn(
                    'rounded-[3px] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] transition-colors duration-150',
                    session.status === status
                      ? 'bg-[#151b26] text-[#f8fafc]'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  {status}
                </button>
              ))}
            </div>
          )}

          {session && (
            <button
              type="button"
              onClick={() => setCoePreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-slate-400/[0.16] bg-[#0f131a] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-slate-200 transition-colors duration-150 hover:border-slate-400/[0.3] hover:bg-[#151b26]"
              title="Preview generated Correction of Errors (COE) Markdown"
            >
              <FileText className="h-3 w-3 text-slate-400" />
              <span className="hidden sm:inline">Preview COE</span>
            </button>
          )}

          {session && (
            <button
              type="button"
              onClick={onExportPostMortem}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-slate-400/[0.16] bg-[#0f131a] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-slate-200 transition-colors duration-150 hover:border-slate-400/[0.3] hover:bg-[#151b26]"
              title="Export Correction of Errors (COE) Markdown report"
            >
              <Download className="h-3 w-3 text-slate-400" />
              <span className="hidden sm:inline">Export COE</span>
            </button>
          )}

          {session && (
            <button
              type="button"
              onClick={() => {
                setWebhookOpen((v) => !v);
                setDispatchResult(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] transition-colors duration-150',
                webhookOpen
                  ? 'border-sky-400/45 bg-[#151b26] text-sky-200'
                  : 'border-slate-400/[0.16] bg-[#0f131a] text-slate-200 hover:border-slate-400/[0.3] hover:bg-[#151b26]'
              )}
              title="Send COE summary to Slack, Discord, Telegram, or JSON webhook"
            >
              <Send className="h-3 w-3 text-slate-400" />
              <span className="hidden md:inline">Send COE to Webhook</span>
              <span className="md:hidden">Webhook</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDrawer}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] tabular-nums transition-colors duration-150',
              isDrawerOpen
                ? 'border-sky-400/45 bg-[#151b26] text-[#f8fafc]'
                : 'border-slate-400/[0.16] bg-[#0f131a] text-slate-300 hover:border-slate-400/[0.3] hover:bg-[#151b26] hover:text-[#f8fafc]'
            )}
          >
            <BookOpen className="h-3 w-3" />
            <span>Sources ({allCitations.length})</span>
          </button>
        </div>

        {webhookOpen && session && (
          <form
            onSubmit={handleDispatchWebhook}
            className="absolute right-4 top-11 z-30 w-80 rounded-md border border-slate-400/[0.2] bg-[#0f131a] p-3.5 shadow-xl space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#f8fafc]">
                Send COE to Webhook
              </span>
              <button
                type="button"
                onClick={() => setWebhookOpen(false)}
                className="rounded p-0.5 text-slate-400 hover:bg-[#151b26] hover:text-slate-100"
                aria-label="Close webhook dispatch popover"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <input
              type="url"
              required
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full rounded border border-slate-400/[0.18] bg-[#090b0f] px-2.5 py-1.5 font-mono text-[11px] text-[#f8fafc] placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2">
              <select
                value={webhookFormat}
                onChange={(e) =>
                  setWebhookFormat(
                    e.target.value as 'auto' | 'slack' | 'discord' | 'telegram' | 'generic'
                  )
                }
                aria-label="Webhook payload format"
                className="rounded border border-slate-400/[0.18] bg-[#090b0f] px-2 py-1 font-mono text-[10px] text-slate-300 focus:border-sky-400/50 focus:outline-none"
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
                className="inline-flex items-center gap-1.5 rounded border border-sky-400/45 bg-sky-400/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-sky-200 transition-colors duration-150 hover:bg-sky-400/25 disabled:opacity-50"
              >
                {isDispatching ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>{isDispatching ? 'Sending...' : 'Dispatch COE'}</span>
              </button>
            </div>

            {dispatchResult && (
              <div
                className={cn(
                  'flex items-center gap-1.5 rounded border px-2 py-1.5 font-mono text-[10px] tabular-nums',
                  dispatchResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-400'
                    : 'border-rose-500/30 bg-rose-500/[0.08] text-rose-400'
                )}
              >
                {dispatchResult.ok && <Check className="h-3 w-3 shrink-0" />}
                <span className="truncate">{dispatchResult.message}</span>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 overflow-y-auto px-4 py-2 lg:px-5">
        {messages.length === 0 ? (
          <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-2">
            {/* Compact Utility Workspace Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/[0.14] pb-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-400 tabular-nums">
                <span className="font-semibold text-[#f8fafc]">
                  {workspace?.name ?? 'default-workspace'}
                </span>
                <span className="text-slate-600">·</span>
                <span>{documentCount} artifacts</span>
                <span className="text-slate-600">·</span>
                <span>{totalLines} indexed lines</span>
              </div>
              <Badge variant="emerald">Fail-closed validator</Badge>
            </div>

            {/* 3-Second Clarity Flow Strip */}
            <div className="space-y-1.5">
              <p className="font-sans text-[11.5px] leading-snug text-slate-300">
                Every root-cause claim is checked against exact source line IDs. If evidence is
                missing, it stops instead of guessing.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-1 rounded-md border border-slate-400/[0.14] bg-[#0f131a] px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-1.5 py-0.5">
                  <span className="text-sky-400">1.</span>
                  <span>Logs &amp; Runbooks</span>
                </span>
                <span className="text-slate-600">→</span>
                <span className="inline-flex items-center gap-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-1.5 py-0.5">
                  <span className="text-sky-400">2.</span>
                  <span>5-Stage Trace</span>
                </span>
                <span className="text-slate-600">→</span>
                <span className="inline-flex items-center gap-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-1.5 py-0.5">
                  <span className="text-emerald-400">3.</span>
                  <span>Line-Verified Citations</span>
                </span>
                <span className="text-slate-600">→</span>
                <span className="inline-flex items-center gap-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-1.5 py-0.5">
                  <span className="text-amber-400">4.</span>
                  <span>Honest Refutation / COE</span>
                </span>
              </div>
            </div>

            {/* 2-Column Semantic Scenario Grid */}
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {/* Scenario 01: Grounded Checkout 502 (Primary Action + Rose Fault Bar) */}
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('checkout-502')}
                className="group flex flex-col justify-between rounded-md border border-slate-400/[0.14] border-l-[3px] border-l-rose-500 bg-[#0f131a] p-2.5 text-left transition-colors duration-150 hover:border-slate-400/[0.26] hover:bg-[#151b26] disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-semibold text-[#f8fafc] tabular-nums">
                      01 / Checkout 502 · PgBouncer
                    </span>
                    <Badge variant="red">SEV-1</Badge>
                  </div>

                  <div className="mt-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-emerald-400">
                    PASS CASE · GROUNDED ROOT CAUSE
                  </div>

                  <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-[13px] font-semibold text-rose-400">18.4% 5xx</span>
                    <span className="text-[12px] font-semibold text-emerald-400">
                      98% evidence score
                    </span>
                  </div>

                  <div className="mt-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-2 py-1">
                    <svg
                      viewBox="0 0 220 36"
                      className="h-7 w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <line x1="4" y1="31" x2="216" y2="31" stroke="#1e293b" strokeWidth="1" />
                      <line
                        x1="92"
                        y1="3"
                        x2="92"
                        y2="31"
                        stroke="#475569"
                        strokeWidth="1"
                        strokeDasharray="2.5 2"
                      />
                      <text
                        x="96"
                        y="10"
                        fill="#94a3b8"
                        fontSize="7.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        v2.18.4
                      </text>
                      <polyline
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,29 36,29 68,27 92,25 114,15 144,10 178,7 214,5"
                      />
                      <circle cx="214" cy="5" r="2.2" fill="#f43f5e" />
                    </svg>
                  </div>

                  <p className="mt-1 truncate font-sans text-[11px] text-slate-400">
                    Ingress 502 timeouts, PgBouncer runbook, v2.18.4 telemetry
                  </p>
                </div>

                <div className="mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-[4px] border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300 transition-colors duration-150 group-hover:border-sky-400/65 group-hover:bg-sky-400/25 group-hover:text-sky-100">
                  <span>Run trace</span>
                  <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>

              {/* Scenario 02: Auth 504 Refuted (Amber Caution Bar) */}
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
                className="group flex flex-col justify-between rounded-md border border-slate-400/[0.14] border-l-[3px] border-l-amber-500 bg-[#0f131a] p-2.5 text-left transition-colors duration-150 hover:border-slate-400/[0.26] hover:bg-[#151b26] disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-semibold text-[#f8fafc] tabular-nums">
                      02 / Auth 504 · Refuted
                    </span>
                    <Badge variant="amber">INSUFFICIENT</Badge>
                  </div>

                  <div className="mt-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-amber-400">
                    REFUSAL CASE · MISSING EVIDENCE
                  </div>

                  <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-[13px] font-semibold text-emerald-400">24% DB Pool</span>
                    <span className="text-[12px] font-semibold text-amber-400">33% cap</span>
                  </div>

                  <div className="mt-1 rounded border border-slate-400/[0.12] bg-[#090b0f] px-2 py-1">
                    <svg
                      viewBox="0 0 220 36"
                      className="h-7 w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <line x1="4" y1="31" x2="216" y2="31" stroke="#1e293b" strokeWidth="1" />
                      <line
                        x1="4"
                        y1="13"
                        x2="216"
                        y2="13"
                        stroke="#334155"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                      <text
                        x="6"
                        y="10"
                        fill="#94a3b8"
                        fontSize="7.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        healthy baseline
                      </text>
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,22 38,21 74,22 110,21 148,22 184,21 214,21"
                      />
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeOpacity="0.45"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,27 38,26 74,27 110,26 148,27 184,26 214,26"
                      />
                    </svg>
                  </div>

                  <p className="mt-1 truncate font-sans text-[11px] text-slate-400">
                    Rules out DB/Redis saturation; halts on missing VPC/DNS logs
                  </p>
                </div>

                <div className="mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-[4px] border border-slate-400/[0.2] bg-[#090b0f] px-2 py-0.5 font-mono text-[11px] font-medium text-slate-200 transition-colors duration-150 group-hover:border-amber-400/50 group-hover:text-amber-300">
                  <span>Run refutation</span>
                  <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>
            </div>

            {/* Action-Driven Indexed Evidence Preview (Zero Dead Gap) */}
            <div className="min-w-0 overflow-hidden rounded-md border border-slate-400/[0.14] bg-[#0f131a]">
              <div className="flex items-center justify-between border-b border-slate-400/[0.14] bg-[#0f131a] px-3 py-1.5">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Indexed Artifacts
                </span>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {previewRows.length} files · {totalLines} lines ready
                </span>
              </div>

              <div className="divide-y divide-slate-400/[0.1]">
                {previewRows.map(({ doc, lineNum, excerpt }, idx) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      if (onInspectDocument) {
                        onInspectDocument(doc);
                      } else {
                        setInput(`Analyze ${doc.fileName} around line ${lineNum}`);
                      }
                    }}
                    className={cn(
                      'group flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left font-mono text-[11px] transition-colors duration-150 hover:bg-[#151b26]',
                      idx % 2 === 1 ? 'bg-[#121721]/65' : 'bg-[#0f131a]'
                    )}
                    title={`Inspect ${doc.fileName} starting at line ${lineNum}`}
                  >
                    <span className="w-8 shrink-0 rounded border border-slate-400/[0.16] bg-[#090b0f] px-1 py-0.5 text-center text-[10px] font-semibold text-slate-300 tabular-nums">
                      L{lineNum}
                    </span>
                    <span className="w-32 lg:w-36 shrink-0 truncate text-[11px] font-medium text-[#f8fafc] group-hover:text-sky-300">
                      {doc.fileName}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-400">
                      {renderHighlightedSnippet(excerpt)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const showSparkline =
                !isUser && !isAnalyzing && msg.id === lastAssistantId && session !== null;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'rounded-md border p-4 transition-colors duration-150',
                    isUser
                      ? 'border-slate-400/[0.18] bg-[#0f131a]'
                      : 'border-slate-400/[0.14] bg-[#0f131a]/60'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                      {isUser ? 'Operator Query' : 'OpsTrace Analysis'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>

                  <div className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-200">
                    {msg.content}
                  </div>

                  {showSparkline && session && <TelemetrySparkline session={session} />}

                  {msg.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-400/[0.12] pt-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-slate-400">
                        Citations:
                      </span>
                      {msg.citations.map((cit, idx) => {
                        const isSelected = selectedCitationId === cit.id;
                        return (
                          <button
                            key={cit.id}
                            type="button"
                            onClick={() => onOpenCitation(cit.id)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors duration-150',
                              isSelected
                                ? 'border-sky-400/60 bg-[#151b26] text-sky-200'
                                : 'border-slate-400/[0.16] bg-[#090b0f] text-slate-300 hover:border-sky-400/40 hover:bg-[#151b26] hover:text-[#f8fafc]'
                            )}
                          >
                            <span className="text-slate-500">[{idx + 1}]</span>
                            <span>
                              {cit.fileName}:L{cit.startLine}-{cit.endLine}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {isAnalyzing && (
              <div className="flex items-center gap-2.5 rounded-md border border-slate-400/[0.18] bg-[#0f131a] px-4 py-3 font-mono text-xs text-slate-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                <span>Running 5-stage log correlation and citation verification...</span>
              </div>
            )}

            {!isAnalyzing && followupPrompts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {followupPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void onSendQuery(prompt)}
                    className="rounded-[4px] border border-slate-400/[0.16] bg-[#0f131a] px-2.5 py-1 text-left font-sans text-[11px] text-slate-300 transition-colors duration-150 hover:border-sky-400/40 hover:bg-[#151b26] hover:text-[#f8fafc]"
                  >
                    {prompt}
                  </button>
                ))}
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

      {/* Prompt Composer */}
      <div className="shrink-0 border-t border-slate-400/[0.14] bg-[#0f131a]/65 px-4 py-2">
        <div className="mx-auto mb-1.5 flex max-w-3xl flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
            Sample logs:
          </span>
          {CUSTOM_LOG_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => onRunSampleLog(sample)}
              className="rounded-[4px] border border-slate-400/[0.2] bg-[#0f131a] px-2 py-0.5 font-mono text-[11px] font-medium text-slate-300 transition-colors duration-150 hover:border-sky-400/50 hover:bg-[#151b26] hover:text-sky-200 disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-end gap-2 rounded-md border border-slate-400/[0.18] bg-[#090b0f] px-3 py-1.5 transition-colors duration-150 focus-within:border-sky-400/60"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            disabled={isAnalyzing}
            placeholder="Query uploaded logs, verify root cause, or draft mitigation commands..."
            className="max-h-28 min-h-[24px] flex-1 resize-none bg-transparent font-sans text-xs text-[#f8fafc] placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
          />

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:inline font-mono text-[10px] text-slate-400 tabular-nums">
              {documentCount} docs
            </span>
            <button
              type="submit"
              disabled={!input.trim() || isAnalyzing}
              aria-label="Run incident query"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45',
                input.trim() && !isAnalyzing
                  ? 'border-sky-400/60 bg-sky-400/20 text-sky-200 hover:bg-sky-400/30 hover:text-white'
                  : 'border-slate-400/[0.18] bg-[#0f131a] text-slate-400'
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

      {coePreviewOpen && session && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCoePreviewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Correction of Errors Markdown Preview"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-slate-400/[0.2] bg-[#0f131a] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/[0.14] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-sky-400" />
                <span className="font-sans text-xs font-semibold text-[#f8fafc]">
                  Correction of Errors (COE) Preview
                </span>
                <VerdictBadge verdict={session.verdict} />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyCoe(buildPostMortemMarkdown(session, workspace, allCitations))
                  }
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-sky-400/45 bg-sky-400/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-sky-200 transition-colors duration-150 hover:border-sky-400/70 hover:bg-sky-400/25"
                >
                  {coeCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-sky-300" />
                      <span>Copy Markdown</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onExportPostMortem}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-slate-400/[0.18] bg-[#090b0f] px-2.5 py-1 font-mono text-[10px] font-medium text-slate-200 transition-colors duration-150 hover:border-slate-400/[0.3] hover:bg-[#151b26]"
                >
                  <Download className="h-3 w-3 text-slate-400" />
                  <span>Download .md</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoePreviewOpen(false)}
                  className="rounded p-1 text-slate-400 hover:bg-[#151b26] hover:text-slate-100"
                  aria-label="Close COE preview modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#090b0f] p-4">
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                {buildPostMortemMarkdown(session, workspace, allCitations)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
