import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { RuntimeHealth } from '@/types/opstrace';

export const dynamic = 'force-dynamic';

function loadAmplifyOutputs(): Record<string, unknown> | null {
  try {
    const outputsPath = path.join(process.cwd(), 'amplify_outputs.json');
    if (!fs.existsSync(outputsPath)) return null;
    const raw = fs.readFileSync(outputsPath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.keys(parsed).length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const includeOutputs = request.nextUrl.searchParams.get('includeOutputs') === '1';
  const amplifyOutputs = loadAmplifyOutputs();
  const amplifyConfigured = Boolean(amplifyOutputs);

  const hasBedrock = Boolean(process.env.BEDROCK_MODEL_ID || process.env.AWS_BEDROCK_MODEL_ID);
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);
  const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  const llmProvider: RuntimeHealth['llmProvider'] = hasBedrock
    ? 'bedrock'
    : hasOpenAi
      ? 'openai'
      : hasAnthropic
        ? 'anthropic'
        : 'local-engine';

  const forceLocalMode = process.env.NEXT_PUBLIC_FORCE_LOCAL_MODE === 'true';
  const recommendedMode: RuntimeHealth['recommendedMode'] =
    forceLocalMode || !amplifyConfigured ? 'local' : 'aws';

  const body: RuntimeHealth & { amplifyOutputs?: Record<string, unknown> | null } = {
    amplifyConfigured,
    llmConfigured: hasBedrock || hasOpenAi || hasAnthropic,
    llmProvider,
    forceLocalMode,
    recommendedMode,
  };

  if (includeOutputs) {
    body.amplifyOutputs = amplifyOutputs;
  }

  return NextResponse.json(body);
}
