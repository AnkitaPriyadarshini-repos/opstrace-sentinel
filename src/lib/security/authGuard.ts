import fs from 'node:fs';
import path from 'node:path';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { CognitoJwtVerifierSingleUserPool } from 'aws-jwt-verify/cognito-verifier';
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

export interface CognitoPoolConfig {
  userPoolId: string;
  clientId: string | null;
}

export function getCognitoPoolConfig(): CognitoPoolConfig | null {
  const outputs = loadAmplifyOutputs();
  if (outputs && typeof outputs.auth === 'object' && outputs.auth) {
    const authCfg = outputs.auth as Record<string, unknown>;
    const userPoolId =
      typeof authCfg.user_pool_id === 'string' && authCfg.user_pool_id.trim()
        ? authCfg.user_pool_id.trim()
        : null;
    if (userPoolId) {
      const clientId =
        typeof authCfg.user_pool_client_id === 'string' && authCfg.user_pool_client_id.trim()
          ? authCfg.user_pool_client_id.trim()
          : null;
      return { userPoolId, clientId };
    }
  }

  const envPoolId = process.env.COGNITO_USER_POOL_ID?.trim();
  if (envPoolId) {
    return {
      userPoolId: envPoolId,
      clientId: process.env.COGNITO_CLIENT_ID?.trim() || null,
    };
  }

  return null;
}

export function hasCognitoAuthConfig(): boolean {
  return Boolean(getCognitoPoolConfig());
}

export function isDemoModeAllowed(): boolean {
  if (process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'true') return true;
  if (process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === 'false') return false;
  return !hasCognitoAuthConfig();
}

export type AuthCheckOutcome =
  | { ok: true; via: 'cognito' | 'demo'; subject?: string }
  | { ok: false; status: 401 | 403; error: string };

type CachedVerifier = CognitoJwtVerifierSingleUserPool<{
  userPoolId: string;
  tokenUse: null;
  clientId: string | null;
}>;

const verifierCache = new Map<string, CachedVerifier>();

export function getCognitoJwtVerifier(
  userPoolId: string,
  clientId: string | null = null
): CachedVerifier {
  const cacheKey = `${userPoolId}::${clientId ?? ''}`;
  const existing = verifierCache.get(cacheKey);
  if (existing) return existing;

  const created = CognitoJwtVerifier.create({
    userPoolId,
    tokenUse: null,
    clientId,
  });
  verifierCache.set(cacheKey, created);
  return created;
}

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

async function verifyCognitoJwt(
  token: string,
  poolConfig: CognitoPoolConfig | null
): Promise<{ valid: true; subject: string } | { valid: false; error: string }> {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[2] || !parts[2].trim()) {
    return { valid: false, error: 'Malformed or unsigned JWT token.' };
  }

  const header = decodeBase64UrlJson(parts[0]);
  if (
    !header ||
    typeof header.alg !== 'string' ||
    header.alg.toLowerCase() === 'none'
  ) {
    return { valid: false, error: 'Rejected unsigned or disallowed JWT algorithm (alg=none).' };
  }

  if (!poolConfig) {
    return {
      valid: false,
      error: 'Cognito User Pool configuration is missing; cannot verify JWT signature.',
    };
  }

  try {
    const verifier = getCognitoJwtVerifier(poolConfig.userPoolId, poolConfig.clientId);
    const payload = await verifier.verify(token);
    if (payload.token_use !== 'id' && payload.token_use !== 'access') {
      return { valid: false, error: 'Cognito JWT token_use must be id or access.' };
    }
    if (typeof payload.sub !== 'string' || !payload.sub) {
      return { valid: false, error: 'Cognito JWT missing sub claim.' };
    }
    return { valid: true, subject: payload.sub };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'JWT signature verification failed.';
    return { valid: false, error: `Invalid or expired Cognito JWT: ${msg}` };
  }
}

/**
 * Enforces fail-closed auth guards on API routes:
 * - Always cryptographically verifies Cognito JWTs via aws-jwt-verify (rejects alg=none & forged tokens with 401).
 * - For `allowSimulatedDemo: true` (e.g. SIMULATED /api/analyze), allows access when `isDemoModeAllowed()` is true.
 * - For `allowSimulatedDemo: false` (e.g. /api/dispatch or live CloudWatch ingestion), requires verified Cognito auth.
 */
export async function verifyApiAccess(
  request: NextRequest,
  options: { allowSimulatedDemo: boolean }
): Promise<AuthCheckOutcome> {
  const poolConfig = getCognitoPoolConfig();
  const token = extractCognitoTokenFromRequest(request);

  if (token) {
    const verified = await verifyCognitoJwt(token, poolConfig);
    if (!verified.valid) {
      return { ok: false, status: 401, error: verified.error };
    }
    return { ok: true, via: 'cognito', subject: verified.subject };
  }

  if (options.allowSimulatedDemo && isDemoModeAllowed()) {
    return { ok: true, via: 'demo' };
  }

  if (!poolConfig) {
    return {
      ok: false,
      status: 403,
      error: 'Endpoint is disabled in local/demo mode without Cognito authentication.',
    };
  }

  return {
    ok: false,
    status: 401,
    error: 'Authentication required: provide a valid Amazon Cognito JWT token.',
  };
}

/**
 * Checks whether the caller holds a cryptographically/backend-verified signed-in session
 * (either Amazon Cognito JWT or Amplify Gen 3 HttpOnly Better Auth session cookie).
 */
export async function resolveVerifiedSessionUser(
  request: NextRequest
): Promise<{ verified: true; userId: string } | { verified: false }> {
  const cognito = await verifyApiAccess(request, { allowSimulatedDemo: false });
  if (cognito.ok && cognito.via === 'cognito' && cognito.subject) {
    return { verified: true, userId: cognito.subject };
  }

  const encodedSession = request.cookies.get('opstrace_gen3_session')?.value;
  if (!encodedSession) {
    return { verified: false };
  }

  let cookieHeader = '';
  try {
    cookieHeader = Buffer.from(encodedSession, 'base64url').toString('utf8');
  } catch {
    return { verified: false };
  }
  if (!cookieHeader) return { verified: false };

  const backendUrl = (
    process.env.AMPLIFY_BACKEND_URL ||
    process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!backendUrl || !apiKey) {
    return { verified: false };
  }

  try {
    const res = await fetch(`${backendUrl}/auth/get-session`, {
      method: 'GET',
      headers: { apikey: apiKey, Cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { verified: false };
    const data = (await res.json().catch(() => null)) as {
      user?: { id?: string; emailVerified?: boolean } | null;
    } | null;
    if (data?.user?.id && data.user.emailVerified !== false) {
      return { verified: true, userId: data.user.id };
    }
    return { verified: false };
  } catch {
    return { verified: false };
  }
}
