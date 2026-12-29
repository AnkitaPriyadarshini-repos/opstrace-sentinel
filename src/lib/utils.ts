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

export function getVerdictDisplayLabel(
  verdict: AnalysisVerdict,
  engineUsed = 'local-engine'
): string {
  if (verdict === 'insufficient_evidence') {
    return 'Refused — Missing Evidence';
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
  if (engineUsed === 'gemini') {
    return 'Likely cause (Gemini synthesis) — verify manually';
  }
  if (engineUsed === 'nebius') {
    return 'Likely cause (Nebius synthesis) — verify manually';
  }
  return 'Grounded candidate — verify manually';
}
