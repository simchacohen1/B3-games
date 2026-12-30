import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Owner, 22 Dec 2026: the one lock's check (oneLockStatus) was two thirds of all function calls. A page now shares one check, hears
// changes at once and otherwise asks every 5 minutes. In a real browser on staging, with this run's own fictional class:
//   1. A boy's Chazara page left alone for 2.5 minutes: at most 4 checks (it was about 10).
//   2. His teacher presses Close on "What's open, when": his open page is covered within 5 seconds. Opened again: within 5 seconds too.
//   3. The class times change: his page asks again within 5 seconds.
//   4. The owner's switch mark: his page asks again within 5 seconds. (The real switch is never touched.)
//   5. The browser may remember the permission for an hour.
// Never start two one-lock runs at the same time: they sign in the same fictional boys, so each run's class times and choices would
// change the other's answers (22 Dec 2026).
const SITE = String(process.env.FTT_ONELOCKCALLS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ONELOCKCALLS_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_ONELOCKCALLS_SHOTS || path.join('staging-results', 'one-lock-few-calls-shots');
const CLASS = String(process.env.FTT_ONELOCKCALLS_CLASS || '');
// A boy in two classes (like many real boys): his page must hear both, or it would fall back to asking every 30 seconds.
const CLASS2 = String(process.env.FTT_ONELOCKCALLS_CLASS2 || '');
const TOKEN = String(process.env.ACCESS_TOKEN || '');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const WS = 'b3-2026';
const SWITCH = `b3Games/workspaces/${WS}/oneLockSwitch/testClasses/${CLASS}`;
const REC = `b3Games/workspaces/${WS}/oneLock/${CLASS}`;
const SCHED = `multiplayerCenter/workspaces/${WS}/classes/${CLASS}/schedule`;
const MARK = 'b3Games/siteSettings/oneLockSwitchAt';
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS.startsWith('TEST-') || !CLASS2.startsWith('TEST-') || !TOKEN || !teacher, 'NOT VERIFIED: run on GitHub (Staging browser tests).');
test.setTimeout(10 * 60 * 1000);

