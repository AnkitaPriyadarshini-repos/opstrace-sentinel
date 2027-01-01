'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Lock,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import {
  buildPostMortemMarkdown,
  buildStructuredPostMortem,
  PostMortemExportOptions,
  regenerateCoeSection,
} from '@/lib/exportPostMortem';
import {
  CitationExcerpt,
  CoeSectionOverrides,
  IncidentSession,
  Workspace,
} from '@/types/opstrace';

interface CoeEditorModalProps {
  session: IncidentSession;
  workspace: Workspace | null;
  citations: CitationExcerpt[];
  options?: Omit<PostMortemExportOptions, 'sectionOverrides'>;
  sectionOverrides: CoeSectionOverrides;
  onChangeOverrides: (next: CoeSectionOverrides) => void;
  onDownload: (markdown: string) => void;
  onOpenDispatchCoe: () => void;
  onClose: () => void;
}

export function CoeEditorModal({
  session,
  workspace,
  citations,
  options,
  sectionOverrides,
  onChangeOverrides,
  onDownload,
  onOpenDispatchCoe,
  onClose,
}: CoeEditorModalProps) {
  const [viewMode, setViewMode] = useState<'sections' | 'markdown'>('sections');
  const [copied, setCopied] = useState(false);
  const [regenVariant, setRegenVariant] = useState<Record<keyof CoeSectionOverrides, number>>({
    executiveSummary: 0,
    remediationActions: 0,
    preventionChecklist: 0,
  });

  const structured = buildStructuredPostMortem(session, workspace, citations, options);
  const fullMarkdown = buildPostMortemMarkdown(session, workspace, citations, {
    ...options,
    sectionOverrides,
  });

  const execValue = sectionOverrides.executiveSummary ?? structured.defaultExecutiveSummary;
  const remValue = sectionOverrides.remediationActions ?? structured.defaultRemediationActions;
  const prevValue = sectionOverrides.preventionChecklist ?? structured.defaultPreventionChecklist;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(fullMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  function handleRegenerate(section: keyof CoeSectionOverrides) {
    const nextVariant = (regenVariant[section] ?? 0) + 1;
    setRegenVariant((prev) => ({ ...prev, [section]: nextVariant }));
    const nextText = regenerateCoeSection(section, session, nextVariant);
    onChangeOverrides({
      ...sectionOverrides,
      [section]: nextText,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Correction of Errors Markdown Preview"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#EFECE6] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-[#57554E]" />
            <span className="font-sans text-xs font-semibold text-[#171715]">
              Checkpointed Correction of Errors (COE)
            </span>
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#0F766E]">
              <Lock className="h-3 w-3" />
              <span>Evidence Locked</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'sections' ? 'markdown' : 'sections'))}
              className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-[11px] font-medium text-[#171715] hover:border-[#171715]"
            >
              {viewMode === 'sections' ? 'Raw Markdown' : 'Section Editor'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#1E3A5F] px-2.5 py-1 font-sans text-[11px] font-medium text-[#F6F5F1] transition-colors hover:bg-[#162C49]"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#ECFDF5]" />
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
              onClick={() => onDownload(fullMarkdown)}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-[11px] font-medium text-[#171715] hover:border-[#1E3A5F]"
            >
              <Download className="h-3 w-3 text-[#57554E]" />
              <span>Download .md</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDispatchCoe();
              }}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 font-sans text-[11px] font-medium text-[#0F766E] hover:border-[#0F766E]"
            >
              <Send className="h-3 w-3" />
              <span>Dispatch Verified COE</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#FFFFFF] hover:text-[#171715]"
              aria-label="Close COE preview modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto bg-[#F6F5F1] p-4 sm:p-5 space-y-4">
          {viewMode === 'markdown' ? (
            <pre className="whitespace-pre-wrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 font-mono text-xs leading-relaxed text-[#171715]">
              {fullMarkdown}
            </pre>
          ) : (
            <>
              {/* Immutable Evidence Blocks */}
              <div className="rounded-[2px] border border-emerald-200 bg-[#FFFFFF] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="h-3.5 w-3.5 text-[#0F766E]" />
                    <span className="font-sans text-xs font-semibold text-[#171715]">
                      Verified Root Cause, Timeline &amp; Line Citations
                    </span>
                  </div>
                  <span className="rounded-[2px] border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#0F766E]">
                    Audit-Proof Locked (Immutable)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                      Locked Root Cause ({session.verdict === 'grounded' ? 'grounded' : 'fail-closed'})
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#171715] [overflow-wrap:anywhere]">
                      {structured.lockedRootCauseText}
                    </pre>
                  </div>
                  <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[#57554E]">
                      Locked Timeline &amp; Citations ({citations.length})
                    </div>
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#171715] [overflow-wrap:anywhere]">
                      {structured.lockedTimelineText}
                    </pre>
                  </div>
                </div>
              </div>

              {/* Independent Editable Downstream Sections */}
              <div className="space-y-3">
                {/* 1. Executive Summary */}
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="coe-exec-summary"
                      className="font-sans text-xs font-semibold text-[#171715]"
                    >
                      Executive Summary (Editable)
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('executiveSummary')}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-0.5 font-sans text-[11px] text-[#171715] hover:border-[#171715]"
                    >
                      <RefreshCw className="h-3 w-3 text-[#57554E]" />
                      <span>Regenerate Summary</span>
                    </button>
                  </div>
                  <textarea
                    id="coe-exec-summary"
                    rows={3}
                    value={execValue}
                    onChange={(e) =>
                      onChangeOverrides({
                        ...sectionOverrides,
                        executiveSummary: e.target.value,
                      })
                    }
                    className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-sans text-xs leading-relaxed text-[#171715] focus:border-[#171715] focus:outline-none"
                  />
                </div>

                {/* 2. Remediation Actions */}
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="coe-remediation-actions"
                      className="font-sans text-xs font-semibold text-[#171715]"
                    >
                      Remediation Actions (Editable)
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('remediationActions')}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-0.5 font-sans text-[11px] text-[#171715] hover:border-[#171715]"
                    >
                      <RefreshCw className="h-3 w-3 text-[#57554E]" />
                      <span>Regenerate Actions</span>
                    </button>
                  </div>
                  <textarea
                    id="coe-remediation-actions"
                    rows={3}
                    value={remValue}
                    onChange={(e) =>
                      onChangeOverrides({
                        ...sectionOverrides,
                        remediationActions: e.target.value,
                      })
                    }
                    className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs leading-relaxed text-[#171715] focus:border-[#171715] focus:outline-none"
                  />
                </div>

                {/* 3. Prevention Checklist */}
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="coe-prevention-checklist"
                      className="font-sans text-xs font-semibold text-[#171715]"
                    >
                      Prevention Checklist (Editable)
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('preventionChecklist')}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-0.5 font-sans text-[11px] text-[#171715] hover:border-[#171715]"
                    >
                      <RefreshCw className="h-3 w-3 text-[#57554E]" />
                      <span>Regenerate Checklist</span>
                    </button>
                  </div>
                  <textarea
                    id="coe-prevention-checklist"
                    rows={3}
                    value={prevValue}
                    onChange={(e) =>
                      onChangeOverrides({
                        ...sectionOverrides,
                        preventionChecklist: e.target.value,
                      })
                    }
                    className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs leading-relaxed text-[#171715] focus:border-[#171715] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
