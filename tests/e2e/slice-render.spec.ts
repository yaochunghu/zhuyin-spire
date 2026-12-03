import { test, expect } from '@playwright/test';
test('theme and pencil keep figure and glyph bounds and fonts', async ({ page }) => {
 await page.setViewportSize({width:1024,height:768});
 const snapshots=[];
 for(const theme of ['light','dark']) for(const pencil of ['on','off']) {
  await page.goto(`/dev/slice-harness.html?still&theme=${theme}&pencil=${pencil}`);
  await page.evaluate(()=>document.fonts.ready);
  snapshots.push(await page.evaluate(()=>({figures:[...document.querySelectorAll('figure svg')].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}),glyphs:[...document.querySelectorAll('[data-glyph]')].map(e=>{const r=e.getBoundingClientRect();return {box:[r.x,r.y,r.width,r.height],font:getComputedStyle(e).fontFamily,filter:getComputedStyle(e).filter};})})));
 }
 expect(snapshots[0].glyphs.length).toBeGreaterThan(0);
 for(const snapshot of snapshots.slice(1)) expect(snapshot).toEqual(snapshots[0]);
});