const rest = (p: string, init?: RequestInit) => fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(TOKEN)}`, init);
const put = async (p: string, v: unknown) => expect((await rest(p, { method: 'PUT', body: JSON.stringify(v) })).ok).toBe(true);
const clear = async () => { if (TOKEN && CLASS.startsWith('TEST-')) for (const p of [SWITCH, REC, SCHED]) await rest(p, { method: 'DELETE' }); };
test.beforeAll(clear);
test.afterAll(clear);
const ny = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { day: String(p.weekday).toLowerCase().slice(0, 3), minute: Number(p.hour) * 60 + Number(p.minute) };
};
const hhmm = (m: number) => { m = Math.max(0, Math.min(1439, m)); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const times = (end: number) => { const t = ny(); return { days: { [t.day]: { a: { start: hhmm(t.minute - 10), end: hhmm(t.minute + end) } } } }; };
const closed = (page: Page) => page.getByText(/closed right now|Locked by your teacher/).first();

test('an open page asks the server rarely, and still follows the teacher at once', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const checks: { at: number; url: string }[] = [];
  page.on('request', r => { if (r.method() === 'POST' && /oneLockStatus/i.test(r.url())) checks.push({ at: Date.now(), url: r.url() }); });
  await put(SCHED, times(60));
  await put(REC, { class: { [ny().day]: { p1: { items: { chazara: { on: true, at: Date.now(), by: 'Rabbi Test' } } } } }, changed: { at: Date.now(), by: 'Rabbi Test' } });
  await put(SWITCH, true);

  const members = await (await rest(`b3Games/workspaces/${WS}/classes/${CLASS2}/members`)).json() as any;
  const names = Object.values(members || {}).map((m: any) => String(m && m.name || ''));
  const boy = credentials!.studentAccounts.find(s => names.includes(s.name));
  expect(boy, 'the boy in both classes has fictional staging credentials').toBeTruthy();
  const className = String(await (await rest(`b3Games/workspaces/${WS}/classes/${CLASS}/name`)).json() || '');
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(boy!.name);
  await page.locator('#classPinInput').fill(boy!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: className, exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });

  await test.step('1. Left alone for 2.5 minutes: at most 4 checks', async () => {
    checks.length = 0;
    await page.goto(SITE + '/chazara/index.html', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => checks.length, { timeout: 60000 }).toBeGreaterThan(0);
    await page.waitForTimeout(150000);
    console.log(`checks in 2.5 minutes: ${checks.length}, at seconds ${checks.map(c => Math.round((c.at - checks[0].at) / 1000)).join(', ')}`);
    const mine = await page.evaluate(() => JSON.parse(sessionStorage.getItem('b3OneLockState:me') || '{}').state?.classIds || []);
    console.log(`his classes: ${mine.length}, both of this run: ${mine.includes(CLASS) && mine.includes(CLASS2)}`);
    expect(mine).toEqual(expect.arrayContaining([CLASS, CLASS2]));
    expect(checks.length).toBeLessThanOrEqual(4);
    await expect(closed(page)).toHaveCount(0);
    await page.screenshot({ path: path.join(SHOTS, '01-chazara-open-after-waiting.png') });
  });

  // A change must cause a new check at once; the 5-minute check is far away, so a quick one can only come from the signal.
  const asksWithin5s = async (what: string, change: () => Promise<void>) => {
    await page.waitForTimeout(3000);
    const n = checks.length, t = Date.now();
    await change();
    await expect.poll(() => checks.length, { timeout: 5000, intervals: [100] }).toBeGreaterThan(n);
    console.log(`${what}: asked again after ${checks[n].at - t} ms`);
  };

  await test.step('2. His teacher closes and opens it: his page follows within 5 seconds', async () => {
    const t = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await signInAdult(t, teacher!, SITE);
    await t.goto(`${SITE}/one-lock.html?class=${encodeURIComponent(CLASS)}`, { waitUntil: 'domcontentloaded' });
    await expect(t.locator('#bannerTitle')).toHaveText('The site is OPEN for your boys right now', { timeout: 60000 });
    // The same save the page's buttons use, so the time runs from the teacher's save to the boy's screen.
    const save = (on: boolean) => t.evaluate(async ({ on, classId, url }) => {
      const token = await (window as any).firebase.auth().currentUser.getIdToken();
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'openNow', who: 'class', classId, items: ['chazara'], on }) });
      return { status: r.status, text: (await r.text()).slice(0, 200) };
    }, { on, classId: CLASS, url: checks[0].url.replace(/oneLockStatus/i, m => m === 'oneLockStatus' ? 'oneLockSave' : 'onelocksave') });
    const off = await save(false); expect(off.status, off.text).toBe(200);
    let at = Date.now();
    await expect(closed(page)).toBeVisible({ timeout: 5000 });
    console.log(`teacher closes: covered ${Date.now() - at} ms after the save`);
    await page.screenshot({ path: path.join(SHOTS, '02-teacher-closed-it-page-covered.png') });
    const on = await save(true); expect(on.status, on.text).toBe(200);
    at = Date.now();
    await expect(closed(page)).toBeHidden({ timeout: 5000 });
    console.log(`teacher opens: open ${Date.now() - at} ms after the save`);
    await page.screenshot({ path: path.join(SHOTS, '03-teacher-opened-it-page-open.png') });
  });

  await test.step('3. The class times change: his page asks again at once', () => asksWithin5s('class times', () => put(SCHED, times(50))));
  await test.step('4. The owner\'s switch mark: his page asks again at once', () => asksWithin5s('switch mark', () => put(MARK, Date.now())));

  await test.step('5. The browser may remember the permission for an hour', async () => {
    const r = await fetch(checks[0].url, { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(r.headers.get('access-control-max-age')).toBe('3600');
  });
});
