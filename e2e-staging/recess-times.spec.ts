import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { freshBoys, signInFreshBoy, stagingDb, stagingSite, type Boy } from './fresh-boys';

// Run this file in its OWN workflow run: recess-tools.spec.ts writes the same class's recess, and two files in one run go at the same time.
// Recess: all games open by themselves at a recess time and in the breaks between class times, with nothing to set up, and close by
// themselves at the end. A teacher can keep single games closed and let tools open too (Class times page > Recess). Checked for two boys (one whose computer clock is 50 minutes wrong, in another time zone).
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
const RECESS = `b3Games/workspaces/b3-2026/classes/${CLASS}/locks/recess`, ACCESS = `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/itemAccess`, TIMES = `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/schedule`;
const TOOL = 'chayus-meter', GAME = 'connect-four';
const nyTime = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const nyDay = (ms = Date.now()) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(ms).toLowerCase();
// The owner's ON/OFF switch for My Island is one value for the whole staging site: changed only for a moment and always put back.
const SWITCH = 'b3Games/siteSettings/games/my-island';
let before: unknown, touched = false;
const setSwitch = async (on: boolean) => { if (!touched) { before = await stagingDb('GET', SWITCH); touched = true; } await stagingDb('PUT', SWITCH, on); };
const putBack = async () => { if (!touched) return; if (before === null || before === undefined) await stagingDb('DELETE', SWITCH); else await stagingDb('PUT', SWITCH, before); touched = false; };
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await putBack(); for (const c of contexts.splice(0)) await c.close().catch(() => undefined); await stagingDb('DELETE', RECESS).catch(() => undefined); await stagingDb('DELETE', TIMES).catch(() => undefined); });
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
// Really open: the page's own button is there under the closed screen too, so the closed screen has to be gone.
const expectToolOpen = async (page: Page, timeout = 45000) => { await expect(gate(page)).toBeHidden({ timeout }); await expect(page.getByRole('button', { name: /Turn on My Chayus Meter/ })).toBeVisible({ timeout }); };
const gate = (page: Page) => page.locator('#b3GateTitle');
const create = (page: Page, gameKey: string) => page.evaluate(async ({ gameKey, classId }) => {
  try { await (window as any).firebase.app().functions('us-central1').httpsCallable('multiplayerGameAction')({ action: 'create', gameKey, workspaceId: 'b3-2026', classId, computerOpponent: true }); return 'made'; }
  catch (e: any) { return String(e.message); }
}, { gameKey, classId: CLASS });
// The Report a bug button moves to a free spot by itself (within a moment) and never stays on the bar at the bottom.
const bugButtonClear = (page: Page, inside: string) => expect.poll(() => page.evaluate(sel => {
  const r = document.querySelector('#b3-report-bug-root') as HTMLElement | null, foot = document.querySelector(`${sel} [data-bug-avoid]`);
  if (!foot) return 'no bottom bar'; if (!r || getComputedStyle(r).display === 'none') return 'clear';
  const a = r.getBoundingClientRect(), b = foot.getBoundingClientRect();
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom ? 'on the bar' : 'clear';
}, inside), { timeout: 5000 }).toBe('clear');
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
    if (document.documentElement.scrollHeight > window.innerHeight + 1) { const low = Array.from(document.body.querySelectorAll('*')).map(e => [Math.round(e.getBoundingClientRect().bottom + scrollY), e.tagName + '#' + e.id + '.' + String((e as HTMLElement).className)] as [number, string]).sort((a, b) => b[0] - a[0]).slice(0, 3); out.push(`the page scrolls: ${document.documentElement.scrollHeight} > ${innerHeight}, lowest ${JSON.stringify(low)}`); }
    return out;
  }, inside);
  expect(bad).toEqual([]);
}

