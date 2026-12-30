import { NextRequest, NextResponse } from 'next/server';
import { getGen3PublicClientConfig } from '@/lib/amplify/gen3Adapter';
import {
  BackendWakingError,
  COLD_START_WAKING_MESSAGE,
  isBackendWakingSignal,
} from '@/lib/amplify/keepAlive';
import {
  checkGen3AuthRateLimitAsync,
  extractClientKeys,
  type Gen3AuthRateAction,
} from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const SESSION_COOKIE_NAME = 'opstrace_gen3_session';

function getExpectedOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const fwdProto =
    request.headers.get('x-forwarded-proto') || request.nextUrl.protocol.replace(':', '') || 'https';
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return request.nextUrl.origin;
}

function isOriginAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const expected = getExpectedOrigin(request);
  return origin === expected || origin === request.nextUrl.origin;
}

function encodeCookieValue(rawCookieHeader: string): string {
  return Buffer.from(rawCookieHeader, 'utf8').toString('base64url');
}

function decodeCookieValue(encoded: string | undefined): string {
  if (!encoded) return '';
  try {
    return Buffer.from(encoded, 'base64url').toString('utf8');
  } catch {
    return '';
  }
}

function extractCookiePairs(res: Response): string {
  const list =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie') as string]
        : [];
  return list
    .map((entry) => entry.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

function shouldUseSecureCookie(request: NextRequest): boolean {
  const fwdProto = request.headers.get('x-forwarded-proto');
  if (fwdProto) return fwdProto === 'https';
  return request.nextUrl.protocol === 'https:';
}

function getGen3BackendBase(): { authBase: string; apiKey: string } | null {
  const cfg = getGen3PublicClientConfig();
  if (!cfg?.url || !cfg.publishableKey) return null;
  return {
    authBase: `${cfg.url.replace(/\/+$/, '')}/auth`,
    apiKey: cfg.publishableKey,
  };
}

async function exchangeCookieForJwt(
  authBase: string,
  apiKey: string,
  cookieHeader: string,
  originHeader: string
): Promise<{
  user: { id: string; email: string; displayName: string; provider: 'amplify-gen3' } | null;
  jwt: string | null;
}> {
  if (!cookieHeader) return { user: null, jwt: null };

  const headers: Record<string, string> = {
    apikey: apiKey,
    Cookie: cookieHeader,
    Origin: originHeader,
  };

  const sessionRes = await fetch(`${authBase}/get-session`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (isBackendWakingSignal(sessionRes.status)) {
    throw new BackendWakingError(`${COLD_START_WAKING_MESSAGE}.`);
  }
  if (!sessionRes.ok) {
    return { user: null, jwt: null };
  }
  const sessionData = (await sessionRes.json().catch(() => null)) as {
    user?: { id?: string; email?: string; name?: string; emailVerified?: boolean };
  } | null;

  if (!sessionData?.user?.id || !sessionData.user.email) {
    return { user: null, jwt: null };
  }

  const tokenRes = await fetch(`${authBase}/token`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (isBackendWakingSignal(tokenRes.status)) {
    throw new BackendWakingError(`${COLD_START_WAKING_MESSAGE}.`);
  }
  if (!tokenRes.ok) {
    return { user: null, jwt: null };
  }
  const tokenData = (await tokenRes.json().catch(() => null)) as { token?: string } | null;
  if (!tokenData?.token) {
    return { user: null, jwt: null };
  }

  return {
    user: {
      id: sessionData.user.id,
      email: sessionData.user.email,
      displayName: sessionData.user.name || sessionData.user.email.split('@')[0],
      provider: 'amplify-gen3',
    },
    jwt: tokenData.token,
  };
}

export async function GET(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }

  const backend = getGen3BackendBase();
  if (!backend) {
    return NextResponse.json({ user: null, jwt: null });
  }

  const rawCookie = decodeCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!rawCookie) {
    return NextResponse.json({ user: null, jwt: null });
  }

  try {
    const originHeader = getExpectedOrigin(request);
    const result = await exchangeCookieForJwt(
      backend.authBase,
      backend.apiKey,
      rawCookie,
      originHeader
    );
    if (!result.user || !result.jwt) {
      const res = NextResponse.json({ user: null, jwt: null });
      res.cookies.set(SESSION_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
        secure: shouldUseSecureCookie(request),
      });
      return res;
    }

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    if (err instanceof BackendWakingError) {
      return NextResponse.json(
        {
          user: null,
          jwt: null,
          code: 'BACKEND_WAKING',
          error: COLD_START_WAKING_MESSAGE,
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ user: null, jwt: null });
  }
}

export async function POST(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }

  const backend = getGen3BackendBase();
  if (!backend) {
    return NextResponse.json(
      { error: 'Amplify Gen 3 authentication is not configured on this environment.' },
      { status: 503 }
    );
  }

  const originHeader = request.headers.get('origin') || getExpectedOrigin(request);
  const body = (await request.json().catch(() => ({}))) as {
    action?: 'signIn' | 'signUp' | 'resendVerification' | 'signOut';
    email?: string;
    password?: string;
  };

  if (
    body.action === 'signUp' ||
    body.action === 'resendVerification' ||
    body.action === 'signIn'
  ) {
    const rateKeys = extractClientKeys(request);
    const rateLimit = await checkGen3AuthRateLimitAsync(rateKeys, body.action as Gen3AuthRateAction);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many ${body.action} attempts from this IP. Retry in ${rateLimit.retryAfterSec}s.`,
          retryAfterSec: rateLimit.retryAfterSec,
          code: 'RATE_LIMITED',
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimit.retryAfterSec),
            'X-RateLimit-Limit': String(rateLimit.limit),
            'X-RateLimit-Remaining': '0',
          },
        }
      );
    }
  }

  if (body.action === 'signOut') {
    const rawCookie = decodeCookieValue(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    if (rawCookie) {
      await fetch(`${backend.authBase}/sign-out`, {
        method: 'POST',
        headers: {
          apikey: backend.apiKey,
          Cookie: rawCookie,
          Origin: originHeader,
        },
      }).catch(() => undefined);
    }
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      secure: shouldUseSecureCookie(request),
    });
    return res;
  }

  if (body.action === 'signUp') {
    const email = (body.email ?? '').trim();
    const password = body.password ?? '';
    let upstream: Response;
    try {
      upstream = await fetch(`${backend.authBase}/sign-up/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: backend.apiKey,
          Origin: originHeader,
        },
        body: JSON.stringify({
          email,
          password,
          name: email.split('@')[0] || 'engineer',
          callbackURL: originHeader,
        }),
      });
    } catch {
      return NextResponse.json(
        {
          error:
            `${COLD_START_WAKING_MESSAGE}. Please retry shortly.`,
          code: 'BACKEND_WAKING',
        },
        { status: 503 }
      );
    }

    const rawText = await upstream.text().catch(() => '');
    let data: {
      token?: string | null;
      user?: { id?: string; email?: string; name?: string; emailVerified?: boolean } | null;
      message?: string;
      code?: string;
    } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      data = {};
    }

    if (!upstream.ok) {
      if (isBackendWakingSignal(upstream.status, rawText)) {
        return NextResponse.json(
          {
            error:
              `${COLD_START_WAKING_MESSAGE}. Please retry shortly.`,
            code: 'BACKEND_WAKING',
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: data.message || `Sign-up failed (HTTP ${upstream.status}).`, code: data.code },
        { status: upstream.status }
      );
    }

    const cookiePairs = extractCookiePairs(upstream);
    if (!data.token || !cookiePairs || data.user?.emailVerified === false) {
      return NextResponse.json({ user: null, needsConfirmation: true });
    }

    const sessionResult = await exchangeCookieForJwt(
      backend.authBase,
      backend.apiKey,
      cookiePairs,
      originHeader
    );
    if (!sessionResult.user || !sessionResult.jwt) {
      return NextResponse.json({ user: null, needsConfirmation: true });
    }

    const res = NextResponse.json({
      user: sessionResult.user,
      jwt: sessionResult.jwt,
      needsConfirmation: false,
    });
    res.cookies.set(SESSION_COOKIE_NAME, encodeCookieValue(cookiePairs), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      secure: shouldUseSecureCookie(request),
    });
    return res;
  }

  if (body.action === 'resendVerification') {
    const email = (body.email ?? '').trim();
    const upstream = await fetch(`${backend.authBase}/send-verification-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: backend.apiKey,
        Origin: originHeader,
      },
      body: JSON.stringify({
        email,
        callbackURL: originHeader,
      }),
    });

    const data = (await upstream.json().catch(() => ({}))) as {
      message?: string;
      code?: string;
    };
    if (!upstream.ok) {
      return NextResponse.json(
        {
          error:
            upstream.status === 429
              ? 'Verification email rate limit reached (max 1/minute). Wait 60 seconds before retrying.'
              : data.message || `Could not resend verification email (HTTP ${upstream.status}).`,
          code: data.code,
        },
        { status: upstream.status }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'signIn') {
    const email = (body.email ?? '').trim();
    const password = body.password ?? '';
    let upstream: Response;
    try {
      upstream = await fetch(`${backend.authBase}/sign-in/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: backend.apiKey,
          Origin: originHeader,
        },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      return NextResponse.json(
        {
          error:
            `${COLD_START_WAKING_MESSAGE}. Please retry shortly.`,
          code: 'BACKEND_WAKING',
        },
        { status: 503 }
      );
    }

    const rawText = await upstream.text().catch(() => '');
    let data: {
      token?: string;
      user?: { id?: string; email?: string; name?: string; emailVerified?: boolean };
      message?: string;
      code?: string;
    } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      data = {};
    }

    if (!upstream.ok) {
      if (isBackendWakingSignal(upstream.status, rawText)) {
        return NextResponse.json(
          {
            error:
              `${COLD_START_WAKING_MESSAGE}. Please retry shortly.`,
            code: 'BACKEND_WAKING',
          },
          { status: 503 }
        );
      }
      const msg =
        data.code === 'EMAIL_NOT_VERIFIED' || upstream.status === 403
          ? `Email not verified yet. Open the verification link sent to ${email} before signing in.`
          : data.message || `Sign-in failed (HTTP ${upstream.status}).`;
      return NextResponse.json({ error: msg, code: data.code }, { status: upstream.status });
    }

    const cookiePairs = extractCookiePairs(upstream);
    const sessionResult = await exchangeCookieForJwt(
      backend.authBase,
      backend.apiKey,
      cookiePairs,
      originHeader
    );
    if (!sessionResult.user || !sessionResult.jwt) {
      return NextResponse.json(
        { error: 'Signed in, but failed to exchange session for a short-lived JWT.' },
        { status: 502 }
      );
    }

    const res = NextResponse.json(sessionResult, {
      headers: { 'Cache-Control': 'no-store' },
    });
    res.cookies.set(SESSION_COOKIE_NAME, encodeCookieValue(cookiePairs), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      secure: shouldUseSecureCookie(request),
    });
    return res;
  }

  return NextResponse.json({ error: 'Unsupported auth action.' }, { status: 400 });
}
