import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('security-test-ready') !== '1') {
      localStorage.clear();
      sessionStorage.setItem('security-test-ready', '1');
    }
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`production slice starts a fight (${theme})`, async ({ page, baseURL }) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('?slice=1&seed=7');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.getByRole('button', { name: '開始爬塔' }).click();
    await page.locator('[data-node="slimePair"]').click();
    await expect(page.locator('[data-screen="fight"] .slice-board')).toBeVisible();
    await expect(page.locator('vite-error-overlay, #zhuyin-debug-root, [data-screen="error"]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __zsDebug?: unknown }).__zsDebug)).toBeUndefined();
    expect(errors).toEqual([]);
    expect(requests.length).toBeGreaterThan(0);
    const origin = new URL(baseURL!).origin;
    expect(requests.filter((url) => !['data:', 'blob:'].includes(new URL(url).protocol)).filter((url) => new URL(url).origin !== origin)).toEqual([]);
  });
}
