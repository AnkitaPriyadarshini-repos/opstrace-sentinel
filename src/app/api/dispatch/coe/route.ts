import { NextRequest, NextResponse } from 'next/server';
import { resolveVerifiedSessionUser } from '@/lib/security/authGuard';
import { checkCoeDispatchRateLimit, extractClientKeys } from '@/lib/security/rateLimit';
import { readBoundedJsonBody, sanitizeLogText } from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

interface DispatchCoeBody {
  recipientEmail?: unknown;
  recipientName?: unknown;
  senderEmail?: unknown;
  senderName?: unknown;
  title?: unknown;
  verdict?: unknown;
  confidenceScore?: unknown;
  citationsCount?: unknown;
  markdown?: unknown;
  sandbox?: unknown;
}

const SIMPLE_EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLACEHOLDER_EMAIL_RX = /@(example\.org|example\.com)$/i;
const REDACTED_SENDER_EMAIL = 'redacted-sender@example.org';

function isAllowedCoeRecipient(recipientEmail: string): boolean {
  const normalized = recipientEmail.trim().toLowerCase();
  const atIdx = normalized.lastIndexOf('@');
  if (atIdx === -1) return false;
  const domain = normalized.slice(atIdx + 1);
  const configured = (process.env.OPSTRACE_COE_ALLOWED_DOMAINS || '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const allowedDomains = new Set(['example.org', 'example.com', ...configured]);
  return allowedDomains.has(domain);
}

export async function POST(request: NextRequest) {
  const parsedJson = await readBoundedJsonBody(request, 64 * 1024);
  if (!parsedJson.ok) {
    return NextResponse.json({ ok: false, error: parsedJson.error }, { status: parsedJson.status });
  }

  if (!parsedJson.data || typeof parsedJson.data !== 'object' || Array.isArray(parsedJson.data)) {
    return NextResponse.json(
      { ok: false, error: 'Request payload must be a JSON object.' },
      { status: 400 }
    );
  }

  const body = parsedJson.data as DispatchCoeBody;
  const rawRecipient =
    typeof body.recipientEmail === 'string' ? body.recipientEmail.trim() : '';
  const recipientEmail = rawRecipient || 'oncall-triage@example.org';
  if (!SIMPLE_EMAIL_RX.test(recipientEmail) || recipientEmail.length > 160) {
    return NextResponse.json(
      { ok: false, error: 'Provide a valid recipient email address.' },
      { status: 400 }
    );
  }

  const markdown = typeof body.markdown === 'string' ? sanitizeLogText(body.markdown).trim() : '';
  if (!markdown) {
    return NextResponse.json(
      { ok: false, error: 'COE markdown payload is empty.' },
      { status: 400 }
    );
  }

  const title =
    typeof body.title === 'string' && body.title.trim()
      ? sanitizeLogText(body.title).trim().slice(0, 160)
      : 'OpsTrace Verified COE';
  const recipientName =
    typeof body.recipientName === 'string' && body.recipientName.trim()
      ? sanitizeLogText(body.recipientName).trim().slice(0, 100)
      : 'On-Call Engineering';
  const envSenderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || 'opstrace-sentinel@example.org';
  const senderEmail = SIMPLE_EMAIL_RX.test(envSenderEmail)
    ? envSenderEmail
    : 'opstrace-sentinel@example.org';
  const responseSenderEmail = PLACEHOLDER_EMAIL_RX.test(senderEmail)
    ? senderEmail
    : REDACTED_SENDER_EMAIL;
  const senderName =
    typeof body.senderName === 'string' && body.senderName.trim()
      ? sanitizeLogText(body.senderName).trim().slice(0, 100)
      : process.env.BREVO_SENDER_NAME?.trim() || 'OpsTrace Sentinel';
  const verdict = typeof body.verdict === 'string' ? body.verdict.trim() : 'grounded';
  const confidenceScore =
    typeof body.confidenceScore === 'number' && Number.isFinite(body.confidenceScore)
      ? Math.max(0, Math.min(1, body.confidenceScore))
      : null;
  const citationsCount =
    typeof body.citationsCount === 'number' && Number.isFinite(body.citationsCount)
      ? Math.max(0, Math.floor(body.citationsCount))
      : 0;
  const sandbox = body.sandbox === true;

  const subjectPrefix = verdict === 'grounded' ? '[Verified COE]' : '[Escalated Triage COE]';
  const brevoPayload = {
    sender: { name: senderName, email: responseSenderEmail },
    to: [{ email: recipientEmail, name: recipientName }],
    subject: `${subjectPrefix} ${title}`,
    textContent: markdown,
    tags: ['opstrace-sentinel', `verdict-${verdict}`],
    ...(sandbox ? { headers: { 'X-Sib-Sandbox': 'drop' } } : {}),
    metadata: {
      verdict,
      confidenceScore,
      citationsCount,
    },
  };

  const apiKey = process.env.BREVO_API_KEY?.trim() || '';
  const auth = await resolveVerifiedSessionUser(request);
  if (auth.verified && !isAllowedCoeRecipient(recipientEmail)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Recipient domain is not permitted. Only allowlisted domains may receive COE dispatches.',
      },
      { status: 403 }
    );
  }

  const canTransmitBrevo = Boolean(apiKey) && auth.verified;

  if (!canTransmitBrevo) {
    const reason = !apiKey
      ? 'BREVO_API_KEY is not configured; returning structured dry-run preview.'
      : 'Guest/unauthenticated session; returning structured dry-run preview without external email transmission.';
    return NextResponse.json({
      ok: true,
      mode: 'dry-run',
      sandbox,
      reason,
      payload: brevoPayload,
    });
  }

  const clientKeys = extractClientKeys(request, {
    sessionSubject: `user:${auth.userId}`,
  });
  const rateLimit = checkCoeDispatchRateLimit(clientKeys);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too Many Requests: COE email dispatch limit exceeded (${rateLimit.scope}). Retry in ${rateLimit.retryAfterSec}s.`,
        retryAfterSec: rateLimit.retryAfterSec,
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

  try {
    const upstreamHeaders: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': apiKey,
    };
    if (sandbox) {
      upstreamHeaders['X-Sib-Sandbox'] = 'drop';
    }

    const upstream = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: upstreamHeaders,
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: brevoPayload.to,
        subject: brevoPayload.subject,
        textContent: brevoPayload.textContent,
        tags: brevoPayload.tags,
        ...(brevoPayload.headers ? { headers: brevoPayload.headers } : {}),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      const errBody = await upstream.text().catch(() => '');
      return NextResponse.json(
        {
          ok: false,
          mode: sandbox ? 'sandbox' : 'live',
          status: upstream.status,
          error: `Brevo API returned HTTP ${upstream.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`,
        },
        { status: 502 }
      );
    }

    const upstreamJson = (await upstream.json().catch(() => null)) as {
      messageId?: string;
    } | null;

    return NextResponse.json({
      ok: true,
      mode: sandbox ? 'sandbox' : 'live',
      sandbox,
      status: upstream.status,
      messageId: upstreamJson?.messageId ?? null,
      payload: brevoPayload,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Brevo email request failed';
    return NextResponse.json(
      { ok: false, mode: sandbox ? 'sandbox' : 'live', error: message },
      { status: 502 }
    );
  }
}
