import {
  cn,
  formatConfidence,
  formatLatency,
  getVerdictDisplayLabel,
  NO_FAILURE_SIGNATURE_BADGE_LABEL,
  NO_FAILURE_SIGNATURE_MESSAGE,
} from '@/lib/utils';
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
  title?: string;
}

const VARIANT_CLASSES: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'border-[#D6D3CB] bg-[#EFECE6] text-[#57554E]',
  emerald: 'border-[#166534]/35 bg-[#F0FDF4] text-[#166534]',
  amber: 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]',
  red: 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]',
  sky: 'border-[#171715]/30 bg-[#FFFFFF] text-[#171715]',
};

export function Badge({ children, variant = 'default', className, title }: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase leading-none tracking-[0.06em] tabular-nums',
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
    <Badge variant="default" className="text-[#57554E]">
      {formatLatency(ms)}
    </Badge>
  );
}

export function ConfidenceBadge({ score }: { score: number }) {
  const variant: BadgeProps['variant'] =
    score >= 0.75 ? 'emerald' : score >= 0.45 ? 'amber' : 'red';
  const barColor =
    score >= 0.75 ? 'bg-[#166534]' : score >= 0.45 ? 'bg-[#9A3412]' : 'bg-[#B91C1C]';

  return (
    <Badge variant={variant} className="gap-1.5">
      <span className="h-1 w-5 overflow-hidden rounded-[1px] bg-[#D6D3CB]">
        <span
          className={cn('block h-full', barColor)}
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
    sev3: { label: 'SEV-3', variant: 'default' },
  };
  const cfg = map[severity];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function StepStatusBadge({ status }: { status: TraceStepStatus }) {
  const map: Record<TraceStepStatus, { label: string; variant: BadgeProps['variant'] }> = {
    pending: { label: 'PENDING', variant: 'default' },
    running: { label: 'RUNNING', variant: 'sky' },
    completed: { label: 'VERIFIED', variant: 'emerald' },
    refuted: { label: 'REFUTED', variant: 'amber' },
    insufficient_evidence: { label: 'INSUFFICIENT', variant: 'amber' },
    failed: { label: 'FAILED', variant: 'red' },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function VerdictBadge({
  verdict,
  engineUsed = 'local-engine',
}: {
  verdict: AnalysisVerdict;
  engineUsed?: string;
}) {
  const map: Record<AnalysisVerdict, { label: string; variant: BadgeProps['variant'] }> = {
    grounded: {
      label: getVerdictDisplayLabel('grounded', engineUsed),
      variant: engineUsed === 'local-engine' ? 'sky' : 'emerald',
    },
    refuted_alternative: { label: 'ALTERNATIVE', variant: 'default' },
    insufficient_evidence: { label: 'INSUFFICIENT', variant: 'amber' },
    no_failure_signature_found: { label: NO_FAILURE_SIGNATURE_BADGE_LABEL, variant: 'amber' },
  };
  const cfg = map[verdict];
  return (
    <Badge
      variant={cfg.variant}
      title={verdict === 'no_failure_signature_found' ? NO_FAILURE_SIGNATURE_MESSAGE : undefined}
    >
      {cfg.label}
    </Badge>
  );
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const map: Record<IncidentStatus, { label: string; variant: BadgeProps['variant'] }> = {
    investigating: { label: 'INVESTIGATING', variant: 'amber' },
    mitigated: { label: 'MITIGATED', variant: 'default' },
    resolved: { label: 'RESOLVED', variant: 'emerald' },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
