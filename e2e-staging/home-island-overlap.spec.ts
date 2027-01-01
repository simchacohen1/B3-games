import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Dec 7-17 bug report screenshots (B3 ET/WT) showed, on the boys' home page (Learning Island):
//   (a) "Welcome to Learning Island!" written on top of "Choose a place to explore.", and the place names
//       ("Learning Beis Midrash", "Shorashim Grove") written on top of their subtitles;
//   (b) the 👋 reminder bubble ("time for a quick Chazara") sitting on top of another tile. Those reminders are gone (#1584): see home-quiet-welcome.spec.ts.
// The report screenshots are redrawn in the browser, so this checks the REAL page at two screen sizes.
// Runs on the 'Staging browser tests' workflow, which makes and deletes the temporary class (FTT_ISLAND_CLASS). Fictional staging boy only.
//   FTT_ISLAND_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_ISLAND_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ISLAND_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_ISLAND_CLASS || '');
const SHOTS = process.env.FTT_ISLAND_SHOTS || path.join('staging-results', 'home-island-overlap-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boy = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !boy, 'NOT VERIFIED: set FTT_ISLAND_PREVIEW, FTT_ISLAND_CLASS and the fictional staging credentials');

async function signIn(page: Page) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(boy!.name);
  await page.locator('#classPinInput').fill(boy!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5) });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  await expect(page.locator('.island-intro h2')).toBeVisible({ timeout: 45000 });
  await page.evaluate(() => (document as any).fonts.ready);
}

// Every heading must end above the line under it: the intro title and each place name.
async function headingClashes(page: Page) {
  return page.evaluate(() => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; };
    // Side by side on one line is fine; written on top of each other is not.
    const sameColumn = (a: Element, b: Element) => { const x = document.createRange(), y = document.createRange(); x.selectNodeContents(a); y.selectNodeContents(b); const p = x.getBoundingClientRect(), q = y.getBoundingClientRect(); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1; };
    const pairs: [Element | null, Element | null, string][] = [];
    const intro = document.querySelector('.island-intro');
    pairs.push([intro?.querySelector('h2') || null, intro?.querySelector('p') || null, 'the welcome line']);
    document.querySelectorAll('.game-group:not(.hidden) .game-group-head').forEach(head => {
      const t = head.querySelector('.game-group-title'), s = head.querySelector('.game-group-subtitle');
      pairs.push([t, s, (t?.textContent || '').trim()]);
    });
    return pairs.filter(([t, s]) => t && s && box(t).h > 0 && box(s).h > 0 && sameColumn(t, s) && box(t).bottom > box(s).top + 1)
      .map(([t, s, name]) => name + ' (title bottom ' + Math.round(box(t!).bottom) + ', subtitle top ' + Math.round(box(s!).top) + ')');
  });
}

for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`home island at ${size.width}x${size.height}: headings clear of subtitles`, async ({ browser }) => {
    test.setTimeout(5 * 60 * 1000);
    const ctx = await browser.newContext({ viewport: size });
    try {
      const page = await ctx.newPage();
      await signIn(page);
      const tag = size.width + 'x' + size.height;
      await page.locator('.island-intro').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(SHOTS, tag + '-1-island-top.png') });
      await page.screenshot({ path: path.join(SHOTS, tag + '-2-island-full.png'), fullPage: true });
      expect(await headingClashes(page), 'no heading sits on its subtitle').toEqual([]);
    } finally { await ctx.close(); }
  });
}
