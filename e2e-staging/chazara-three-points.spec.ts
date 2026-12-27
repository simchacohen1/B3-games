import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// New Chazara points, 3 a minute (owner, 27 Dec 2026; it was 1): HIGH RISK (points), staging only, fictional boy.
// One boy (Test Student A2) reads aloud with a fake microphone:
//   1. a 1-minute session pays 3 points: one payment of 3 (request ..._M1), his balance goes up by exactly 3;
//   2. a 5-minute session pays 15 points: five payments of 3 (..._M1 to ..._M5), his balance goes up by exactly 15;
//   3. a silent minute where he only presses Next pays nothing;
//   4. the teacher report says 3 points a minute, up to 20 minutes (60 points) a day, and adds up his points.
// The points are paid by the staging studentRewardsAutoAward function, so it must be deployed from this branch first
// (backend/functions-staging); the run checks it says pointsPerMinute 3 and stops plainly if not.
// Run with the default students=2 (A1 is left for the owner's own tries).
//   FTT_CHAZARA_POINTS_PREVIEW = the preview address, FTT_CHAZARA_POINTS_CLASS = the temporary class (TEST-...).
// ci:reset-chazara-today=test_student_alef2  (the CI runner clears this boy's Chazara day counter, so the 20-minute day limit never gets in the way)
const SITE = String(process.env.FTT_CHAZARA_POINTS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CHAZARA_POINTS_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_CHAZARA_POINTS_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<BRANCH>), never a shared one.');
const CLASS_LABEL = 'Temp Test ' + CLASS.slice(5);
const SHOTS = process.env.FTT_CHAZARA_POINTS_SHOTS || path.join('staging-results', 'chazara-points-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boy = credentials?.studentAccounts.find(s => s.name === 'Test Student A2');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const PAGE = '/chazara-cycle/index.html';
const FUNCTION = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/studentRewardsAutoAward';
const CLASS_PATH = (c: string) => 'b3Games/workspaces/b3-2026/classes/' + c;
const nyDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
async function newPage(browser: Browser, mic = false) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: mic ? ['microphone'] : [] });
  contexts.push(ctx);
  const page = await ctx.newPage();
  if (mic) {
    // A fake microphone that "reads aloud" (a voice-like tone with a short gap every half second); __silentBoy = quiet.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext(); await ctx.resume();
        const osc = ctx.createOscillator(); const gain = ctx.createGain(); const dest = ctx.createMediaStreamDestination();
        osc.type = 'sawtooth'; osc.frequency.value = 180; gain.gain.value = 0; osc.connect(gain); gain.connect(dest); osc.start();
        let tick = 0; setInterval(() => { gain.gain.value = (window as any).__silentBoy || (tick++ % 5 === 4) ? 0 : 0.25; osc.frequency.value = 150 + (tick % 7) * 12; }, 100);
        return dest.stream;
      };
    });
  }
  return page;
}
async function signInStudent(page: Page, student: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(student.name);
  await page.locator('#classPinInput').fill(student.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: CLASS_LABEL });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const studentId = (page: Page) => page.evaluate(async () => (await (window as any).firebase.auth().currentUser.getIdTokenResult()).claims.b3StudentId as string);
