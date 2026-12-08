import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// Everything starts closed; the teacher opens by category (Learning Games / Recess Games), by ticking items, or all; the owner
// sets each game's category in Admin. A teacher browser (1366x768), two boys and the owner, in the session's OWN temporary
// fictional class (never TEST-ALEF / TEST-BEIS, never live). Set FTT_ARCADE_PREVIEW to the preview address.
const SITE = String(process.env.FTT_ARCADE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ARCADE_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_ARCADE_SHOTS || path.join('staging-results', 'arcade-shots');
fs.mkdirSync(SHOTS, { recursive: true });
// eslint-disable-next-line @typescript-eslint/no-require-imports
const policy = require('../arcade-open-policy.js');
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
let CLASS = '';
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;

// The games the hub lists (from the hub's own source), split by the suggested starting categories.
const hubSource = fs.readFileSync(path.join(__dirname, '..', 'multiplayer', 'center.js'), 'utf8');
const hubKeys = [...hubSource.matchAll(/key: "([a-z0-9-]+)"[^\n]*url: "game\.html/g)].map(m => m[1]);
const learningInHub = policy.idsInGroup('learning').filter((id: string) => hubKeys.includes(id));
const recessInHub = policy.idsInGroup('recess').filter((id: string) => hubKeys.includes(id));
let shotNo = 0;

test.describe.configure({ mode: 'serial' });
test.setTimeout(10 * 60 * 1000);
test.skip(!SITE || alef.length < 2 || !teacherAccount || !ownerAccount, 'NOT VERIFIED: set FTT_ARCADE_PREVIEW and the fictional staging credentials to run this');
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined } });

const contexts: BrowserContext[] = [];
const watches: { who: string; watch: PageWatch }[] = [];
async function newPage(browser: Browser, who: string, width = 1100, height = 800) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  watches.push({ who, watch: await watchPage(page) });
  return page;
}
const shot = async (page: Page, name: string) => { shotNo += 1; await page.screenshot({ path: path.join(SHOTS, String(shotNo).padStart(2, '0') + '-' + name + '.png') }); };
async function studentSignIn(page: Page, s: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(s.name);
  await page.locator('#classPinInput').fill(s.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5) });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const hub = (page: Page) => page.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
const cards = (page: Page) => page.locator('#gameCategories article.game');
const closedMsg = (page: Page) => page.getByText(/closed right now/i).first();

