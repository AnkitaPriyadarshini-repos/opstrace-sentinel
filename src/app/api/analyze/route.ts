import { NextRequest, NextResponse } from 'next/server';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import {
  ingestIncidentLogs,
  validateRequestedCloudWatchLogGroup,
} from '@/lib/ingestion/cloudwatch';
import { verifyApiAccess } from '@/lib/security/authGuard';
import { readBoundedJsonBody, validateAnalyzePayload } from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const parsedJson = await readBoundedJsonBody(request);
    if (!parsedJson.ok) {
      return NextResponse.json({ error: parsedJson.error }, { status: parsedJson.status });
    }

    const validated = validateAnalyzePayload(parsedJson.data);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: validated.status });
    }

    const sanitizedRequest = validated.data;
    const requestsLiveCloudWatch = Boolean(sanitizedRequest.useLiveCloudWatch);

    const auth = await verifyApiAccess(request, {
      allowSimulatedDemo: !requestsLiveCloudWatch,
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const logGroupCheck = validateRequestedCloudWatchLogGroup(sanitizedRequest.cloudWatchLogGroup);
    if (!logGroupCheck.ok) {
      return NextResponse.json({ error: logGroupCheck.error }, { status: logGroupCheck.status });
    }

    const ingested = await ingestIncidentLogs({
      workspaceName: sanitizedRequest.workspaceName,
      query: sanitizedRequest.query,
      documents: sanitizedRequest.documents,
      preferLive: requestsLiveCloudWatch,
      logGroupOverride: logGroupCheck.logGroup,
    });

    const result = await analyzeIncident({
      ...sanitizedRequest,
      documents: ingested.documents,
    });

    const gated = enforceGroundedOutput(result, ingested.documents);

    return NextResponse.json({
      ...gated.safeResponse,
      ingestionMode: ingested.mode,
      ...(ingested.warning ? { ingestionWarning: ingested.warning } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected analysis error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
