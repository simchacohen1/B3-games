import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// One timetable and one choice per class (class-day.js). A fictional teacher picks Keep to schedule / Locked / Open on Teacher Home and a
// fictional boy in this spec's OWN temporary class sees the result; at the start of a class time everything goes back by itself.
const SITE = String(process.env.FTT_CHOICE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CHOICE_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_CHOICE_SHOTS || path.join('staging-results', 'choice-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
// On GitHub (students=5) the run has its own fresh boy: the shared one is led and signed in by every session's runs at the same time.
const freshBoy = process.env.FTT_CHOICE_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_CHOICE_BOYS!, 'utf8')).boys[2] as { id: string; name: string; passcode: string } : null;
const boyAccount = freshBoy || credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
const boyId = freshBoy ? freshBoy.id : 'test_student_alef';
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner') as any;
let CLASS = '', ownerToken = '';
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8', env: { ...process.env, FTT_STAGING_ID_TOKEN: ownerToken } }).trim().split(/\s+/).pop()!;
const DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ny = (ms: number) => {
  const p: Record<string, string> = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).forEach(x => { p[x.type] = x.value; });
  return { day: p.weekday.toLowerCase(), time: p.hour + ':' + p.minute };
};
const today = () => ny(Date.now()).day, tomorrow = () => DAY[(DAY.indexOf(today()) + 1) % 7];
const IN_CLASS = () => ({ enabled: false, days: { [today()]: { a: { start: '00:00', end: '23:59' } } } });
const BREAK = () => ({ enabled: false, days: { [tomorrow()]: { a: { start: '09:00', end: '12:00' } } } });

test.describe.configure({ mode: 'serial' });
test.setTimeout(6 * 60 * 1000);
test.use({ actionTimeout: 30000 });
test.skip(!SITE || !boyAccount || !teacherAccount || !ownerAccount, 'NOT VERIFIED: set FTT_CHOICE_PREVIEW and the fictional staging credentials to run this');

