import { expect, Page, test } from '@playwright/test';

interface HealthOutputsResponse {
  gen3Configured?: boolean;
  gen3Config?: { url?: string; publishableKey?: string } | null;
}

interface Gen3AuthMeResponse {
  user?: { id: string; email: string } | null;
  jwt?: string | null;
}

async function signInAwsMode(page: Page, email: string, password: string): Promise<{
  backendUrl: string;
  publishableKey: string;
  userId: string;
  jwt: string;
}> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-hydrated="true"]')).toBeVisible({ timeout: 25_000 });
  const otherIncidentsBtn = page.getByRole('button', { name: /Other incidents/i });
  if (await otherIncidentsBtn.isVisible().catch(() => false)) {
    await otherIncidentsBtn.click();
    await page.getByRole('menuitem', { name: /Open full workspace/i }).click();
  }

  const awsButton = page.getByRole('button', { name: /AWS · Auth\/DB/i });
  await expect(awsButton).toBeVisible({ timeout: 15_000 });
  await awsButton.click();

  const authDialog = page.getByRole('dialog', { name: /AWS Amplify Authentication/i });
  await expect(authDialog).toBeVisible({ timeout: 10_000 });
  await authDialog.locator('input[type="email"]').fill(email);
  await authDialog.locator('input[type="password"]').fill(password);

  const authPostPromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/gen3/auth') && resp.request().method() === 'POST'
  );
  const hydrateDonePromise = page.waitForResponse(
    (resp) =>
      resp.url().includes('/rest/incident_sessions') && resp.request().method() === 'GET',
    { timeout: 35_000 }
  );
  await authDialog.locator('button[type="submit"]').click();
  const authPost = await authPostPromise;
  expect(authPost.status()).toBe(200);
  await hydrateDonePromise;

  await expect(authDialog).toBeHidden({
    timeout: 15_000,
  });
  await expect(page.getByText(email).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTitle('New workspace')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('aside button').first()).toBeVisible({ timeout: 25_000 });

  const creds = await page.evaluate(async () => {
    const [hRes, aRes] = await Promise.all([
      fetch('/api/health?includeOutputs=1', { cache: 'no-store' }),
      fetch('/api/gen3/auth', { cache: 'no-store', credentials: 'same-origin' }),
    ]);
    const hJson = (await hRes.json()) as HealthOutputsResponse;
    const aJson = (await aRes.json()) as Gen3AuthMeResponse;
    return {
      backendUrl: (hJson.gen3Config?.url ?? '').replace(/\/+$/, ''),
      publishableKey: hJson.gen3Config?.publishableKey ?? '',
      userId: aJson.user?.id ?? '',
      jwt: aJson.jwt ?? '',
    };
  });

  expect(creds.backendUrl).toMatch(/^https:\/\//);
  expect(creds.publishableKey.length).toBeGreaterThan(10);
  expect(creds.userId.length).toBeGreaterThan(0);
  expect(creds.jwt.length).toBeGreaterThan(10);
  return creds;
}

