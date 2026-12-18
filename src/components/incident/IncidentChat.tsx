'use client';

import { useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Bot,
  Check,
  Copy,
  Download,
  FileSearch,
  Sparkles,
  User,
} from 'lucide-react';
import {
  Badge,
  IncidentStatusBadge,
  SeverityBadge,
} from '@/components/ui/Badge';
import { DEMO_FOLLOWUP_PROMPTS } from '@/data/demoIncident';
import { cn, formatTimeShort } from '@/lib/utils';
import {
  CitationExcerpt,
  IncidentMessage,
  IncidentSession,
  IncidentStatus,
} from '@/types/opstrace';
import { CitationDrawer } from './CitationDrawer';

interface IncidentChatProps {
  session: IncidentSession | null;
  messages: IncidentMessage[];
  allCitations: CitationExcerpt[];
  selectedCitationId: string | null;
  citationFocusSeq: number;
  isDrawerOpen: boolean;
  isAnalyzing: boolean;
  documentCount: number;
  onSendQuery: (query: string) => Promise<void>;
  onUpdateStatus: (status: IncidentStatus) => Promise<void>;
  onOpenCitation: (citationId: string) => void;
  onToggleDrawer: () => void;
  onExportPostMortem: () => void;
  onRunDemo: () => void;
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="my-2 overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1">
        <span className="font-mono text-[10px] text-zinc-500">command / snippet</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="flex items-center gap-1 font-mono text-[10px] text-zinc-400 hover:text-zinc-200"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 font-mono text-[11px] text-zinc-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

function MarkdownLite({ content }: { content: string }) {
  const blocks = content.split(/```(?:[a-zA-Z0-9_-]*)\n([\s\S]*?)```/g);

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-zinc-300">
      {blocks.map((segment, index) => {
        if (index % 2 === 1) {
          return <CodeBlock key={index} code={segment.trim()} />;
        }

        const lines = segment.split(/\r?\n/);
        return (
          <div key={index} className="space-y-1.5">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return null;

              if (trimmed.startsWith('### ')) {
                return (
                  <h3
                    key={lineIdx}
                    className="pt-1 text-xs font-semibold uppercase tracking-wider text-zinc-100"
                  >
                    {trimmed.slice(4)}
                  </h3>
                );
              }

              if (/^\d+\.\s/.test(trimmed) || trimmed.startsWith('- ')) {
                return (
                  <div key={lineIdx} className="flex gap-2 pl-1">
                    <span className="font-mono text-xs text-zinc-500">
                      {trimmed.startsWith('- ') ? '•' : trimmed.match(/^\d+\./)?.[0]}
                    </span>
                    <span className="flex-1">
                      {renderInlineFormatting(trimmed.replace(/^(-\s+|\d+\.\s+)/, ''))}
                    </span>
                  </div>
                );
              }

              return <p key={lineIdx}>{renderInlineFormatting(trimmed)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function IncidentChat({
  session,
  messages,
  allCitations,
  selectedCitationId,
  citationFocusSeq,
  isDrawerOpen,
  isAnalyzing,
  documentCount,
  onSendQuery,
  onUpdateStatus,
  onOpenCitation,
  onToggleDrawer,
  onExportPostMortem,
  onRunDemo,
}: IncidentChatProps) {
  const [input, setInput] = useState('');
  const formRef = useRef<HTMLFormElement | null>(null);
  const canExport = Boolean(session && session.traceSteps.length > 0 && !isAnalyzing);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isAnalyzing) return;
    setInput('');
    await onSendQuery(trimmed);
  }

  return (
    <section className="flex h-full min-w-[340px] flex-1 flex-col border-r border-zinc-800 bg-zinc-950 overflow-hidden">
      {/* Sub-header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-3 xl:px-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <FileSearch className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="truncate text-xs font-medium text-zinc-200">
            {session ? session.title : 'Incident Copilot'}
          </span>
          {session && <SeverityBadge severity={session.severity} />}
          {session && (
            <span className="hidden xl:inline-flex">
              <IncidentStatusBadge status={session.status} />
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {session && (
            <select
              value={session.status}
              onChange={(e) => void onUpdateStatus(e.target.value as IncidentStatus)}
              className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 font-mono text-[11px] text-zinc-300 focus:border-zinc-600 focus:outline-none"
              aria-label="Incident status"
            >
              <option value="investigating">investigating</option>
              <option value="mitigated">mitigated</option>
              <option value="resolved">resolved</option>
            </select>
          )}
          {canExport && (
            <button
              type="button"
              onClick={onExportPostMortem}
              title="Download structured Markdown post-mortem report"
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
            >
              <Download className="h-3 w-3" />
              <span className="hidden 2xl:inline">Export Post-Mortem (.md)</span>
              <span className="2xl:hidden">Post-Mortem (.md)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDrawer}
            className={cn(
              'flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors',
              isDrawerOpen
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
            )}
          >
            <BookOpen className="h-3 w-3" />
            <span>Sources ({allCitations.length})</span>
          </button>
        </div>
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900">
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Ready to investigate incidents across {documentCount} workspace artifact
              {documentCount === 1 ? '' : 's'}
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
              {documentCount > 0 ? (
                <>
                  Ask a question about error logs, latency regressions, or runbooks — or click{' '}
                  <strong className="font-medium text-zinc-200">Run Live Demo Incident</strong> to
                  trace a realistic 502 Bad Gateway &amp; PgBouncer outage end-to-end.
                </>
              ) : (
                <>
                  Upload <code>.md</code>, <code>.txt</code>, <code>.json</code>, or{' '}
                  <code>.log</code> files in the left sidebar, or launch the pre-loaded{' '}
                  <strong className="font-medium text-zinc-200">Live Demo Incident</strong>.
                </>
              )}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onRunDemo}
                className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Run Live Demo Incident
              </button>
              {documentCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onSendQuery(DEMO_FOLLOWUP_PROMPTS[0])}
                  className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-700"
                >
                  Inspect PgBouncer vs PSP evidence
                </button>
              )}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={cn(
                  'rounded-lg border p-3.5',
                  isUser
                    ? 'border-zinc-800 bg-zinc-900/50'
                    : 'border-zinc-800/90 bg-zinc-900/20'
                )}
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded border',
                        isUser
                          ? 'border-zinc-700 bg-zinc-800 text-zinc-300'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                      )}
                    >
                      {isUser ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">
                      {isUser ? 'On-Call Engineer' : 'OpsTrace Copilot'}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {formatTimeShort(msg.timestamp)}
                  </span>
                </div>

                {isUser ? (
                  <p className="text-[13px] leading-relaxed text-zinc-200">{msg.content}</p>
                ) : (
                  <>
                    <MarkdownLite content={msg.content} />
                    {msg.citations.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-zinc-800/80 pt-2.5">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                          Cited Sources:
                        </span>
                        {msg.citations.map((cit) => {
                          const active = isDrawerOpen && selectedCitationId === cit.id;
                          return (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => onOpenCitation(cit.id)}
                              className={cn(
                                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors',
                                active
                                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                                  : 'border-zinc-800 bg-zinc-900 text-sky-300 hover:border-sky-500/40 hover:bg-sky-500/10'
                              )}
                            >
                              <span className="text-zinc-500">{cit.category}</span>
                              <span>
                                {cit.fileName}:L{cit.startLine}-{cit.endLine}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}

        {isAnalyzing && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-zinc-900/50 px-3.5 py-3 text-xs text-zinc-200">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
            <span>
              Streaming 5-stage diagnostic reasoning trace across {documentCount} workspace
              artifacts...
            </span>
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

      {/* Query Composer */}
      <div className="shrink-0 border-t border-zinc-800 bg-zinc-950 p-3">
        {messages.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {DEMO_FOLLOWUP_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isAnalyzing}
                onClick={() => void onSendQuery(prompt)}
                className="max-w-full truncate rounded border border-zinc-800 bg-zinc-900/60 px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="flex items-end gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-2 focus-within:border-zinc-600"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                formRef.current?.requestSubmit();
              }
            }}
            placeholder="Ask OpsTrace to correlate logs, verify hypotheses, or generate mitigation commands..."
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-1 py-0.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <Badge variant="default" className="hidden sm:inline-flex">
              {documentCount} docs
            </Badge>
            <button
              type="submit"
              disabled={!input.trim() || isAnalyzing}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-100 text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500"
              title="Send query"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
