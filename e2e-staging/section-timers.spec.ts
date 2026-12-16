import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Timed Open all / Close all for each section of 🔒 "What can the boys use?". A test teacher, the test owner and one test boy, in the
// run's own fresh class. The 10 minutes are really waited, so this takes about 15 minutes. ci:owner-teaches
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="section-timers.spec.ts" -f students=3
const SITE = String(process.env.FTT_SECTIONS_PREVIEW || '').replace(/\/$/, '');
const CLASS = String(process.env.FTT_SECTIONS_CLASS || '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SECTIONS_PREVIEW must be a fun-torah-tools-staging address.');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('FTT_SECTIONS_CLASS must be a temporary TEST-… class, never the shared fixtures.');
const SHOTS = process.env.FTT_SECTIONS_SHOTS || path.join('staging-results', 'section-timers');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
// A3: A1 and A2 are in most other runs, and another teacher sharing to them would cover this boy's screen during the 10 minutes.
const boy = (credentials?.studentAccounts || []).find(s => s.classId === 'TEST-ALEF' && s.name === 'Test Student A3');
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
test.describe.configure({ mode: 'serial' });
test.setTimeout(16 * 60 * 1000);
test.use({ actionTimeout: 20000 });
test.skip(!SITE || !CLASS || !boy || !teacherAccount || !ownerAccount, 'NOT VERIFIED: needs the preview address, the run\'s class and the fictional staging credentials');

const contexts: BrowserContext[] = [];
const errors: string[] = [];
let teacher: Page, win: Page, hub: Page, game: Page, n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
async function context(browser: Browser) { const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId: 'America/New_York' }); contexts.push(c); return c; }
async function newPage(ctx: BrowserContext, label: string) {
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  page.on('pageerror', e => errors.push(label + ': ' + String(e).slice(0, 300)));
  return page;
}
async function signInStudent(page: Page) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(boy!.name);
  await page.locator('#classPinInput').fill(boy!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: new RegExp('Temp Test ' + CLASS.slice(5), 'i') });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const url = (extra = '') => `${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}${extra}`;
const timer = (p: Page, sid: string) => p.locator(`[data-section-timer="${sid}"]`);
const sw = (p: Page, id: string) => p.locator(`[data-switch="${id}"]`);
const isOn = (p: Page, id: string, on: boolean, ms = 30000) => expect(sw(p, id)).toHaveAttribute('aria-checked', String(on), { timeout: ms });
async function start(p: Page, sid: string, what: 'Open' | 'Close', choice: string, minutes?: string) {
  await p.locator(`#chooser${what}Group-${sid}`).click();
  const ask = p.locator(`[data-section-ask="${sid}"]`);
  await ask.locator(`[data-for="${choice}"]`).click();
  if (choice === 'custom') { await ask.locator('#sectionCustomMinutes').fill(minutes!); await ask.locator('[data-for="custom-go"]').click(); }
  await expect(timer(p, sid)).toBeVisible({ timeout: 30000 });
}
const card = (name: string) => hub.locator('#gameCategories article.game', { hasText: name }).first();
const covered = () => game.locator('#b3-gate-overlay');
// The panel's own page fits the screen (the Arcade page behind the plain pop-up is longer), and no button of the panel lies on another one.
const layout = (p: Page) => p.evaluate(() => {
  const list = document.getElementById('chooserList')!.getBoundingClientRect(), bad: string[] = [];
  const els = [...document.querySelectorAll('#chooserList h3 button, .bp-timer button, .bp-timer .bp-left, .bp-ask > *, .bp-foot > *, .bp-nm, .bp-sw')].map(e => ({ e, r: e.getBoundingClientRect() }))
    .filter(x => x.r.width && x.r.top >= 0 && (x.e.closest('.bp-foot') || x.r.bottom <= list.bottom));
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i].r, b = els[j].r;
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(els[i].e.textContent + ' / ' + els[j].e.textContent);
  }
  const off = els.filter(x => x.r.right > innerWidth + 1 || x.r.left < -1).map(x => x.e.textContent);
  return { bad, off, scrolls: /boys-panel-(page|embed)/.test(document.documentElement.className) && document.documentElement.scrollHeight > innerHeight + 1 };
});
const fits = async (p: Page) => expect(await layout(p)).toEqual({ bad: [], off: [], scrolls: false });

