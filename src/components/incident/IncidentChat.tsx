'use client';

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  Loader2,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import { CitationDrawer } from '@/components/incident/CitationDrawer';
import { TelemetrySparkline } from '@/components/incident/TelemetrySparkline';
import {
  IncidentStatusBadge,
  SeverityBadge,
  VerdictBadge,
} from '@/components/ui/Badge';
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
  documents?: KnowledgeDocument[];
  selectedDocumentId?: string | null;
  followupPrompts: string[];
  onSendQuery: (query: string) => Promise<void>;
  onUpdateStatus: (status: IncidentStatus) => Promise<void>;
  onOpenCitation: (citationId: string) => void;
  onReturnToLogs?: () => void;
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
  documents,
  selectedDocumentId,
  followupPrompts,
  onSendQuery,
  onUpdateStatus,
  onOpenCitation,
  onReturnToLogs,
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

  const activeDoc = useMemo(() => {
    const list = documents ?? [];
    if (list.length === 0) return null;
    if (selectedDocumentId) {
      const matched = list.find((d) => d.id === selectedDocumentId);
      if (matched) return matched;
    }
    return list[0] ?? null;
  }, [documents, selectedDocumentId]);

  const activeDocLines = useMemo(() => {
    if (!activeDoc) return [];
    return activeDoc.content.split(/\r?\n/);
  }, [activeDoc]);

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

  const isLogViewerIdle = messages.length === 0;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#0c0c0d]">
      {/* Workbench Action Header */}
      {isLogViewerIdle ? (
        <div className="flex h-11 min-w-0 shrink-0 items-center justify-between gap-3 border-b border-[#26262a] bg-[#141416] px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
            <span className="truncate font-mono text-xs font-medium text-[#f4f4f5]">
              {activeDoc ? activeDoc.fileName : 'No artifact selected'}
            </span>
            {activeDoc && (
              <span className="shrink-0 font-mono text-[11px] text-[#71717a] tabular-nums">
                {activeDocLines.length} lines
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('auth-timeout-ambiguous')}
              className="inline-flex items-center whitespace-nowrap rounded-[5px] border border-[#26262a] bg-[#1c1c20] px-2.5 py-1 font-sans text-xs font-medium text-[#f4f4f5] transition-colors duration-150 hover:border-[#3f3f46] hover:bg-[#232328] disabled:opacity-50"
            >
              Run Auth 504 (Refusal)
            </button>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => onLaunchScenario('checkout-502')}
              className="inline-flex items-center whitespace-nowrap rounded-[5px] bg-[#f4f4f5] px-3 py-1 font-sans text-xs font-medium text-[#0c0c0d] transition-colors duration-150 hover:bg-white disabled:opacity-50"
            >
              Run Checkout 502
            </button>
          </div>
        </div>
      ) : (
        <div className="relative flex h-11 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-[#26262a] bg-[#141416] px-3 lg:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {onReturnToLogs && (
              <button
                type="button"
                onClick={onReturnToLogs}
                title="Back to raw artifact viewer"
                className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2 py-1 font-sans text-[11px] text-[#a1a1aa] transition-colors duration-150 hover:border-[#3f3f46] hover:text-[#f4f4f5]"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Logs</span>
              </button>
            )}
            <Terminal className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
            <span className="truncate font-sans text-xs font-medium text-[#f4f4f5]">
              {session ? session.title : 'Incident Analysis'}
            </span>
            {session && (
              <div className="hidden xl:flex items-center gap-1.5">
                <SeverityBadge severity={session.severity} />
                <VerdictBadge verdict={session.verdict} />
                <IncidentStatusBadge status={session.status} />
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {session && (
              <div className="hidden 2xl:flex items-center rounded-[4px] border border-[#26262a] bg-[#0c0c0d] p-0.5">
                {STATUS_OPTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => void onUpdateStatus(status)}
                    className={cn(
                      'rounded-[3px] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.04em] transition-colors duration-150',
                      session.status === status
                        ? 'bg-[#1c1c20] text-[#f4f4f5]'
                        : 'text-[#71717a] hover:text-[#a1a1aa]'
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
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#26262a] bg-[#1c1c20] px-2 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:border-[#3f3f46]"
                title="Preview generated Correction of Errors (COE) Markdown"
              >
                <FileText className="h-3 w-3 text-[#a1a1aa]" />
                <span className="hidden sm:inline">Preview COE</span>
              </button>
            )}

            {session && (
              <button
                type="button"
                onClick={onExportPostMortem}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#26262a] bg-[#1c1c20] px-2 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:border-[#3f3f46]"
                title="Export Correction of Errors (COE) Markdown report"
              >
                <Download className="h-3 w-3 text-[#a1a1aa]" />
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
                  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 py-1 font-sans text-[11px] font-medium transition-colors duration-150',
                  webhookOpen
                    ? 'border-[#3f3f46] bg-[#232328] text-[#f4f4f5]'
                    : 'border-[#26262a] bg-[#1c1c20] text-[#f4f4f5] hover:border-[#3f3f46]'
                )}
                title="Send COE summary to Slack, Discord, Telegram, or JSON webhook"
              >
                <Send className="h-3 w-3 text-[#a1a1aa]" />
                <span className="hidden md:inline">Webhook</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleDrawer}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.04em] tabular-nums transition-colors duration-150',
                isDrawerOpen
                  ? 'border-[#f4f4f5]/40 bg-[#1c1c20] text-[#f4f4f5]'
                  : 'border-[#26262a] bg-[#0c0c0d] text-[#a1a1aa] hover:border-[#3f3f46] hover:text-[#f4f4f5]'
              )}
            >
              <BookOpen className="h-3 w-3" />
              <span>Sources ({allCitations.length})</span>
            </button>
          </div>

          {webhookOpen && session && (
            <form
              onSubmit={handleDispatchWebhook}
              className="absolute right-4 top-11 z-30 w-80 rounded-md border border-[#26262a] bg-[#141416] p-3.5 shadow-xl space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#f4f4f5]">
                  Send COE to Webhook
                </span>
                <button
                  type="button"
                  onClick={() => setWebhookOpen(false)}
                  className="rounded p-0.5 text-[#71717a] hover:bg-[#1c1c20] hover:text-[#f4f4f5]"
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
                className="w-full rounded border border-[#26262a] bg-[#0c0c0d] px-2.5 py-1.5 font-mono text-[11px] text-[#f4f4f5] placeholder:text-[#71717a] focus:border-[#3f3f46] focus:outline-none"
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
                  className="rounded border border-[#26262a] bg-[#0c0c0d] px-2 py-1 font-mono text-[10px] text-[#a1a1aa] focus:border-[#3f3f46] focus:outline-none"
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
                  className="inline-flex items-center gap-1.5 rounded bg-[#f4f4f5] px-2.5 py-1 font-sans text-[11px] font-medium text-[#0c0c0d] transition-colors duration-150 hover:bg-white disabled:opacity-50"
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
                      ? 'border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-400'
                      : 'border-rose-500/25 bg-rose-500/[0.06] text-rose-400'
                  )}
                >
                  {dispatchResult.ok && <Check className="h-3 w-3 shrink-0" />}
                  <span className="truncate">{dispatchResult.message}</span>
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* Main Content Area: Real Line-by-Line Log Viewer (Idle) or Incident Trace Messages */}
      <div className="min-w-0 flex-1 overflow-y-auto bg-[#0c0c0d]">
        {isLogViewerIdle ? (
          activeDoc ? (
            <div className="min-w-0 py-2 font-mono text-[12px] leading-[1.6]">
              {activeDocLines.map((line, index) => {
                const lineNum = index + 1;
                const isErrorLine = /\b(ERROR|CRITICAL|OOMKilled|502|504|PGPoolExhaustedError|JWKSFetchTimeout)\b/i.test(
                  line
                );
                return (
                  <div
                    key={`${activeDoc.id}-L${lineNum}`}
                    className={cn(
                      'flex min-w-0 items-baseline px-4 py-0.5 transition-colors hover:bg-[#141416]',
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
            <div className="flex h-full items-center justify-center px-6">
              <p className="font-sans text-xs text-[#71717a]">
                Upload a `.log`, `.md`, `.json`, or `.txt` artifact from the left sidebar to inspect lines and run analysis.
              </p>
            </div>
          )
        ) : (
          <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 lg:px-5">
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
                      ? 'border-[#26262a] bg-[#141416]'
                      : 'border-[#26262a] bg-[#111113]'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#71717a]">
                      {isUser ? 'Operator Query' : 'OpsTrace Analysis'}
                    </span>
                    <span className="font-mono text-[10px] text-[#71717a] tabular-nums">
                      {formatTimeShort(msg.timestamp)}
                    </span>
                  </div>

                  <div className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[#e4e4e7]">
                    {msg.content}
                  </div>

                  {showSparkline && session && <TelemetrySparkline session={session} />}

                  {msg.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#26262a] pt-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#71717a]">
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
                                ? 'border-[#f4f4f5]/50 bg-[#1c1c20] text-[#f4f4f5]'
                                : 'border-[#26262a] bg-[#0c0c0d] text-[#a1a1aa] hover:border-[#3f3f46] hover:bg-[#141416] hover:text-[#f4f4f5]'
                            )}
                          >
                            <span className="text-[#71717a]">[{idx + 1}]</span>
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
              <div className="flex items-center gap-2.5 rounded-md border border-[#26262a] bg-[#141416] px-4 py-3 font-mono text-xs text-[#e4e4e7]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f4f4f5]" />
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
                    className="rounded-[4px] border border-[#26262a] bg-[#141416] px-2.5 py-1 text-left font-sans text-[11px] text-[#a1a1aa] transition-colors duration-150 hover:border-[#3f3f46] hover:bg-[#1c1c20] hover:text-[#f4f4f5]"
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
      <div className="shrink-0 border-t border-[#26262a] bg-[#141416] px-4 py-2.5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#71717a]">
            Sample logs:
          </span>
          {CUSTOM_LOG_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => onRunSampleLog(sample)}
              className="rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2 py-0.5 font-mono text-[11px] text-[#a1a1aa] transition-colors duration-150 hover:border-[#3f3f46] hover:bg-[#1c1c20] hover:text-[#f4f4f5] disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-end gap-2 rounded-md border border-[#26262a] bg-[#0c0c0d] px-3 py-1.5 transition-colors duration-150 focus-within:border-[#3f3f46]"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            disabled={isAnalyzing}
            placeholder="Query uploaded logs, verify root cause, or draft mitigation commands..."
            className="max-h-28 min-h-[24px] flex-1 resize-none bg-transparent font-sans text-xs text-[#f4f4f5] placeholder:text-[#71717a] focus:outline-none disabled:opacity-60"
          />

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:inline font-mono text-[10px] text-[#71717a] tabular-nums">
              {documentCount} docs
            </span>
            <button
              type="submit"
              disabled={!input.trim() || isAnalyzing}
              aria-label="Run incident query"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40',
                input.trim() && !isAnalyzing
                  ? 'bg-[#f4f4f5] text-[#0c0c0d] hover:bg-white'
                  : 'border border-[#26262a] bg-[#141416] text-[#71717a]'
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
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-[#26262a] bg-[#141416] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26262a] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#a1a1aa]" />
                <span className="font-sans text-xs font-semibold text-[#f4f4f5]">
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#f4f4f5] px-2.5 py-1 font-sans text-[11px] font-medium text-[#0c0c0d] transition-colors duration-150 hover:bg-white"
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2.5 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:border-[#3f3f46]"
                >
                  <Download className="h-3 w-3 text-[#a1a1aa]" />
                  <span>Download .md</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCoePreviewOpen(false)}
                  className="rounded p-1 text-[#71717a] hover:bg-[#1c1c20] hover:text-[#f4f4f5]"
                  aria-label="Close COE preview modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#0c0c0d] p-4">
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#d4d4d8]">
                {buildPostMortemMarkdown(session, workspace, allCitations)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