test('a teacher sets recess: it opens by itself, closes by itself, and he can stop it', async ({ browser }) => {
  await stagingDb('DELETE', RECESS);
  // Earlier today the teacher closed both for the day (what "Close all" writes), and nothing is open by default.
  for (const id of [TOOL, GAME, 'tic-tac-toe']) { await stagingDb('PUT', `${ACCESS}/closedUntil/${id}`, Date.now() + 3600000); await stagingDb('PUT', `${ACCESS}/openUntil/${id}`, null); await stagingDb('PUT', `${ACCESS}/defaultOn/${id}`, null); }
  const teacher = await teacherPage(browser, mine!);
  const [wrongClock, gamer] = [await boyPage(browser, FRESH!.boys[0], 50 * 60000, 'Asia/Tokyo'), await boyPage(browser, FRESH!.boys[1])];
  await wrongClock.goto(`${SITE}/chayus-meter/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 45000 });
  await gamer.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(gamer)).toHaveText(/Games are closed/, { timeout: 45000 });
  expect(await create(gamer, GAME)).not.toBe('made');

  // The teacher adds it on the screen.
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}&view=panel`, { waitUntil: 'domcontentloaded' });
  const panelUrl = teacher.url();
  await teacher.locator('#recessTimesBtn').click({ timeout: 60000 });
  await expect(teacher.locator('#recessAdd')).toBeVisible({ timeout: 60000 });
  await shot(teacher, 'recess-screen-empty');
  await teacher.locator('#recessAdd').click();
  for (const d of DAYS) { const b = teacher.locator(`.rc-day[data-day="${d}"]`); if ((await b.getAttribute('aria-pressed') === 'true') !== (d === nyDay())) await b.click(); }
  const start = Math.ceil((Date.now() + 75000) / 60000) * 60000, end = start + 30 * 60000;
  expect(nyDay(end), 'run this test at least 35 minutes before midnight').toBe(nyDay());
  await teacher.locator('#recessStart').fill(nyTime(start)); await teacher.locator('#recessEnd').fill(nyTime(end));
  await teacher.locator('#recessSave').click();
  // (That press saved it. What he changes while it is still saving is not lost: Save stays on.)
  // Every game is open without ticking anything. He keeps one closed, and lets one tool open too.
  await expect(teacher.getByRole('checkbox', { name: 'Connect 4' })).toBeChecked(); await expect(teacher.getByRole('checkbox', { name: 'Chayus Meter' })).not.toBeChecked();
  await expect(teacher.locator('[data-recess="b1"]')).toContainText('All games open');
  await teacher.getByRole('checkbox', { name: 'Tic Tac Toe' }).uncheck(); await teacher.getByRole('checkbox', { name: 'Chayus Meter' }).check();
  await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  // Full page: the list of games uses the room there is.
  expect((await teacher.locator('.rc-items').boundingBox())!.height, 'the list fills the page').toBeGreaterThan(250);
  await tidy(teacher, '#box'); await bugButtonClear(teacher, '#recessBox'); await shot(teacher, 'recess-screen-saved');
  expect(Object.keys((await stagingDb('GET', RECESS)).breaks)).toHaveLength(1);
  // Not yet: it waits for its time, also for the boy whose clock is 50 minutes ahead.
  if (Date.now() < start - 5000) await expect(gate(wrongClock)).toHaveText(/Closed right now/);
  await shot(wrongClock, 'boy-before-recess-closed');

  // It opens by itself while the boys are looking at the closed page.
  await wrongClock.waitForTimeout(Math.max(0, start - Date.now()));
  await expectToolOpen(wrongClock); await expect(gate(wrongClock)).toBeHidden();
  expect(Date.now()).toBeGreaterThanOrEqual(start);
  await shot(wrongClock, 'boy-with-wrong-clock-recess-opened-by-itself');
  const card = (name: string) => gamer.getByRole('button', { name: 'Start Game: ' + name });
  await gamer.reload({ waitUntil: 'domcontentloaded' });
  const groups = gamer.locator('#gameCategories button').first();
  await expect(groups).toBeVisible({ timeout: 45000 });
  expect(await create(gamer, GAME)).toBe('made');
  await expect(gamer.locator('#onlineGame option')).toContainText(['Connect 4']);   // the list to invite a friend follows recess too
  expect(await create(gamer, 'tic-tac-toe'), 'the game he keeps closed').not.toBe('made');
  await expect(card('Tic Tac Toe')).toHaveCount(0);
  await shot(gamer, 'boy-games-during-recess');

  // The panel shows it; closing one thing by hand holds until recess ends.
  await teacher.goto(panelUrl, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#recessStrip')).toContainText('Lunch is on until', { timeout: 60000 });
  await expect(teacher.locator('#recessTimesBtn')).toHaveText('🕒 Recess times');
  await expect(teacher.locator(`[data-switch="${TOOL}"]`)).toHaveText('Open');
  await expect(teacher.locator('[data-open]').filter({ visible: true }).first(), 'the badge at the top counts recess too').toHaveText(/^[2-9]\d open$/, { timeout: 8000 });   // all games but one, and the two tools
  await tidy(teacher, '#panelPage'); await bugButtonClear(teacher, '#panelPage'); await shot(teacher, 'panel-recess-is-on');
  await teacher.locator(`[data-switch="${TOOL}"]`).click();
  await expect(teacher.locator(`[data-switch="${TOOL}"]`)).toHaveText('Closed', { timeout: 20000 });
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 30000 });
  expect(await create(gamer, GAME)).toBe('made');
  await teacher.locator('#recessStopNow').click();
  await expect(teacher.locator('#recessResume')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 30000 }).not.toBe('made');
  await expect(teacher.locator('[data-open]').filter({ visible: true }).first()).toHaveText('1 open', { timeout: 8000 });
  await shot(teacher, 'panel-recess-stopped');
  await teacher.locator('#recessResume').click();
  await expectToolOpen(wrongClock);

  // A class time starts: the class is closed, recess too. The class is over: recess is on again.
  await stagingDb('PUT', TIMES, { enabled: true, days: { [nyDay()]: { a: { start: nyTime(Date.now() - 120000), end: nyTime(Date.now() + 20 * 60000) } } } });
  await expect(gate(wrongClock)).toHaveText(/Closed right now|class time/, { timeout: 45000 });   // a tool that is not switched on simply says closed
  await expect(teacher.getByText(/Class time: games are closed/)).toBeVisible({ timeout: 30000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 30000 }).not.toBe('made');
  await expect(teacher.locator('#recessStrip')).toHaveCount(0, { timeout: 30000 });
  await shot(wrongClock, 'boy-class-time-closes-recess');
  // The class does not keep to its schedule: the same saved class time does nothing, so recess is on again while it runs.
  await stagingDb('PUT', `${TIMES}/enabled`, false);
  await expectToolOpen(wrongClock);
  await expect.poll(() => create(gamer, GAME), { timeout: 30000 }).toBe('made');
  await stagingDb('DELETE', TIMES);
  await expectToolOpen(wrongClock);

  // It closes by itself at the end.
  await teacher.locator('#recessTimesBtn').click();
  await expect(teacher.locator('#recessEnd')).toBeVisible({ timeout: 60000 });
  const soon = Math.ceil((Date.now() + 45000) / 60000) * 60000;
  await teacher.locator('#recessEnd').fill(nyTime(soon)); await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  if (Date.now() < soon - 8000) await expectToolOpen(wrongClock, 5000);
  await wrongClock.waitForTimeout(Math.max(0, soon - Date.now()));
  await expect(gate(wrongClock)).toHaveText(/Closed right now/, { timeout: 20000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 20000 }).not.toBe('made');
  await shot(wrongClock, 'boy-recess-closed-by-itself');
});

