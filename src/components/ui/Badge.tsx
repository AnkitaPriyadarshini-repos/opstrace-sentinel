import { cn, formatConfidence, formatLatency } from '@/lib/utils';
import {
  AnalysisVerdict,
  IncidentSeverity,
  IncidentStatus,
  TraceStepStatus,
} from '@/types/opstrace';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'emerald' | 'amber' | 'red' | 'sky';
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'border-white/[0.08] bg-white/[0.03] text-zinc-300',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
  red: 'border-red-500/25 bg-red-500/10 text-red-300',
  sky: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
};

export function Badge({ children, variant = 'default', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tracking-tight',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function LatencyBadge({ ms }: { ms: number }) {
  return (
    <Badge variant="default" className="text-zinc-400">
      {formatLatency(ms)}
    </Badge>
  );
}

export function ConfidenceBadge({ score }: { score: number }) {
  const variant: BadgeProps['variant'] =
    score >= 0.75 ? 'emerald' : score >= 0.45 ? 'amber' : 'red';
  const barColor =
    score >= 0.75 ? 'bg-emerald-400' : score >= 0.45 ? 'bg-amber-400' : 'bg-red-400';

  return (
    <Badge variant={variant} className="gap-1.5">
      <span className="h-1.5 w-6 overflow-hidden rounded-full bg-zinc-800">
        <span
          className={cn('block h-full rounded-full', barColor)}
          style={{ width: `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%` }}
        />
      </span>
      <span>{formatConfidence(score)}</span>
    </Badge>
  );
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const map: Record<IncidentSeverity, { label: string; variant: BadgeProps['variant'] }> = {
    sev1: { label: 'SEV-1', variant: 'red' },
    sev2: { label: 'SEV-2', variant: 'amber' },
    sev3: { label: 'SEV-3', variant: 'sky' },
  };
  const cfg = map[severity];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function StepStatusBadge({ status }: { status: TraceStepStatus }) {
  const map: Record<TraceStepStatus, { label: string; variant: BadgeProps['variant'] }> = {
    pending: { label: 'PENDING', variant: 'default' },
    running: { label: 'RUNNING', variant: 'sky' },
    completed: { label: 'VERIFIED', variant: 'emerald' },
    refuted: { label: 'REFUTED', variant: 'red' },
    insufficient_evidence: { label: 'INSUFFICIENT', variant: 'amber' },
    failed: { label: 'FAILED', variant: 'red' },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function VerdictBadge({ verdict }: { verdict: AnalysisVerdict }) {
  const map: Record<AnalysisVerdict, { label: string; variant: BadgeProps['variant'] }> = {
    grounded: { label: 'Grounded', variant: 'emerald' },
    refuted_alternative: { label: 'Alternative', variant: 'sky' },
    insufficient_evidence: { label: 'Insufficient Evidence', variant: 'amber' },
  };
  const cfg = map[verdict];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const map: Record<IncidentStatus, { label: string; variant: BadgeProps['variant'] }> = {
    investigating: { label: 'Investigating', variant: 'amber' },
    mitigated: { label: 'Mitigated', variant: 'sky' },
    resolved: { label: 'Resolved', variant: 'emerald' },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
