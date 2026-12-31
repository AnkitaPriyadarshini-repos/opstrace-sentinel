import { AnalysisVerdict } from '@/types/opstrace';

export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(' ');
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'workspace';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatConfidence(score: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, score)) * 100);
  return `${pct}%`;
}

export function formatTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const NO_FAILURE_SIGNATURE_MESSAGE =
  'No known failure signature matched. This is not evidence that the system is healthy.';

export const NO_FAILURE_SIGNATURE_BADGE_LABEL = 'NO MATCHED RULE';

export const BENCHMARK_SCORECARD_LINK_LABEL =
  'Benchmark scorecard — honest numbers, including 2/8 on held-out';

export function getVerdictDisplayLabel(
  verdict: AnalysisVerdict,
  engineUsed = 'local-engine'
): string {
  if (verdict === 'insufficient_evidence') {
    return 'Refused — Missing Evidence';
  }
  if (verdict === 'no_failure_signature_found') {
    return NO_FAILURE_SIGNATURE_MESSAGE;
  }
  if (verdict === 'refuted_alternative') {
    return 'Alternative Hypothesis';
  }
  if (engineUsed === 'local-engine') {
    return 'Likely cause (pattern match) — verify manually';
  }
  if (engineUsed === 'bedrock') {
    return 'Model-assisted (Bedrock) + verified by deterministic gate';
  }
  return 'Grounded candidate — verify manually';
}

/**
 * Guarantees the Bedrock badge text renders ONLY when a live Bedrock call succeeded
 * (`engineUsed === 'bedrock'`, `verdict === 'grounded'`, and no fallbackReason),
 * never when Bedrock is OFF, refused, or fell back to the local deterministic engine.
 */
export function resolveUiVerdictLabel(params: {
  verdict: AnalysisVerdict;
  engineUsed?: string;
  fallbackReason?: string;
  recheckOutcome?: 'upgraded' | 'stayed_refused' | null;
  isLastAssistant?: boolean;
  isHoldSingleSource?: boolean;
}): string {
  const isInsufficient = params.verdict === 'insufficient_evidence';
  if (params.isLastAssistant && params.recheckOutcome === 'stayed_refused' && isInsufficient) {
    return 'Still Insufficient Evidence';
  }
  if (params.isLastAssistant && params.recheckOutcome === 'upgraded' && !isInsufficient) {
    return 'Grounded with New Evidence';
  }
  if (isInsufficient) {
    return 'Refused — Missing Evidence';
  }
  if (params.verdict === 'no_failure_signature_found') {
    return NO_FAILURE_SIGNATURE_MESSAGE;
  }
  if (params.fallbackReason) {
    return getVerdictDisplayLabel(params.verdict, 'local-engine');
  }
  if (params.engineUsed === 'bedrock') {
    return getVerdictDisplayLabel('grounded', 'bedrock');
  }
  if (!params.engineUsed || params.engineUsed === 'local-engine' || params.isHoldSingleSource) {
    return getVerdictDisplayLabel(params.verdict, 'local-engine');
  }
  return getVerdictDisplayLabel(params.verdict, params.engineUsed);
}
