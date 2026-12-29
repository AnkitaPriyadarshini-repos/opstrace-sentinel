import { NextRequest, NextResponse } from 'next/server';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import {
  ingestIncidentLogs,
  validateRequestedCloudWatchLogGroup,
} from '@/lib/ingestion/cloudwatch';
import { isDemoModeAllowed, resolveVerifiedSessionUser, verifyApiAccess } from '@/lib/security/authGuard';
import { checkPublicAnalyzeRateLimitAsync, extractClientKeys } from '@/lib/security/rateLimit';
import { isBundledSampleDocuments } from '@/lib/security/sampleAllowlist';
import { readBoundedJsonBody, validateAnalyzePayload } from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const verifiedUser = await resolveVerifiedSessionUser(request);
    const clientKeys = extractClientKeys(request, {
      sessionSubject: verifiedUser.verified ? `user:${verifiedUser.userId}` : undefined,
    });
    const rateLimit = await checkPublicAnalyzeRateLimitAsync(clientKeys);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Public demo rate limit exceeded (${rateLimit.scope}). Retry in ${rateLimit.retryAfterSec}s.`,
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

    // When live CloudWatch is requested (or demo mode is disabled), enforce strict 401/403 JWT auth.
    // In public demo mode (`!requestsLiveCloudWatch && isDemoModeAllowed()`), forged or expired
    // JWTs fail closed to unauthenticated guest (`verifiedUser.verified === false` -> local-engine only).
    if (requestsLiveCloudWatch || !isDemoModeAllowed()) {
      const auth = await verifyApiAccess(request, {
        allowSimulatedDemo: !requestsLiveCloudWatch,
      });
      if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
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

    // Abuse & cost guardrail: unauthenticated guests may invoke Bedrock ONLY on bundled sample logs.
    // Free-text pasted/uploaded logs from guests always run on the deterministic local engine.
    const guestFreeTextForceLocal =
      !verifiedUser.verified && !isBundledSampleDocuments(ingested.documents);

    const result = await analyzeIncident(
      {
        ...sanitizedRequest,
        preferLocalEngine: sanitizedRequest.preferLocalEngine || guestFreeTextForceLocal,
        documents: ingested.documents,
      },
      { clientKeys }
    );

    const gated = enforceGroundedOutput(result, ingested.documents);

    return NextResponse.json(
      {
        ...gated.safeResponse,
        ingestionMode: ingested.mode,
        ...(ingested.warning ? { ingestionWarning: ingested.warning } : {}),
      },
      {
        headers: {
          'X-RateLimit-Limit': String(rateLimit.limit),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected analysis error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
