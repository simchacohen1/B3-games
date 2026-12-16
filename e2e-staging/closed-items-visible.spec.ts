import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';
import { findOverlaps } from '../e2e/helpers/overlap-detector';

// Every closed item says "🔒 Closed" right away, without a tap (owner, 15 Dec 2026). A teacher closes everything, opens one tool,
// closes it again, opens one game; the boy's home page, the Arcade, Labs, Class Activities and the teacher's own pages follow live, with no reload, at
// 1366x768 without scrolling. Fictional staging accounts and this run's OWN temporary class only.
// Run it with students=5 (fresh boys who are only in this class, so no other session's lesson can move them).
const SITE = String(process.env.FTT_CLOSED_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CLOSED_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_CLOSED_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_CLOSED_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_CLOSED_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class, never a shared one.');
const SHOTS = process.env.FTT_CLOSED_SHOTS || path.join('staging-results', 'closed-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
const FN = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/teacherLabs';

test.describe.configure({ mode: 'serial' });
test.setTimeout(6 * 60 * 1000);
test.skip(!SITE || !FRESH || !teacherAccount || !ownerAccount, 'NOT VERIFIED: run it on GitHub with students=5');

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await noStrip(page); await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [], watches: PageWatch[] = [];
async function newPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  watches.push(await watchPage(page));
  return page;
}
const call = (page: Page, body: Record<string, unknown>) => page.evaluate(async ([url, b]) => {
  const token = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch(url as string, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}, [FN, body] as const);

let boy: Page, boyArcade: Page, panel: Page, teacherHome: Page, owner: Page;
let teacherUid = '', labId = '';
const tile = (page: Page, key: string) => page.locator(`#gamesArea .game-card[data-tile-key="${key}"], #gamesArea .game-card[data-game-id="${key}"]:not([data-tile-key])`).first();
const thTile = (key: string) => teacherHome.locator(`#thHome a.th-tile[data-tool="${key}"], a.th-tile[data-tool="${key}"]`).first();
// The "Staging test site" strip is not on the live site: it is taken off before measuring and before the pictures.
const noStrip = (page: Page) => page.evaluate(() => { document.querySelectorAll('body > *').forEach(e => { if (/^Staging test site/.test((e.textContent || '').trim()) && e.children.length === 0) e.remove(); }); });
const noScroll = async (page: Page, what: string) => {
  await noStrip(page);
  const r = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, h: innerHeight, sw: document.documentElement.scrollWidth, w: innerWidth }));
  expect(r.sh, what + ' does not scroll down at 1366x768').toBeLessThanOrEqual(r.h + 1);
  expect(r.sw, what + ' does not scroll sideways').toBeLessThanOrEqual(r.w + 1);
};
// Every mark on the screen can be read whole: no corner of it is cut off or covered.
const cutMarks = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.b3-closed-badge')].filter(b => {
  const r = b.getBoundingClientRect();
  if (!r.width || r.bottom > innerHeight || r.top < 0) return false;
  return [[r.left + 8, r.top + 2], [r.right - 8, r.top + 2], [r.left + 8, r.bottom - 2], [r.right - 8, r.bottom - 2]].some(([x, y]) => { const e = document.elementFromPoint(x, y); return !e || !(b === e || b.contains(e)); });
}).map(b => (b.parentElement?.textContent || '').trim()));
const noOverlap = async (page: Page, what: string) => {
  expect(await findOverlaps(page), what + ': nothing overlaps').toEqual([]);
  expect(await cutMarks(page), what + ': no mark is cut off').toEqual([]);
};
// Every visible tile: its name and whether it carries the mark.
const homeMarks = () => boy.locator('#gamesArea .game-card:visible').evaluateAll(els => els.map(e => ({ name: (e.querySelector('.card-title')?.textContent || '').trim(), closed: e.classList.contains('b3-closed'), word: (e.querySelector('.b3-closed-badge')?.textContent || '').trim() })));
async function toggle(id: string, on: boolean) {
  const sw = panel.locator(`#itemChooser [data-switch="${id}"]`);
  await expect(sw).toBeVisible({ timeout: 45000 });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on), { timeout: 30000 });
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(6 * 60 * 1000);
  boy = await newPage(browser); panel = await newPage(browser); teacherHome = await newPage(browser); owner = await newPage(browser);
  await signInAdult(panel, teacherAccount!, SITE); await signInAdult(teacherHome, teacherAccount!, SITE); await signInAdult(owner, ownerAccount!, SITE);
  teacherUid = await panel.evaluate(() => (window as any).firebase.auth().currentUser.uid);
  // One lab tool in this class, so the Labs row and page are checked too.
  expect((await call(owner, { action: 'setBuilder', uid: teacherUid, on: true, lab: 'ci-alef' })).status).toBe(200);
  const up = await call(panel, { action: 'upload', name: 'Counting practice', icon: '🔢', classIds: [CLASS], html: '<!DOCTYPE html><title>x</title><p>Counting</p>' });
  expect(up.status, JSON.stringify(up.data)).toBe(200);
  labId = up.data.id;
  await panel.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await panel.locator('#whatBoysBtn').click({ timeout: 60000 });
  for (const sid of ['tool', 'learning', 'recess']) await panel.locator('#chooserCloseGroup-' + sid).click({ timeout: 45000 });
  await expect(panel.locator('#gameLockStatus')).toContainText('Everything is closed', { timeout: 30000 });
  await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await boy.locator('#studentNameInput').fill(FRESH!.boys[0].name);
  await boy.locator('#classPinInput').fill(FRESH!.boys[0].passcode);
  await boy.locator('#studentSignInBtn').click();
  await expect(boy.locator('#gamesArea')).toBeVisible({ timeout: 60000 });
});
test.afterAll(async () => {
  try {
    if (labId) await call(panel, { action: 'delete', id: labId });
    if (teacherUid) await call(owner, { action: 'setBuilder', uid: teacherUid, on: false });
  } finally { for (const c of contexts) await c.close(); }
  for (const w of watches) expect(w.productionRequests, 'no request to the live site').toEqual([]);
});

