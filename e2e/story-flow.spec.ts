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
    expect(html).toContain('Logins are timing out.');
    expect(html).toContain('restarting the database is tempting');
    expect(html).toContain('See what the evidence supports first.');
    expect(html).toContain('Simulated incident');
    expect(html).toContain('No sign-up needed.');
    expect(html).toContain('/benchmark');
    expect(html).toContain('/about');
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
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Logins are timing out/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Step 1: Alert)');

    await page.getByRole('button', { name: /Start the 3 a\.m\. incident/i }).click();
    await expect(page.getByRole('button', { name: /Restart DB pool/i })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Restart DB pool/i }).click();
    await expect(page.getByText(/Not supported by cited evidence/i)).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Step 2: Investigate)');

    await page.getByRole('button', { name: /Continue to Add evidence/i }).click();
    await expect(page.getByRole('button', { name: /Load DNS timeout sample/i })).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Step 3: Add evidence)');

    await page.getByRole('button', { name: /Load DNS timeout sample/i }).click();
    await page.getByRole('button', { name: /Run engine on combined logs/i }).click();

    await expect(page.getByText(/likely cause, verify manually/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await runAxeCriticalCheck(page, '/ (Step 4: Verdict)');

    await page.getByRole('button', { name: /Continue to Report/i }).click();
    await expect(
      page.getByRole('heading', { name: /Correction of Errors \(COE\) Report Ready/i })
    ).toBeVisible();
    await runAxeCriticalCheck(page, '/ (Step 5: Report)');
  });
});
