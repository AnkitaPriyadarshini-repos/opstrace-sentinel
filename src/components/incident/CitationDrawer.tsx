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
  onInspectDocumentLine?: (documentId: string, startLine: number, endLine: number) => void;
  onClose: () => void;
}

export function CitationDrawer({
  isOpen,
  citations,
  selectedCitationId,
  citationFocusSeq,
  onSelectCitation,
  onInspectDocumentLine,
  onClose,
}: CitationDrawerProps) {
  const [filterState, setFilterState] = useState<{
    seq: number;
    category: 'all' | DocumentCategory;
  }>({ seq: 0, category: 'all' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const lineRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Automatically reset to 'all' whenever an external citation chip is clicked (citationFocusSeq increments)
  const activeFilter: 'all' | DocumentCategory =
    filterState.seq === citationFocusSeq ? filterState.category : 'all';

  useEffect(() => {
    if (!isOpen || !selectedCitationId) return;

    const timer = window.setTimeout(() => {
      const exactLineEl = lineRefs.current.get(selectedCitationId);
      const cardEl = itemRefs.current.get(selectedCitationId);
      (exactLineEl ?? cardEl)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
    <div className="flex max-h-[54%] min-h-[240px] flex-col border-t border-[#D6D3CB] bg-[#EFECE6]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] px-4 py-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 text-[#57554E]" />
          <span className="font-sans text-xs font-semibold text-[#171715]">
            Cited Source Excerpts
          </span>
          <Badge variant="default">{filtered.length}</Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-0.5">
            {(['all', 'log', 'runbook', 'telemetry', 'postmortem'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterState({ seq: citationFocusSeq, category: cat })}
                className={cn(
                  'rounded-[1px] px-2 py-0.5 font-sans text-[11px] capitalize transition-colors duration-150',
                  activeFilter === cat
                    ? 'bg-[#171715] text-[#F6F5F1]'
                    : 'text-[#57554E] hover:text-[#171715]'
                )}
              >
                {cat}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] p-1 text-[#57554E] transition-colors duration-150 hover:bg-[#FFFFFF] hover:text-[#171715]"
            title="Close drawer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#625F58]">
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
                  'cursor-pointer rounded-[2px] border transition-colors duration-150',
                  isSelected
                    ? 'border-[#171715] bg-[#FFFFFF]'
                    : 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#625F58]'
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#D6D3CB] px-3 py-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                    <span className="truncate font-mono text-[11px] font-medium text-[#171715]">
                      {citation.fileName}
                    </span>
                    <Badge variant="default">
                      {citation.startLine === citation.endLine
                        ? `L${citation.startLine}`
                        : `L${citation.startLine}–L${citation.endLine}`}
                    </Badge>
                    <Badge variant="default">{citation.category}</Badge>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="emerald">
                      {formatConfidence(citation.relevanceScore)} match
                    </Badge>
                    {onInspectDocumentLine && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectDocumentLine(
                            citation.documentId,
                            citation.startLine,
                            citation.endLine
                          );
                        }}
                        className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-1.5 py-0.5 font-sans text-[10px] text-[#171715] transition-colors hover:border-[#171715]"
                        title="Jump to full log file at this line"
                      >
                        Full file L{citation.startLine}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopy(citation);
                      }}
                      className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#EFECE6] hover:text-[#171715]"
                      title="Copy excerpt"
                    >
                      {copiedId === citation.id ? (
                        <Check className="h-3 w-3 text-[#166534]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D3CB] bg-[#EFECE6]/55 px-3 py-1 font-mono text-[10px] text-[#57554E]">
                  <span>{citation.reason}</span>
                  {(citation.line_id || citation.snippetHash) && (
                    <span className="text-[#625F58] tabular-nums">
                      {citation.line_id ? `${citation.line_id}` : ''}
                      {citation.snippetHash ? ` · ${citation.snippetHash}` : ''}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto bg-[#FFFFFF] py-2 font-mono text-[11px] leading-relaxed">
                  {lines.map((line, idx) => {
                    const currentLineNum = citation.startLine + idx;
                    const isStartAnchor = idx === 0;
                    return (
                      <div
                        key={idx}
                        ref={
                          isStartAnchor
                            ? (node) => {
                                if (node) {
                                  lineRefs.current.set(citation.id, node);
                                } else {
                                  lineRefs.current.delete(citation.id);
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          'flex gap-3 px-3 py-0.5 transition-colors',
                          isSelected
                            ? 'border-l-2 border-[#166534] bg-[#F0FDF4] text-[#171715]'
                            : 'text-[#57554E]'
                        )}
                      >
                        <span
                          className={cn(
                            'w-7 shrink-0 select-none text-right tabular-nums',
                            isSelected ? 'font-semibold text-[#166534]' : 'text-[#625F58]'
                          )}
                        >
                          {currentLineNum}
                        </span>
                        <span className="whitespace-pre">{line}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
