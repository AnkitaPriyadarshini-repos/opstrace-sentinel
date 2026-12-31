'use client';

import { Fragment, ReactNode, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface IncidentMarkdownProps {
  content: string;
}

interface Segment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

function CopyableCodeBlock({
  code,
  language,
}: {
  code: string;
  language?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <div className="my-3 w-full min-w-0 max-w-full overflow-hidden rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/70">
      <div className="flex items-center justify-between border-b border-[#D6D3CB] bg-[#EFECE6] px-3.5 py-1.5">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[#57554E]">
          {language || 'command'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-sans text-[11px] text-[#57554E] transition-colors hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
        >
          {copied ? (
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
      <pre className="overflow-x-auto bg-[#FFFFFF] px-3.5 py-3 font-mono text-[12px] leading-relaxed text-[#171715]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function splitFencedCodeBlocks(markdown: string): Segment[] {
  const segments: Segment[] = [];
  const fenceRx = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRx.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: markdown.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: 'code',
      language: match[1]?.trim() || undefined,
      content: match[2].replace(/\r?\n$/, ''),
    });
    lastIndex = fenceRx.lastIndex;
  }

  if (lastIndex < markdown.length) {
    segments.push({
      type: 'text',
      content: markdown.slice(lastIndex),
    });
  }

  return segments;
}

function renderInlineTokens(text: string, keyPrefix = 'in'): ReactNode[] {
  const nodes: ReactNode[] = [];
  let remaining = text;
  let tokenIdx = 0;

  while (remaining.length > 0) {
    const codeMatch = /`([^`]+)`/.exec(remaining);
    const boldMatch = /\*\*([\s\S]+?)\*\*/.exec(remaining);
    const italicMatch = /(^|[^*])\*([^*\n]+)\*/.exec(remaining);

    const candidates: Array<{
      kind: 'code' | 'bold' | 'italic';
      index: number;
      length: number;
      inner: string;
      prefix?: string;
    }> = [];

    if (codeMatch) {
      candidates.push({
        kind: 'code',
        index: codeMatch.index,
        length: codeMatch[0].length,
        inner: codeMatch[1],
      });
    }
    if (boldMatch) {
      candidates.push({
        kind: 'bold',
        index: boldMatch.index,
        length: boldMatch[0].length,
        inner: boldMatch[1],
      });
    }
    if (italicMatch) {
      candidates.push({
        kind: 'italic',
        index: italicMatch.index + italicMatch[1].length,
        length: italicMatch[0].length - italicMatch[1].length,
        inner: italicMatch[2],
      });
    }

    if (candidates.length === 0) {
      nodes.push(<Fragment key={`${keyPrefix}-t-${tokenIdx++}`}>{remaining}</Fragment>);
      break;
    }

    candidates.sort((a, b) => a.index - b.index);
    const next = candidates[0];

    if (next.index > 0) {
      nodes.push(
        <Fragment key={`${keyPrefix}-p-${tokenIdx++}`}>
          {remaining.slice(0, next.index)}
        </Fragment>
      );
    }

    if (next.kind === 'code') {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${tokenIdx++}`}
          className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[11.5px] text-[#171715]"
        >
          {next.inner}
        </code>
      );
    } else if (next.kind === 'bold') {
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${tokenIdx++}`}
          className="font-semibold text-[#171715]"
        >
          {renderInlineTokens(next.inner, `${keyPrefix}-bi-${tokenIdx}`)}
        </strong>
      );
    } else {
      nodes.push(
        <em key={`${keyPrefix}-e-${tokenIdx++}`} className="italic text-[#57554E]">
          {renderInlineTokens(next.inner, `${keyPrefix}-ei-${tokenIdx}`)}
        </em>
      );
    }

    remaining = remaining.slice(next.index + next.length);
  }

  return nodes;
}

function renderTextBlocks(text: string, keyPrefix: string): ReactNode[] {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    const headingMatch = /^#{1,3}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push(
        <h3
          key={`${keyPrefix}-h-${blockIdx++}`}
          className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[#171715]"
        >
          {renderInlineTokens(headingMatch[1], `${keyPrefix}-hi-${blockIdx}`)}
        </h3>
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul
          key={`${keyPrefix}-ul-${blockIdx++}`}
          className="list-disc space-y-1.5 pl-5 font-sans text-[13.5px] leading-relaxed text-[#57554E] marker:text-[#625F58]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item, `${keyPrefix}-uli-${blockIdx}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const startNum = parseInt(trimmed, 10) || 1;
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={`${keyPrefix}-ol-${blockIdx++}`}
          start={startNum}
          className="list-decimal space-y-2 pl-5 font-sans text-[13.5px] leading-relaxed text-[#57554E] marker:text-[#625F58]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item, `${keyPrefix}-oli-${blockIdx}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p
        key={`${keyPrefix}-p-${blockIdx++}`}
        className="font-sans text-sm leading-relaxed text-[#57554E]"
      >
        {renderInlineTokens(paraLines.join(' '), `${keyPrefix}-pi-${blockIdx}`)}
      </p>
    );
  }

  return blocks;
}

export function IncidentMarkdown({ content }: IncidentMarkdownProps) {
  const segments = splitFencedCodeBlocks(content);

  return (
    <div className="space-y-3">
      {segments.map((seg, idx) =>
        seg.type === 'code' ? (
          <CopyableCodeBlock key={`code-${idx}`} code={seg.content} language={seg.language} />
        ) : (
          <div key={`txt-${idx}`} className="space-y-3">
            {renderTextBlocks(seg.content, `seg-${idx}`)}
          </div>
        )
      )}
    </div>
  );
}

export { CopyableCodeBlock };
