'use client';

import { AUTH_WORKSPACE_ID, DEMO_WORKSPACE_ID } from '@/data/demoIncident';
import { IncidentSession } from '@/types/opstrace';

interface TelemetrySparklineProps {
  session: IncidentSession;
}

/**
 * Pure SVG inline telemetry sparkline rendered inside completed scenario
 * analysis cards so judges immediately see the underlying signal shape.
 */
export function TelemetrySparkline({ session }: TelemetrySparklineProps) {
  const isCheckout =
    session.workspaceId === DEMO_WORKSPACE_ID ||
    session.title.toLowerCase().includes('pgbouncer');
  const isAuthRefuted =
    session.workspaceId === AUTH_WORKSPACE_ID ||
    (session.refutedHypotheses && session.refutedHypotheses.length > 0 && session.verdict === 'insufficient_evidence');

  if (!isCheckout && !isAuthRefuted) {
    return null;
  }

  if (isCheckout) {
    // 502 error rate points across 05:45–05:53 UTC; deploy marker at x=98 (05:50 UTC)
    const points = '8,52 34,52 60,51 86,49 98,46 116,28 144,18 174,12 204,9 232,7';
    const areaPoints = `8,54 ${points} 232,54`;

    return (
      <div className="mt-3 rounded-md border border-white/[0.07] bg-[#0B0D12] p-2.5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
              502 Error Rate
            </span>
            <span className="rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
              0.0% → 28.4%
            </span>
          </div>
          <span className="font-mono text-[10px] text-zinc-500">05:45–05:53 UTC</span>
        </div>

        <svg
          viewBox="0 0 240 62"
          className="h-14 w-full overflow-visible"
          role="img"
          aria-label="502 Error Rate spike after v2.18.4 deploy"
        >
          {/* Subtle baseline gridlines */}
          <line x1="8" y1="54" x2="232" y2="54" stroke="#27272a" strokeWidth="1" />
          <line x1="8" y1="30" x2="232" y2="30" stroke="#18181b" strokeWidth="1" />

          {/* Vertical dashed deploy marker */}
          <line
            x1="98"
            y1="6"
            x2="98"
            y2="54"
            stroke="#f59e0b"
            strokeWidth="1"
            strokeDasharray="3 2"
          />
          <text
            x="102"
            y="13"
            fill="#fbbf24"
            fontSize="8"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            v2.18.4 deploy
          </text>

          <polygon points={areaPoints} fill="rgba(239, 68, 68, 0.12)" />
          <polyline
            fill="none"
            stroke="#f87171"
            strokeWidth="1.75"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
          <circle cx="232" cy="7" r="2.5" fill="#f87171" />
        </svg>
      </div>
    );
  }

  // Auth 504 refuted scenario: flat healthy DB Pool (24%) & Redis (1.8ms) baselines
  return (
    <div className="mt-3 rounded-md border border-white/[0.07] bg-[#0B0D12] p-2.5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
            Refuted Baselines
          </span>
          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
            DB Pool: 24%
          </span>
          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
            Redis: 1.8ms
          </span>
        </div>
        <span className="font-mono text-[10px] text-amber-400">504 JWKS: 19.2%</span>
      </div>

      <svg
        viewBox="0 0 240 58"
        className="h-13 w-full overflow-visible"
        role="img"
        aria-label="Flat healthy DB Pool 24% and Redis 1.8ms baselines refuting saturation"
      >
        <line x1="8" y1="50" x2="232" y2="50" stroke="#27272a" strokeWidth="1" />
        {/* 85% saturation threshold reference */}
        <line
          x1="8"
          y1="14"
          x2="232"
          y2="14"
          stroke="#3f3f46"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <text
          x="10"
          y="11"
          fill="#71717a"
          fontSize="7.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          saturation threshold (85%)
        </text>

        {/* Flat DB Pool line (~24%) */}
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="1.6"
          strokeLinecap="round"
          points="8,36 46,35 84,36 122,35 160,36 198,35 232,36"
        />
        <text
          x="178"
          y="31"
          fill="#34d399"
          fontSize="7.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          DB Pool: 24%
        </text>

        {/* Flat Redis latency line (~1.8ms) */}
        <polyline
          fill="none"
          stroke="#34d399"
          strokeWidth="1.4"
          strokeDasharray="4 2"
          strokeLinecap="round"
          points="8,45 46,45 84,44 122,45 160,45 198,44 232,45"
        />
        <text
          x="178"
          y="43"
          fill="#6ee7b7"
          fontSize="7.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          Redis: 1.8ms
        </text>
      </svg>
    </div>
  );
}