test('a teacher of another class can not change it, and a boy can not either', async ({ browser }) => {
  const save = (page: Page) => page.evaluate(async classId => {
    const token = await (window as any).firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/studentLocks', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'saveRecess', classId, breaks: [{ label: 'X', days: ['mon'], start: '12:00', end: '12:30', closed: ['bingo'] }] }) });
    return r.status;
  }, CLASS);
  expect(await save(await teacherPage(browser, other!))).toBe(403);
  expect(await save(await boyPage(browser, FRESH!.boys[2]))).toBe(403);
  expect(await stagingDb('GET', RECESS)).toBeNull();
  expect(await save(await teacherPage(browser, mine!))).toBe(200);
});

// The way there for a teacher, one picture per click, with a red ring on what to press. These pictures go to the owner.
test('step by step from Teacher Home: where a teacher sets recess for his class', async ({ browser }) => {
  await stagingDb('DELETE', RECESS);
  // His class times: Monday-Thursday 9:00-12:00 and 12:45-2:30, Friday 9:00-10:30 and 11:00-12:00.
  const week = { a: { start: '09:00', end: '12:00' }, b: { start: '12:45', end: '14:30' } };
  await stagingDb('PUT', TIMES, { enabled: true, days: { mon: week, tue: week, wed: week, thu: week, fri: { a: { start: '09:00', end: '10:30' }, b: { start: '11:00', end: '12:00' } } } });
  const page = await teacherPage(browser, mine!);
  let step = 0;
  const ring = async (target: ReturnType<Page['locator']>, name: string) => {
    await expect(target).toBeVisible({ timeout: 60000 });
    await target.scrollIntoViewIfNeeded();
    await target.evaluate(e => { (e as HTMLElement).style.outline = '5px solid #e11d48'; (e as HTMLElement).style.outlineOffset = '3px'; });
    await page.screenshot({ path: path.join(SHOTS, `step-${++step}-${name}.png`) });
    await target.evaluate(e => { (e as HTMLElement).style.outline = ''; (e as HTMLElement).style.outlineOffset = ''; });
  };
  await page.goto(`${SITE}/teacher-home.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  const lock = page.locator('#fttHomeBoysBtn:visible, #fttTeacherQuickLock:visible').first(), choose = page.getByLabel('Choose a class');
  await choose.or(lock).first().waitFor({ timeout: 60000 });
  // "Which class?" can come up a moment after the bar does.
  for (let i = 0; i < 20; i++) {
    if (await choose.isVisible().catch(() => false)) { await choose.selectOption(CLASS); await page.getByRole('button', { name: 'Open this class' }).click(); break; }
    await page.waitForTimeout(250);
  }
  await ring(lock, 'teacher-home-press-the-lock');
  await lock.click();
  const panel = page.frameLocator('iframe[title="What can the boys use?"]');
  await ring(panel.locator('#recessTimesBtn'), 'press-recess-times');
  await panel.locator('#recessTimesBtn').click();
  // Nothing to do: all games are ticked for every break between his class times.
  await expect(page.locator('[data-recess="between"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 60000 });
  await expect(page.locator('[data-recess="between"]')).toContainText('All games open'); await expect(page.locator('#recessBetween')).toContainText('12:00 pm – 12:45 pm');
  for (const name of ['Connect 4', 'Bingo', 'Shorashim', 'Tic Tac Toe']) await expect(page.getByRole('checkbox', { name })).toBeChecked();
  await tidy(page, '#box'); await ring(page.locator('.rc-form'), 'all-games-open-in-every-break-nothing-to-set');
  // Only if he wants: one game stays closed.
  await page.getByRole('checkbox', { name: 'Bingo' }).uncheck();
  await ring(page.locator('.rc-grid label').filter({ hasText: 'Bingo' }), 'untick-a-game-to-keep-it-closed');
  // Only if he wants: a recess time of his own.
  await page.locator('#recessAdd').click();
  await expect(page.getByRole('checkbox', { name: 'Bingo' }), 'starts with the same choices').not.toBeChecked();
  await page.locator('[data-gap="12:00-12:45"]').click();   // the break between his two classes, one tap
  await expect(page.locator('#recessStart')).toHaveValue('12:00'); await expect(page.locator('#recessEnd')).toHaveValue('12:45');
  await page.getByRole('checkbox', { name: 'Chayus Meter' }).check();
  await page.locator('.rc-items').evaluate(e => { e.scrollTop = 0; });
  await ring(page.locator('.rc-form'), 'or-add-a-recess-time-of-your-own');
  // Friday is different: a second recess starts with the same choices.
  await page.locator('#recessAdd').click();
  await page.locator('#recessName').fill('Friday recess');
  for (const d of DAYS) { const b = page.locator(`.rc-day[data-day="${d}"]`); if ((await b.getAttribute('aria-pressed') === 'true') !== (d === 'fri')) await b.click(); }
  await page.locator('[data-gap="10:30-11:00"]').click();
  await tidy(page, '#box');
  await ring(page.locator('#recessSave'), 'friday-different-press-save');
  await page.locator('#recessSave').click();
  await expect(page.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  await ring(page.locator('#partTimes'), 'saved-class-times-are-on-the-same-page');
  await page.locator('#partTimes').click();
  await expect(page.locator('#grid')).toBeVisible(); await tidy(page, '#box');
  await ring(page.locator('#back'), 'the-class-times-of-the-same-schedule');
  await page.locator('#back').click();
  await lock.click({ timeout: 60000 });
  await expect(panel.locator('#recessTimesBtn')).toHaveText(/· (today|tomorrow|[A-Z][a-z]{2}) \d+:\d\d [ap]m/, { timeout: 60000 });
  // The footer stays on one line.
  expect(Math.abs((await panel.locator('#recessTimesBtn').boundingBox())!.y - (await panel.getByText('Games & tools settings').last().boundingBox())!.y)).toBeLessThan(20);
  await ring(panel.locator('#recessTimesBtn'), 'done-the-button-shows-the-next-recess');
  const saved = (await stagingDb('GET', RECESS)).breaks;
  expect([saved.b1.days, saved.b1.start, saved.b1.end]).toEqual([['mon', 'tue', 'wed', 'thu'], '12:00', '12:45']);
  expect([saved.b2.days, saved.b2.start, saved.b2.end]).toEqual([['fri'], '10:30', '11:00']);
  expect([saved.b2.items, saved.b2.closed]).toEqual([[TOOL], ['bingo']]);
  expect((await stagingDb('GET', RECESS)).between).toEqual({ closed: ['bingo'] });
});

test('the Recess list follows the owner\'s My Island ON/OFF switch', async ({ browser }) => {
  await stagingDb('DELETE', RECESS);
  const page = await teacherPage(browser, mine!), island = page.getByRole('checkbox', { name: 'My Island' });
  for (const on of [true, false]) {
    await setSwitch(on);
    await page.goto(`${SITE}/class-schedule.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await page.locator('#partRecess').click({ timeout: 60000 });
    await page.locator('#recessAdd').click({ timeout: 60000 });
    await expect(page.getByRole('checkbox', { name: 'Connect 4' })).toBeVisible({ timeout: 30000 });
    await expect(island).toHaveCount(on ? 1 : 0);
    if (on) await island.scrollIntoViewIfNeeded();
    await shot(page, on ? 'switch-on-my-island-is-in-the-recess-list' : 'switch-off-my-island-is-not-in-the-recess-list');
  }
});

