import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { RuntimeHealth } from '@/types/opstrace';

export const dynamic = 'force-dynamic';

function parseOutputsString(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  if (!trimmed.startsWith('{')) {
    try {
      candidates.push(Buffer.from(trimmed, 'base64').toString('utf-8').trim());
    } catch {
      // Not valid base64; ignore
    }
  }

  for (const candidate of candidates) {
    if (!candidate.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (Object.keys(record).length > 0) {
          return record;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

function loadAmplifyOutputs(): Record<string, unknown> | null {
  const envOutputs =
    process.env.AMPLIFY_OUTPUTS_JSON || process.env.NEXT_PUBLIC_AMPLIFY_OUTPUTS_JSON;
  if (envOutputs) {
    const parsedFromEnv = parseOutputsString(envOutputs);
    if (parsedFromEnv) return parsedFromEnv;
  }

  try {
    const outputsPath = path.join(process.cwd(), 'amplify_outputs.json');
    if (!fs.existsSync(outputsPath)) return null;
    const raw = fs.readFileSync(outputsPath, 'utf-8');
    return parseOutputsString(raw);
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
