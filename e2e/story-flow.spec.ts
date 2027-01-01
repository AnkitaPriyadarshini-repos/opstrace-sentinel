import path from 'node:path';
import { expect, Page, test } from '@playwright/test';

const axePath = path.resolve(process.cwd(), 'node_modules/axe-core/axe.min.js');

interface AxeResultSummary {
  url: string;
  criticalCount: number;
  seriousCount: number;
  totalViolations: number;
  criticalIds: string[];
}

async function runAxeCriticalCheck(page: Page, label: string): Promise<AxeResultSummary> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})))
  );
  await page.addScriptTag({ path: axePath });
  const results = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: { run: (doc: Document) => Promise<{ violations: Array<{ id: string; impact?: string }> }> };
    }).axe;
    return axe.run(document);
  });

  const critical = results.violations.filter((v) => v.impact === 'critical');
  const serious = results.violations.filter((v) => v.impact === 'serious');
  if (serious.length > 0) {
    for (const v of serious) {
      console.log(
        `[axe-serious] ${label} | ${v.id} | ${(v as unknown as { nodes?: Array<{ target: string[]; html: string }> }).nodes?.map((n) => `${n.target.join(' ')} :: ${n.html.slice(0, 120)}`).join(' || ')}`
      );
    }
  }
  const summary: AxeResultSummary = {
    url: label,
    criticalCount: critical.length,
    seriousCount: serious.length,
    totalViolations: results.violations.length,
    criticalIds: critical.map((v) => v.id),
  };

  console.log(
    `[axe] ${summary.url} -> critical=${summary.criticalCount}, serious=${summary.seriousCount}, total=${summary.totalViolations}`
  );
  expect(summary.criticalCount, `Critical axe violations on ${label}: ${summary.criticalIds.join(', ')}`).toBe(0);
  expect(summary.seriousCount, `Serious axe violations on ${label}`).toBe(0);
  return summary;
}

