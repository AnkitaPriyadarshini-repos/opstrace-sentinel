'use client';

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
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
import {
  Badge,
  IncidentStatusBadge,
  SeverityBadge,
  VerdictBadge,
} from '@/components/ui/Badge';
import { TelemetrySparkline } from '@/components/incident/TelemetrySparkline';
import { DemoScenarioId } from '@/data/demoIncident';
import { CUSTOM_LOG_SAMPLES, CustomLogSample } from '@/data/sampleLogs';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import { buildPostMortemMarkdown } from '@/lib/exportPostMortem';
import { cn, formatTimeShort } from '@/lib/utils';
import {
  CitationExcerpt,
  IncidentMessage,
  IncidentSession,
  IncidentStatus,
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
  followupPrompts: string[];
  onSendQuery: (query: string) => Promise<void>;
  onUpdateStatus: (status: IncidentStatus) => Promise<void>;
  onOpenCitation: (citationId: string) => void;
  onToggleDrawer: () => void;
  onExportPostMortem: () => void;
  onLaunchScenario: (scenarioId: DemoScenarioId) => void;
  onRunSampleLog: (sample: CustomLogSample) => void;
}

const STATUS_OPTIONS: IncidentStatus[] = ['investigating', 'mitigated', 'resolved'];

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
  followupPrompts,
  onSendQuery,
  onUpdateStatus,
  onOpenCitation,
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
  const [webhookFormat, setWebhookFormat] = useState<'auto' | 'slack' | 'discord' | 'telegram' | 'generic'>('auto');
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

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
    <div className="flex min-h-0 flex-1 flex-col bg-[#09090B]">
      {/* Sub-header */}
      <div className="relative flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#09090B] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          <span className="truncate text-xs font-medium text-zinc-100">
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
            <div className="hidden xl:flex items-center rounded border border-zinc-800 bg-[#0F0F12] p-0.5">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => void onUpdateStatus(status)}
                  className={cn(
                    'rounded-[3px] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] transition-colors duration-150',
                    session.status === status
                      ? 'bg-[#18181B] text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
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
              className="inline-flex items-center gap-1.5 rounded border border-zinc-800 bg-[#0F0F12] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-zinc-300 transition-colors duration-150 hover:border-zinc-700 hover:bg-[#18181B] hover:text-zinc-100"
              title="Preview generated Correction of Errors (COE) Markdown"
            >
              <FileText className="h-3 w-3 text-zinc-400" />
              <span className="hidden sm:inline">Preview COE</span>
            </button>
          )}

          {session && (
            <button
              type="button"
              onClick={onExportPostMortem}
              className="inline-flex items-center gap-1.5 rounded border border-zinc-800 bg-[#0F0F12] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-zinc-300 transition-colors duration-150 hover:border-zinc-700 hover:bg-[#18181B] hover:text-zinc-100"
              title="Export Correction of Errors (COE) Markdown report"
            >
              <Download className="h-3 w-3 text-zinc-400" />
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
                'inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] transition-colors duration-150',
                webhookOpen
                  ? 'border-zinc-600 bg-[#18181B] text-zinc-100'
                  : 'border-zinc-800 bg-[#0F0F12] text-zinc-300 hover:border-zinc-700 hover:bg-[#18181B] hover:text-zinc-100'
              )}
              title="Send COE summary to Slack, Discord, Telegram, or JSON webhook"
            >
              <Send className="h-3 w-3 text-zinc-400" />
              <span className="hidden md:inline">Send COE to Webhook</span>
              <span className="md:hidden">Webhook</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDrawer}
            className={cn(
              'inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] tabular-nums transition-colors duration-150',
              isDrawerOpen
                ? 'border-zinc-600 bg-[#18181B] text-zinc-100'
                : 'border-zinc-800 bg-[#0F0F12] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            )}
          >
            <BookOpen className="h-3 w-3" />
            <span>Sources ({allCitations.length})</span>
          </button>
        </div>

        {webhookOpen && session && (
          <form
            onSubmit={handleDispatchWebhook}
            className="absolute right-4 top-12 z-30 w-80 rounded-md border border-zinc-800 bg-[#0F0F12] p-3.5 shadow-xl space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-200">
                Send COE to Webhook
              </span>
              <button
                type="button"
                onClick={() => setWebhookOpen(false)}
                className="rounded p-0.5 text-zinc-500 hover:bg-[#18181B] hover:text-zinc-200"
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
              className="w-full rounded border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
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
                className="rounded border border-zinc-800 bg-[#09090B] px-2 py-1 font-mono text-[10px] text-zinc-300 focus:border-zinc-600 focus:outline-none"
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
                className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-[#18181B] px-2.5 py-1 font-mono text-[10px] font-medium text-zinc-100 transition-colors duration-150 hover:border-zinc-500 disabled:opacity-50"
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
                    ? 'border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-400'
                    : 'border-rose-500/30 bg-rose-500/[0.07] text-rose-400'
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
      <div className="flex-1 overflow-y-auto px-5 py-4 lg:px-8">
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center py-1">
            {/* Quiet Workspace Telemetry Line */}
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500 tabular-nums">
              <span className="text-zinc-300">{workspace?.name ?? 'default-workspace'}</span>
              <span>/</span>
              <span>{documentCount} artifacts</span>
              <span>·</span>
              <span>{totalLines} indexed lines</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Fail-closed validator active
              </span>
            </div>

            {/* Authoritative Swiss-Grid Header */}
            <div className="mb-4">
              <h1 className="font-sans text-[28px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-50">
                Deterministic Incident Forensics.
              </h1>
              <p className="mt-1.5 max-w-xl font-sans text-[14px] leading-relaxed text-zinc-400">
                Five-stage causal analysis with fail-closed citation verification and honest
                refutation.
              </p>
            </div>

            {/* 2-Column Hairline-Divided Scenario Grid */}
            <div className="grid grid-cols-1 overflow-hidden rounded-md border border-zinc-800 bg-[#0F0F12] divide-y divide-zinc-800 md:grid-cols-2 md:divide-x md:divide-y-0">
              {/* Scenario 01: Grounded Checkout 502 */}
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('checkout-502')}
                className="group flex flex-col justify-between p-4 text-left transition-colors duration-150 hover:bg-[#18181B] disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate font-mono text-[11px] font-medium text-zinc-400 tabular-nums">
                      01 / Checkout 502 · PgBouncer
                    </span>
                    <Badge variant="red">SEV-1</Badge>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                    <span className="font-medium text-rose-400">18.4% 5xx</span>
                    <span className="text-zinc-400">98% conf.</span>
                  </div>

                  {/* Refined Hairline Sparkline with v2.18.4 deploy tick */}
                  <div className="mt-2.5 rounded border border-zinc-800/80 bg-[#09090B] px-2.5 py-1.5">
                    <svg
                      viewBox="0 0 220 46"
                      className="h-10 w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <line x1="4" y1="40" x2="216" y2="40" stroke="#27272A" strokeWidth="1" />
                      <line
                        x1="92"
                        y1="4"
                        x2="92"
                        y2="40"
                        stroke="#52525B"
                        strokeWidth="1"
                        strokeDasharray="2.5 2"
                      />
                      <text
                        x="96"
                        y="11"
                        fill="#71717A"
                        fontSize="7.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        v2.18.4
                      </text>
                      <polyline
                        fill="none"
                        stroke="#EF4444"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,38 36,38 68,36 92,33 114,20 144,13 178,9 214,6"
                      />
                      <circle cx="214" cy="6" r="2" fill="#EF4444" />
                    </svg>
                  </div>

                  <p className="mt-2.5 min-h-[2.25rem] font-sans text-xs leading-relaxed text-zinc-400">
                    Correlates ingress 502 timeouts, PgBouncer pool runbook, and v2.18.4 telemetry.
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-1.5 font-mono text-[11px] font-medium text-zinc-300 transition-colors duration-150 group-hover:text-zinc-50">
                  <span>Run trace</span>
                  <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>

              {/* Scenario 02: Auth 504 Refuted / Insufficient Evidence */}
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
                className="group flex flex-col justify-between p-4 text-left transition-colors duration-150 hover:bg-[#18181B] disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate font-mono text-[11px] font-medium text-zinc-400 tabular-nums">
                      02 / Auth 504 · Refuted
                    </span>
                    <Badge variant="amber">INSUFFICIENT</Badge>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                    <span className="font-medium text-emerald-400">24% DB Pool</span>
                    <span className="text-zinc-400">33% cap</span>
                  </div>

                  {/* Calm Flat Baseline Sparkline */}
                  <div className="mt-2.5 rounded border border-zinc-800/80 bg-[#09090B] px-2.5 py-1.5">
                    <svg
                      viewBox="0 0 220 46"
                      className="h-10 w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <line x1="4" y1="40" x2="216" y2="40" stroke="#27272A" strokeWidth="1" />
                      <line
                        x1="4"
                        y1="18"
                        x2="216"
                        y2="18"
                        stroke="#27272A"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                      <text
                        x="6"
                        y="13"
                        fill="#71717A"
                        fontSize="7.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        healthy baseline
                      </text>
                      <polyline
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,29 38,28 74,29 110,27 148,28 184,27 214,28"
                      />
                      <polyline
                        fill="none"
                        stroke="#10B981"
                        strokeOpacity="0.45"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="4,35 38,34 74,35 110,34 148,35 184,34 214,34"
                      />
                    </svg>
                  </div>

                  <p className="mt-2.5 min-h-[2.25rem] font-sans text-xs leading-relaxed text-zinc-400">
                    Disproves DB pool and Redis saturation against healthy metrics; halts for missing
                    VPC/DNS logs.
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-1.5 font-mono text-[11px] font-medium text-zinc-300 transition-colors duration-150 group-hover:text-zinc-50">
                  <span>Run refutation</span>
                  <ArrowRight className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                </div>
              </button>
            </div>

            {/* 3-Column System Guarantees Bar */}
            <div className="mt-3 grid grid-cols-1 overflow-hidden rounded-md border border-zinc-800 bg-[#09090B] divide-y divide-zinc-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-2.5">
                <div className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-zinc-200">
                  Fail-Closed Validator
                </div>
                <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-500">
                  Rejects hallucinated line refs live
                </p>
              </div>
              <div className="px-4 py-2.5">
                <div className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-zinc-200">
                  Evidence-Computed Confidence
                </div>
                <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-500">
                  Formulaic scoring, never vibes
                </p>
              </div>
              <div className="px-4 py-2.5">
                <div className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-zinc-200">
                  One-Click COE Export
                </div>
                <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-500">
                  Audit-ready Markdown post-mortem
                </p>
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
                      ? 'border-zinc-800 bg-[#0F0F12]'
                      : 'border-zinc-800/90 bg-[#09090B]'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-400">
                      {isUser ? 'Operator Query' : 'OpsTrace Forensics'}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>

                  <div className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-zinc-200">
                    {msg.content}
                  </div>

                  {showSparkline && session && <TelemetrySparkline session={session} />}

                  {msg.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/80 pt-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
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
                                ? 'border-zinc-400 bg-[#18181B] text-zinc-50'
                                : 'border-zinc-800 bg-[#0F0F12] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                            )}
                          >
                            <span className="text-zinc-500">[{idx + 1}]</span>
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
              <div className="flex items-center gap-2.5 rounded-md border border-zinc-800 bg-[#0F0F12] px-4 py-3 font-mono text-xs text-zinc-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                <span>Executing 5-stage deterministic trace and fail-closed citation check...</span>
              </div>
            )}

            {!isAnalyzing && followupPrompts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {followupPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void onSendQuery(prompt)}
                    className="rounded-[4px] border border-zinc-800 bg-[#0F0F12] px-2.5 py-1 text-left font-sans text-[11px] text-zinc-400 transition-colors duration-150 hover:border-zinc-700 hover:bg-[#18181B] hover:text-zinc-200"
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

      {/* Prompt Composer */}
      <div className="shrink-0 border-t border-zinc-800/80 bg-[#09090B] px-4 py-2.5">
        <div className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
            Sample logs:
          </span>
          {CUSTOM_LOG_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => onRunSampleLog(sample)}
              className="rounded-[4px] border border-zinc-800 bg-[#0F0F12] px-2 py-0.5 font-mono text-[11px] text-zinc-400 transition-colors duration-150 hover:border-zinc-600 hover:bg-[#18181B] hover:text-zinc-100 disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-end gap-2 rounded-md border border-zinc-800 bg-[#0F0F12] px-3 py-2 transition-colors duration-150 focus-within:border-zinc-600"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            disabled={isAnalyzing}
            placeholder="Ask OpsTrace to correlate logs, verify hypotheses, or draft mitigation commands..."
            className="max-h-28 min-h-[24px] flex-1 resize-none bg-transparent font-sans text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
          />

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:inline font-mono text-[10px] text-zinc-500 tabular-nums">
              {documentCount} docs
            </span>
            <button
              type="submit"
              disabled={!input.trim() || isAnalyzing}
              aria-label="Run incident query"
              className="flex h-7 w-7 items-center justify-center rounded border border-zinc-700 bg-[#18181B] text-zinc-100 transition-colors duration-150 hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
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
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-zinc-800 bg-[#0F0F12] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-zinc-400" />
                <span className="font-sans text-xs font-semibold text-zinc-100">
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-zinc-700 bg-[#18181B] px-2.5 py-1 font-mono text-[10px] font-medium text-zinc-100 transition-colors duration-150 hover:border-zinc-500"
                >
                  {coeCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-zinc-400" />
                      <span>Copy Markdown</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onExportPostMortem}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-zinc-800 bg-[#09090B] px-2.5 py-1 font-mono text-[10px] font-medium text-zinc-300 transition-colors duration-150 hover:border-zinc-600 hover:text-zinc-100"
                >
                  <Download className="h-3 w-3 text-zinc-400" />
                  <span>Download .md</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoePreviewOpen(false)}
                  className="rounded p-1 text-zinc-500 hover:bg-[#18181B] hover:text-zinc-200"
                  aria-label="Close COE preview modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#09090B] p-4">
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-zinc-200">
                {buildPostMortemMarkdown(session, workspace, allCitations)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
