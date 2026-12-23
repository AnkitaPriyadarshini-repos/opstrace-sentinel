'use client';

import { AUTH_WORKSPACE_ID, DEMO_WORKSPACE_ID } from '@/data/demoIncident';
import { IncidentSession } from '@/types/opstrace';

interface TelemetrySparklineProps {
  session: IncidentSession;
}

/**
 * Pure SVG inline telemetry sparkline rendered inside completed scenario
 * analysis cards using strict monochrome surfaces and semantic telemetry ink.
 */
export function TelemetrySparkline({ session }: TelemetrySparklineProps) {
  const isCheckout =
    session.workspaceId === DEMO_WORKSPACE_ID ||
    session.title.toLowerCase().includes('pgbouncer');
  const isAuthRefuted =
    session.workspaceId === AUTH_WORKSPACE_ID ||
    (session.refutedHypotheses &&
      session.refutedHypotheses.length > 0 &&
      session.verdict === 'insufficient_evidence');

  if (!isCheckout && !isAuthRefuted) {
    return null;
  }

  if (isCheckout) {
    const points = '8,52 34,52 60,51 86,49 98,46 116,28 144,18 174,12 204,9 232,7';
    const areaPoints = `8,54 ${points} 232,54`;

    return (
      <div className="mt-3 rounded-md border border-slate-400/[0.14] bg-[#0f131a] p-2.5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              502 Error Rate
            </span>
            <span className="font-mono text-[11px] font-semibold text-rose-400 tabular-nums">
              0.0% → 28.4%
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            05:45–05:53 UTC
          </span>
        </div>

        <svg
          viewBox="0 0 240 62"
          className="h-14 w-full overflow-visible"
          role="img"
          aria-label="502 Error Rate spike after v2.18.4 deploy"
        >
          <line x1="8" y1="54" x2="232" y2="54" stroke="#27272A" strokeWidth="1" />
          <line x1="8" y1="30" x2="232" y2="30" stroke="#18181B" strokeWidth="1" />

          <line
            x1="98"
            y1="6"
            x2="98"
            y2="54"
            stroke="#71717A"
            strokeWidth="1"
            strokeDasharray="3 2"
          />
          <text
            x="102"
            y="13"
            fill="#A1A1AA"
            fontSize="8"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            v2.18.4
          </text>

          <polygon points={areaPoints} fill="rgba(239, 68, 68, 0.08)" />
          <polyline
            fill="none"
            stroke="#EF4444"
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
          <circle cx="232" cy="7" r="2.2" fill="#EF4444" />
        </svg>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-md border border-slate-400/[0.14] bg-[#0f131a] p-2.5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
            Refuted Baselines
          </span>
          <span className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
            DB Pool: 24% · Redis: 1.8ms
          </span>
        </div>
        <span className="font-mono text-[10px] font-medium text-amber-400 tabular-nums">
          504 JWKS: 19.2%
        </span>
      </div>

      <svg
        viewBox="0 0 240 58"
        className="h-13 w-full overflow-visible"
        role="img"
        aria-label="Flat healthy DB Pool 24% and Redis 1.8ms baselines refuting saturation"
      >
        <line x1="8" y1="50" x2="232" y2="50" stroke="#27272A" strokeWidth="1" />
        <line
          x1="8"
          y1="14"
          x2="232"
          y2="14"
          stroke="#27272A"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <text
          x="10"
          y="11"
          fill="#71717A"
          fontSize="7.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          saturation threshold (85%)
        </text>

        <polyline
          fill="none"
          stroke="#10B981"
          strokeWidth="1.5"
          strokeLinecap="round"
          points="8,36 46,35 84,36 122,35 160,36 198,35 232,36"
        />
        <polyline
          fill="none"
          stroke="#34D399"
          strokeWidth="1.25"
          strokeDasharray="4 2"
          strokeLinecap="round"
          points="8,45 46,45 84,44 122,45 160,45 198,44 232,45"
        />
      </svg>
    </div>
  );
}
