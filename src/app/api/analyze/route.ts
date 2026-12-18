import { NextRequest, NextResponse } from 'next/server';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { AnalyzeIncidentRequest } from '@/types/opstrace';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as Partial<AnalyzeIncidentRequest>;

    if (!payload.query || typeof payload.query !== 'string' || !payload.query.trim()) {
      return NextResponse.json(
        { error: 'Incident query is required.' },
        { status: 400 }
      );
    }

    const sanitizedRequest: AnalyzeIncidentRequest = {
      workspaceId: payload.workspaceId || 'ws_default',
      workspaceName: payload.workspaceName || 'default-workspace',
      query: payload.query.trim(),
      documents: Array.isArray(payload.documents) ? payload.documents : [],
      history: Array.isArray(payload.history) ? payload.history : [],
      preferLocalEngine: Boolean(payload.preferLocalEngine),
    };

    const result = await analyzeIncident(sanitizedRequest);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected analysis error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