test.describe('Two-user RLS isolation (UI + Data API)', () => {
  test('User B cannot list, read, update, or delete User A workspace, log, or incident via UI or Data API', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const emailA = process.env.E2E_USER_A_EMAIL;
    const passA = process.env.E2E_USER_A_PASSWORD;
    const emailB = process.env.E2E_USER_B_EMAIL;
    const passB = process.env.E2E_USER_B_PASSWORD;
    test.skip(
      !emailA || !passA || !emailB || !passB,
      'Skipped unless E2E_USER_A_* and E2E_USER_B_* env vars are provided for live isolation check.'
    );

    const suffix = Date.now().toString(36);
    const wsNameA = `iso-ws-${suffix}`;
    const docNameA = `iso-log-${suffix}.log`;
    const incidentQueryA = `Isolate auth outage ${suffix}`;

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    pageA.on('response', async (resp) => {
      if ((resp.url().includes('/api/analyze') || resp.url().includes('/rest/')) && resp.status() >= 400) {
        const body = await resp.text().catch(() => '');
        console.log(`[pageA HTTP ${resp.status()}] ${resp.request().method()} ${resp.url()} :: ${body.slice(0, 200)}`);
      }
    });
    pageA.on('console', (msg) => {
      if (msg.type() === 'error') console.log(`[pageA console.error] ${msg.text()}`);
    });

    try {
      // 1. User A signs in, creates a workspace, uploads a log, and saves an incident
      const authA = await signInAwsMode(pageA, emailA!, passA!);

      await pageA.getByTitle('New workspace').click();
      await pageA.getByPlaceholder('payments-edge-prod').fill(wsNameA);
      await pageA.getByRole('button', { name: 'Create' }).click();

      const wsButtonA = pageA.locator('aside button', { hasText: wsNameA }).first();
      await expect(wsButtonA).toBeVisible({ timeout: 15_000 });
      await expect(pageA.locator('header')).toContainText(wsNameA, { timeout: 10_000 });
      await pageA.waitForLoadState('networkidle', { timeout: 15_000 });

      const fileInputA = pageA.locator('aside input[type="file"]').first();
      await fileInputA.setInputFiles({
        name: docNameA,
        mimeType: 'text/plain',
        buffer: Buffer.from(
          [
            '2026-12-30T10:00:01Z ERROR token-service status=504 msg="JWKSFetchTimeout connecting to idp-jwks.internal:443"',
            '2026-12-30T10:00:02Z ERROR coredns plugin/forward: i/o timeout 10.0.0.2:53 SERVFAIL idp-jwks.internal',
          ].join('\n'),
          'utf-8'
        ),
      });
      await expect(pageA.getByText(docNameA).first()).toBeVisible({ timeout: 15_000 });

      const composerA = pageA
        .locator(
          'textarea[placeholder*="Paste raw error logs"], textarea[placeholder*="Ask a follow-up question"]'
        )
        .first();
      await expect(composerA).toBeVisible({ timeout: 10_000 });
      await expect(composerA).toBeEnabled({ timeout: 15_000 });
      await composerA.fill(incidentQueryA);
      const saveSessionPromise = pageA.waitForResponse(
        (resp) =>
          resp.url().includes('/rest/incident_sessions') && resp.request().method() === 'POST',
        { timeout: 45_000 }
      );
      await pageA.getByRole('button', { name: 'Analyze logs' }).click();
      const saveSessionResp = await saveSessionPromise;
      expect(saveSessionResp.ok()).toBe(true);
      await pageA.waitForLoadState('networkidle', { timeout: 15_000 });

      await expect(
        pageA.getByText(/Likely cause|Refused — Missing Evidence/i).first()
      ).toBeVisible({ timeout: 25_000 });

      // Wait for saved workspace, log, and incident rows in PostgreSQL
      const apiHeadersA = {
        apikey: authA.publishableKey,
        Authorization: `Bearer ${authA.jwt}`,
        Accept: 'application/json',
        Prefer: 'return=representation',
      };

      let savedIds: { wsId: string; docId: string; sessId: string; sessTitle: string } | null =
        null;
      await expect
        .poll(
          async () => {
            const wsRes = await fetch(
              `${authA.backendUrl}/rest/workspaces?name=eq.${encodeURIComponent(wsNameA)}&select=id,name,owner_id`,
              { headers: apiHeadersA }
            );
            if (!wsRes.ok) {
              return null;
            }
            const wsRows = (await wsRes.json()) as Array<{ id: string }>;
            if (wsRows.length === 0) {
              return null;
            }
            const wsId = wsRows[0].id;
            const [docRes, sessRes] = await Promise.all([
              fetch(
                `${authA.backendUrl}/rest/documents?workspace_id=eq.${encodeURIComponent(wsId)}&select=id,name`,
                { headers: apiHeadersA }
              ),
              fetch(
                `${authA.backendUrl}/rest/incident_sessions?workspace_id=eq.${encodeURIComponent(wsId)}&select=id,title,query`,
                { headers: apiHeadersA }
              ),
            ]);
            if (!docRes.ok || !sessRes.ok) {
              return null;
            }
            const docRows = (await docRes.json()) as Array<{ id: string; name: string }>;
            const matchedDoc = docRows.find((d) => d.name === docNameA);
            const sessRows = (await sessRes.json()) as Array<{ id: string; title: string }>;
            if (!matchedDoc || sessRows.length === 0) {
              return null;
            }
            savedIds = {
              wsId,
              docId: matchedDoc.id,
              sessId: sessRows[0].id,
              sessTitle: sessRows[0].title,
            };
            return savedIds;
          },
          { timeout: 25_000, message: 'Timed out waiting for User A rows in PostgreSQL' }
        )
        .not.toBeNull();

      const { wsId: wsIdA, docId: docIdA, sessId: sessIdA, sessTitle: sessTitleA } = savedIds!;

      // 2. User B signs in and checks UI isolation
      const authB = await signInAwsMode(pageB, emailB!, passB!);
      await pageB.reload({ waitUntil: 'networkidle' });
      await expect(pageB.locator('[data-hydrated="true"]')).toBeVisible({ timeout: 25_000 });
      const otherB = pageB.getByRole('button', { name: /Other incidents/i });
      if (await otherB.isVisible().catch(() => false)) {
        await otherB.click();
        await pageB.getByRole('menuitem', { name: /Open full workspace/i }).click();
      }
      const expandSidebarB = pageB.getByRole('button', { name: /Expand workspace sidebar/i });
      if (await expandSidebarB.isVisible().catch(() => false)) {
        await expandSidebarB.click();
      }
      await expect(pageB.locator('aside')).toBeVisible({ timeout: 15_000 });

      await expect(pageB.locator('aside').getByText(wsNameA)).toHaveCount(0);
      await expect(pageB.locator('aside').getByText(docNameA)).toHaveCount(0);
      await expect(pageB.locator('aside').getByText(sessTitleA)).toHaveCount(0);

      // 3. User B checks direct Data API isolation: LIST, READ, UPDATE, DELETE, and spoof INSERT
      const apiHeadersB = {
        apikey: authB.publishableKey,
        Authorization: `Bearer ${authB.jwt}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        'User-Agent': 'OpsTrace-E2E-Check/1.0',
      };

      // LIST all workspaces, documents, incident_sessions, trace_steps visible to User B
      const [listWsB, listDocsB, listSessB, listStepsB] = await Promise.all([
        fetch(`${authB.backendUrl}/rest/workspaces?select=id`, { headers: apiHeadersB }).then((r) =>
          r.json()
        ) as Promise<Array<{ id: string }>>,
        fetch(`${authB.backendUrl}/rest/documents?select=id`, { headers: apiHeadersB }).then((r) =>
          r.json()
        ) as Promise<Array<{ id: string }>>,
        fetch(`${authB.backendUrl}/rest/incident_sessions?select=id`, { headers: apiHeadersB }).then(
          (r) => r.json()
        ) as Promise<Array<{ id: string }>>,
        fetch(`${authB.backendUrl}/rest/trace_steps?select=session_id`, { headers: apiHeadersB }).then(
          (r) => r.json()
        ) as Promise<Array<{ session_id: string }>>,
      ]);
      expect(listWsB.some((r) => r.id === wsIdA)).toBe(false);
      expect(listDocsB.some((r) => r.id === docIdA)).toBe(false);
      expect(listSessB.some((r) => r.id === sessIdA)).toBe(false);
      expect(listStepsB.some((r) => r.session_id === sessIdA)).toBe(false);

      // READ by exact User A IDs -> must return []
      for (const path of [
        `/rest/workspaces?id=eq.${encodeURIComponent(wsIdA)}&select=id,name`,
        `/rest/documents?id=eq.${encodeURIComponent(docIdA)}&select=id,name`,
        `/rest/incident_sessions?id=eq.${encodeURIComponent(sessIdA)}&select=id,title`,
        `/rest/trace_steps?session_id=eq.${encodeURIComponent(sessIdA)}&select=id,session_id`,
      ]) {
        const res = await fetch(`${authB.backendUrl}${path}`, { headers: apiHeadersB });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual([]);
      }

      // UPDATE by exact User A IDs -> must return [] (0 rows updated)
      const patchWsB = await fetch(
        `${authB.backendUrl}/rest/workspaces?id=eq.${encodeURIComponent(wsIdA)}`,
        {
          method: 'PATCH',
          headers: apiHeadersB,
          body: JSON.stringify({ name: 'tampered-by-b' }),
        }
      );
      expect(await patchWsB.json()).toEqual([]);

      const patchDocB = await fetch(
        `${authB.backendUrl}/rest/documents?id=eq.${encodeURIComponent(docIdA)}`,
        {
          method: 'PATCH',
          headers: apiHeadersB,
          body: JSON.stringify({ title: 'tampered-by-b' }),
        }
      );
      expect(await patchDocB.json()).toEqual([]);

      const patchSessB = await fetch(
        `${authB.backendUrl}/rest/incident_sessions?id=eq.${encodeURIComponent(sessIdA)}`,
        {
          method: 'PATCH',
          headers: apiHeadersB,
          body: JSON.stringify({ status: 'resolved' }),
        }
      );
      expect(await patchSessB.json()).toEqual([]);

      const patchStepB = await fetch(
        `${authB.backendUrl}/rest/trace_steps?session_id=eq.${encodeURIComponent(sessIdA)}`,
        {
          method: 'PATCH',
          headers: apiHeadersB,
          body: JSON.stringify({ summary: 'tampered-by-b' }),
        }
      );
      expect(await patchStepB.json()).toEqual([]);

      // Spoof INSERT with User A's owner_id -> must be rejected by RLS (409/401/403)
      const spoofRes = await fetch(`${authB.backendUrl}/rest/workspaces`, {
        method: 'POST',
        headers: apiHeadersB,
        body: JSON.stringify({
          id: `ws_spoof_${suffix}`,
          owner_id: authA.userId,
          name: 'spoof-ws',
          slug: 'spoof-ws',
          environment: 'production',
        }),
      });
      expect(spoofRes.ok).toBe(false);

      // DELETE by exact User A IDs -> must return [] (0 rows deleted)
      for (const path of [
        `/rest/trace_steps?session_id=eq.${encodeURIComponent(sessIdA)}`,
        `/rest/incident_sessions?id=eq.${encodeURIComponent(sessIdA)}`,
        `/rest/documents?id=eq.${encodeURIComponent(docIdA)}`,
        `/rest/workspaces?id=eq.${encodeURIComponent(wsIdA)}`,
      ]) {
        const res = await fetch(`${authB.backendUrl}${path}`, {
          method: 'DELETE',
          headers: apiHeadersB,
        });
        expect(await res.json()).toEqual([]);
      }

      // 4. Confirm as User A that all rows remain untouched after User B's attempts, then clean up via UI
      await pageA.reload({ waitUntil: 'networkidle' });
      const skipA = pageA.getByRole('button', { name: /Skip story/i });
      if (await skipA.isVisible().catch(() => false)) {
        await skipA.click();
      }
      const expandSidebarA = pageA.getByRole('button', { name: /Expand workspace sidebar/i });
      if (await expandSidebarA.isVisible().catch(() => false)) {
        await expandSidebarA.click();
      }
      const wsBtnAfter = pageA.locator('aside button', { hasText: wsNameA }).first();
      await expect(wsBtnAfter).toBeVisible({ timeout: 15_000 });
      await wsBtnAfter.click();
      await expect(pageA.getByText(docNameA).first()).toBeVisible({ timeout: 10_000 });
      await expect(pageA.getByText(sessTitleA).first()).toBeVisible({ timeout: 10_000 });

      await pageA.getByLabel(`Delete workspace ${wsNameA}`).click();
      await pageA.getByRole('button', { name: /Confirm delete workspace/i }).click();
      await expect(pageA.locator('aside button', { hasText: wsNameA })).toHaveCount(0, {
        timeout: 15_000,
      });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
