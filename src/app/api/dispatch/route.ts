import { NextRequest, NextResponse } from 'next/server';
import { hasCognitoAuthConfig, verifyApiAccess } from '@/lib/security/authGuard';
import { readBoundedJsonBody, sanitizeLogText } from '@/lib/security/validation';
import {
  buildWebhookPayload,
  isAllowedWebhookHost,
  isDisallowedHostname,
  resolveWebhookFormat,
  WebhookFormat,
} from '@/lib/webhook';

export const dynamic = 'force-dynamic';

interface DispatchRequestBody {
  webhookUrl?: unknown;
  title?: unknown;
  markdown?: unknown;
  format?: unknown;
}

export async function POST(request: NextRequest) {
  if (!hasCognitoAuthConfig()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Outbound webhook dispatch is disabled in demo/local mode. Configure Amazon Cognito authentication to enable.',
      },
      { status: 403 }
    );
  }

  const auth = await verifyApiAccess(request, { allowSimulatedDemo: false });
  if (!auth.ok || auth.via !== 'cognito') {
    return NextResponse.json(
      {
        ok: false,
        error: auth.ok ? 'Amazon Cognito session required for webhook dispatch.' : auth.error,
      },
      { status: auth.ok ? 403 : auth.status }
    );
  }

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

  const body = parsedJson.data as DispatchRequestBody;
  const webhookUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? sanitizeLogText(body.title).trim().slice(0, 200)
      : 'OpsTrace Incident COE';
  const markdown = typeof body.markdown === 'string' ? sanitizeLogText(body.markdown).trim() : '';
  const requestedFormat =
    typeof body.format === 'string' &&
    ['auto', 'slack', 'discord', 'telegram', 'generic'].includes(body.format)
      ? (body.format as WebhookFormat)
      : 'auto';

  if (!webhookUrl) {
    return NextResponse.json({ ok: false, error: 'Webhook URL is required.' }, { status: 400 });
  }

  if (!markdown) {
    return NextResponse.json({ ok: false, error: 'COE markdown payload is empty.' }, { status: 400 });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(webhookUrl);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid webhook URL syntax.' }, { status: 400 });
  }

  if (parsedUrl.protocol !== 'https:') {
    return NextResponse.json(
      { ok: false, error: 'Only https:// webhook endpoints are permitted.' },
      { status: 400 }
    );
  }

  if (isDisallowedHostname(parsedUrl.hostname) || !isAllowedWebhookHost(parsedUrl.hostname)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Webhook host is not permitted. Allowed hosts: hooks.slack.com, discord.com, discordapp.com, api.telegram.org.',
      },
      { status: 400 }
    );
  }

  const resolvedFormat = resolveWebhookFormat(parsedUrl.hostname, requestedFormat);
  const payload = buildWebhookPayload(resolvedFormat, title, markdown);

  try {
    const upstream = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      const errBody = await upstream.text().catch(() => '');
      return NextResponse.json(
        {
          ok: false,
          format: resolvedFormat,
          status: upstream.status,
          error: `Webhook returned HTTP ${upstream.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      format: resolvedFormat,
      status: upstream.status,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Webhook request failed';
    return NextResponse.json(
      { ok: false, format: resolvedFormat, error: message },
      { status: 502 }
    );
  }
}
