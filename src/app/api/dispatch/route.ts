import { NextRequest, NextResponse } from 'next/server';
import {
  buildWebhookPayload,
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
  let body: DispatchRequestBody;
  try {
    body = (await request.json()) as DispatchRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const webhookUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : 'OpsTrace Incident COE';
  const markdown = typeof body.markdown === 'string' ? body.markdown.trim() : '';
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

  if (isDisallowedHostname(parsedUrl.hostname)) {
    return NextResponse.json(
      { ok: false, error: 'Private or loopback webhook hosts are not permitted.' },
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