test('no setup: in the break between two class times all games open by themselves, and close when class starts', async ({ browser }) => {
  test.setTimeout(18 * 60 * 1000);
  await stagingDb('DELETE', RECESS);
  for (const leaf of ['closedUntil', 'openUntil', 'defaultOn']) for (const id of [TOOL, GAME, 'tic-tac-toe', 'shorashim']) await stagingDb('PUT', `${ACCESS}/${leaf}/${id}`, null);
  const start = Math.ceil((Date.now() + 60000) / 60000) * 60000, end = start + 10 * 60000;   // a shorter break is no recess
  expect(nyDay(end + 40 * 60000), 'run this test at least an hour before midnight').toBe(nyDay());
  expect(nyDay(start - 40 * 60000), 'and an hour after it').toBe(nyDay());
  await stagingDb('PUT', TIMES, { enabled: true, days: { [nyDay()]: { a: { start: nyTime(start - 30 * 60000), end: nyTime(start) }, b: { start: nyTime(end), end: nyTime(end + 30 * 60000) } } } });
  const gamer = await boyPage(browser, FRESH!.boys[1]), teacher = await teacherPage(browser, mine!);
  await gamer.goto(`${SITE}/multiplayer/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(gamer)).toHaveText(/class time|closed/i, { timeout: 45000 });
  expect(await create(gamer, GAME)).not.toBe('made');
  await shot(gamer, 'no-setup-boy-in-class-games-closed');
  await gamer.waitForTimeout(Math.max(0, start - Date.now()));
  await expect(gate(gamer)).toBeHidden({ timeout: 45000 });
  await expect.poll(() => create(gamer, GAME), { timeout: 20000 }).toBe('made'); await expect.poll(() => create(gamer, 'tic-tac-toe'), { timeout: 20000 }).toBe('made');
  expect(await stagingDb('GET', RECESS), 'nothing was set').toBeNull();
  await gamer.reload({ waitUntil: 'domcontentloaded' }); await expect(gamer.locator('#gameCategories button').first()).toBeVisible({ timeout: 45000 });
  await shot(gamer, 'no-setup-boy-in-the-break-games-open');
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}&view=panel`, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#recessStrip')).toContainText('Break is on until', { timeout: 60000 });
  await expect(teacher.locator(`[data-switch="${GAME}"]`)).toHaveText('Open'); await expect(teacher.locator(`[data-switch="${TOOL}"]`), 'a tool stays as it was').toHaveText('Closed');
  await tidy(teacher, '#panelPage'); await shot(teacher, 'no-setup-teacher-panel-break-is-on');
  // He keeps one game closed for recess.
  await teacher.locator('#recessTimesBtn').click();
  await teacher.locator('[data-recess="between"]').click({ timeout: 60000 });
  await teacher.getByRole('checkbox', { name: 'Tic Tac Toe' }).uncheck(); await teacher.locator('#recessSave').click();
  await expect(teacher.locator('.rc-status')).toHaveText('Saved.', { timeout: 30000 });
  if (Date.now() < end - 15000) { expect(await create(gamer, 'tic-tac-toe')).not.toBe('made'); expect(await create(gamer, GAME)).toBe('made'); }
  await gamer.waitForTimeout(Math.max(0, end - Date.now()));
  await expect(gate(gamer)).toHaveText(/class time|closed/i, { timeout: 45000 });   // "Games are closed right now" when no game is switched on
  await expect.poll(() => create(gamer, GAME), { timeout: 20000 }).not.toBe('made');
  await shot(gamer, 'no-setup-boy-class-started-games-closed');
});

test('B3 ET and B3 WT keep their own settings: no recess to set, and nothing about recess in their panel', async ({ browser }) => {
  const owner = adults.find(a => a.role === 'owner');
  test.skip(!owner, 'NOT VERIFIED: no staging owner account');
  const page = await teacherPage(browser, owner!);   // only looks, changes nothing in these shared classes
  for (const id of ['et', 'wt']) {
    await page.goto(`${SITE}/class-schedule.html?class=${id}&tab=recess`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#recessBox')).toContainText('keep their own settings for when games open', { timeout: 60000 });
    await expect(page.locator('#recessAdd')).toHaveCount(0);
    await shot(page, `b3-${id}-keeps-its-own-settings`);
    await page.goto(`${SITE}/multiplayer/index.html?classId=${id}&class=${id}&view=panel`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#panelPage [data-switch]').first()).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#recessTimesBtn')).toHaveCount(0); await expect(page.locator('#recessStrip')).toHaveCount(0);
  }
});
