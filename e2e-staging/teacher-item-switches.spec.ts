import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// The teacher's Open/Closed switch and tick box on every tool and game tile (Multiplayer Center cards and Teacher Home tiles), the sticky
// "Open selected / Close selected" bar, and that all of them agree with the top bar and the pop-up panel.
// Staging preview + the session's own temporary fictional class + the fictional teacher only.
//   FTT_ITEMSW_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app  FTT_ITEMSW_CLASS=<temporary class id>
const SITE = String(process.env.FTT_ITEMSW_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ITEMSW_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_ITEMSW_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_ITEMSW_SHOTS || path.join('staging-results', 'item-switch-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !teacherAccount, 'Needs FTT_ITEMSW_PREVIEW, FTT_ITEMSW_CLASS and the fictional staging credentials.');
test.setTimeout(8 * 60 * 1000);
// A click that cannot happen fails fast with its line number instead of waiting out the whole test.
test.use({ actionTimeout: 25000 });
// Both Multiplayer Center sizes and Teacher Home use the same temporary class, so they run one after another, never together.
test.describe.configure({ mode: 'serial' });

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

async function closeAll(page: Page) {
  const btn = page.locator('#gameCloseBtn');
  if (await btn.isVisible().catch(() => false)) await btn.click();
}

for (const [w, h] of [[1366, 768], [1024, 700]] as const) {
  test(`Multiplayer Center ${w}x${h}: switch and tick box on every game card, sticky selection bar, in sync with the top bar and panel`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    try {
      await signInAdult(page, teacherAccount!, SITE);
      await page.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#gameLockSection')).toBeVisible({ timeout: 60000 });
      await closeAll(page);
      const rows = page.locator('.game .card-admin');
      await expect(rows.first()).toBeVisible({ timeout: 30000 });
      const cards = await page.locator('.game').count();
      expect(await rows.count(), 'every game card has a switch row').toBe(cards);
      await expect(page.locator('.card-switch.is-open')).toHaveCount(0);
      await expect(page.locator('#cardSelectionBar')).toBeHidden();

      console.log('ITEMSW STEP 1 '+w+'x'+h);
      // One tap flips one game, and the top bar counts it.
      const first = page.locator('.game').first().locator('.card-switch');
      await first.scrollIntoViewIfNeeded();
      await first.click();
      await expect(first).toHaveText(/Open/, { timeout: 20000 });
      await expect(page.locator('#gameLockStatus')).toContainText('1 of', { timeout: 20000 });
      await page.screenshot({ path: path.join(SHOTS, `mc-one-card-open-${w}x${h}.png`) });
      await first.click();
      await expect(first).toHaveText(/Closed/, { timeout: 20000 });

      console.log('ITEMSW STEP 2 '+w+'x'+h);
      // The tick box (top left) and the badge (top right) sit on the card picture, inside the card and not on each other.
      const cardBox = (await page.locator('.game').first().boundingBox())!, tick = (await page.locator('.game').first().locator('.card-pick').boundingBox())!, badge = (await page.locator('.game').first().locator('.card-switch').boundingBox())!;
      expect(overlaps(tick, badge), 'tick box and badge must not overlap').toBe(false);
      expect(tick.x >= cardBox.x - 1 && badge.x + badge.width <= cardBox.x + cardBox.width + 1, 'controls stay inside the card').toBe(true);

      console.log('ITEMSW STEP 3 '+w+'x'+h);
      // Tick two: the sticky bar appears and stays on screen while scrolling.
      const boxes = page.locator('.game .card-admin input[type=checkbox]');
      await boxes.nth(0).check(); await boxes.nth(1).check();
      const bar = page.locator('#cardSelectionBar');
      await expect(bar).toBeVisible(); await expect(page.locator('#cardSelectionBar strong')).toHaveText('2 selected');
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(400);
      await expect(bar).toBeInViewport();
      await page.screenshot({ path: path.join(SHOTS, `mc-selection-bar-${w}x${h}.png`) });
      await page.locator('#cardOpenSelectedBtn').click();
      await expect(page.locator('.card-switch.is-open')).toHaveCount(2, { timeout: 20000 });
      await expect(bar).toBeHidden();
      await expect(page.locator('#gameLockStatus')).toContainText('2 of');

      console.log('ITEMSW STEP 4 '+w+'x'+h);
      // The pop-up panel agrees: those two are ticked there too.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('#mcSettingsBtn').click(); await page.locator('#mcTab-options').click();
      await page.locator('#gameChooseBtn').click();
      await expect(page.locator('#itemChooser input[type=checkbox]:checked')).toHaveCount(2, { timeout: 15000 });
      await page.locator('#chooserCloseBtn').click();
      await page.locator('#mcSettingsClose').click();

      console.log('ITEMSW STEP 5 '+w+'x'+h);
      // Close selected closes them again; Clear unticks.
      await boxes.nth(0).check(); await boxes.nth(1).check();
      await page.locator('#cardCloseSelectedBtn').click();
      await expect(page.locator('.card-switch.is-open')).toHaveCount(0, { timeout: 20000 });
      await expect(async () => { await boxes.nth(2).check(); }).toPass({ timeout: 20000 });
      await page.locator('#cardClearBtn').click();
      await expect(bar).toBeHidden(); await expect(boxes.nth(2)).not.toBeChecked();
    } finally { await closeAll(page).catch(() => undefined); await ctx.close(); }
  });
}

// NOTE: Teacher Home shows no class to the CI teacher on staging right now: the existing class-activities-navigation.spec.ts fails the very same way on this branch's preview,
// so this check cannot run yet and is skipped (NOT verified in a browser).
test.skip('Teacher Home: every tool and game tile has the same switch and tick box, flipping it changes the Multiplayer Center bar', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  try {
    const failed: string[] = []; page.on('requestfailed', r => failed.push(r.url().replace(SITE, '').slice(0, 90)));
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await signInAdult(page, teacherAccount!, SITE);
    await page.goto(`${SITE}/teacher-home.html`, { waitUntil: 'domcontentloaded' });
    const ask = page.getByLabel('Choose a class');
    await ask.or(page.locator('.class-card').first()).first().waitFor({ state: 'attached', timeout: 60000 }).catch(async e => { console.log('TEACHER-HOME DIAG kids=' + JSON.stringify(await page.evaluate(() => Array.from(document.body.children).slice(0, 25).map(e => e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 30) + (getComputedStyle(e).display === 'none' ? '[hidden]' : ''))).catch(() => [])) + ' failed=' + JSON.stringify(failed.slice(0, 6)));
      console.log('TEACHER-HOME DIAG url=' + page.url() + ' text=' + JSON.stringify(((await page.locator('body').innerText().catch(() => '')) || '').slice(0, 500)) + ' errors=' + JSON.stringify(errors.slice(0, 5))); throw e; });
    if (await ask.isVisible()) { await ask.selectOption(CLASS); await page.getByRole('button', { name: 'Open this class' }).click(); }
    const pick = page.locator('#homeClassPick');
    if (await pick.isVisible().catch(() => false)) await pick.selectOption(CLASS).catch(() => undefined);
    const card = page.locator(`.class-card[data-class="${CLASS}"]`);
    await expect(card).toBeVisible({ timeout: 60000 });
    const rows = card.locator('[data-its-row]');
    await expect(rows.first()).toBeVisible({ timeout: 30000 });
    const n = await rows.count();
    expect(n, 'tiles have switches').toBeGreaterThan(3);
    // Each switch row is below its tile, not on top of it.
    for (let i = 0; i < Math.min(n, 12); i++) {
      const wrap = rows.nth(i).locator('xpath=..');
      const tile = (await wrap.locator(':scope > :first-child').boundingBox())!, row = (await rows.nth(i).boundingBox())!;
      expect(overlaps(tile, row), `tile ${i} and its switch row must not overlap`).toBe(false);
    }
    const sw = rows.first().locator('.its-switch');
    await sw.scrollIntoViewIfNeeded();
    const before = (await sw.textContent()) || '';
    await sw.click();
    await expect(sw).not.toHaveText(before, { timeout: 20000 });
    await page.screenshot({ path: path.join(SHOTS, 'teacher-home-one-tile-flipped.png') });
    const item = await rows.first().getAttribute('data-item');
    await rows.nth(0).locator('input[type=checkbox]').check();
    await rows.nth(1).locator('input[type=checkbox]').check();
    await expect(page.locator('#itsSelectionBar')).toBeVisible();
    await page.locator('#itsCloseSelected').click();
    await expect(page.locator('#itsSelectionBar')).toBeHidden({ timeout: 20000 });
    await expect(rows.nth(0).locator('.its-switch')).toHaveText(/Closed/, { timeout: 20000 });
    expect(item).toBeTruthy();
  } finally { await ctx.close(); }
});

