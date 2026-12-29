import { NextRequest, NextResponse } from 'next/server';
import { getGen3PublicClientConfig } from '@/lib/amplify/gen3Adapter';
import { probeGen3Backend } from '@/lib/amplify/keepAlive';
import { checkPublicAnalyzeRateLimit, extractClientKeys } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * Daily keep-alive & cold-backend wake endpoint.
 * Touches Amplify Gen 3 /health and Data API when configured so idle free-tier databases
 * stay active without breaking or blocking guest/local mode.
 */
export async function GET(request: NextRequest) {
  const keys = extractClientKeys(request);
  const rl = checkPublicAnalyzeRateLimit(keys);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Rate limit exceeded', retryAfterSec: rl.retryAfterSec },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const gen3Config = getGen3PublicClientConfig();
  const probe = await probeGen3Backend(gen3Config, { touchDatabase: true, timeoutMs: 4000 });

  return NextResponse.json(
    {
      ok: probe.backendStatus === 'ready',
      backendStatus: probe.backendStatus,
      latencyMs: probe.latencyMs,
      checkedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