test.describe('OpsTrace Sentinel SSR, 5-Step Story E2E, and Accessibility', () => {
  test('serves SSR HTML + security headers on /, renders /about and ordered /benchmark', async ({
    page,
    request,
  }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');

    const html = await res.text();
    expect(html).toContain('auth-edge-prod — 19.2% HTTP 504 (JWKSFetchTimeout)');
    expect(html).toContain('token-service is returning 504s.');
    expect(html).toContain('fix a TLS handshake timeout.');
    expect(html).toContain('Check which log lines are cited before acting.');
    expect(html).toContain('simulated fixture');
    expect(html).toContain('No sign-up needed.');
    expect(html).toContain(
      'Amplify Gen 3 · Postgres RLS · deterministic rules, no LLM in prod'
    );
    expect(html).toContain('Benchmark scorecard — honest numbers, including 2/8 on held-out');
    expect(html).toContain('/benchmark');
    expect(html).toContain('/about');
    expect(html).toContain('/verify');
    expect(html).toContain('Already asked an AI? Check its answer against your logs');
    expect(html).toContain('Amazon Bedrock integration is disabled and not benchmarked');

    await page.goto('/about', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Architecture, Proof, Real Cost/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/about');

    await page.goto('/benchmark', { waitUntil: 'domcontentloaded' });
    const h2Texts = await page.locator('main h2').allTextContents();
    const idx1 = h2Texts.findIndex((t) => t.includes('1. Pre-Registered 15-Case Untuned Baseline'));
    const idx2 = h2Texts.findIndex((t) => t.includes('2. Held-Out v2'));
    const idx3 = h2Texts.findIndex((t) => t.includes('3. Dev Set v3 (Tuned)'));
    expect(idx1).toBeGreaterThanOrEqual(0);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    await expect(
      page.getByText(/Rules written with knowledge of these cases; measures coverage, not generalization/i).first()
    ).toBeVisible();
    await runAxeCriticalCheck(page, '/benchmark');
  });

  test('completes full 5-step guided incident story with zero critical axe violations', async ({
    page,
  }) => {
    const internalEnumRe = /\b(insufficient_evidence|no_failure_signature_found|refuted_alternative)\b/;

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { name: /auth-edge-prod — 19\.2% HTTP 504 \(JWKSFetchTimeout\)/i })
    ).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(internalEnumRe);
    await runAxeCriticalCheck(page, '/ (Step 1: Alert)');

    await page.getByRole('button', { name: /Open incident logs/i }).click();
    await expect(page.getByRole('button', { name: /Restart DB pool/i })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole('button', { name: /Show details/i })).toBeVisible();
    await page.getByRole('button', { name: /Restart DB pool/i }).click();
    await expect(page.getByText(/Not supported by cited evidence/i)).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(internalEnumRe);
    await runAxeCriticalCheck(page, '/ (Step 2: Investigate)');

    await page.getByRole('button', { name: /Continue to Add evidence/i }).click();
    await expect(page.getByRole('button', { name: /Load DNS timeout sample/i })).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(internalEnumRe);
    await runAxeCriticalCheck(page, '/ (Step 3: Add evidence)');

    await page.getByRole('button', { name: /Load DNS timeout sample/i }).click();
    await page.getByRole('button', { name: /Run engine on combined logs/i }).click();

    await expect(page.getByText(/likely cause, verify manually/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: /How this answer was reached/i })).toBeVisible();
    await expect(page.getByText(/What changed compared to Step 2/i)).toHaveCount(0);
    await page.getByRole('button', { name: /Show details/i }).click();
    await expect(page.getByText(/Dependency Path/i)).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(internalEnumRe);
    await runAxeCriticalCheck(page, '/ (Step 4: Verdict)');

    await page.getByRole('button', { name: /Continue to Report/i }).click();
    await expect(
      page.getByRole('heading', { name: /Correction of Errors \(COE\) Report Ready/i })
    ).toBeVisible();
    await page.getByRole('button', { name: /Show details/i }).click();
    await expect(page.getByLabel(/Correction of Errors report markdown preview/i)).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(internalEnumRe);
    await runAxeCriticalCheck(page, '/ (Step 5: Report)');
  });

  test('supports Delete session and Delete workspace confirmation dialogs, fallback error UI, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=checkout-502', { waitUntil: 'domcontentloaded' });
    await expect(page.getByLabel('Delete workspace checkout-core-prod')).toBeVisible({
      timeout: 15_000,
    });

    // ?scenario=checkout-502 auto-runs the starter incident so History renders a Delete session control
    const deleteSessBtn = page.getByLabel(/Delete session/i).first();
    await expect(deleteSessBtn).toBeVisible({ timeout: 15_000 });

    // Open Delete session confirmation dialog -> Cancel keeps session -> Confirm removes it
    await deleteSessBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Delete incident session\?/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Delete session dialog)');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(deleteSessBtn).toBeVisible();

    await deleteSessBtn.click();
    await page.getByRole('button', { name: /Confirm delete session/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel(/Delete session/i)).toHaveCount(0);

    // Open Delete workspace confirmation dialog and verify Cancel & Confirm
    const deleteWsBtn = page.getByLabel('Delete workspace auth-edge-prod');
    await expect(deleteWsBtn).toBeVisible();
    await deleteWsBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Delete workspace\?/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Delete workspace dialog)');
    await page.getByRole('button', { name: /Confirm delete workspace/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Verify fallback error UI (role="alert") when backend DELETE fails in AWS mode
    await page.route('**/api/health**', async (route) => {
      const origin = new URL(route.request().url()).origin;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          amplifyConfigured: false,
          gen3Configured: true,
          backendProvider: 'amplify-gen3',
          backendStatus: 'ready',
          llmConfigured: false,
          llmProvider: 'local-engine',
          cloudwatchConfigured: false,
          ingestionMode: 'SIMULATED',
          allowDemoMode: true,
          forceLocalMode: false,
          recommendedMode: 'aws',
          gen3Config: { url: `${origin}/mock-gen3`, publishableKey: 'pk_test' },
        }),
      });
    });
    await page.route('**/api/gen3/auth', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'usr_e2e_1',
            email: 'e2e@example.org',
            displayName: 'e2e',
            provider: 'amplify-gen3',
          },
          jwt: 'eyJhbGciOiJIUzI1NiJ9.e30.sig',
        }),
      });
    });
    await page.route('**/mock-gen3/rest/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (req.method() === 'DELETE') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated RLS/network delete failure' }),
        });
        return;
      }
      if (url.includes('/workspaces')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'ws_aws_err_1',
              owner_id: 'usr_e2e_1',
              name: 'aws-err-ws',
              slug: 'aws-err-ws',
              description: 'Test',
              environment: 'production',
              created_at: '2026-12-30T00:00:00Z',
              updated_at: '2026-12-30T00:00:00Z',
            },
          ]),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/?scenario=checkout-502', { waitUntil: 'domcontentloaded' });
    const awsDeleteWs = page.getByLabel('Delete workspace aws-err-ws').first();
    await expect(awsDeleteWs).toBeVisible({ timeout: 15_000 });
    await awsDeleteWs.click();
    await page.getByRole('button', { name: /Confirm delete workspace/i }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/Data API error/i);
    await runAxeCriticalCheck(page, '/ (Delete workspace error fallback alert)');
    await page.getByRole('button', { name: 'Cancel' }).click();
  });

  test('signs in on deployed Amplify Gen 3 backend with zero CSP violations and persists workspace + document across reload', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const email = process.env.E2E_SIGNED_IN_EMAIL;
    const password = process.env.E2E_SIGNED_IN_PASSWORD;
    test.skip(
      !email || !password,
      'Skipped locally: runs against deployed Amplify Gen 3 backend when E2E_SIGNED_IN_EMAIL and E2E_SIGNED_IN_PASSWORD are provided.'
    );

    const cspConsoleErrors: string[] = [];
    const pageErrors: string[] = [];
    await page.addInitScript(() => {
      const win = window as unknown as {
        __cspViolations: Array<{ directive: string; blockedURI: string }>;
      };
      win.__cspViolations = [];
      window.addEventListener('securitypolicyviolation', (e) => {
        win.__cspViolations.push({
          directive: e.violatedDirective,
          blockedURI: e.blockedURI,
        });
      });
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|csp|refused to connect/i.test(msg.text())) {
        cspConsoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/?scenario=checkout-502', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /AWS · Auth\/DB/i }).click();
    const authDialog = page.getByRole('dialog');
    await expect(authDialog).toBeVisible({ timeout: 10_000 });
    await authDialog.locator('input[type="email"]').fill(email!);
    await authDialog.locator('input[type="password"]').fill(password!);
    await authDialog.locator('button[type="submit"]').click();
    await expect(authDialog).toBeHidden({ timeout: 15_000 });

    const wsName = `csp-persist-${Date.now()}`;
    const newWorkspaceBtn = page.getByTitle('New workspace');
    await expect(newWorkspaceBtn).toBeEnabled({ timeout: 25_000 });
    await newWorkspaceBtn.click();
    await page.getByPlaceholder('payments-edge-prod').fill(wsName);
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('button', { name: wsName, exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await page.locator('aside input[type="file"]').setInputFiles({
      name: 'csp-persist-check.log',
      mimeType: 'text/plain',
      buffer: Buffer.from('2026-12-30T07:00:00Z ERROR auth-service connection timed out\n', 'utf8'),
    });
    await expect(page.getByText('csp-persist-check.log')).toBeVisible({ timeout: 15_000 });

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: wsName, exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: wsName, exact: true }).click();
    await expect(page.getByText('csp-persist-check.log')).toBeVisible({ timeout: 15_000 });

    // Clean up test workspace via UI delete confirmation dialog
    await page.getByLabel(`Delete workspace ${wsName}`).click();
    await page.getByRole('button', { name: /Confirm delete workspace/i }).click();
    await expect(page.getByRole('button', { name: wsName })).toHaveCount(0, { timeout: 15_000 });

    const cspViolations = await page.evaluate(
      () =>
        (window as unknown as { __cspViolations?: Array<{ directive: string; blockedURI: string }> })
          .__cspViolations ?? []
    );
    expect(cspViolations).toEqual([]);
    expect(cspConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('shows bounded cold-start waking state and Retry error without silent local fallback', async ({
    page,
  }) => {
    let probeShouldWake = true;
    let probeCalls = 0;

    await page.route('**/api/health*', async (route) => {
      const url = route.request().url();
      if (url.includes('probe=1')) {
        probeCalls += 1;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          amplifyConfigured: false,
          gen3Configured: true,
          backendProvider: 'amplify-gen3',
          backendStatus: probeShouldWake ? 'waking' : 'ready',
          llmConfigured: false,
          llmProvider: 'local-engine',
          cloudwatchConfigured: false,
          ingestionMode: 'SIMULATED',
          allowDemoMode: true,
          forceLocalMode: false,
          recommendedMode: 'aws',
        }),
      });
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Skip story/i }).click();
    await page.evaluate(() => window.localStorage.clear());

    await page.getByRole('button', { name: /AWS · Auth\/DB/i }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /Waking the database, a few seconds/i })
    ).toBeVisible({ timeout: 5_000 });

    const errorBanner = page
      .getByRole('alert')
      .filter({ hasText: /did not wake up|after 4 attempts/i });
    await expect(errorBanner).toBeVisible({ timeout: 15_000 });
    await expect(errorBanner.getByRole('button', { name: /^Retry$/i })).toBeVisible();
    expect(probeCalls).toBe(4);

    // Must not silently write localStorage demo fallback when AWS retries exhaust
    const localKeys = await page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.startsWith('opstrace:local:'))
    );
    expect(localKeys).toEqual([]);

    // Explicit Retry succeeds once backend wakes and opens auth dialog cleanly
    probeShouldWake = false;
    await errorBanner.getByRole('button', { name: /^Retry$/i }).click();
    await expect(page.getByRole('dialog', { name: /AWS Amplify Authentication/i })).toBeVisible({
      timeout: 10_000,
    });
  });

  test('prevents workspace creation race during delayed workspace list hydration', async ({
    page,
  }) => {
    let releaseWorkspaceList: (() => void) | null = null;
    let workspaceListGate = new Promise<void>((resolve) => {
      releaseWorkspaceList = resolve;
    });
    let getWorkspacesCount = 0;
    let failNextWorkspaceList = false;
    let isAuthed = false;

    await page.route('**/api/health**', async (route) => {
      const origin = new URL(route.request().url()).origin;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          amplifyConfigured: false,
          gen3Configured: true,
          backendProvider: 'amplify-gen3',
          backendStatus: 'ready',
          llmConfigured: false,
          llmProvider: 'local-engine',
          cloudwatchConfigured: false,
          ingestionMode: 'SIMULATED',
          allowDemoMode: true,
          forceLocalMode: false,
          recommendedMode: 'aws',
          gen3Config: { url: `${origin}/mock-gen3`, publishableKey: 'pk_test' },
        }),
      });
    });

    await page.route('**/api/gen3/auth', async (route) => {
      if (route.request().method() === 'POST') {
        isAuthed = true;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          isAuthed
            ? {
                user: {
                  id: 'usr_race_1',
                  email: 'race@example.org',
                  displayName: 'race',
                  provider: 'amplify-gen3',
                },
                jwt: 'eyJhbGciOiJIUzI1NiJ9.e30.sig',
              }
            : { user: null }
        ),
      });
    });

    await page.route('**/mock-gen3/rest/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('/workspaces') && req.method() === 'GET') {
        getWorkspacesCount += 1;
        await workspaceListGate;
        if (failNextWorkspaceList) {
          failNextWorkspaceList = false;
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Transient backend failure' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'ws_existing_1',
              owner_id: 'usr_race_1',
              name: 'checkout-core-prod',
              slug: 'checkout-core-prod',
              description: 'Existing',
              environment: 'production',
              created_at: '2026-12-30T00:00:00Z',
              updated_at: '2026-12-30T00:00:00Z',
            },
          ]),
        });
        return;
      }
      if (url.includes('/workspaces') && req.method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'ws_race_new',
              owner_id: 'usr_race_1',
              name: 'race-ws',
              slug: 'race-ws',
              description: 'Race WS',
              environment: 'production',
              created_at: '2026-12-31T00:00:00Z',
              updated_at: '2026-12-31T00:00:00Z',
            },
          ]),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/?scenario=checkout-502', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /AWS · Auth\/DB/i }).click();
    const authDialog = page.getByRole('dialog');
    await expect(authDialog).toBeVisible({ timeout: 10_000 });
    await authDialog.locator('input[type="email"]').fill('race@example.org');
    await authDialog.locator('input[type="password"]').fill('SyntheticPass123!');
    await authDialog.locator('button[type="submit"]').click();
    await expect(authDialog).toBeHidden({ timeout: 10_000 });

    await expect.poll(() => getWorkspacesCount).toBeGreaterThanOrEqual(1);

    // During delayed workspace loading: visible "Loading workspaces" state + disabled controls
    const loadingBanner = page.getByRole('status').filter({ hasText: 'Loading workspaces' });
    await expect(loadingBanner).toBeVisible();
    await expect(page.getByTitle('New workspace')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Upload logs / docs' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Attach file' })).toBeDisabled();

    // Error completion must also re-enable controls and clear the loading state
    failNextWorkspaceList = true;
    releaseWorkspaceList!();
    await expect(loadingBanner).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTitle('New workspace')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Upload logs / docs' })).toBeEnabled();

    // Re-trigger delayed load via Retry, verify disabled state again, then resolve with data
    workspaceListGate = new Promise<void>((resolve) => {
      releaseWorkspaceList = resolve;
    });
    const retryBtn = page.getByRole('button', { name: /^Retry$/i });
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();
    await expect(loadingBanner).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTitle('New workspace')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Upload logs / docs' })).toBeDisabled();

    releaseWorkspaceList!();
    await expect(loadingBanner).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'checkout-core-prod', exact: true })).toBeEnabled();
    await expect(page.getByLabel('Delete workspace checkout-core-prod')).toBeEnabled();
    await expect(page.getByTitle('New workspace')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Upload logs / docs' })).toBeEnabled();

    // Creating a workspace after loading finishes works and persists cleanly
    await page.getByTitle('New workspace').click();
    await page.getByPlaceholder('payments-edge-prod').fill('race-ws');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('button', { name: 'race-ws', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'checkout-core-prod', exact: true })).toBeVisible();
  });

  test('verifies hero scenario contrast, section-locked COE editor, Brevo dry-run dispatch, Escalation Queue, and Runbook Gaps with zero console errors', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // 1. Verified Flow: checkout-502 at 1280x720 -> Audit-Proof Locked -> Section COE -> Brevo Dry-Run
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?scenario=checkout-502', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Audit-Proof Locked/i)).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole('heading', { name: /How this answer was reached/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/?scenario=checkout-502 (Verified Flow)');

    await page.getByRole('button', { name: /Edit \/ Preview COE/i }).click();
    const coeDialog = page.getByRole('dialog', { name: /Correction of Errors Markdown Preview/i });
    await expect(coeDialog).toBeVisible();
    await expect(coeDialog.getByText(/Audit-Proof Locked \(Immutable\)/i)).toBeVisible();
    await coeDialog.locator('#coe-exec-summary').fill('Judge-verified executive summary override.');
    await coeDialog.getByRole('button', { name: /Raw Markdown/i }).click();
    await expect(coeDialog.locator('pre')).toContainText('Judge-verified executive summary override.');
    await expect(coeDialog.locator('pre')).toContainText('## 2. Root Cause [Audit-Proof Locked]');

    await coeDialog.getByRole('button', { name: /Dispatch Verified COE/i }).click();
    const dispatchDialog = page.getByRole('dialog', { name: /Dispatch Verified COE via Brevo/i });
    await expect(dispatchDialog).toBeVisible();
    await dispatchDialog.getByRole('button', { name: /^Dispatch Verified COE$/i }).click();
    await expect(dispatchDialog.getByRole('status')).toContainText(/Dry-Run Preview Ready/i, {
      timeout: 15_000,
    });
    await dispatchDialog.getByRole('button', { name: 'Close', exact: true }).click();

    // 2. Fail-Closed Flow at laptop viewport (1024x768): Auth 504 -> Escalation Queue & Runbook Gaps
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole('button', { name: /New investigation/i }).click();
    await page.getByRole('button', { name: /Example: Auth 504 refusal/i }).click();
    await expect(page.getByText(/Needs On-Call Review \/ Escalated/i)).toBeVisible({
      timeout: 25_000,
    });
    await page.getByRole('button', { name: /Mark Runbook Gap/i }).click();
    await page.getByRole('button', { name: /Open On-Call Queue/i }).click();
    await expect(
      page.getByRole('heading', { name: /On-Call Escalation Queue & Runbook Gaps/i })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Top Documentation & Runbook Gaps/i })
    ).toBeVisible();
    const laptopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(laptopOverflow).toBe(false);
    await runAxeCriticalCheck(page, '/ (On-Call Escalation Queue 1024x768)');
    expect(consoleErrors).toEqual([]);
  });
});
