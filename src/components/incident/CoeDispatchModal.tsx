'use client';

import { FormEvent, useState } from 'react';
import { Check, Loader2, Lock, Mail, Send, X } from 'lucide-react';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import { buildPostMortemMarkdown, PostMortemExportOptions } from '@/lib/exportPostMortem';
import { cn, formatConfidence } from '@/lib/utils';
import { CitationExcerpt, IncidentSession, Workspace } from '@/types/opstrace';

interface CoeDispatchModalProps {
  session: IncidentSession;
  workspace: Workspace | null;
  citations: CitationExcerpt[];
  exportOptions?: PostMortemExportOptions;
  onClose: () => void;
}

interface DispatchCoeResponsePayload {
  ok: boolean;
  mode?: 'live' | 'sandbox' | 'dry-run';
  sandbox?: boolean;
  reason?: string;
  messageId?: string | null;
  status?: number;
  error?: string;
  payload?: {
    sender: { name: string; email: string };
    to: Array<{ email: string; name: string }>;
    subject: string;
    textContent: string;
    tags: string[];
    headers?: Record<string, string>;
  };
}

export function CoeDispatchModal({
  session,
  workspace,
  citations,
  exportOptions,
  onClose,
}: CoeDispatchModalProps) {
  const [recipientEmail, setRecipientEmail] = useState('oncall-triage@example.org');
  const [recipientName, setRecipientName] = useState('On-Call Engineering');
  const [sandboxMode, setSandboxMode] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [responseState, setResponseState] = useState<DispatchCoeResponsePayload | null>(null);

  const isGrounded = session.verdict === 'grounded';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSending) return;
    setIsSending(true);
    setResponseState(null);

    try {
      const markdown = buildPostMortemMarkdown(session, workspace, citations, exportOptions);
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/dispatch/coe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim(),
          recipientName: recipientName.trim(),
          title: session.title,
          verdict: session.verdict,
          confidenceScore: session.overallConfidence,
          citationsCount: citations.length,
          markdown,
          sandbox: sandboxMode,
        }),
      });
      const json = (await res.json()) as DispatchCoeResponsePayload;
      setResponseState(json);
    } catch (err) {
      setResponseState({
        ok: false,
        error: err instanceof Error ? err.message : 'Network error dispatching COE.',
      });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Dispatch Verified COE via Brevo"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#D6D3CB] bg-[#EFECE6] px-4 py-3">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[#166534]" />
            <span className="font-sans text-xs font-semibold text-[#171715]">
              Dispatch Verified COE (Brevo)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#FFFFFF] hover:text-[#171715]"
            aria-label="Close COE email dispatch modal"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-[2px] border px-3 py-2 text-xs',
              isGrounded
                ? 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]'
                : 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
            )}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Lock className="h-3.5 w-3.5" />
              <span>
                {isGrounded
                  ? `Verified COE (${citations.length} locked citations)`
                  : 'Escalated Triage COE (Fail-closed trace)'}
              </span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">
              {formatConfidence(session.overallConfidence)} confidence
            </span>
          </div>

          <p className="font-sans text-xs leading-relaxed text-[#57554E]">
            Sends via Brevo&apos;s transactional API when <code className="font-mono">BREVO_API_KEY</code>{' '}
            is configured and signed in. Guest/unconfigured sessions cleanly return a structured
            dry-run payload preview.
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="block font-medium text-[#171715]">Recipient Email</span>
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1.5 font-mono text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block font-medium text-[#171715]">Team / Recipient Name</span>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1.5 font-sans text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 font-sans text-xs text-[#57554E]">
            <input
              type="checkbox"
              checked={sandboxMode}
              onChange={(e) => setSandboxMode(e.target.checked)}
              className="rounded-[2px] border-[#D6D3CB]"
            />
            <span>
              Sandbox mode (<code className="font-mono text-[#171715]">X-Sib-Sandbox: drop</code> — safe test dispatch)
            </span>
          </label>

          {responseState && (
            <div className="space-y-2">
              <div
                role="status"
                className={cn(
                  'rounded-[2px] border px-3 py-2 font-sans text-xs',
                  responseState.ok
                    ? 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]'
                    : 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                )}
              >
                <div className="flex items-center gap-1.5 font-medium">
                  {responseState.ok && <Check className="h-3.5 w-3.5 shrink-0" />}
                  <span>
                    {responseState.ok
                      ? responseState.mode === 'dry-run'
                        ? 'Dry-Run Preview Ready'
                        : `Dispatched (${responseState.mode}, HTTP ${responseState.status ?? 200})`
                      : responseState.error || 'Dispatch failed'}
                  </span>
                </div>
                {responseState.reason && (
                  <p className="mt-1 text-[11px] text-[#57554E]">{responseState.reason}</p>
                )}
              </div>

              {responseState.payload && (
                <details className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-2.5">
                  <summary className="cursor-pointer font-sans text-xs font-medium text-[#171715]">
                    Inspect Brevo JSON Payload Preview
                  </summary>
                  <pre className="mt-2 max-h-44 overflow-auto font-mono text-[11px] text-[#171715] whitespace-pre-wrap break-all">
                    {JSON.stringify(responseState.payload, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#D6D3CB] bg-[#EFECE6]/70 px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 font-sans text-xs text-[#171715] hover:border-[#171715]"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={isSending || !recipientEmail.trim()}
            className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#166534] px-3.5 py-1.5 font-sans text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#14532D] disabled:opacity-50"
          >
            {isSending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{isSending ? 'Dispatching...' : 'Dispatch Verified COE'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