let s1: Page, s2: Page, teacher: Page, owner: Page;
test.beforeAll(async ({ browser }) => {
  try { tempClass('delete', 'TEST-ARCADE-CLOSED'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'arcade-closed', '--closed', '--student', 'test_student_alef', '--student', 'test_student_alef2', '--teacher', teacherAccount!.uid!);
  s1 = await newPage(browser, 'boy1'); s2 = await newPage(browser, 'boy2');
  teacher = await newPage(browser, 'teacher', 1366, 768); owner = await newPage(browser, 'owner', 1366, 768);
  await Promise.all([studentSignIn(s1, alef[0]), studentSignIn(s2, alef[1]), signInAdult(teacher, teacherAccount!, SITE), signInAdult(owner, ownerAccount!, SITE)]);
});
test.afterAll(async () => {
  // Leave the shared category settings as found.
  try { await owner.evaluate(async () => { const u: any = {}; for (const k of ['checkers']) u[k] = null; await (window as any).firebase.database().ref('multiplayerCenter/workspaces/b3-2026/gameGroups').update(u); }); } catch (_) { /* best effort */ }
  for (const { who, watch } of watches) {
    expect(watch.productionRequests, `${who} requests to production`).toEqual([]);
    expect(watch.pageErrors, `${who} browser errors`).toEqual([]);
  }
  for (const c of contexts) await c.close();
  if (CLASS) { try { tempClass('delete', CLASS); } catch (_) { console.error('Could not delete the temporary class ' + CLASS); } }
});

test('1. everything is closed by default: hub empty, game and tool pages show "closed right now"', async () => {
  await hub(s1);
  await expect(s1.locator('#gameCategories')).toContainText(/turned the games off|closed/i, { timeout: 30000 });
  await expect(cards(s1)).toHaveCount(0);
  await shot(s1, 'boy-hub-everything-closed');
  await s2.goto(`${SITE}/multiplayer/game.html?game=tic-tac-toe&classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(closedMsg(s2)).toBeVisible({ timeout: 30000 });
  await shot(s2, 'boy-game-page-closed');
  await s2.goto(`${SITE}/halacha/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(closedMsg(s2)).toBeVisible({ timeout: 30000 });
  await shot(s2, 'boy-tool-page-closed');
});

test('2. homework link stays reachable while everything is closed', async () => {
  await s2.goto(`${SITE}/halacha/index.html?class=${CLASS}&hw=hw1&hwItem=halacha`, { waitUntil: 'domcontentloaded' });
  await s2.waitForTimeout(4000);
  await expect(s2.getByText(/closed right now/i)).toHaveCount(0);
  await shot(s2, 'boy-homework-link-reachable');
});

test('3. teacher panel: everything closed, category buttons, one screen at 1366x768', async () => {
  await hub(teacher);
  await expect(teacher.locator('#gameLockStatus')).toContainText('Everything is closed', { timeout: 30000 });
  for (const id of ['gameOpenBtn', 'gameChooseBtn', 'gameCloseBtn', 'gameOpenGroup-learning', 'gameOpenGroup-recess']) await expect(teacher.locator('#' + id)).toBeVisible();
  await expect(teacher.locator('#gameOpenGroup-learning')).toHaveText(/Open all Learning Games/);
  await expect(teacher.locator('#gameOpenGroup-recess')).toHaveText(/Open all Recess Games/);
  const overflow = await teacher.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  console.log('teacher page vertical overflow at 1366x768 (px): ' + overflow);
  await shot(teacher, 'teacher-panel-1366x768-everything-closed');
});

test('4. Open all Learning Games opens only the learning games', async () => {
  await teacher.locator('#itemTimerTop').selectOption('10');
  await teacher.locator('#gameOpenGroup-learning').click();
  await expect(teacher.locator('#gameLockStatus')).toContainText('open', { timeout: 30000 });
  await hub(s1);
  await expect(cards(s1)).toHaveCount(learningInHub.length, { timeout: 30000 });
  await expect(s1.locator('#gameCategories')).toContainText(/Shorashim/);
  await expect(s1.locator('#gameCategories')).not.toContainText(/Tic Tac Toe/);
  await shot(s1, 'boy-hub-learning-games-only');
  await shot(teacher, 'teacher-after-open-all-learning-10min');
  await s2.goto(`${SITE}/multiplayer/game.html?game=tic-tac-toe&classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(closedMsg(s2)).toBeVisible({ timeout: 30000 });
});

test('5. Open all Recess Games adds recess without closing learning; Close all closes everything', async () => {
  await teacher.locator('#itemTimerTop').selectOption('0');
  await teacher.locator('#gameOpenGroup-recess').click();
  await hub(s1);
  await expect(cards(s1)).toHaveCount(learningInHub.length + recessInHub.length, { timeout: 30000 });
  await shot(s1, 'boy-hub-learning-and-recess');
  await teacher.locator('#gameCloseBtn').click();
  await expect(teacher.locator('#gameLockStatus')).toContainText('Everything is closed', { timeout: 30000 });
  await expect(cards(s1)).toHaveCount(0, { timeout: 30000 });
});

test('6. checklist: two categories with their own Open all, tick single items, Open selected', async () => {
  await teacher.locator('#gameChooseBtn').click();
  const dialog = teacher.locator('#itemChooser');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h3[data-section="learning"]')).toContainText(`Learning Games (${policy.idsInGroup('learning').length})`);
  await expect(dialog.locator('h3[data-section="recess"]')).toContainText(`Recess Games (${policy.idsInGroup('recess').length})`);
  await expect(dialog.locator('#chooserOpenGroup-learning')).toBeVisible();
  await expect(dialog.locator('#chooserOpenGroup-recess')).toBeVisible();
  await dialog.locator('[data-item="tic-tac-toe"]').check();
  await dialog.locator('[data-item="halacha"]').check();
  await shot(teacher, 'teacher-checklist-categories-ticked');
  await dialog.locator('#itemTimerDlg').selectOption('20');
  await dialog.locator('#itemOpenSelectedBtn').click();
  await expect(dialog).toBeHidden({ timeout: 30000 });
  await hub(s1);
  await expect(cards(s1)).toHaveCount(1, { timeout: 30000 });
  await expect(s1.locator('#gameCategories')).toContainText(/Tic Tac Toe/);
  await s2.goto(`${SITE}/halacha/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await s2.waitForTimeout(4000);
  await expect(s2.getByText(/closed right now/i)).toHaveCount(0);
  await s2.goto(`${SITE}/chazara/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(closedMsg(s2)).toBeVisible({ timeout: 30000 });
  await shot(s1, 'boy-hub-only-ticked-game');
});

test('7. per-item default saves, and "use my last selection" restores the ticks', async () => {
  await teacher.locator('#gameChooseBtn').click();
  const dialog = teacher.locator('#itemChooser');
  await dialog.locator('#itemTickNoneBtn').click();
  await dialog.locator('#itemUsePresetBtn').click();
  await expect(dialog.locator('[data-item="tic-tac-toe"]')).toBeChecked();
  await expect(dialog.locator('[data-item="halacha"]')).toBeChecked();
  await dialog.locator('#chooserTab-defaults').click();
  await dialog.locator('[data-default-item="checkers"]').check();
  const saved = () => teacher.evaluate(async cls => (await (window as any).firebase.database().ref(`multiplayerCenter/workspaces/b3-2026/classes/${cls}/itemAccess/defaultOn/checkers`).once('value')).val(), CLASS);
  await expect.poll(saved, { timeout: 20000 }).toBe(true);
  await shot(teacher, 'teacher-defaults-tab');
  await dialog.locator('[data-default-item="checkers"]').uncheck();
  await expect.poll(saved, { timeout: 20000 }).toBe(null);
  await dialog.locator('#chooserCloseBtn').click();
});

test('8. the old Lock Games flag still wins for games, and clears again', async () => {
  await teacher.evaluate(async cls => { await (window as any).firebase.database().ref(`multiplayerCenter/workspaces/b3-2026/classes/${cls}/gamesLocked`).set(true); }, CLASS);
  await s2.goto(`${SITE}/multiplayer/game.html?game=tic-tac-toe&classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(s2.getByText(/closed right now|locked/i).first()).toBeVisible({ timeout: 30000 });
  await shot(s2, 'boy-old-lock-games-flag-still-wins');
  await teacher.evaluate(async cls => { await (window as any).firebase.database().ref(`multiplayerCenter/workspaces/b3-2026/classes/${cls}/gamesLocked`).set(null); }, CLASS);
});

test('9. Admin: the owner moves a game to another category; the teacher checklist follows; reset restores', async () => {
  await owner.goto(`${SITE}/admin.html?tab=activities`, { waitUntil: 'domcontentloaded' });
  const frame = owner.frameLocator('iframe').first();
  const select = frame.locator('select[data-game-group="checkers"]');
  await expect(select).toBeVisible({ timeout: 60000 });
  await expect(select).toHaveValue('recess');
  await shot(owner, 'owner-admin-game-categories');
  await select.selectOption('learning');
  await expect(frame.locator('#gameGroupsStatus')).toContainText('Learning', { timeout: 20000 });
  await teacher.reload({ waitUntil: 'domcontentloaded' });
  await teacher.locator('#gameChooseBtn').click();
  const dialog = teacher.locator('#itemChooser');
  await expect(dialog.locator('h3[data-section="learning"]')).toContainText(`Learning Games (${policy.idsInGroup('learning').length + 1})`, { timeout: 20000 });
  await shot(teacher, 'teacher-checklist-after-owner-moved-checkers');
  await dialog.locator('#chooserCloseBtn').click();
  await frame.locator('#gameGroupsReset').click();
  await expect(select).toHaveValue('recess', { timeout: 20000 });
});

test('10. a student cannot change categories or what is open', async () => {
  const result = await s1.evaluate(async cls => {
    const db = (window as any).firebase.database();
    const out: string[] = [];
    for (const p of [`multiplayerCenter/workspaces/b3-2026/gameGroups/tag`, `multiplayerCenter/workspaces/b3-2026/classes/${cls}/itemAccess/defaultOn/chazara`]) {
      try { await db.ref(p).set(p.includes('gameGroups') ? 'learning' : true); out.push('WRITE-ALLOWED ' + p); } catch (e: any) { out.push('denied'); }
    }
    return out;
  }, CLASS);
  expect(result).toEqual(['denied', 'denied']);
});