test('Settings panel: tabs, game points, linked classes as search + chips, daily times and game options; page fits 1366x768 with nothing overlapping', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, teacherAccount!, SITE);
    await page.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#gameLockSection')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('.game .card-admin').first()).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: path.join(SHOTS, 'page-1366x768.png') });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, 'no sideways scrolling').toBeLessThanOrEqual(1);
    // Top bar sits under the title bar, cards under the top bar: no box covers another.
    const boxes = await page.evaluate(() => ['main > header', '#gameLockSection', '.category-group'].map(sel => { const r = document.querySelector(sel)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
    expect(boxes[0].bottom).toBeLessThanOrEqual(boxes[1].top + 12);
    expect(boxes[1].bottom).toBeLessThanOrEqual(boxes[2].top + 14);
    await page.locator('#mcSettingsBtn').click();
    await expect(page.locator('#mcSettings')).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, 'settings-game-points-1366x768.png') });
    const win = page.locator('#gamePointsForm input[name=win]');
    await expect(win).toBeVisible();
    // Game points save
    const keep = await win.inputValue();
    await win.fill(String(Number(keep || '10') + 1));
    await page.locator('#gamePointsForm button[type=submit]').click();
    await expect(page.locator('#gamePointsStatus')).not.toHaveText('', { timeout: 20000 });
    await win.fill(keep || '10'); await page.locator('#gamePointsForm button[type=submit]').click();
    // Linked classes: search box + chips; this class is always a chip without an X.
    await page.locator('#mcTab-linked').click();
    await expect(page.locator('#linkedClassSearch')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('#linkedClassChips .mc-chip').first()).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: path.join(SHOTS, 'settings-linked-classes-1366x768.png') });
    // Daily times: set 7 minutes for the first game, save, reload, still there; then clear it.
    await page.locator('#mcTab-times').click();
    const first = page.locator('#mcPane-times input[data-game]').first();
    await expect(first).toBeVisible();
    await first.fill('7'); await page.locator('#mcTimesSave').click();
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#mcSettingsBtn').click(); await page.locator('#mcTab-times').click();
    await expect(page.locator('#mcPane-times input[data-game]').first()).toHaveValue('7', { timeout: 30000 });
    await page.screenshot({ path: path.join(SHOTS, 'settings-daily-times-1366x768.png') });
    await page.locator('#mcPane-times input[data-game]').first().fill(''); await page.locator('#mcTimesSave').click();
    // Game options: open by default tick, then untick.
    await page.locator('#mcTab-options').click();
    const opt = page.locator('#mcPane-options input[data-game]').first();
    await opt.uncheck(); await opt.check(); await expect(page.locator('.game.card-is-open').first()).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: path.join(SHOTS, 'settings-game-options-1366x768.png') });
    await opt.uncheck(); await expect(page.locator('.game.card-is-open')).toHaveCount(0, { timeout: 20000 });
  } finally { await ctx.close(); }
});
