import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getGen3Auth, POST as postGen3Auth } from '@/app/api/gen3/auth/route';
import { GET as getHealth } from '@/app/api/health/route';
import {
  AmplifyGen3BackendAdapter,
  mapDocumentInputToGen3Row,
} from '@/lib/amplify/gen3Adapter';
import { getBackendService } from '@/lib/backend';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
});

describe('Amplify Gen 3 Backend Adapter, Router & Health Checks', () => {
  it('selects AmplifyGen3BackendAdapter when NEXT_PUBLIC_BACKEND_PROVIDER=amplify-gen3 and env vars are set, while defaulting to local fallback', async () => {
    process.env.NEXT_PUBLIC_BACKEND_PROVIDER = 'amplify-gen3';
    process.env.AMPLIFY_GEN3_API_URL = 'https://gen3-data.example.com/rest/v1';
    process.env.AMPLIFY_GEN3_API_KEY = 'test-gen3-key';

    const gen3Service = getBackendService('aws');
    expect(gen3Service.providerId).toBe('amplify-gen3');
    expect(gen3Service).toBeInstanceOf(AmplifyGen3BackendAdapter);

    const localService = getBackendService('local');
    expect(localService.providerId).toBe('local');

    const healthRes = await getHealth(new NextRequest('http://localhost/api/health'));
    const healthJson = (await healthRes.json()) as {
      backendProvider: string;
      gen3Configured: boolean;
      recommendedMode: string;
    };
    expect(healthJson.backendProvider).toBe('amplify-gen3');
    expect(healthJson.gen3Configured).toBe(true);
    expect(healthJson.recommendedMode).toBe('aws');
  });

  it('throws a clear, actionable error when explicitly selected without Gen 3 env vars (never silent mock fallback)', async () => {
    process.env.NEXT_PUBLIC_BACKEND_PROVIDER = 'amplify-gen3';
    delete process.env.AMPLIFY_GEN3_API_URL;
    delete process.env.NEXT_PUBLIC_AMPLIFY_GEN3_API_URL;
    delete process.env.AMPLIFY_GEN3_API_KEY;

    const svc = getBackendService('aws');
    expect(svc.providerId).toBe('amplify-gen3');

    await expect(svc.getCurrentUser()).resolves.toBeNull();
    await expect(svc.listWorkspaces()).rejects.toThrow(/AMPLIFY_GEN3_API_URL/);

    const healthRes = await getHealth(new NextRequest('http://localhost/api/health'));
    const healthJson = (await healthRes.json()) as {
      backendProvider: string;
      gen3Configured: boolean;
      recommendedMode: string;
    };
    expect(healthJson.backendProvider).toBe('amplify-gen3');
    expect(healthJson.gen3Configured).toBe(false);
    expect(healthJson.recommendedMode).toBe('local');
  });

  it('maps followup-evidence-*.log payloads cleanly to the PostgreSQL documents table shape and posts via PostgREST', async () => {
    const content = [
      '2026-12-25T12:04:11Z ERROR coredns plugin/forward: i/o timeout connecting to upstream DNS 10.0.0.2:53',
      ';; connection timed out; no servers could be reached (SERVFAIL)',
    ].join('\n');

    const mappedRow = mapDocumentInputToGen3Row(
      {
        workspaceId: 'ws_auth_edge',
        title: 'Follow-up Diagnostic Output',
        fileName: 'followup-evidence-212400.log',
        fileType: 'log',
        category: 'log',
        content,
        summary: '2 log entries (1 error/critical events detected)',
      },
      'user_123'
    );

    expect(mappedRow.workspace_id).toBe('ws_auth_edge');
    expect(mappedRow.owner_id).toBe('user_123');
    expect(mappedRow.name).toBe('followup-evidence-212400.log');
    expect(mappedRow.kind).toBe('log');
    expect(mappedRow.file_type).toBe('log');
    expect(mappedRow.line_count).toBe(2);
    expect(mappedRow.size_bytes).toBeGreaterThan(50);
    expect(mappedRow.content).toBe(content);

    process.env.AMPLIFY_GEN3_API_URL = 'https://gen3-data.example.com/rest/v1';
    process.env.AMPLIFY_GEN3_API_KEY = 'test-gen3-key';

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify([mappedRow]), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new AmplifyGen3BackendAdapter();
    const uploaded = await adapter.uploadDocument({
      workspaceId: 'ws_auth_edge',
      title: 'Follow-up Diagnostic Output',
      fileName: 'followup-evidence-212400.log',
      fileType: 'log',
      category: 'log',
      content,
      summary: '2 log entries',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://gen3-data.example.com/rest/v1/documents');
    expect(init.method).toBe('POST');
    expect(uploaded.fileName).toBe('followup-evidence-212400.log');
    expect(uploaded.lineCount).toBe(2);
  });

  it('auto-detects official Amplify Gen 3 AMPLIFY_BACKEND_URL + AMPLIFY_BACKEND_PUBLISHABLE_KEY in /api/health', async () => {
    delete process.env.NEXT_PUBLIC_BACKEND_PROVIDER;
    delete process.env.AMPLIFY_GEN3_API_URL;
    delete process.env.AMPLIFY_GEN3_API_KEY;
    process.env.AMPLIFY_BACKEND_URL = 'https://abc123.backend.amplify.app';
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.test_key';

    const healthRes = await getHealth(new NextRequest('http://localhost/api/health'));
    const healthJson = (await healthRes.json()) as {
      backendProvider: string;
      gen3Configured: boolean;
      recommendedMode: string;
    };

    expect(healthJson.gen3Configured).toBe(true);
    expect(healthJson.backendProvider).toBe('amplify-gen3');
    expect(healthJson.recommendedMode).toBe('aws');

    const outputsRes = await getHealth(
      new NextRequest('http://localhost/api/health?includeOutputs=1')
    );
    const outputsJson = (await outputsRes.json()) as {
      gen3Config?: { url: string; publishableKey: string } | null;
    };
    expect(outputsJson.gen3Config).toEqual({
      url: 'https://abc123.backend.amplify.app',
      publishableKey: 'hpk_v1.test_key',
    });
  });

  it('keeps Gen 3 JWT strictly in memory (no localStorage/sessionStorage), routes providerHint=amplify-gen3, rejects foreign origins on /api/gen3/auth, and hides npx ampx sandbox in UI', async () => {
    delete process.env.NEXT_PUBLIC_BACKEND_PROVIDER;
    const hinted = getBackendService('aws', 'amplify-gen3');
    expect(hinted.providerId).toBe('amplify-gen3');

    const adapterSource = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/amplify/gen3Adapter.ts'),
      'utf8'
    );
    expect(adapterSource).not.toMatch(/localStorage|sessionStorage|setItem|getItem/);

    const authModalSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/auth/AuthGateModal.tsx'),
      'utf8'
    );
    expect(authModalSource).not.toContain('npx ampx sandbox');

    const rejectedGet = await getGen3Auth(
      new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
        headers: { origin: 'https://evil.example.com', host: 'preview-k4lg--opstrace-sentinel.amplify.app' },
      })
    );
    expect(rejectedGet.status).toBe(403);
    expect(rejectedGet.headers.get('access-control-allow-origin')).toBeNull();

    const rejectedPost = await postGen3Auth(
      new NextRequest('https://preview-k4lg--opstrace-sentinel.amplify.app/api/gen3/auth', {
        method: 'POST',
        headers: { origin: 'https://evil.example.com', host: 'preview-k4lg--opstrace-sentinel.amplify.app' },
        body: JSON.stringify({ action: 'signOut' }),
      })
    );
    expect(rejectedPost.status).toBe(403);
    expect(rejectedPost.headers.get('access-control-allow-origin')).toBeNull();
  });
});