test.beforeAll(async ({ browser }) => {
  const t = await context(browser), b = await context(browser), g = await context(browser);
  teacher = await newPage(t, 'teacher'); win = await newPage(t, 'teacher window');
  hub = await newPage(b, 'boy hub'); game = await newPage(g, 'boy game');
  await Promise.all([signInAdult(teacher, teacherAccount!, SITE), signInStudent(hub)]);
  await signInStudent(game);
  // Start with every section closed underneath, except Checkers (open every day): "how it was".
  await teacher.goto(url('&view=panel'), { waitUntil: 'domcontentloaded' });
  await expect(sw(teacher, 'tag')).toBeVisible({ timeout: 60000 });
  await teacher.evaluate(async cls => {
    const base = 'multiplayerCenter/workspaces/b3-2026/classes/' + cls + '/itemAccess', P = (window as any).B3ArcadeOpen;
    await (window as any).firebase.database().ref(base).set({ defaultOn: Object.fromEntries(P.ITEMS.map((i: any) => [i.id, i.id === 'checkers'])) });
  }, CLASS);
  await isOn(teacher, 'tag', false); await isOn(teacher, 'checkers', true);
});
test.afterAll(async () => { for (const c of contexts) await c.close(); expect(errors, 'browser errors').toEqual([]); });