const contexts: BrowserContext[] = [], watches: PageWatch[] = [];
let boy: Page, teacher: Page, home: Page, panel: Page, n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const setTimes = (value: unknown) => teacher.evaluate(async ({ cls, value }) => { await (window as any).firebase.database().ref('multiplayerCenter/workspaces/b3-2026/classes/' + cls + '/schedule').set(value); }, { cls: CLASS, value });
const access = () => teacher.evaluate(async cls => (await (window as any).firebase.database().ref('b3Games/workspaces/b3-2026/classes/' + cls + '/access').once('value')).val() || {}, CLASS);
const choice = (id: string) => home.locator(`#thClassChoice [data-choice="${id}"]`);
const choose = async (id: string) => { await choice(id).click(); await expect(choice(id)).toHaveAttribute('aria-checked', 'true'); await expect(home.locator('#classChoiceNow')).not.toHaveText(/Saving|Checking|did not save/, { timeout: 45000 }); await expect(choice(id)).toHaveAttribute('aria-checked', 'true'); };
const gateTitle = () => boy.locator('#b3-gate-overlay #b3GateTitle');
const openTool = () => boy.goto(`${SITE}/halacha/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
const inTool = async () => { await expect(boy.locator('#b3-gate-overlay')).toHaveCount(0, { timeout: 90000 }); await boy.waitForTimeout(3000); await expect(boy.locator('#b3-gate-overlay')).toHaveCount(0); };
const closedOut = (text: RegExp) => expect(gateTitle()).toHaveText(text, { timeout: 90000 });
async function pickTeacherClass(page: Page) {
  const go = page.getByRole('button', { name: 'Open this class' });
  await go.waitFor({ state: 'visible', timeout: 20000 }).catch(() => undefined);
  if (!await go.isVisible()) return;
  await page.locator('select:visible').filter({ hasText: 'Choose a class' }).first().selectOption(CLASS);
  await go.click(); await expect(go).toBeHidden({ timeout: 30000 });
}

test.beforeAll(async ({ browser }) => {
  const page = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId: 'America/New_York' }); contexts.push(ctx);
    const p = await ctx.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); watches.push(await watchPage(p)); return p;
  };
  const owner = await page(); await signInAdult(owner, ownerAccount, SITE);
  ownerToken = await owner.evaluate(() => (window as any).firebase.auth().currentUser.getIdToken());
  try { tempClass('delete', 'TEST-THREE-CHOICES'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'three-choices', '--student', boyId, '--teacher', teacherAccount.uid);
  teacher = await page(); await signInAdult(teacher, teacherAccount, SITE);
  await teacher.waitForFunction(() => !!(window as any).B3SiteSettings?.setClassChoice, null, { timeout: 60000 });
  await setTimes(BREAK());
  boy = await page();
  await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await boy.locator('#studentNameInput').fill(boyAccount!.name); await boy.locator('#classPinInput').fill(boyAccount!.passcode);
  await boy.locator('#studentSignInBtn').click();
  const pick = boy.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(boy.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(boy.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  home = await teacher.context().newPage(); watches.push(await watchPage(home));
  await home.goto(SITE + '/teacher-home.html?class=' + CLASS, { waitUntil: 'domcontentloaded' });
  await pickTeacherClass(home);
  await expect(home.locator('#thClassChoice')).toBeVisible({ timeout: 60000 });
  panel = await teacher.context().newPage(); watches.push(await watchPage(panel));
});
test.afterAll(async () => {
  if (CLASS) { try { tempClass('delete', CLASS); } catch (_) { console.error('Could not delete the temporary class ' + CLASS); } }
  for (const c of contexts) await c.close().catch(() => undefined);
  for (const w of watches) expect(w.productionRequests, 'requests to production').toEqual([]);
});

test('1. Teacher Home shows the three choices with a line under each, the current one marked; it fits and nothing overlaps', async () => {
  await expect(choice('auto')).toHaveAttribute('aria-checked', 'true', { timeout: 45000 });
  await expect(home.locator('#classChoiceNow')).toContainText('Open now until');
  for (const [w, h] of [[1366, 768], [1280, 720], [1024, 768]]) {
    await home.setViewportSize({ width: w, height: h }); await home.waitForTimeout(800);
    const bad = await home.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll('.cch-one, .cch-now, .th-waiting, .th-home, .th-top')).filter(e => (e as HTMLElement).offsetParent).map(e => ({ n: e.className, r: e.getBoundingClientRect(), o: (e as HTMLElement).scrollWidth - (e as HTMLElement).clientWidth }));
      const out: string[] = [];
      boxes.forEach((a, i) => { if (a.n.includes('cch-one') && a.o > 1) out.push('text cut: ' + a.n); boxes.slice(i + 1).forEach(b => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) out.push(a.n + ' / ' + b.n); }); });
      if (document.documentElement.scrollHeight > innerHeight) out.push('page scrolls');
      return out;
    });
    expect(bad, w + 'x' + h).toEqual([]);
    await shot(home, `teacher-home-keep-to-schedule-in-a-break-${w}`);
  }
  await home.setViewportSize({ width: 1366, height: 768 });
});
test('2. Keep to schedule in a break: the boy can use what the teacher has switched on', async () => { await openTool(); await inTool(); await shot(boy, 'boy-in-a-break-tool-open'); });
test('3. class time starts: the tool closes by itself and says when it opens again', async () => {
  await setTimes(IN_CLASS());
  await closedOut(/class time/); await shot(boy, 'boy-in-class-time-closed');
  await expect(home.locator('#classChoiceNow')).toContainText('Closed now: class time until', { timeout: 30000 });
  await expect(home.getByText('All closed', { exact: true }).first(), 'the count on the class bar').toBeVisible({ timeout: 30000 });
  await shot(home, 'teacher-home-keep-to-schedule-in-class');
  await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#lockedTitle')).toHaveText(/class time/, { timeout: 45000 }); await shot(boy, 'boy-home-in-class-time');
});
test('4. during class the teacher opens one tool in the panel: that one opens, the others stay closed', async () => {
  await panel.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}&view=panel`, { waitUntil: 'domcontentloaded' });
  await pickTeacherClass(panel);
  const sw = panel.locator('[data-switch="halacha"]');
  await expect(panel.locator('#allowStrip')).toContainText('Class time', { timeout: 60000 });
  await expect(sw).toHaveAttribute('aria-checked', 'false'); await shot(panel, 'panel-in-class-everything-closed');
  await sw.click(); await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 30000 });
  await expect(panel.locator('#allowStrip')).toContainText('Open during class: Halacha'); await expect(home.getByText('1 open', { exact: true }).first()).toBeVisible({ timeout: 30000 }); await shot(panel, 'panel-in-class-one-tool-opened');
  await openTool(); await inTool(); await shot(boy, 'boy-in-class-the-one-opened-tool');
  await boy.goto(`${SITE}/gematria/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' }); await closedOut(/class time|closed right now/i);
});
test('5. Open during class: the boy is in, whatever the schedule says', async () => {
  await choose('open'); await shot(home, 'teacher-home-open');
  expect((await access()).modeUntil, 'it has an end: the next class time').toBeGreaterThan(Date.now());
  await boy.goto(`${SITE}/gematria/index.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' }); await inTool(); await shot(boy, 'boy-class-set-to-open');
});
test('6. Locked in a break: the boy is out, whatever the schedule says', async () => {
  await setTimes(BREAK()); await choose('locked'); await shot(home, 'teacher-home-locked');
  await closedOut(/locked/i); await shot(boy, 'boy-class-set-to-locked');
  await choose('auto'); await inTool();
});
test('7. at the start of the next class time everything goes back by itself: Open ends and the tool left open closes', async () => {
  const start = Math.ceil(Date.now() / 60000) * 60000 + 2 * 60000;
  test.skip(ny(start).day !== today() || ny(start).time >= '23:50', 'NOT VERIFIED: too close to midnight');
  await setTimes({ enabled: false, days: { [today()]: { a: { start: ny(start).time, end: '23:59' } } } });
  await choose('open');
  expect((await access()).modeUntil).toBe(start);
  const sw = panel.locator('[data-switch="halacha"]');   // a tool another teacher left open
  if (await sw.getAttribute('aria-checked') === 'true') { await sw.click(); await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30000 }); }
  await sw.click(); await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 30000 });
  await openTool(); await inTool(); await shot(boy, 'boy-just-before-class-starts-open'); await shot(home, 'teacher-home-open-until-class-starts');
  await boy.waitForTimeout(Math.max(0, start - Date.now()));
  await closedOut(/class time|closed right now/i); await shot(boy, 'boy-class-started-closed-by-itself');
  await expect(choice('auto')).toHaveAttribute('aria-checked', 'true', { timeout: 30000 });
  await expect(home.locator('#classChoiceNow')).toContainText('Closed now: class time'); await shot(home, 'teacher-home-class-started-back-to-schedule');
  await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30000 });
});
test('8. Class times page: one clear explanation, no extra box, one screen', async () => {
  await panel.goto(`${SITE}/class-schedule.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' }); await pickTeacherClass(panel);
  await expect(panel.locator('#explain')).toContainText('closed during these times', { timeout: 60000 });
  await expect(panel.locator('input[type=checkbox]')).toHaveCount(0);
  expect(await panel.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await shot(panel, 'class-times-page');
});
test('9. Master Schedule: one tap fills in the times, nothing is saved before "Save times", then the class has them', async () => {
  const saved = () => teacher.evaluate(async cls => (await (window as any).firebase.database().ref('multiplayerCenter/workspaces/b3-2026/classes/' + cls + '/schedule/days').once('value')).val() || {}, CLASS);
  const before = JSON.stringify(await saved());
  await panel.locator('#masterClass').selectOption('b2-et'); await panel.locator('#masterPart').selectOption('first');
  await panel.locator('#masterFill').click();
  await expect(panel.locator('#status')).toContainText('Not saved yet'); await expect(panel.locator('#now')).toContainText('Mon 8:45 am – 10:15 am');
  expect(JSON.stringify(await saved())).toBe(before);
  expect(await panel.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  // Three times on every day is the fullest week a class can have: no row may push another out of the box.
  expect(await panel.evaluate(() => { const b = document.getElementById('box')!; return Math.max(b.scrollHeight - b.clientHeight, b.scrollWidth - b.clientWidth); })).toBeLessThanOrEqual(0);
  await shot(panel, 'master-schedule-filled-in-not-saved');
  await panel.locator('#save').click(); await expect(panel.locator('#status')).toHaveText('Saved.', { timeout: 30000 });
  expect((await saved() as any).mon).toEqual({ a: { start: '08:45', end: '10:15' }, b: { start: '10:25', end: '11:10' }, c: { start: '11:20', end: '12:00' } });
  await shot(panel, 'master-schedule-saved');
});
