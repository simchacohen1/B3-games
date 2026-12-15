import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { freshBoys, signInFreshBoy, stagingDb, stagingSite, type Boy } from './fresh-boys';

// Scheduled recess. A teacher sets it in 🔒 What can the boys use? > Recess times; it opens the picked things by itself at the
// start and closes them by itself at the end, for two boys (one whose computer clock is 50 minutes wrong, in another time zone).
// He can stop it, it survives an earlier "closed for today", and a teacher of another class can not touch it.
// Run with the workflow input students=5 (fresh fictional boys in a temporary class of their own).
const SITE = stagingSite(process.env.FTT_RECESS_PREVIEW);
const FRESH = freshBoys(process.env.FTT_RECESS_BOYS);
const SHOTS = process.env.FTT_RECESS_SHOTS || path.join('staging-results', 'recess-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const adults = loadCredentials()?.adultAccounts || [];
const mine = adults.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF'), other = adults.find(a => a.role === 'teacher' && a.classId === 'TEST-BEIS');
test.skip(!SITE || !FRESH || !mine || !other || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: needs the workflow with students=5');
test.setTimeout(12 * 60 * 1000);

const CLASS = FRESH?.classId || '', DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const RECESS = `b3Games/workspaces/b3-2026/classes/${CLASS}/locks/recess`, ACCESS = `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/itemAccess`;
const TOOL = 'chayus-meter', GAME = 'connect-four';
const nyTime = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const nyDay = (ms = Date.now()) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(ms).toLowerCase();
const contexts: BrowserContext[] = [];
test.afterEach(async () => { for (const c of contexts.splice(0)) await c.close().catch(() => undefined); await stagingDb('DELETE', RECESS).catch(() => undefined); });
let n = 0;
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) });

async function newPage(browser: Browser, wrongBy = 0, timezoneId = 'America/New_York') {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId });
  contexts.push(ctx);
  if (wrongBy) await ctx.addInitScript(ms => {
    const Real = Date;
    class Wrong extends Real { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(Real.now() + ms); } static now() { return Real.now() + ms; } }
    (window as any).Date = Wrong;
  }, wrongBy);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  return page;
}
async function teacherPage(browser: Browser, who: { email: string; password: string }) {
  const page = await newPage(browser);
  await page.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).firebase?.auth && !!(window as any).B3SiteSettings, null, { timeout: 30000 });
  await page.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: who.email, password: who.password });
  return page;
}
async function boyPage(browser: Browser, boy: Boy, wrongBy = 0, zone?: string) {
  const page = await newPage(browser, wrongBy, zone);
  await signInFreshBoy(page, SITE, FRESH!, boy);
  return page;
}
const toolOpen = (page: Page) => page.getByRole('button', { name: /Turn on My Chayus Meter/ });
const gate = (page: Page) => page.locator('#b3GateTitle');
const create = (page: Page, gameKey: string) => page.evaluate(async ({ gameKey, classId }) => {
  try { await (window as any).firebase.app().functions('us-central1').httpsCallable('multiplayerGameAction')({ action: 'create', gameKey, workspaceId: 'b3-2026', classId, computerOpponent: true }); return 'made'; }
  catch (e: any) { return String(e.message); }
}, { gameKey, classId: CLASS });
// Nothing on this screen covers anything else, and the page itself does not scroll.
async function tidy(page: Page, inside: string) {
  const bad = await page.evaluate(sel => {
    const all = Array.from(document.querySelectorAll(`${sel} button, ${sel} input:not([type=checkbox]), ${sel} strong, ${sel} a`)).filter(e => (e as HTMLElement).offsetParent && !e.closest('.rc-items,.rc-list,.bp-cols')) as HTMLElement[];
    const out: string[] = [];
    all.forEach((a, i) => all.slice(i + 1).forEach(b => {
      if (a.contains(b) || b.contains(a)) return;
      const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
      if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.push(`${a.id || a.textContent} / ${b.id || b.textContent}`);
    }));
    if (document.documentElement.scrollHeight > window.innerHeight + 1) out.push('the page scrolls');
    return out;
  }, inside);
  expect(bad).toEqual([]);
}

