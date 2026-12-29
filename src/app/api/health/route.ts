import { NextRequest, NextResponse } from 'next/server';
import { getGen3PublicClientConfig, isGen3Configured } from '@/lib/amplify/gen3Adapter';
import { probeGen3Backend } from '@/lib/amplify/keepAlive';
import { resolveActiveLlmConfig } from '@/lib/engine/bedrock';
import { getLogIngestionStatus } from '@/lib/ingestion/cloudwatch';
import { isDemoModeAllowed, loadAmplifyOutputs } from '@/lib/security/authGuard';
import { BackendProviderId, RuntimeHealth } from '@/types/opstrace';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const includeOutputs = request.nextUrl.searchParams.get('includeOutputs') === '1';
  const shouldProbe =
    request.nextUrl.searchParams.get('probe') === '1' ||
    request.nextUrl.searchParams.get('keepalive') === '1';
  const touchDatabase = request.nextUrl.searchParams.get('keepalive') === '1';
  const amplifyOutputs = loadAmplifyOutputs();
  const amplifyConfigured = Boolean(amplifyOutputs);
  const gen3Configured = isGen3Configured();
  const gen3Config = gen3Configured ? getGen3PublicClientConfig() : null;

  const activeLlm = resolveActiveLlmConfig();
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);
  const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  const llmProvider: RuntimeHealth['llmProvider'] = activeLlm
    ? activeLlm.provider
    : hasOpenAi
      ? 'openai'
      : hasAnthropic
        ? 'anthropic'
        : 'local-engine';

  const { cloudwatchConfigured, ingestionMode } = getLogIngestionStatus();
  const allowDemoMode = isDemoModeAllowed();
  const forceLocalMode = process.env.NEXT_PUBLIC_FORCE_LOCAL_MODE === 'true';
  const configuredProvider = process.env.NEXT_PUBLIC_BACKEND_PROVIDER;

  const backendProvider: BackendProviderId = forceLocalMode
    ? 'local'
    : configuredProvider === 'amplify-gen3' || (gen3Configured && configuredProvider !== 'local')
      ? 'amplify-gen3'
      : amplifyConfigured
        ? 'amplify-gen2'
        : 'local';

  const recommendedMode: RuntimeHealth['recommendedMode'] =
    forceLocalMode || (!amplifyConfigured && !gen3Configured) ? 'local' : 'aws';

  const backendStatus = shouldProbe
    ? (await probeGen3Backend(gen3Config, { touchDatabase })).backendStatus
    : gen3Configured
      ? 'ready'
      : 'unconfigured';

  const body: RuntimeHealth & {
    amplifyOutputs?: Record<string, unknown> | null;
    gen3Config?: { url: string; publishableKey: string } | null;
  } = {
    amplifyConfigured,
    gen3Configured,
    backendProvider,
    backendStatus,
    llmConfigured: Boolean(activeLlm) || hasOpenAi || hasAnthropic,
    llmProvider,
    cloudwatchConfigured,
    ingestionMode,
    allowDemoMode,
    forceLocalMode,
    recommendedMode,
  };

  if (includeOutputs) {
    body.amplifyOutputs = amplifyOutputs;
    body.gen3Config = gen3Config;
  }

  return NextResponse.json(body);
}