const callServer = (page: Page, body: Record<string, unknown>) => page.evaluate(async ({ url, b }) => {
  const token = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) as any };
}, { url: FUNCTION, b: body });
const ownerRead = (p: string) => owner.evaluate(path => (window as any).firebase.database().ref(path).once('value').then((s: any) => s.val()), p);
// His cycle: five pesukim of בראשית א׳, written with his own sign-in (the only way the rules allow).
const seedCycle = (page: Page) => page.evaluate(async () => {
  const fb = (window as any).firebase;
  const sid = (await fb.auth().currentUser.getIdTokenResult()).claims.b3StudentId;
  const now = Date.now(), items: Record<string, unknown> = {};
  for (let p = 1; p <= 5; p++) items['Bereishis_1_' + p] = { sefer: 'Bereishis', perek: 1, pasuk: p, addedAt: now };
  await fb.database().ref('posukPractice/chazara/students/' + sid + '/cycle').set({ items, next: 'Bereishis_1_1', round: 1, started: false, updatedAt: now });
});
const clearCycle = (page: Page) => page.evaluate(async () => {
  const fb = (window as any).firebase;
  const sid = (await fb.auth().currentUser.getIdTokenResult()).claims.b3StudentId;
  await fb.database().ref('posukPractice/chazara/students/' + sid + '/cycle').remove();
});
async function openPage(page: Page) {
  await page.goto(SITE + PAGE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#start')).toBeVisible({ timeout: 45000 });
}
// Runs one session of `minutes` and returns the server's record of it (today's day record, the new session).
async function session(minutes: number, { silent = false } = {}) {
  await openPage(boyPage);
  await boyPage.evaluate(s => { (window as any).__silentBoy = s; }, silent);
  const before = Object.keys(((await ownerRead(`studentRewards/chazaraLive/${sid}/${nyDay()}`)) || {}).sessions || {});
  await boyPage.locator('#micBtn').click();
  await expect(boyPage.locator('#micTitle')).toHaveText('Mic is on ✓', { timeout: 20000 });
  await boyPage.locator('#minuteButtons .chip', { hasText: new RegExp('^' + minutes + ' minutes?') }).click();
  await boyPage.locator('#startBtn').click();
  await expect(boyPage.locator('#live')).toBeVisible();
  return before;
}
async function newSession(before: string[]) {
  const day = await ownerRead(`studentRewards/chazaraLive/${sid}/${nyDay()}`);
  const ids = Object.keys((day && day.sessions) || {}).filter(id => !before.includes(id));
  expect(ids.length, 'exactly one new session on the server').toBe(1);
  return { id: ids[0], record: day.sessions[ids[0]], day };
}
const requestsFor = async (sessionId: string, upTo: number) => {
  const out = [];
  for (let m = 1; m <= upTo; m++) out.push(await ownerRead(`studentRewards/pointRequests/chazaralive_${sid}_${nyDay()}_${sessionId}_M${m}`));
  return out;
};

let owner: Page, boyPage: Page, sid = '';
test.describe.configure({ mode: 'serial' });
test.setTimeout(10 * 60 * 1000);
test.skip(!SITE || !CLASS || !boy || !ownerAccount || !teacherAccount, 'NOT VERIFIED: set FTT_CHAZARA_POINTS_PREVIEW, FTT_CHAZARA_POINTS_CLASS and the fictional staging credentials to run this');

test.beforeAll(async ({ browser }) => {
  owner = await newPage(browser);
  await signInAdult(owner, ownerAccount!, SITE);
  await owner.evaluate(p => (window as any).firebase.database().ref(p + '/toolGrants/chazara').set(true), CLASS_PATH(CLASS));
  boyPage = await newPage(browser, true);
  await signInStudent(boyPage, boy!);
  await openPage(boyPage);
  sid = await studentId(boyPage);
  await seedCycle(boyPage);
});
test.afterAll(async () => {
  if (boyPage) await clearCycle(boyPage).catch(() => undefined);
  for (const c of contexts) await c.close().catch(() => undefined);
});

test('the staging server has the new rate (3 points a minute, up to 20 minutes a day)', async () => {
  const r = await callServer(boyPage, { action: 'chazara-live-start', sessionId: 'probe' + Date.now() });
  console.log('staging chazara-live-start:', r.status, JSON.stringify(r.data).slice(0, 300));
  expect(r.status, 'the staging function answers').toBe(200);
  expect(r.data.pointsPerMinute, 'deploy studentRewardsAutoAward to staging from this branch first').toBe(3);
  expect(r.data.maxMinutes).toBe(20); expect(r.data.maxPoints).toBe(60);
  expect(r.data.paused, 'Chazara points are switched on on staging').toBeFalsy();
});

test('1 minute of reading aloud = 3 points: one payment of 3, his balance up by exactly 3', async () => {
  const before = await session(1);
  await expect(boyPage.locator('#nextPoint')).toContainText('Next 3 points at', { timeout: 20000 });
  await expect(boyPage.locator('#livePoints')).toHaveText('3 points', { timeout: 90000 });
  await shot(boyPage, 'live-after-1-minute-3-points');
  await expect(boyPage.locator('#after')).toBeVisible({ timeout: 90000 });
  await expect(boyPage.locator('#sumPoints')).toHaveText('3 points earned', { timeout: 30000 });
  await expect(boyPage.locator('#sumNote')).toHaveText('(3 points per completed minute)');
  await shot(boyPage, 'summary-1-minute-3-points-earned');
  const s = await newSession(before);
  expect(s.record.awardedMinutes).toBe(1); expect(s.record.awardedPoints).toBe(3);
  const [m1, m2] = await requestsFor(s.id, 2);
  expect(m1, 'minute 1 paid').toBeTruthy();
  expect(m1.amount).toBe(3); expect(m1.actualAmount).toBe(3); expect(m1.status).toBe('approved'); expect(m1.source).toBe('chazara-live');
  expect(m1.balanceAfter - m1.balanceBefore, 'balance up by exactly 3').toBe(3);
  expect(m2, 'no second minute').toBeNull();
  test.info().annotations.push({ type: '1 minute', description: `paid ${m1.actualAmount} (balance ${m1.balanceBefore} → ${m1.balanceAfter}), request ${m1.id}` });
});

test('5 minutes of reading aloud = 15 points: five payments of 3, his balance up by exactly 15', async () => {
  test.setTimeout(10 * 60 * 1000);
  const before = await session(5);
  await expect(boyPage.locator('#livePoints')).toHaveText('6 points', { timeout: 150000 });
  await shot(boyPage, 'live-after-2-minutes-6-points');
  await expect(boyPage.locator('#after')).toBeVisible({ timeout: 300000 });
  await expect(boyPage.locator('#sumPoints')).toHaveText('15 points earned', { timeout: 30000 });
  await expect(boyPage.locator('#sumTime')).toHaveText('05:00');
  await shot(boyPage, 'summary-5-minutes-15-points-earned');
  const s = await newSession(before);
  expect(s.record.awardedMinutes).toBe(5); expect(s.record.awardedPoints).toBe(15);
  const paid = await requestsFor(s.id, 6);
  expect(paid.slice(0, 5).map(r => r && r.actualAmount), 'five payments of 3').toEqual([3, 3, 3, 3, 3]);
  expect(paid[5], 'no sixth minute').toBeNull();
  expect(paid[4].balanceAfter - paid[0].balanceBefore, 'balance up by exactly 15').toBe(15);
  test.info().annotations.push({ type: '5 minutes', description: `paid ${paid.slice(0, 5).map(r => r.actualAmount).join('+')} = 15 (balance ${paid[0].balanceBefore} → ${paid[4].balanceAfter})` });
  // Today so far: 6 paid minutes = 18 points.
  expect(s.day && Object.values(s.day.sessions as Record<string, any>).reduce((a: number, x: any) => a + (x.awardedPoints || 0), 0)).toBe(18);
});

test('a silent minute where he only presses Next pays nothing', async () => {
  const before = await session(1, { silent: true });
  for (let i = 0; i < 4; i++) { await boyPage.waitForTimeout(5000); await boyPage.locator('#nextPasuk').click(); }
  await expect(boyPage.locator('#after')).toBeVisible({ timeout: 120000 });
  await expect(boyPage.locator('#sumPoints')).toHaveText('0 points earned');
  await expect(boyPage.locator('#sumSoundText')).toHaveText('No sound detected');
  await shot(boyPage, 'summary-silent-minute-0-points');
  const s = await newSession(before);
  expect(s.record.awardedMinutes || 0).toBe(0);
  expect((await requestsFor(s.id, 1))[0], 'no payment').toBeNull();
});

test('teacher report: 3 points a minute, up to 20 minutes (60 points) a day; his week adds up to 18', async ({ browser }) => {
  const teacher = await newPage(browser);
  await signInAdult(teacher, teacherAccount!, SITE);
  await teacher.goto(SITE + '/chazara-cycle/teacher.html?class=' + CLASS, { waitUntil: 'domcontentloaded' });
  const sel = teacher.getByLabel('Choose a class');
  await sel.or(teacher.locator('#classTabs button')).first().waitFor({ timeout: 45000 });
  if (await sel.isVisible()) { await sel.selectOption(CLASS, { timeout: 15000 }); await teacher.getByRole('button', { name: 'Open this class' }).click(); }
  const row = teacher.locator('#rows tr.boy', { hasText: boy!.name });
  await expect(row).toBeVisible({ timeout: 45000 });
  await expect(teacher.locator('#ppm')).toHaveText('3 points');
  await expect(teacher.locator('#capMin')).toHaveText('20');
  await expect(teacher.locator('#cap')).toHaveText('60');
  await expect(row).toContainText('⭐ 18');
  await shot(teacher, 'teacher-report-3-points-a-minute');
});