test('a teacher sets recess: it opens by itself, closes by itself, and he can stop it', async ({ browser }) => {
  await stagingDb('DELETE', RECESS);
  // Earlier today the teacher closed both for the day (what "Close all" writes), and nothing is open by default.
  for (const id of [TOOL, GAME, 'bingo']) { await stagingDb('PUT', `${ACCESS}/closedUntil/${id}`, Date.now() + 3600000); await stagingDb('PUT', `${ACCESS}/openUntil/${id}`, null); await stagingDb('PUT', `${ACCESS}/defaultOn/${id}`, null); }
  const teacher = await teacherPage(browser, mine!);
  const [wrongClock, gamer] = [await boyPage(browser, FRESH!.boys[0], 50 * 60000, 'Asia/Tokyo'), await boyPage(browser, FRESH!.boys[1])];
  await wrongClock.goto(`${SITE}/chayus-meter/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 45000 });
  await gamer.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(gamer)).toHaveText(/Games are closed/, { timeout: 45000 });
  expect(await create(gamer, GAME)).not.toBe('made');

  // The teacher adds it on the screen.
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}&view=panel`, { waitUntil: 'domcontentloaded' });
  await teacher.locator('#recessTimesBtn').click({ timeout: 60000 });
  await shot(teacher, 'recess-screen-empty');
  await teacher.locator('#recessAdd').click();
  for (const d of DAYS) { const b = teacher.locator(`.rc-day[data-day="${d}"]`); if ((await b.getAttribute('aria-pressed') === 'true') !== (d === nyDay())) await b.click(); }
  const start = Math.ceil((Date.now() + 75000) / 60000) * 60000, end = start + 30 * 60000;
  expect(nyDay(end), 'run this test at least 35 minutes before midnight').toBe(nyDay());
  await teacher.locator('#recessStart').fill(nyTime(start)); await teacher.locator('#recessEnd').fill(nyTime(end));
  await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText(/pick at least one game or tool/);
  await teacher.getByRole('checkbox', { name: 'Connect 4' }).check(); await teacher.getByRole('checkbox', { name: 'Chayus Meter' }).check();
  await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  await tidy(teacher, '#recessEditor'); await shot(teacher, 'recess-screen-saved');
  expect(Object.keys((await stagingDb('GET', RECESS)).windows)).toHaveLength(1);
  // Not yet: it waits for its time, also for the boy whose clock is 50 minutes ahead.
  if (Date.now() < start - 5000) await expect(gate(wrongClock)).toHaveText(/Closed right now/);
  await shot(wrongClock, 'boy-before-recess-closed');

  // It opens by itself while the boys are looking at the closed page.
  await wrongClock.waitForTimeout(Math.max(0, start - Date.now()));
  await expect(toolOpen(wrongClock)).toBeVisible({ timeout: 45000 }); await expect(gate(wrongClock)).toBeHidden();
  expect(Date.now()).toBeGreaterThanOrEqual(start);
  await shot(wrongClock, 'boy-with-wrong-clock-recess-opened-by-itself');
  const card = (name: string) => gamer.getByRole('button', { name: 'Start Game: ' + name });
  await gamer.reload({ waitUntil: 'domcontentloaded' });
  const groups = gamer.locator('#gameCategories button').first();
  await expect(groups).toBeVisible({ timeout: 45000 });
  expect(await create(gamer, GAME)).toBe('made');
  expect(await create(gamer, 'bingo'), 'a game that was not picked').not.toBe('made');
  await expect(card('Bingo')).toHaveCount(0);
  await shot(gamer, 'boy-games-during-recess');

  // The panel shows it; closing one thing by hand holds until recess ends.
  await teacher.locator('#recessBack').click();
  await expect(teacher.locator('#recessStrip')).toContainText('Lunch is on until');
  await expect(teacher.locator(`[data-switch="${TOOL}"]`)).toHaveText('Open');
  await tidy(teacher, '#panelPage'); await shot(teacher, 'panel-recess-is-on');
  await teacher.locator(`[data-switch="${TOOL}"]`).click();
  await expect(teacher.locator(`[data-switch="${TOOL}"]`)).toHaveText('Closed', { timeout: 20000 });
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 30000 });
  expect(await create(gamer, GAME)).toBe('made');
  await teacher.locator('#recessStopNow').click();
  await expect(teacher.locator('#recessResume')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 30000 }).not.toBe('made');
  await shot(teacher, 'panel-recess-stopped');
  await teacher.locator('#recessResume').click();
  await expect(toolOpen(wrongClock)).toBeVisible({ timeout: 45000 });

  // It closes by itself at the end.
  await teacher.locator('#recessTimesBtn').click();
  const soon = Math.ceil((Date.now() + 45000) / 60000) * 60000;
  await teacher.locator('#recessEnd').fill(nyTime(soon)); await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  if (Date.now() < soon - 8000) await expect(toolOpen(wrongClock)).toBeVisible();
  await wrongClock.waitForTimeout(Math.max(0, soon - Date.now()));
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 20000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 20000 }).not.toBe('made');
  await shot(wrongClock, 'boy-recess-closed-by-itself');
});

test('a teacher of another class can not change it, and a boy can not either', async ({ browser }) => {
  const save = (page: Page) => page.evaluate(async classId => {
    const token = await (window as any).firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/studentLocks', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'saveRecess', classId, windows: [{ label: 'X', days: ['mon'], start: '12:00', end: '12:30', items: ['bingo'] }] }) });
    return r.status;
  }, CLASS);
  expect(await save(await teacherPage(browser, other!))).toBe(403);
  expect(await save(await boyPage(browser, FRESH!.boys[2]))).toBe(403);
  expect(await stagingDb('GET', RECESS)).toBeNull();
  expect(await save(await teacherPage(browser, mine!))).toBe(200);
});
