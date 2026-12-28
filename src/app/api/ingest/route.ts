import { NextRequest, NextResponse } from 'next/server';
import {
  ingestIncidentLogs,
  validateRequestedCloudWatchLogGroup,
} from '@/lib/ingestion/cloudwatch';
import { verifyApiAccess } from '@/lib/security/authGuard';
import { readBoundedJsonBody, sanitizeLogText } from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyApiAccess(request, { allowSimulatedDemo: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsedJson = await readBoundedJsonBody(request, 32 * 1024);
  if (!parsedJson.ok) {
    return NextResponse.json({ error: parsedJson.error }, { status: parsedJson.status });
  }

  if (!parsedJson.data || typeof parsedJson.data !== 'object' || Array.isArray(parsedJson.data)) {
    return NextResponse.json({ error: 'Request payload must be a JSON object.' }, { status: 400 });
  }

  const body = parsedJson.data as Record<string, unknown>;
  const workspaceName =
    typeof body.workspaceName === 'string' && body.workspaceName.trim()
      ? sanitizeLogText(body.workspaceName).trim().slice(0, 128)
      : 'default-workspace';
  const requestedLogGroup =
    typeof body.logGroupName === 'string' && body.logGroupName.trim()
      ? sanitizeLogText(body.logGroupName).trim().slice(0, 256)
      : undefined;

  const logGroupCheck = validateRequestedCloudWatchLogGroup(requestedLogGroup);
  if (!logGroupCheck.ok) {
    return NextResponse.json({ error: logGroupCheck.error }, { status: logGroupCheck.status });
  }

  const lookbackMinutes =
    typeof body.lookbackMinutes === 'number' && Number.isFinite(body.lookbackMinutes)
      ? body.lookbackMinutes
      : 30;

  const result = await ingestIncidentLogs({
    workspaceName,
    query: typeof body.query === 'string' ? sanitizeLogText(body.query) : '',
    documents: [],
    preferLive: true,
    logGroupOverride: logGroupCheck.logGroup,
    lookbackMinutes,
  });

  return NextResponse.json(result);
}