test('1. All closed: every tile on the boy\'s home page says "🔒 Closed" before he taps anything', async () => {
  await expect(boy.locator(`#labToolsGroup [data-lab-tool="${labId}"]`)).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await homeMarks()).filter(t => !t.closed).map(t => t.name), { timeout: 45000 }).toEqual([]);
  const all = await homeMarks();
  expect(all.length).toBeGreaterThan(10);
  for (const t of all) expect(t.word, t.name).toBe('🔒 Closed');
  // Tools this class does not have stay off the page: the compact layout must never bring a hidden tile back.
  expect(await boy.locator('#gamesArea .game-card:is(.hidden,.tile-locked-out):visible').count()).toBe(0);
  await shot(boy, 'boy-home-all-closed');
  await noScroll(boy, 'Home'); await noOverlap(boy, 'Home');
  // Tapping a closed tile stays on the page.
  await tile(boy, 'halacha').click();
  await boy.waitForTimeout(1500);
  expect(new URL(boy.url()).pathname).toMatch(/^\/(index\.html)?$/);
});

test('2. Teacher Home shows the same marks, and the tools still open for the teacher', async () => {
  await teacherHome.evaluate(([uid, c]) => { for (const k of ['b3TeacherClass:' + uid, 'b3TeacherClass:*']) localStorage.setItem(k, c); }, [teacherUid, CLASS]);
  await teacherHome.goto(`${SITE}/teacher-home.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(teacherHome.locator('#homeClassPick')).toBeVisible({ timeout: 60000 });
  if ((await teacherHome.locator('#homeClassPick').inputValue()) !== CLASS) await teacherHome.locator('#homeClassPick').selectOption(CLASS);
  await expect(thTile('chazara').locator('.b3-closed-badge')).toHaveText('🔒 Closed', { timeout: 45000 });
  await teacherHome.waitForTimeout(2000);
  await shot(teacherHome, 'teacher-home-all-closed');
  await noScroll(teacherHome, 'Teacher Home'); await noOverlap(teacherHome, 'Teacher Home');
});

test('3. the teacher opens ONE tool: it turns open by itself on both pages, the others stay marked', async () => {
  await boy.evaluate(() => { (window as any).__sameLoad = true; });
  await teacherHome.evaluate(() => { (window as any).__sameLoad = true; });
  await toggle('chazara', true);
  await shot(panel, 'teacher-panel-one-tool-opened');
  await expect(tile(boy, 'chazara')).not.toHaveClass(/b3-closed/, { timeout: 10000 });
  await expect(thTile('chazara').locator('.b3-closed-badge')).toHaveCount(0, { timeout: 10000 });
  const open = (await homeMarks()).filter(t => !t.closed).map(t => t.name);
  expect(open).toEqual(['Chazara Chart']);
  await shot(boy, 'boy-home-one-tool-open'); await shot(teacherHome, 'teacher-home-one-tool-open');
  await noScroll(boy, 'Home'); await noOverlap(boy, 'Home with one tool open');
});

test('4. the teacher closes it again: marked again by itself, no reload', async () => {
  await toggle('chazara', false);
  await expect(tile(boy, 'chazara').locator('.b3-closed-badge')).toHaveText('🔒 Closed', { timeout: 10000 });
  await expect(thTile('chazara').locator('.b3-closed-badge')).toHaveText('🔒 Closed', { timeout: 10000 });
  await shot(boy, 'boy-home-closed-again');
  expect(await boy.evaluate(() => (window as any).__sameLoad), 'the boy\'s page was never reloaded').toBe(true);
  expect(await teacherHome.evaluate(() => (window as any).__sameLoad), 'Teacher Home was never reloaded').toBe(true);
});

test('5. Arcade: one open game, all the others on the page with "🔒 Closed"; live; the teacher sees the same', async () => {
  await toggle('checkers', true);
  await expect(tile(boy, 'multiplayer-center')).not.toHaveClass(/b3-closed/, { timeout: 10000 });
  boyArcade = await boy.context().newPage();
  watches.push(await watchPage(boyArcade));
  await boy.evaluate(() => { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i)!; localStorage.setItem('__copy:' + k, sessionStorage.getItem(k)!); } });
  await boyArcade.goto(SITE + '/favicon.svg');
  await boyArcade.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('__copy:')) { sessionStorage.setItem(k.slice(7), localStorage.getItem(k)!); localStorage.removeItem(k); } });
  await boyArcade.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(boyArcade.locator('#gameCategories .game-launch')).toHaveCount(1, { timeout: 60000 });
  const total = await boyArcade.locator('#gameCategories article.game').count();
  expect(total).toBeGreaterThan(20);
  await expect(boyArcade.locator('#gameCategories .game-closed .b3-closed-badge')).toHaveCount(total - 1);
  await boyArcade.waitForTimeout(2500);
  await shot(boyArcade, 'boy-arcade-one-game-open');
  await noScroll(boyArcade, 'Arcade'); await noOverlap(boyArcade, 'Arcade');
  await toggle('set', true);
  await expect(boyArcade.locator('article.game-set .game-launch')).toHaveCount(1, { timeout: 10000 });
  await toggle('set', false);
  await expect(boyArcade.locator('article.game-set.game-closed')).toHaveCount(1, { timeout: 10000 });
  await panel.locator('#chooserCloseBtn').click();
  await expect(panel.locator('#gameCategories article.game-set .b3-closed-badge')).toHaveText('🔒 Closed');
  await expect(panel.locator('#gameCategories article.game-checkers .b3-closed-badge')).toHaveCount(0);
  await expect(panel.locator('#gameCategories .game-launch')).toHaveCount(total);
  await shot(panel, 'teacher-arcade-same-marks');
  await noScroll(panel, 'Teacher Arcade'); await noOverlap(panel, 'Teacher Arcade');
});

test('6. Labs: the card is marked for the boy and the teacher, and opens live', async () => {
  const labUrl = `${SITE}/labs/index.html?lab=ci-alef`;
  await boyArcade.goto(labUrl, { waitUntil: 'domcontentloaded' });
  await teacherHome.goto(labUrl, { waitUntil: 'domcontentloaded' });
  for (const p of [boyArcade, teacherHome]) await expect(p.locator(`[data-tool="${labId}"] .b3-closed-badge`)).toHaveText('🔒 Closed', { timeout: 60000 });
  await shot(boyArcade, 'boy-labs-closed'); await shot(teacherHome, 'teacher-labs-closed');
  await panel.locator('#whatBoysBtn').click();
  await toggle('lab-' + labId.slice(3), true);
  for (const p of [boyArcade, teacherHome]) await expect(p.locator(`[data-tool="${labId}"] .b3-closed-badge`)).toHaveCount(0, { timeout: 12000 });
  await expect(boy.locator(`#labToolsGroup [data-lab-tool="${labId}"]`)).not.toHaveClass(/b3-closed|activity-closed/, { timeout: 15000 });
  await shot(boyArcade, 'boy-labs-open'); await shot(boy, 'boy-home-lab-tool-open');
  await noScroll(boyArcade, 'Labs'); await noScroll(boy, 'Home with lab tools');
});

test('7. Class Activities: marked on the boy\'s home page and on the teacher\'s page, live', async () => {
  await teacherHome.goto(`${SITE}/class-activities/teacher.html`, { waitUntil: 'domcontentloaded' });
  await expect(teacherHome.locator(`#classPick option[value="${CLASS}"]`)).toHaveCount(1, { timeout: 60000 });
  await teacherHome.locator('#classPick').selectOption(CLASS);
  await expect(teacherHome.locator('#closedChip')).toHaveText('🔒 Closed for the boys', { timeout: 30000 });
  await shot(teacherHome, 'teacher-class-activities-closed');
  await noOverlap(teacherHome, 'Class Activities'); await noScroll(teacherHome, 'Class Activities');
  await toggle('class-activities', true);
  await expect(teacherHome.locator('#closedChip')).toBeHidden({ timeout: 10000 });
  await expect(tile(boy, 'class-activities')).not.toHaveClass(/b3-closed/, { timeout: 10000 });
  await toggle('class-activities', false);
  await expect(teacherHome.locator('#closedChip')).toBeVisible({ timeout: 10000 });
  await expect(tile(boy, 'class-activities')).toHaveClass(/b3-closed/, { timeout: 10000 });
});

// The open games really work from the new Arcade page: a boy starts one, a classmate sees the invitation, joins, and both play.
for (const game of [{ id: 'gematria', name: 'Gematria Race', box: '#raceBox' }, { id: 'yiddish', name: 'Yiddish Race', box: '#yiFriendsBox' }]) {
  test(`8. ${game.name}: opened by the teacher, started by one boy, joined and played by another`, async ({ browser }) => {
    await toggle(game.id, true);
    const friend = await newPage(browser);
    await friend.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await friend.locator('#studentNameInput').fill(FRESH!.boys[1].name);
    await friend.locator('#classPinInput').fill(FRESH!.boys[1].passcode);
    await friend.locator('#studentSignInBtn').click();
    await expect(friend.locator('#gamesArea')).toBeVisible({ timeout: 60000 });
    await boyArcade.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
    await boyArcade.getByRole('button', { name: `Start Game: ${game.name}`, exact: true }).click({ timeout: 60000 });
    await expect(boyArcade.locator(game.box)).toContainText('Waiting for friends to join', { timeout: 60000 });
    await friend.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
    const invite = friend.locator('.invite').filter({ hasText: FRESH!.boys[0].name }).filter({ hasText: game.name }).last();
    await expect(invite).toBeVisible({ timeout: 45000 });
    await shot(friend, `boy-arcade-invitation-${game.id}`);
    await noScroll(friend, 'Arcade with an invitation'); await noOverlap(friend, 'Arcade with an invitation');
    await invite.getByRole('button', { name: 'Join Game' }).click();
    await expect(friend.locator(game.box)).toContainText('Waiting for', { timeout: 45000 });
    await boyArcade.locator(game.box).getByRole('button', { name: /Start the race/ }).click({ timeout: 30000 });
    for (const p of [boyArcade, friend]) {
      await expect(p.locator(game.box)).toContainText('Question 1 of', { timeout: 45000 });
      await p.locator(game.box).locator('.b3r-choices button').first().click();
      await expect(p.locator(game.box)).toContainText('Question 2 of', { timeout: 20000 });
    }
    await shot(friend, `boys-playing-${game.id}`);
  });
}
