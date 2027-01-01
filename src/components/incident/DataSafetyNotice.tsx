'use client';

import { ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DataSafetyNoticeProps {
  isSignedIn: boolean;
  compact?: boolean;
  className?: string;
}

export const GUEST_DATA_SAFETY_COPY =
  "Logs you analyze are sent over HTTPS to our server (POST /api/analyze) for deterministic evaluation and kept in this browser's storage. Guest logs aren't saved to our database. Remove secrets and personal data first.";

export const SIGNED_IN_DATA_SAFETY_COPY =
  'Logs are sent to our server and saved to your account with no automatic expiry. External AI models are currently disabled in production. Deleting a document removes the uploaded file, but cited excerpts and summaries remain in saved incident sessions and trace steps. Remove secrets and personal data first.';

export function DataSafetyNotice({
  isSignedIn,
  compact = false,
  className,
}: DataSafetyNoticeProps) {
  const copy = isSignedIn ? SIGNED_IN_DATA_SAFETY_COPY : GUEST_DATA_SAFETY_COPY;

  return (
    <div
      role="note"
      data-testid="data-safety-notice"
      data-mode={isSignedIn ? 'signed-in' : 'guest'}
      className={cn(
        'flex items-start gap-2 rounded-[2px] border border-emerald-200 bg-emerald-50/70 text-left text-emerald-900',
        compact ? 'px-2.5 py-2 text-[11px] leading-snug' : 'px-3 py-2.5 text-xs leading-relaxed',
        className
      )}
    >
      <ShieldCheck
        className={cn('shrink-0 text-[#0F766E]', compact ? 'mt-0.5 h-3.5 w-3.5' : 'mt-0.5 h-4 w-4')}
        aria-hidden="true"
      />
      <span>{copy}</span>
    </div>
  );
}
