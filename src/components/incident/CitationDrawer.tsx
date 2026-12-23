'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Copy, FileCode2, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn, formatConfidence } from '@/lib/utils';
import { CitationExcerpt, DocumentCategory } from '@/types/opstrace';

interface CitationDrawerProps {
  isOpen: boolean;
  citations: CitationExcerpt[];
  selectedCitationId: string | null;
  citationFocusSeq: number;
  onSelectCitation: (citationId: string) => void;
  onClose: () => void;
}

export function CitationDrawer({
  isOpen,
  citations,
  selectedCitationId,
  citationFocusSeq,
  onSelectCitation,
  onClose,
}: CitationDrawerProps) {
  const [filterState, setFilterState] = useState<{
    seq: number;
    category: 'all' | DocumentCategory;
  }>({ seq: 0, category: 'all' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Automatically reset to 'all' whenever an external citation chip is clicked (citationFocusSeq increments)
  const activeFilter: 'all' | DocumentCategory =
    filterState.seq === citationFocusSeq ? filterState.category : 'all';

  useEffect(() => {
    if (!isOpen || !selectedCitationId) return;

    const timer = window.setTimeout(() => {
      const el = itemRefs.current.get(selectedCitationId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [isOpen, selectedCitationId, citationFocusSeq]);

  if (!isOpen) return null;

  const filtered =
    activeFilter === 'all' ? citations : citations.filter((c) => c.category === activeFilter);

  async function handleCopy(citation: CitationExcerpt) {
    try {
      await navigator.clipboard.writeText(citation.excerpt);
      setCopiedId(citation.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard errors in non-HTTPS contexts
    }
  }

  return (
    <div className="flex max-h-[54%] min-h-[240px] flex-col border-t border-slate-400/[0.14] bg-[#0f131a]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/[0.14] px-3 py-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 text-sky-400" />
          <span className="font-sans text-xs font-semibold text-[#f8fafc]">
            Cited Source Excerpts
          </span>
          <Badge variant="default">{filtered.length}</Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded border border-slate-400/[0.14] bg-[#090b0f] p-0.5">
            {(['all', 'log', 'runbook', 'telemetry', 'postmortem'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterState({ seq: citationFocusSeq, category: cat })}
                className={cn(
                  'rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] capitalize transition-colors duration-150',
                  activeFilter === cat
                    ? 'bg-[#151b26] text-[#f8fafc]'
                    : 'text-slate-400 hover:text-slate-200'
                )}
              >
                {cat}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 transition-colors duration-150 hover:bg-[#151b26] hover:text-slate-100"
            title="Close drawer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No source excerpts match this filter.
          </p>
        ) : (
          filtered.map((citation) => {
            const isSelected = citation.id === selectedCitationId;
            const lines = citation.excerpt.split(/\r?\n/);

            return (
              <div
                key={citation.id}
                ref={(node) => {
                  if (node) {
                    itemRefs.current.set(citation.id, node);
                  } else {
                    itemRefs.current.delete(citation.id);
                  }
                }}
                onClick={() => onSelectCitation(citation.id)}
                className={cn(
                  'cursor-pointer rounded-md border transition-colors duration-150',
                  isSelected
                    ? 'border-sky-400/50 bg-[#151b26]'
                    : 'border-slate-400/[0.14] bg-[#090b0f] hover:border-slate-400/[0.28] hover:bg-[#151b26]'
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-400/[0.12] px-3 py-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-[11px] font-medium text-[#f8fafc]">
                      {citation.fileName}
                    </span>
                    <Badge variant="default">
                      L{citation.startLine}–L{citation.endLine}
                    </Badge>
                    <Badge variant="default">{citation.category}</Badge>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="emerald">
                      {formatConfidence(citation.relevanceScore)} match
                    </Badge>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopy(citation);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-[#151b26] hover:text-slate-100"
                      title="Copy excerpt"
                    >
                      {copiedId === citation.id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/[0.1] bg-[#090b0f]/80 px-3 py-1 font-mono text-[10px] text-slate-400">
                  <span>{citation.reason}</span>
                  {(citation.line_id || citation.snippetHash) && (
                    <span className="text-slate-500 tabular-nums">
                      {citation.line_id ? `${citation.line_id}` : ''}
                      {citation.snippetHash ? ` · ${citation.snippetHash}` : ''}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto bg-[#090b0f] px-3 py-2 font-mono text-[11px] leading-relaxed">
                  {lines.map((line, idx) => (
                    <div key={idx} className="flex gap-3">
                      <span className="w-7 shrink-0 select-none text-right text-slate-600 tabular-nums">
                        {citation.startLine + idx}
                      </span>
                      <span className="whitespace-pre text-slate-200">{line}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
