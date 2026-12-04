import { test, expect } from '@playwright/test';

test('flag off loads shipped title without slice requests', async ({ page }) => {
  const requests: string[] = []; page.on('request', r => requests.push(r.url()));
  await page.goto('/');
  await expect(page.locator('#app')).toContainText('注音之塔');
  await expect(page.locator('a[href*="slice"]')).toHaveCount(0);
  expect(requests.filter(url => /slice\/(shell|render)\/|slice-shell|slice-render/.test(url))).toEqual([]);
});
test('appearance follows device, persists, and preserves layout', async ({ page, browser }) => {
  const external: string[] = []; page.on('request', r => { if (new URL(r.url()).hostname !== '127.0.0.1') external.push(r.url()); });
  await page.emulateMedia({ colorScheme: 'light' }); await page.goto('/?slice=1');
  await expect(page.getByText('垂直切片 (試作)')).toBeVisible();
  await page.evaluate(() => { (window as unknown as {marker: number}).marker = 42; });
  await page.emulateMedia({ colorScheme: 'dark' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => (window as unknown as {marker: number}).marker)).toBe(42);
  for (const [label, theme] of [['☀️ 淺色', 'light'], ['🌙 深色', 'dark']] as const) {
    await page.getByLabel(label).check(); await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme', theme); await expect(page.getByLabel(label)).toBeChecked();
  }
  await page.getByLabel('跟隨裝置 (自動)').check(); await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const boxes = [];
  for (const theme of ['☀️ 淺色', '🌙 深色']) for (const pencil of ['開', '關']) {
    await page.getByLabel(theme).check(); await page.getByLabel(pencil, {exact: true}).check();
    boxes.push(await page.locator('fieldset, legend, label, input, figure').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).fontFamily]; })));
  }
  for (const box of boxes.slice(1)) expect(box).toEqual(boxes[0]);
  // The shipped game boots too (hidden) and may write its own keys, so compare with a
  // flag-off baseline: everything the slice adds must sit under its own prefix.
  const baselineCtx = await browser.newContext(); const base = await baselineCtx.newPage();
  await base.goto('/'); await expect(base.locator('#app')).toContainText('注音之塔');
  const baseline = await base.evaluate(() => Object.keys(localStorage)); await baselineCtx.close();
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toContain('zhuyin-spire-slice-settings-v1');
  expect(keys.filter(k => !baseline.includes(k)).every(k => k.startsWith('zhuyin-spire-slice-'))).toBe(true);
  expect(external).toEqual([]);
});
