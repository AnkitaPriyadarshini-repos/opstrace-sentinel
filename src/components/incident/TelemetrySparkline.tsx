'use client';

import { AUTH_WORKSPACE_ID, DEMO_WORKSPACE_ID } from '@/data/demoIncident';
import { IncidentSession } from '@/types/opstrace';

interface TelemetrySparklineProps {
  session: IncidentSession;
}

/**
 * Pure SVG inline telemetry sparkline rendered inside completed scenario
 * analysis cards using warm paper surfaces and high-contrast ink.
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
      <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 bg-[#B91C1C]" />
            <span className="font-sans text-xs font-medium text-[#57554E]">
              502 Error Rate
            </span>
            <span className="font-mono text-xs font-medium text-[#171715] tabular-nums">
              0.0% → 28.4%
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#625F58] tabular-nums">
            Simulated demo data · 05:45–05:53 UTC
          </span>
        </div>

        <svg
          viewBox="0 0 240 62"
          className="h-14 w-full overflow-visible"
          role="img"
          aria-label="502 Error Rate spike after v2.18.4 deploy"
        >
          <line x1="8" y1="54" x2="232" y2="54" stroke="#D6D3CB" strokeWidth="1" />
          <line x1="8" y1="30" x2="232" y2="30" stroke="#E5E2DA" strokeWidth="1" />

          <line
            x1="98"
            y1="6"
            x2="98"
            y2="54"
            stroke="#625F58"
            strokeWidth="1"
            strokeDasharray="3 2"
          />
          <text
            x="102"
            y="13"
            fill="#57554E"
            fontSize="8"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            v2.18.4
          </text>

          <polygon points={areaPoints} fill="rgba(185, 28, 28, 0.08)" />
          <polyline
            fill="none"
            stroke="#B91C1C"
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
          <circle cx="232" cy="7" r="2.2" fill="#B91C1C" />
        </svg>
      </div>
    );
  }

  return (
    <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-1.5 w-1.5 bg-[#166534]" />
          <span className="font-sans text-xs font-medium text-[#57554E]">
            Refuted Baselines
          </span>
          <span className="font-mono text-xs font-medium text-[#171715] tabular-nums">
            DB Pool: 24% · Redis: 1.8ms
          </span>
        </div>
        <span className="font-mono text-[11px] font-medium text-[#9A3412] tabular-nums">
          504 JWKS: 19.2%
        </span>
      </div>

      <svg
        viewBox="0 0 240 58"
        className="h-13 w-full overflow-visible"
        role="img"
        aria-label="Flat healthy DB Pool 24% and Redis 1.8ms baselines refuting saturation"
      >
        <line x1="8" y1="50" x2="232" y2="50" stroke="#D6D3CB" strokeWidth="1" />
        <line
          x1="8"
          y1="14"
          x2="232"
          y2="14"
          stroke="#D6D3CB"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <text
          x="10"
          y="11"
          fill="#625F58"
          fontSize="7.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          saturation threshold (85%)
        </text>

        <polyline
          fill="none"
          stroke="#166534"
          strokeWidth="1.5"
          strokeLinecap="round"
          points="8,36 46,35 84,36 122,35 160,36 198,35 232,36"
        />
        <polyline
          fill="none"
          stroke="#57554E"
          strokeWidth="1.25"
          strokeDasharray="4 2"
          strokeLinecap="round"
          points="8,45 46,45 84,44 122,45 160,45 198,44 232,45"
        />
      </svg>
    </div>
  );
}
