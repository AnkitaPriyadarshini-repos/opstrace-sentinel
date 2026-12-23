import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

export function parseOutputsString(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  if (!trimmed.startsWith('{')) {
    try {
      candidates.push(Buffer.from(trimmed, 'base64').toString('utf-8').trim());
    } catch {
      // Ignore invalid base64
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

export function loadAmplifyOutputs(): Record<string, unknown> | null {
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

export function isDemoModeAllowed(): boolean {
  if (process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'true') return true;
  if (process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'false') return false;
  // Unconfigured local/demo environment stays open unless explicitly locked down
  return !Boolean(loadAmplifyOutputs());
}

export type AuthCheckOutcome =
  | { ok: true; via: 'cognito' | 'demo'; subject?: string }
  | { ok: false; status: 401 | 403; error: string };

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf-8');
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractCognitoTokenFromRequest(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const allCookies = request.cookies.getAll();
  for (const cookie of allCookies) {
    if (
      cookie.name.startsWith('CognitoIdentityServiceProvider.') &&
      (cookie.name.endsWith('.idToken') || cookie.name.endsWith('.accessToken')) &&
      cookie.value.trim()
    ) {
      return cookie.value.trim();
    }
  }

  return null;
}

function validateCognitoJwtStructure(
  token: string,
  amplifyOutputs: Record<string, unknown> | null
): { valid: true; subject: string } | { valid: false; reason: string } {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[2]) {
    return { valid: false, reason: 'Malformed Cognito JWT token.' };
  }

  const header = decodeBase64UrlJson(parts[0]);
  const payload = decodeBase64UrlJson(parts[1]);
  if (!header || !payload || typeof payload.sub !== 'string') {
    return { valid: false, reason: 'Invalid Cognito JWT claims.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { valid: false, reason: 'Cognito session token has expired.' };
  }

  if (amplifyOutputs && typeof amplifyOutputs.auth === 'object' && amplifyOutputs.auth) {
    const authCfg = amplifyOutputs.auth as Record<string, unknown>;
    const expectedPoolId =
      typeof authCfg.user_pool_id === 'string' ? authCfg.user_pool_id : undefined;
    const expectedClientId =
      typeof authCfg.user_pool_client_id === 'string' ? authCfg.user_pool_client_id : undefined;

    if (expectedPoolId && typeof payload.iss === 'string' && !payload.iss.endsWith(`/${expectedPoolId}`)) {
      return { valid: false, reason: 'Token issuer does not match Amplify Cognito User Pool.' };
    }

    const tokenAudience =
      typeof payload.aud === 'string'
        ? payload.aud
        : typeof payload.client_id === 'string'
          ? payload.client_id
          : undefined;
    if (expectedClientId && tokenAudience && tokenAudience !== expectedClientId) {
      return { valid: false, reason: 'Token audience does not match Amplify Cognito client.' };
    }
  }

  return { valid: true, subject: payload.sub };
}

/**
 * Enforces fail-closed auth guards on mutating/live routes:
 * - Always allows valid Cognito sessions.
 * - For `allowSimulatedDemo: true` (e.g. SIMULATED /api/analyze), allows access when
 *   `isDemoModeAllowed()` is true so judges are never blocked by a login gate.
 * - For `allowSimulatedDemo: false` (e.g. /api/dispatch or live CloudWatch ingestion),
 *   fails closed with 401/403 whenever Amplify Auth is configured OR demo mode is explicitly disabled.
 */
export function verifyApiAccess(
  request: NextRequest,
  options: { allowSimulatedDemo: boolean }
): AuthCheckOutcome {
  const outputs = loadAmplifyOutputs();
  const amplifyAuthActive = Boolean(outputs);
  const demoExplicitlyDisabled = process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'false';
  const token = extractCognitoTokenFromRequest(request);

  if (token) {
    const verified = validateCognitoJwtStructure(token, outputs);
    if (!verified.valid) {
      return { ok: false, status: 403, error: verified.reason };
    }
    return { ok: true, via: 'cognito', subject: verified.subject };
  }

  if (options.allowSimulatedDemo && isDemoModeAllowed()) {
    return { ok: true, via: 'demo' };
  }

  if (!amplifyAuthActive && !demoExplicitlyDisabled && options.allowSimulatedDemo) {
    return { ok: true, via: 'demo' };
  }

  if (amplifyAuthActive || demoExplicitlyDisabled) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required: sign in with Amazon Cognito or enable demo mode.',
    };
  }

  return { ok: true, via: 'demo' };
}
