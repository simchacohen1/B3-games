import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Live, 30 Dec 2026 (issue 1678): Student Screens showed 0 of 12 until the teacher went to another open Class Pointer tab.
// Here the tab that runs the lesson is frozen by the browser itself (Page.setWebLifecycleState) before any boy is there. Two boys sign in.
//  1. The Student Screens tab must show both boys by itself, with no click and no refresh, and there is one lesson only.
//  2. The frozen tab wakes: it hands over, watches the same two boys, and no boy is dropped.
//  3. A lesson tab that only froze for a minute keeps its lesson.
// The run on main's code is the baseline: there step 1 fails.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="student-screens-sleeping-lesson-tab.spec.ts" -f students=2
const SITE = String(process.env.FTT_ASLEEP_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ASLEEP_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_ASLEEP_SHOTS || path.join('staging-results', 'asleep-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
// (The run on GitHub hands over its staging token only to a spec that names process.env.ACCESS_TOKEN; here it is for the two test-data helpers.)
test.skip(!SITE || !teacher?.uid || (!!process.env.CI && !process.env.ACCESS_TOKEN), 'NOT VERIFIED: needs FTT_ASLEEP_PREVIEW and the staging credentials.');
test.setTimeout(900000);
test.use({ actionTimeout: 60000 });

let CLASS = '';
let boys: { id: string; name: string; passcode: string }[] = [];
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
const node = (...args: string[]) => execFileSync('node', args, { encoding: 'utf8' }).trim();
test.beforeAll(() => {
  node('scripts/staging-test-boys.mjs', 'create', '2', '--prefix', 'asleep');
  boys = JSON.parse(fs.readFileSync(path.join('staging-results', 'asleep-boys.local.json'), 'utf8')).boys;
  CLASS = node('scripts/staging-test-class.mjs', 'create', '--name', 'asleep-tab', '--teacher', teacher.uid, ...boys.flatMap(b => ['--student', b.id])).split(/\s+/).pop()!;
});
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  if (CLASS) { try { node('scripts/staging-test-class.mjs', 'delete', CLASS); } catch { console.error('Could not delete the temporary class ' + CLASS); } }
  try { node('scripts/staging-test-boys.mjs', 'delete', '--prefix', 'asleep'); } catch { console.error('Could not delete the temporary boys'); }
});

test('Student Screens goes on by itself when the lesson tab is asleep', async ({ browser }) => {
  const mk = async (w: number, h: number) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); contexts.push(ctx); const p = await ctx.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const classroom = `${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`;
  const a = await mk(1366, 768);
  await a.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await a.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await a.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  const teach = async (p: Page) => {
    await p.goto(classroom, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => p.evaluate(() => (window as any).ClassPointerTeacherTabs?.state?.().owner).catch(() => false), { timeout: 60000, message: 'this tab runs the lesson' }).toBe(true);
  };
  await teach(a);
  const state = (p: Page) => p.evaluate(() => (window as any).ClassPointerTeacherTabs.state());
  // Asleep = its scripts stand still, like a background tab that Chrome put to sleep. (Page.setWebLifecycleState did nothing in the test browser,
  // 30 Dec 2026: the lesson tab went on teaching and the test failed for the wrong reason. So being asleep is checked, not assumed.)
  const cdp = await a.context().newCDPSession(a);
  const life = async (value: 'frozen' | 'active') => { if (value === 'frozen') { await cdp.send('Debugger.enable'); await cdp.send('Debugger.pause'); } else { await cdp.send('Debugger.resume'); await cdp.send('Debugger.disable'); } };
  const answers = (p: Page) => p.evaluate(() => (window as any).ClassPointerTeacherTabs.probe());

  // The Student Screens tab. It is never reloaded from here on.
  const b = await a.context().newPage();
  await b.goto(classroom + '&view=screens', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => b.evaluate(() => (window as any).ClassPointerTeacherTabs?.isCompanion?.()), { timeout: 60000 }).toBe(true);
  await b.evaluate(() => { (window as any).__same = true; });

  // ---- 3 first (it is the short one): asleep for a minute, then awake ----
  expect(await answers(b), 'the lesson tab is awake').toBe(true);
  await life('frozen');
  expect(await answers(b), 'the lesson tab is really asleep').toBe(false);
  await b.waitForTimeout(60000);
  expect((await state(b)).companion, 'nothing is taken from a lesson that still counts').toBe(true);
  await life('active');
  await b.waitForTimeout(8000);
  expect((await state(a)).owner).toBe(true);
  expect((await state(b)).companion).toBe(true);

  // ---- 1. Asleep for good, and the boys arrive ----
  await life('frozen');
  const from = Date.now();
  expect(await answers(b), 'the lesson tab is really asleep').toBe(false);
  for (const boy of boys) {
    const s = await mk(1280, 720);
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

  await b.waitForTimeout(25000);
  await shot(b, 'the-lesson-tab-is-asleep');
  expect(await b.evaluate(() => (window as any).ClassPointerBridge.presence().size), 'no boy is on show while the lesson tab is asleep').toBe(0);
  await expect.poll(async () => (await state(b)).owner, { timeout: 330000, intervals: [2000], message: 'the Student Screens tab goes on with the lesson by itself' }).toBe(true);
  console.log('ASLEEP this tab went on after seconds:', Math.round((Date.now() - from) / 1000));
  const people = (p: Page) => p.evaluate(() => (window as any).ClassPointerBridge.presence().size);
  await expect.poll(() => people(b), { timeout: 90000, message: 'both boys are here' }).toBe(2);
  console.log('ASLEEP both boys are here after seconds:', Math.round((Date.now() - from) / 1000));
  await expect.poll(() => b.locator('.board-tile .board-mirror .replayer-wrapper').count(), { timeout: 60000, message: 'both screens are on show, with no click' }).toBe(2);
  // A picture frame alone proves nothing: each boy's own page, with his name on it, must be drawn in it, and no tile may still be connecting.
  await expect.poll(() => b.evaluate(names => { const pages = Array.from(document.querySelectorAll('.board-tile .board-mirror .replayer-wrapper iframe')).map(f => (f as HTMLIFrameElement).contentDocument?.body?.innerText || ''); return names.filter(n => pages.some(p => p.includes(n))).length; }, boys.map(x => x.name)), { timeout: 60000, message: 'both boys\' own pages are drawn' }).toBe(2);
  await expect(b.getByText('Connecting to their page').filter({ visible: true })).toHaveCount(0, { timeout: 15000 });
  console.log('ASLEEP both pages are drawn after seconds:', Math.round((Date.now() - from) / 1000));
  await shot(b, 'both-boys-by-themselves');

  // ---- 2. The old lesson tab wakes ----
  let least = 2;
  const watch = setInterval(() => { void people(b).then(x => { least = Math.min(least, x); }).catch(() => undefined); }, 500);
  await life('active');
  await expect.poll(async () => (await state(a)).owner, { timeout: 60000, message: 'the old tab gives the lesson up' }).toBe(false);
  await b.waitForTimeout(20000);
  clearInterval(watch);
  console.log('ASLEEP after waking:', JSON.stringify({ old: await state(a), front: await state(b), least }));
  await shot(a, 'the-old-tab-after-it-woke');
  expect((await state(b)).owner, 'one lesson, in the tab in front').toBe(true);
  expect(least, 'no boy was dropped').toBe(2);
  expect(await b.evaluate(() => (window as any).__same), 'the tab was not reloaded').toBe(true);
});
