import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Student Screens in its own teacher tab comes back by itself (live bug 17 Dec 2026: tiles stuck on "Reconnecting… 4 min ago" until a refresh):
//  1. the Student Screens tab sleeps for over a minute (really frozen, through the browser's own debugging channel), then wakes;
//  2. the lesson tab is refreshed, so there is a new lesson.
// After each, every boy's tile must be live again and the Student Screens tab is never reloaded.
//   FTT_WAKE_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
//   FTT_STAGING_CREDENTIALS_FILE=<ignored staging/test-credentials.local.json>   (teacher account only)
const SITE = String(process.env.FTT_WAKE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_WAKE_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_WAKE_SHOTS || path.join('staging-results', 'wake-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
test.skip(!SITE || !teacher?.uid, 'Needs FTT_WAKE_PREVIEW and the staging credentials file.');
test.setTimeout(600000);
test.use({ actionTimeout: 60000 });

let CLASS = '';
let boys: { id: string; name: string; passcode: string }[] = [];
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
const node = (...args: string[]) => execFileSync('node', args, { encoding: 'utf8' }).trim();
test.beforeAll(() => {
  node('scripts/staging-test-boys.mjs', 'create', '2', '--prefix', 'wake');
  boys = JSON.parse(fs.readFileSync(path.join('staging-results', 'wake-boys.local.json'), 'utf8')).boys;
  CLASS = node('scripts/staging-test-class.mjs', 'create', '--name', 'wake-tiles', '--teacher', teacher.uid, ...boys.flatMap(b => ['--student', b.id])).split(/\s+/).pop()!;
});
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  if (CLASS) { try { node('scripts/staging-test-class.mjs', 'delete', CLASS); } catch { console.error('Could not delete the temporary class ' + CLASS); } }
  try { node('scripts/staging-test-boys.mjs', 'delete', '--prefix', 'wake'); } catch { console.error('Could not delete the temporary boys'); }
});

test('Student Screens tab wakes up, and follows a refreshed lesson tab, with no refresh', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Freezing a tab needs Chromium.');
  const mk = async (w: number, h: number) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); contexts.push(ctx); const p = await ctx.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const classroom = `${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`;

  // ---- Teacher tab A: runs the lesson ----
  const a = await mk(1366, 768);
  await a.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await a.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await a.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  await a.goto(classroom, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => a.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 60000 }).toBe(true);

  // ---- Two boys sign in ----
  const pages: Page[] = [];
  for (const boy of boys) {
    const s = await mk(1280, 720); pages.push(s);
    await s.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(s.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await s.locator('#studentNameInput').fill(boy.name);
    await s.locator('#classPinInput').fill(boy.passcode);
    await s.locator('#studentSignInBtn').click();
    const pick = s.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
    await pick.or(s.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 60000 });
    if (await pick.isVisible()) await pick.click();
    await expect(s.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  }
  const presenceOf = (p: Page) => p.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0);
  await expect.poll(() => presenceOf(a), { timeout: 180000 }).toBeGreaterThanOrEqual(2);
  await shot(a, 'tab-A-lesson-with-2-boys-connected');

  // ---- Teacher tab B: a second Class Pointer tab for the same class ----
  const b = await a.context().newPage();
  await b.goto(classroom, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => b.evaluate(() => (window as any).ClassPointerTeacherTabs?.isCompanion?.()), { timeout: 60000 }).toBe(true);
  await b.waitForTimeout(4000);
  // Tab A was NOT taken over and the boys are still connected to it.
  expect(await a.evaluate(() => (window as any).ClassPointerBridge?.started?.()), 'tab A still runs the lesson').toBe(true);
  expect(await presenceOf(a), 'boys still connected to tab A').toBeGreaterThanOrEqual(2);
  expect(await a.locator('.cp-taken, [class*="taken"]:visible').count(), 'no "taken over" notice in tab A').toBe(0);
  await shot(a, 'tab-A-still-teaching-after-tab-B-opened');
  await shot(b, 'tab-B-second-tab-companion');
  // Student Screens in tab B.
  await expect.poll(() => presenceOf(b), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  await b.getByRole('button', { name: /^Student Screens/ }).click();
  await expect.poll(() => b.locator('.board-tile').count(), { timeout: 60000 }).toBe(2);
  await expect.poll(() => b.evaluate(() => document.querySelectorAll('.board-tile .board-mirror .replayer-wrapper').length), { timeout: 120000 }).toBe(2);
  await b.waitForTimeout(3000);
  await shot(b, 'tab-B-student-screens-2-boys-live');


  // This tab must never be reloaded from here on.
  await b.evaluate(() => { const w = window as any; w.__same = true; w.__gap = 0; let last = Date.now(); setInterval(() => { w.__gap = Math.max(w.__gap, Date.now() - last); last = Date.now(); }, 500); });
  const tags = () => b.locator('.board-tile').evaluateAll(list => list.map(t => (t as HTMLElement).innerText.replace(/\s+/g, ' ')));
  const allLive = async (why: string) => {
    await expect.poll(() => presenceOf(b), { timeout: 60000, message: why + ': both boys are in the list' }).toBeGreaterThanOrEqual(2);
    await expect.poll(async () => { const t = await tags(); return t.length === 2 && !t.some(x => /Reconnecting|another tab or app|Old picture/.test(x)); }, { timeout: 60000, message: why + ': both tiles are live' }).toBe(true);
    await expect.poll(() => b.locator('.board-tile.held').count(), { timeout: 10000 }).toBe(0);
    expect(await b.evaluate(() => (window as any).__same), 'the tab was not reloaded').toBe(true);
  };
  await allLive('before');

  // ---- 1. The Student Screens tab sleeps 80 seconds ----
  const cdp = await b.context().newCDPSession(b);
  await a.bringToFront();
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await a.waitForTimeout(80000);
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await b.bringToFront();
  await b.waitForTimeout(7000);   // longer than the 5-second sweep that used to drop everybody
  const gap = await b.evaluate(() => (window as any).__gap);
  console.log('the tab slept for', gap, 'ms; tiles:', JSON.stringify(await tags()));
  expect(gap, 'the tab really slept for over a minute').toBeGreaterThan(60000);
  await shot(b, 'student-screens-7-seconds-after-waking');
  await allLive('after sleeping');
  // Still live: a boy's page change reaches the tile.
  await pages[0].goto(SITE + '/chazara/index.html', { waitUntil: 'domcontentloaded' });
  await b.waitForTimeout(8000);
  await allLive('after a page change');
  await shot(b, 'student-screens-live-after-a-boy-changed-page');

  // ---- 2. The lesson tab is refreshed ----
  await a.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => a.evaluate(() => (window as any).ClassPointerTeacherTabs?.state?.().owner), { timeout: 60000 }).toBe(true);
  await allLive('after the lesson tab was refreshed');
  await shot(b, 'student-screens-live-after-lesson-tab-was-refreshed');
});
