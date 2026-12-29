import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// The teacher's Davening parts list folds away (#1646), so the player and the live meter roster fit together.
// One temporary fictional class on ET and WT. Run on GitHub.
const SITE = String(process.env.FTT_PARTS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_PARTS_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_PARTS_SHOTS || path.join('staging-results', 'parts-shots');
const CLASS = String(process.env.FTT_PARTS_CLASS || '');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const boy = credentials?.studentAccounts.find(a => a.name === 'Test Student A1');
test.skip(!SITE || !CLASS.startsWith('TEST-') || !teacher || !boy, 'NOT VERIFIED: run on GitHub (Staging browser tests).');
test.setTimeout(8 * 60 * 1000);

const page_ = (kind: string) => `/davening_student_app_${kind}/index.html?class=${encodeURIComponent(CLASS)}`;
const contexts: BrowserContext[] = [], watches: PageWatch[] = [];
let n = 0;
const shot = async (page: Page, name: string, fullPage = false) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png'), fullPage }); };
async function newPage(browser: Browser, width = 1366, height = 768) {
  const ctx = await browser.newContext({ viewport: { width, height } }); contexts.push(ctx);
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const a = new AudioContext(); await a.resume();
      const osc = a.createOscillator(), gain = a.createGain(), dest = a.createMediaStreamDestination();
      osc.frequency.value = 220; gain.gain.value = 0; osc.connect(gain); gain.connect(dest); osc.start();
      let tick = 0; setInterval(() => { gain.gain.value = (tick++ % 5 === 4) ? 0 : 0.1; }, 100);
      return dest.stream;
    };
  });
  watches.push(await watchPage(page));
  return page;
}
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  for (const w of watches) expect(w.productionRequests, 'requests to production').toEqual([]);
});

async function openTeacher(t: Page, kind: string) {
  await t.goto(SITE + page_(kind), { waitUntil: 'domcontentloaded' });
  await expect(t.locator('body')).toHaveClass(/role-teacher/, { timeout: 45000 });
  await t.locator('#syncClass').selectOption(CLASS);
  await expect(t.locator('#syncNote')).toContainText('Sharing with', { timeout: 45000 });
  await expect(t.locator('#liveGrid .live-row')).toHaveCount(2, { timeout: 45000 });
}
const audio = (t: Page) => t.evaluate(() => { const p = (window as any).__daveningPage; return { paused: p.audio.paused, src: p.audio.getAttribute('src'), at: p.audio.currentTime, index: p.getIndex() }; });
async function fitsTogether(t: Page) {
  for (const sel of ['#playBtn', '#partsToggle', '#syncClass', '#liveGrid .live-row >> nth=0', '#liveGrid .live-row >> nth=1']) {
    const box = (await t.locator(sel).boundingBox())!;
    expect(box.y, sel).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, sel + ' is on the first screen').toBeLessThanOrEqual(768);
  }
}
const noSideScroll = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('parts fold away without touching playback or the chosen parts, and the live roster stays under the player', async ({ browser }) => {
  const t = await newPage(browser);
  await signInAdult(t, teacher!, SITE);
  await openTeacher(t, 'et');
  const toggle = t.locator('#partsToggle'), count = t.locator('#partsCount');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(t.locator('#grid')).toBeHidden();
  const total = await t.locator('#grid .track-item').count();
  await expect(count).toHaveText(total + ' selected');
  expect((await toggle.boundingBox())!.height).toBeLessThanOrEqual(44);
  await fitsTogether(t); await noSideScroll(t);
  await shot(t, 'et-teacher-folded-1366x768');

  // A boy turns his meter on; his row is live before and after folding.
  const s = await newPage(browser, 1100, 760);
  await s.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await s.locator('#studentNameInput').fill(boy!.name);
  await s.locator('#classPinInput').fill(boy!.passcode);
  await s.locator('#studentSignInBtn').click();
  const pick = s.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(s.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(s.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  await s.goto(SITE + page_('et'), { waitUntil: 'domcontentloaded' });
  await expect(s.locator('body')).toHaveClass(/role-student/, { timeout: 45000 });
  await expect(s.locator('#partsToggle')).toBeHidden();
  await expect(s.locator('#grid')).toBeHidden();
  await s.getByRole('button', { name: /Turn on My Chayus Meter/ }).click();
  const row = t.locator('#liveGrid .live-row', { hasText: boy!.name });
  await expect(row).not.toContainText('not reaching you', { timeout: 90000 });

  await t.locator('#autoNext').check();
  await t.locator('#playBtn').click();
  await t.waitForFunction(() => { const a = (window as any).__daveningPage.audio; return !a.paused && a.currentTime > 1; }, null, { timeout: 30000 });
  const before = await audio(t);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(t.locator('#grid')).toBeVisible();
  const during = await audio(t);
  expect(during.paused).toBe(false); expect(during.src).toBe(before.src); expect(during.at).toBeGreaterThanOrEqual(before.at);
  await expect(row).not.toContainText('not reaching you');
  await shot(t, 'et-teacher-open', true);
  await toggle.click();
  expect((await audio(t)).paused).toBe(false);
  await expect(count).toHaveText(total + ' selected');
  await shot(t, 'et-teacher-folded-playing-boy-on');
  await t.locator('#playBtn').click();

  // Keyboard: Space and Enter work the button and never start the sound.
  await toggle.focus();
  await t.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect((await audio(t)).paused).toBe(true);
  await toggle.focus();
  await t.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect((await audio(t)).paused).toBe(true);
  // After a mouse click the page's own Space shortcut still plays.
  await toggle.click(); await toggle.click();
  await t.keyboard.press('Space');
  await expect.poll(async () => (await audio(t)).paused).toBe(false);
  await t.keyboard.press('Space');

  // Select all / Deselect all / one tick, then remembered after a reload, open or folded.
  await toggle.click();
  await t.locator('#clearAllBtn').click();
  await expect(count).toHaveText('0 selected');
  await t.locator('#selectAllBtn').click();
  await expect(count).toHaveText(total + ' selected');
  await t.locator('#grid .track-item input').nth(1).uncheck();
  await expect(count).toHaveText((total - 1) + ' selected');
  await openTeacher(t, 'et');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await openTeacher(t, 'et');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(count).toHaveText((total - 1) + ' selected');
  await expect(row).not.toContainText('not reaching you', { timeout: 60000 });

  // Student View stays as it was: no parts row.
  await t.locator('#fullscreenBtn').click();
  await expect(t.locator('#partsToggle')).toBeHidden();
  await shot(t, 'et-student-view');

  const w = await newPage(browser);
  await signInAdult(w, teacher!, SITE);
  await openTeacher(w, 'wt');
  await expect(w.locator('#partsToggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(w.locator('#partsCount')).toHaveText(total + ' selected'); // WT keeps its own choices
  await fitsTogether(w); await noSideScroll(w);
  await shot(w, 'wt-teacher-folded-1366x768');
  await w.setViewportSize({ width: 390, height: 844 });
  await noSideScroll(w);
  await shot(w, 'wt-teacher-folded-phone', true);
  await w.locator('#partsToggle').click();
  await noSideScroll(w);
  await shot(w, 'wt-teacher-open-phone', true);
});
