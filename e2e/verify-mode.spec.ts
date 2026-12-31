import path from 'node:path';
import { expect, Page, test } from '@playwright/test';

const axePath = path.resolve(process.cwd(), 'node_modules/axe-core/axe.min.js');

async function assertCleanAxe(page: Page, label: string) {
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
  expect(critical, `Critical axe violations on ${label}`).toHaveLength(0);
  expect(serious, `Serious axe violations on ${label}`).toHaveLength(0);
}

test.describe('Verify Mode (/verify) — Zero network verification, XSS safety, and accessibility', () => {
  test('links from Story Step 1 and verifies a model JSON response at 1280x720 with zero outbound calls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const verifyLink = page.getByRole('link', { name: /Verify an AI answer/i });
    await expect(verifyLink).toBeVisible();
    await verifyLink.click();

    await expect(page).toHaveURL(/\/verify$/);
    await expect(page.getByRole('heading', { level: 1, name: /Verify an AI answer/i })).toBeVisible();
    await assertCleanAxe(page, '/verify empty 1280x720');

    // Capture every network request triggered while loading log, copying prompt, and verifying JSON
    const networkRequestsAfterLoad: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      // Ignore Next.js dev HMR / RSC prefetch noise only if outside /verify action; specifically fail on any /api/ or external host
      if (url.includes('/api/') || !url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost') && !url.startsWith('https://')) {
        networkRequestsAfterLoad.push(url);
      }
      if (url.startsWith('https://') || (url.startsWith('http://') && !url.includes('127.0.0.1') && !url.includes('localhost'))) {
        networkRequestsAfterLoad.push(url);
      }
    });

    await page.getByRole('button', { name: 'Load sample log' }).click();
    await expect(page.getByText(/redacted 2 emails, 2 IPs, 0 token patterns/i)).toBeVisible();

    const previewText = await page.locator('pre').first().innerText();
    const l2Match = previewText.match(/\[(L2#[0-9a-f]{6})\]/);
    const l4Match = previewText.match(/\[(L4#[0-9a-f]{6})\]/);
    expect(l2Match?.[1]).toBeTruthy();
    expect(l4Match?.[1]).toBeTruthy();

    const tag2 = l2Match![1];
    const hash2 = tag2.split('#')[1];
    const tag4 = l4Match![1];
    const hash4 = tag4.split('#')[1];

    // Inject XSS payloads inside both the claim text and a command string while also testing stripped negated claim + blocked command
    let dialogTriggered = false;
    page.on('dialog', async (dialog) => {
      dialogTriggered = true;
      await dialog.dismiss();
    });

    const aiJson = JSON.stringify({
      verdict: 'grounded',
      causes: [
        {
          claim: 'JWKS TLS handshake timeout <script>alert(1)</script> on idp-jwks.internal:443',
          citations: [{ line_id: tag2, snippetHash: hash2 }],
        },
        {
          claim: 'Claim misusing negated zero-count health check <img src=x onerror=alert(1)>',
          citations: [{ line_id: tag4, snippetHash: hash4 }],
        },
      ],
      commands: ['dig idp-jwks.internal +short', 'kubectl delete pod token-service-1'],
    });

    await page.locator('#verify-ai-json-input').fill(aiJson);
    await page.getByRole('button', { name: 'Verify AI answer' }).click();

    await expect(
      page.getByText(
        'This checks that cited lines exist and say what the claim says; it does not prove the cause is correct.'
      ).first()
    ).toBeVisible();
    await expect(page.getByText('What the model claimed vs. what survived')).toBeVisible();
    await expect(page.getByText('2 claimed · 1 supported · 1 stripped')).toBeVisible();
    await expect(page.getByText('negated_line', { exact: true })).toBeVisible();
    await expect(page.getByText('1 allowed · 1 blocked')).toBeVisible();

    // Verify XSS stayed plain text with zero dialogs and zero injected <script> or <img> elements inside <main>
    expect(dialogTriggered).toBe(false);
    const mainInjectedCount = await page.locator('main script, main img').count();
    expect(mainInjectedCount).toBe(0);
    await expect(
      page.getByText('JWKS TLS handshake timeout <script>alert(1)</script> on idp-jwks.internal:443', {
        exact: true,
      })
    ).toBeVisible();

    expect(networkRequestsAfterLoad).toEqual([]);
    await assertCleanAxe(page, '/verify results 1280x720');

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowDesktop).toBe(false);
  });

  test('renders cleanly at 375x812 with zero horizontal overflow and axe critical=0/serious=0', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/verify', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Verify an AI answer/i })).toBeVisible();

    await page.getByRole('button', { name: 'Load sample log' }).click();
    await page.locator('#verify-ai-json-input').fill(
      JSON.stringify({
        verdict: 'insufficient_evidence',
        causes: [
          {
            claim: 'Unverified guess',
            citations: [{ line_id: 'L99#deadbf', snippetHash: 'deadbf' }],
          },
        ],
        commands: [],
      })
    );
    await page.getByRole('button', { name: 'Verify AI answer' }).click();

    await expect(page.getByText('line_missing', { exact: true })).toBeVisible();
    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowMobile).toBe(false);
    await assertCleanAxe(page, '/verify results 375x812');

    // Also check / TopBar width at 375x812 with our new Verify pill
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const homeOverflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(homeOverflowMobile).toBe(false);
  });
});
