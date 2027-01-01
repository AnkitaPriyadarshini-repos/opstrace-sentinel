'use client';

import React from 'react';

const LOG_TOKEN_REGEX =
  /(\b(?:CRITICAL|ERROR|WARN|INFO|JWKSFetchTimeout|PGPoolExhaustedError|OOMKilled)\b)/g;

/**
 * Renders a single raw log line with crisp semantic badges for severity tags
 * and high-signal Crimson highlight chips for root-cause failure signatures,
 * while preserving the exact underlying characters in DOM textContent.
 */
export function LogLineTokens({ line }: { line: string }) {
  if (!line) {
    return <> </>;
  }

  const parts = line.split(LOG_TOKEN_REGEX);
  if (parts.length === 1) {
    return <>{line}</>;
  }

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;

        if (part === 'ERROR' || part === 'CRITICAL') {
          return (
            <span
              key={idx}
              className="inline-block rounded-[2px] border border-red-200 bg-red-50 px-1 py-px font-semibold text-[#B91C1C]"
            >
              {part}
            </span>
          );
        }

        if (part === 'WARN') {
          return (
            <span
              key={idx}
              className="inline-block rounded-[2px] border border-amber-200 bg-amber-50 px-1 py-px font-semibold text-[#B45309]"
            >
              {part}
            </span>
          );
        }

        if (part === 'INFO') {
          return (
            <span
              key={idx}
              className="inline-block rounded-[2px] border border-emerald-200 bg-emerald-50/70 px-1 py-px font-medium text-[#0F766E]"
            >
              {part}
            </span>
          );
        }

        if (
          part === 'JWKSFetchTimeout' ||
          part === 'PGPoolExhaustedError' ||
          part === 'OOMKilled'
        ) {
          return (
            <mark
              key={idx}
              className="rounded-[2px] border border-red-200 bg-red-50 px-1 py-0.5 font-semibold text-[#B91C1C]"
            >
              {part}
            </mark>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}