test('1. Recess games open for 10 minutes: panel, separate window and boy all follow live, and it closes by itself', async () => {
  await win.goto(url(), { waitUntil: 'domcontentloaded' });
  await win.locator('#whatBoysBtn').click({ timeout: 60000 });   // win = the pop-up panel, teacher = the separate full window
  await isOn(win, 'tag', false, 60000);
  await hub.goto(url(), { waitUntil: 'domcontentloaded' });
  await expect(card('Checkers')).toBeVisible({ timeout: 60000 }); await expect(card('Tic Tac Toe')).toHaveCount(0);
  await shot(hub, 'boy-before-only-checkers-open');
  // His game page is in its own browser: a headless browser calls every tab visible, and two visible tabs hold all six database
  // connections a browser gives one site (a real hidden tab lets its own go).
  await game.goto(`${SITE}/multiplayer/game.html?game=tic-tac-toe&classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(covered()).toContainText('Games are closed right now', { timeout: 45000 });

  await win.locator('#chooserOpenGroup-recess').click();
  await expect(win.locator('[data-section-ask="recess"] [data-for]')).toHaveText(['10 min', '15 min', 'Rest of today', 'Until I close it', 'Custom…']);
  await fits(win); await shot(win, 'popup-open-all-asks-how-long');
  await win.locator('[data-section-ask="recess"] [data-for="10"]').click();
  const began = Date.now();
  await expect(timer(win, 'recess')).toContainText(/Open for (10:00|9:\d\d) more/);
  await expect(timer(teacher, 'recess')).toContainText(/Open for/);
  await isOn(win, 'tag', true); await isOn(win, 'yiddish', false);
  await win.evaluate(() => document.querySelector('[data-section-timer="recess"]')?.scrollIntoView({ block: 'nearest' })); await fits(win); await fits(teacher);
  await shot(win, 'popup-recess-open-10-min'); await shot(teacher, 'window-recess-open-10-min');
  await expect(card('Tic Tac Toe')).toBeVisible({ timeout: 45000 });   // no reload
  await expect(covered()).toBeHidden({ timeout: 45000 });
  await shot(hub, 'boy-recess-games-open'); await shot(game, 'boy-tic-tac-toe-page-open');

  await teacher.waitForTimeout(Math.max(0, began + 9 * 60000 + 20000 - Date.now()));
  await expect(timer(win, 'recess')).toContainText(/Open for 0:\d\d more/); await expect(card('Tic Tac Toe')).toBeVisible();
  await shot(win, 'popup-last-minute');
  await expect(timer(win, 'recess')).toHaveCount(0, { timeout: 60000 });
  expect(Date.now() - began).toBeGreaterThan(9.8 * 60000); expect(Date.now() - began).toBeLessThan(10.5 * 60000);
  await isOn(win, 'tag', false); await isOn(win, 'checkers', true); await expect(timer(teacher, 'recess')).toHaveCount(0);
  await expect(covered()).toContainText('Games are closed right now', { timeout: 15000 });
  await expect(card('Tic Tac Toe')).toHaveCount(0, { timeout: 15000 }); await expect(card('Checkers')).toBeVisible();
  await shot(win, 'popup-closed-by-itself-checkers-still-open'); await shot(hub, 'boy-closed-by-itself-checkers-still-open'); await shot(game, 'boy-tic-tac-toe-page-closed-by-itself');
});

test('2. Stop ends a timer early; Close all for a while opens again by itself; custom minutes are checked', async () => {
  await start(teacher, 'recess', 'Open', '15');
  await expect(card('Tic Tac Toe')).toBeVisible({ timeout: 45000 });
  await teacher.locator('[data-section-stop="recess"]').click();
  await expect(timer(teacher, 'recess')).toHaveCount(0, { timeout: 30000 });
  await isOn(teacher, 'tag', false); await isOn(teacher, 'checkers', true);
  await expect(card('Tic Tac Toe')).toHaveCount(0, { timeout: 30000 });
  await shot(teacher, 'window-after-stop'); await shot(hub, 'boy-after-stop');

  await teacher.locator('#chooserCloseGroup-recess').click();
  await teacher.locator('[data-section-ask="recess"] [data-for="custom"]').click();
  await teacher.locator('[data-for="custom-go"]').click();
  await expect(teacher.locator('.bp-ask-err')).toContainText('Type how many minutes'); await fits(teacher);
  await teacher.locator('#sectionCustomMinutes').fill('1');
  await shot(teacher, 'window-close-all-custom-1-min');
  await teacher.locator('[data-for="custom-go"]').click();
  await isOn(teacher, 'checkers', false); await expect(timer(teacher, 'recess')).toContainText('Closed for');
  await expect(card('Checkers')).toHaveCount(0, { timeout: 30000 });
  await shot(teacher, 'window-recess-closed-1-min');
  await isOn(teacher, 'checkers', true, 80000); await expect(timer(teacher, 'recess')).toHaveCount(0);
  await hub.bringToFront(); await expect(card('Checkers')).toBeVisible({ timeout: 45000 });
  await shot(hub, 'boy-checkers-back-by-itself');
});

test('3. a game moved to another section in Games & tools settings follows that section\'s timer', async () => {
  await start(teacher, 'recess', 'Open', 'keep');
  await expect(timer(teacher, 'recess')).toContainText('Open until you close it');
  await start(teacher, 'learning', 'Close', 'today');
  await isOn(teacher, 'tic-tac-toe', true); await isOn(teacher, 'yiddish', false);
  const settings = win;
  await settings.goto(`${SITE}/games-tools-settings.html?class=${CLASS}&workspace=b3-2026`, { waitUntil: 'domcontentloaded' });
  const move = (id: string, to: string) => settings.locator(`[data-item-row="${id}"] select[data-setting="group"]`).selectOption(to);
  await expect(settings.locator('[data-item-row="yiddish"]')).toBeVisible({ timeout: 60000 });
  await move('yiddish', 'recess'); await move('tic-tac-toe', 'learning');
  await isOn(teacher, 'yiddish', true); await isOn(teacher, 'tic-tac-toe', false);
  await expect(card('Tic Tac Toe')).toHaveCount(0, { timeout: 30000 }); await expect(card('Yiddish')).toBeVisible({ timeout: 30000 });
  await fits(teacher); await shot(teacher, 'window-two-timers-yiddish-moved-to-recess'); await shot(hub, 'boy-moved-games-follow');
  // One tap on a single game during the timer still works.
  await sw(teacher, 'tag').click(); await isOn(teacher, 'tag', false); await isOn(teacher, 'bingo', true);
});

test('4. locking the whole class beats an open section', async () => {
  const lock = (mode: string) => teacher.evaluate(async ([cls, m]) => {
    const w = window as any;
    if (!w.B3SiteSettings) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '../site-settings.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    await w.B3SiteSettings.manageClassAccessAction(cls, 'platform', { mode: m });
  }, [CLASS, mode]);
  await game.goto(`${SITE}/multiplayer/game.html?game=bingo&classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(covered()).toBeHidden({ timeout: 45000 });
  try {
    await lock('locked');
    await expect(covered()).toContainText(/locked/i, { timeout: 60000 }); await expect(timer(teacher, 'recess')).toBeVisible();
    await expect(teacher.locator('#allowStrip')).toContainText('Class is locked', { timeout: 45000 });
    await fits(teacher); await shot(teacher, 'window-class-locked-timer-still-shown'); await shot(game, 'boy-class-locked-beats-open-section');
  } finally { await lock('open'); }
  await expect(covered()).toBeHidden({ timeout: 60000 });
});

test('5. the owner has the same timed buttons, in the pop-up and the window', async ({ browser }) => {
  const owner = await newPage(await context(browser), 'owner');
  await signInAdult(owner, ownerAccount!, SITE);
  await owner.goto(url('&embed=boys-panel'), { waitUntil: 'domcontentloaded' });
  await expect(timer(owner, 'recess')).toContainText('Open until you close it', { timeout: 60000 });
  await owner.locator('[data-section-stop="recess"]').click(); await expect(timer(owner, 'recess')).toHaveCount(0, { timeout: 30000 });
  await start(owner, 'tool', 'Open', 'custom', '25');
  await expect(timer(owner, 'tool')).toContainText(/Open for 2[45]:\d\d more/); await expect(timer(teacher, 'tool')).toBeVisible();
  await fits(owner); await shot(owner, 'owner-popup-student-tools-open-25-min');
  await owner.goto(url('&view=panel'), { waitUntil: 'domcontentloaded' });
  await expect(timer(owner, 'tool')).toBeVisible({ timeout: 60000 }); await fits(owner); await shot(owner, 'owner-window');
});
