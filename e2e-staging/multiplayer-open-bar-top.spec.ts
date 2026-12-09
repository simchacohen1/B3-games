import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Multiplayer Center, teacher view: the open/close bar (Open all, how long, Open Learning / Recess, Choose what to open, Close all,
// Games & tools settings) is the FIRST thing on the page, above "Turn games on or off", and stays on the screen while scrolling.
// Runs on a staging preview with the fictional teacher and a temporary fictional class only.
//   FTT_OPENBAR_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app  FTT_OPENBAR_CLASS=<temporary class id>
const SITE = String(process.env.FTT_OPENBAR_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_OPENBAR_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_OPENBAR_CLASS || '');
const SHOTS = process.env.FTT_OPENBAR_SHOTS || path.join('staging-results', 'openbar-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !teacherAccount, 'Needs FTT_OPENBAR_PREVIEW, FTT_OPENBAR_CLASS and the fictional staging credentials.');
test.setTimeout(4 * 60 * 1000);

const CONTROLS = ['#gameLockStatus', '#gameOpenBtn', '#itemTimerTop', '#gameOpenGroup-learning', '#gameOpenGroup-recess', '#gameCloseBtn', '#mcSettingsBtn'];

async function openHub(page: Page) {
  await signInAdult(page, teacherAccount!, SITE);
  await page.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#gameLockSection')).toBeVisible({ timeout: 60000 });
}

for (const [w, h] of [[1366, 768], [1024, 700], [800, 800]] as const) {
  test(`teacher view ${w}x${h}: the bar is first, above "Turn games on or off", all buttons on screen, and it stays visible when scrolling`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    try {
      await openHub(page);
      const bar = page.locator('#gameLockSection');
      // The old "Turn games on or off" box (All on / All off) no longer exists.
      await expect(page.locator('#gameSwitchesSettings')).toHaveCount(0);
      await expect(page.locator('#switchAllOn')).toHaveCount(0);

      // 1. It comes before everything else in the page body, and above the switches box (even when that box is hidden).
      const order = await page.evaluate(() => {
        const bar = document.getElementById('gameLockSection')!;
        const main = document.querySelector('main')!;
        const before = (sel: string) => { const el = document.querySelector(sel); return el ? !!(bar.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) : true; };
        const kids = Array.from(main.children);
        return { barIndex: kids.indexOf(bar), headerIndex: kids.findIndex(k => k.tagName === 'HEADER'), switchesAfter: before('#gameSwitchesSettings'), gamesAfter: before('#gamesHeading'), accountAfter: before('#accountStatus'), invitationsAfter: before('#invitationSection') };
      });
      expect(order.barIndex, 'the bar is a direct child of main').toBeGreaterThanOrEqual(0);
      expect(order.barIndex, 'the bar comes right after the title row').toBe(order.headerIndex + 1);
      expect(order.switchesAfter && order.gamesAfter && order.accountAfter && order.invitationsAfter, 'every other box is below the bar').toBe(true);

      // 2. Every control is visible and fully inside the window.
      for (const sel of CONTROLS) {
        await expect(page.locator(sel), sel).toBeVisible();
        const b = (await page.locator(sel).boundingBox())!;
        expect(b.x, sel + ' left edge').toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, sel + ' right edge').toBeLessThanOrEqual(w + 0.5);
      }
      await page.screenshot({ path: path.join(SHOTS, `bar-top-${w}x${h}.png`) });

      // 3. Scroll far down: the bar is still at the top of the window, whole, with nothing on top of it.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(500);
      const sticky = await page.evaluate(() => {
        const bar = document.getElementById('gameLockSection')!;
        const r = bar.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + Math.min(r.height / 2, 20));
        const topEl = document.elementFromPoint(cx, cy);
        return { top: r.top, bottom: r.bottom, scrolled: window.scrollY, covered: !(topEl && bar.contains(topEl)), tooTall: r.height > window.innerHeight * 0.5 };
      });
      expect(sticky.scrolled, 'the page really scrolled').toBeGreaterThan(50);
      expect(sticky.top, 'the bar sticks to the top').toBeGreaterThanOrEqual(-1);
      expect(sticky.top, 'the bar sticks to the top').toBeLessThanOrEqual(8);
      expect(sticky.covered, 'nothing may sit on top of the bar').toBe(false);
      expect(sticky.tooTall, 'the bar must not take over the screen').toBe(false);
      await expect(page.locator('#gameChooseBtn')).toBeInViewport();
      await page.screenshot({ path: path.join(SHOTS, `bar-sticky-scrolled-${w}x${h}.png`) });

      // 4. The Settings side panel opens beside the games (nothing covered), has its four tabs, and the old list picker is inside it.
      await page.locator('#mcSettingsBtn').click();
      await expect(page.locator('#mcSettings')).toBeVisible();
      for (const tab of ['points', 'linked', 'times', 'options']) await expect(page.locator('#mcTab-' + tab)).toBeVisible();
      await page.locator('#mcTab-options').click();
      await page.locator('#gameChooseBtn').click();
      await expect(page.locator('#itemChooser')).toBeVisible();
      await page.locator('#chooserCloseBtn').click();
      await expect(page.locator('#itemChooser')).toBeHidden();
      await page.locator('#mcSettingsClose').click();
      await expect(page.locator('#mcSettings')).toBeHidden();
    } finally { await ctx.close(); }
  });
}
