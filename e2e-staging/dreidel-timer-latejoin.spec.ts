import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// Dreidel on staging: the 15 second turn timer with its countdown (Distance and the Championship), auto-spin when it runs out,
// a boy leaving, and a boy joining a running Championship late. Real browsers, three fictional staging boys and a teacher,
// in this session's OWN temporary class; never real students, never live.
// Dreidel Battle with 12 boys cannot be played by browsers here (staging has only 3 fictional boys in one class), so 12 is covered by
// tests/dreidel-timer-12-latejoin.test.cjs (engine, the table and the 13th boy in line) and by a screenshot of a 12-boy table.
// Set FTT_DREIDEL_PREVIEW to the preview address and FTT_STAGING_CREDENTIALS_FILE to the ignored credentials file.
const SITE = String(process.env.FTT_DREIDEL_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_DREIDEL_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_DREIDEL_SHOTS || path.join('staging-results', 'dreidel-timer-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
let CLASS = '';
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(8 * 60 * 1000);
test.skip(!SITE || alef.length < 3 || !teacherAccount, 'NOT VERIFIED: set FTT_DREIDEL_PREVIEW and the fictional staging credentials to run this');

const contexts: BrowserContext[] = [];
const watches: { who: string; watch: PageWatch }[] = [];
let shotNo = 0;
const shot = async (page: Page, name: string) => { shotNo += 1; await page.screenshot({ path: path.join(SHOTS, String(shotNo).padStart(2, '0') + '-' + name + '.png') }); };
async function newPage(browser: Browser, who: string, width = 1100, height = 860) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', dialog => dialog.accept().catch(() => undefined));
  watches.push({ who, watch: await watchPage(page) });
  return page;
}
async function signInStudent(page: Page, student: { name: string; passcode: string }, className: string) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(student.name);
  await page.locator('#classPinInput').fill(student.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: className });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const arcade = (page: Page) => page.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
async function openArcade(page: Page, name: string) {
  await arcade(page);
  await expect(page.locator('#accountStatus')).toContainText(name, { timeout: 45000 });
  await expect(page.locator('.game-launch').first()).toBeEnabled({ timeout: 30000 });
}
const card = (page: Page, gameName: string) => page.getByRole('button', { name: new RegExp('Join class game: ' + gameName) });
const room = (page: Page) => page.evaluate(() => (window as any).__dreidelRoom || null);
const humans = (r: any) => (r?.players || []).filter((p: any) => p.active !== false && p.role !== 'computer');
const champ = (page: Page) => page.evaluate(() => (window as any).__dreidelChamp?.state?.() || null);
// The same server action the screen uses. A full spin input works for every Championship round (extra fields are ignored by the others).
const call = (page: Page, payload: Record<string, unknown>) => page.evaluate(async ({ payload, cls }) => {
  try {
    const r = await (window as any).firebase.app().functions('us-central1').httpsCallable('multiplayerGameAction')({ workspaceId: 'b3-2026', classId: cls, ...payload });
    return { ok: true, data: r.data };
  } catch (e: any) { return { ok: false, message: String(e?.message || e) }; }
}, { payload, cls: CLASS });
const FULL_SPIN = { type: 'spin', power: 0.7, aim: 0.1, steady: 0.7, tapMs: 4000, steer: '' };
const timerSeconds = (page: Page) => page.evaluate(() => {
  const t = document.querySelector('[data-dr-timer]') as HTMLElement | null;
  return t && !t.hidden ? Number(t.getAttribute('data-seconds')) : null;
});

let s1: Page, s2: Page, s3: Page, teacher: Page;
test.beforeAll(async ({ browser }) => {
  try { tempClass('delete', 'TEST-DRTIMER'); } catch (_) { /* nothing left over from an earlier run */ }
  CLASS = tempClass('create', '--name', 'drtimer', '--student', 'test_student_alef', '--student', 'test_student_alef2', '--student', 'test_student_alef3', '--teacher', teacherAccount!.uid!);
  [s1, s2, s3, teacher] = await Promise.all([newPage(browser, 'boy1'), newPage(browser, 'boy2'), newPage(browser, 'boy3'), newPage(browser, 'teacher')]);
  await Promise.all([
    signInStudent(s1, alef[0], 'Temp Test ' + CLASS.slice(5)), signInStudent(s2, alef[1], 'Temp Test ' + CLASS.slice(5)),
    signInStudent(s3, alef[2], 'Temp Test ' + CLASS.slice(5)), signInAdult(teacher, teacherAccount!, SITE),
  ]);
});
test.afterAll(async () => {
  for (const { who, watch } of watches) {
    expect(watch.productionRequests, `${who} requests to production`).toEqual([]);
    expect(watch.pageErrors, `${who} browser errors`).toEqual([]);
  }
  for (const c of contexts) await c.close();
  if (CLASS) { try { tempClass('delete', CLASS); } catch (_) { console.error('Could not delete the temporary class ' + CLASS); } }
});

test('Dreidel Distance: a visible countdown, and the game spins for the boy who does not spin', async () => {
  await openArcade(s1, alef[0].name);
  await card(s1, 'Dreidel Distance').click();
  await expect(s1.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await openArcade(s2, alef[1].name);
  await card(s2, 'Dreidel Distance').click();
  await expect(s2.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 30000 }).toBe(2);
  // The countdown is on screen for both boys and is never more than 15 seconds.
  await expect.poll(() => timerSeconds(s1), { timeout: 45000 }).not.toBeNull();
  const first = (await timerSeconds(s1))!;
  expect(first).toBeLessThanOrEqual(15);
  await expect(s1.locator('[data-dr-timer]')).toContainText(/to spin/);
  await shot(s1, 'boy1-distance-countdown-visible');
  await shot(s2, 'boy2-distance-countdown-visible');
  await s1.waitForTimeout(3000);
  expect((await timerSeconds(s1))!, 'the countdown counts down').toBeLessThan(first);
  // Boy 1 spins; boy 2 does nothing at all.
  const r0 = await room(s1), code = r0.roomCode, round0 = r0.dreidel.round;
  expect((await call(s1, { action: 'move', gameKey: 'dreidel-distance', roomCode: code, move: FULL_SPIN })).ok).toBe(true);
  await expect(s1.locator('[data-dr-timer]')).toContainText(/\ds$/);
  await shot(s1, 'boy1-distance-spun-waiting-for-boy2-timer-still-running');
  // Within the timer (15 s) plus a few seconds the round is settled without him, with an auto-spin.
  await expect.poll(async () => (await room(s1))?.dreidel?.round, { timeout: 60000 }).toBeGreaterThan(round0);
  const last = (await room(s1)).dreidel.last;
  const boy2 = (await room(s1)).players.find((p: any) => p.name === alef[1].name);
  expect(last.results[boy2.studentId].auto, 'boy 2 was spun for').toBe(true);
  expect(last.results[boy2.studentId].points).toBeGreaterThanOrEqual(0);
  await shot(s1, 'boy1-distance-round-settled-boy2-auto-spun');
  await shot(s2, 'boy2-distance-the-game-spun-for-him');
});

test('Dreidel Distance: a boy who leaves does not hold the game up', async () => {
  await s2.getByRole('button', { name: 'Leave game' }).click();
  await s2.waitForURL(/multiplayer\/index\.html/, { timeout: 30000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 20000 }).toBe(1);
  await s1.waitForTimeout(5000);
  expect(humans(await room(s1)).length, 'he stays out: his screen does not sit him down again after he pressed Leave').toBe(1);
  const before = (await room(s1)).dreidel.round;
  const code = (await room(s1)).roomCode;
  const mv = await call(s1, { action: 'move', gameKey: 'dreidel-distance', roomCode: code, move: FULL_SPIN });
  expect(mv.ok, JSON.stringify(mv)).toBe(true);
  await expect.poll(async () => (await room(s1))?.dreidel?.round, { timeout: 30000 }).toBeGreaterThan(before);
  await shot(s1, 'boy1-distance-carries-on-alone-after-boy2-left');
  await s1.getByRole('button', { name: 'Leave game' }).click();
  await s1.waitForURL(/multiplayer\/index\.html/, { timeout: 30000 });
});

test('Dreidel Championship: boy 3 joins a running Championship late and plays; the boy who does not spin is spun for', async () => {
  // Boy 1 opens it (the host), boy 2 joins and both pick three dreidels, boy 1 starts it.
  const made = await call(s1, { action: 'create', gameKey: 'dreidel-championship', dreidels: ['classic', 'classic', 'classic'] });
  expect(made.ok, JSON.stringify(made)).toBe(true);
  const code = (made.data as any).roomCode as string;
  const url = (mode: string) => `${SITE}/multiplayer/game.html?game=dreidel-championship&classId=${CLASS}&class=${CLASS}&b3Multiplayer=${mode}&b3MultiplayerRoom=${code}`;
  await s1.goto(url('host'), { waitUntil: 'domcontentloaded' });
  await s2.goto(url('join'), { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 60000 }).toBe(2);
  expect((await call(s2, { action: 'dreidel-pick', gameKey: 'dreidel-championship', roomCode: code, move: { dreidels: ['classic', 'classic', 'classic'] } })).ok).toBe(true);
  const started = await call(s1, { action: 'start', gameKey: 'dreidel-championship', roomCode: code });
  expect(started.ok, JSON.stringify(started)).toBe(true);
  await expect.poll(async () => (await room(s1))?.state, { timeout: 30000 }).toBe('playing');
  await expect(s1.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  // Boy 3 arrives while the round is going: he is seated at once, with three dreidels, not put in line.
  await s3.goto(url('join'), { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 60000 }).toBe(3);
  await expect.poll(async () => (await room(s3))?.state, { timeout: 60000 }).toBe('playing');
  const r = await room(s3);
  expect((r.waiting || []).length, 'he is not in line').toBe(0);
  const boy3 = r.players.find((p: any) => p.name === alef[2].name);
  expect(r.dreidel.champ.alive[boy3.studentId]).toEqual([true, true, true]);
  await expect(s3.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await shot(s3, 'boy3-joined-the-running-championship-three-dreidels');
  await shot(s1, 'boy1-sees-boy3-join-the-championship');
  // The countdown is on screen (15 seconds at most), counting down.
  await expect.poll(() => timerSeconds(s1), { timeout: 45000 }).not.toBeNull();
  expect((await timerSeconds(s1))!).toBeLessThanOrEqual(15);
  await shot(s1, 'boy1-championship-countdown-visible');
  // Boys 1 and 3 spin; boy 2 does not. The round is settled when the timer runs out, and boy 2 is spun for.
  const idx0 = (await champ(s1)).serverIdx;
  expect((await call(s1, { action: 'move', gameKey: 'dreidel-championship', roomCode: code, move: { ...FULL_SPIN, slot: 0 } })).ok).toBe(true);
  expect((await call(s3, { action: 'move', gameKey: 'dreidel-championship', roomCode: code, move: { ...FULL_SPIN, slot: 0 } })).ok).toBe(true);
  await expect.poll(async () => (await champ(s1))?.serverIdx, { timeout: 60000 }).toBeGreaterThan(idx0);
  const rec = (await room(s1)).dreidel.last;
  const boy2 = r.players.find((p: any) => p.name === alef[1].name);
  expect(rec.results[boy2.studentId].auto, 'boy 2 did not spin, so he was spun for').toBe(true);
  expect(rec.results[boy3.studentId].auto, 'boy 3 spun himself').toBeFalsy();
  expect(Object.keys(rec.results)).toContain(boy3.studentId);
  await shot(s1, 'boy1-championship-round-settled-without-boy2');
  await shot(s2, 'boy2-championship-round-settled-the-game-spun-for-him');
});

test('Dreidel Championship: a boy who leaves does not hold the Championship up', async () => {
  await s3.getByRole('button', { name: 'Leave game' }).click();
  await s3.waitForURL(/multiplayer\/index\.html/, { timeout: 30000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 30000 }).toBe(2);
  const idx = (await champ(s1)).serverIdx;
  const code = (await room(s1)).roomCode;
  const alive1 = (await room(s1)).dreidel.champ.alive;
  const boy1 = (await room(s1)).players.find((p: any) => p.name === alef[0].name);
  const slot = (alive1[boy1.studentId] as boolean[]).findIndex(Boolean);
  if (slot >= 0) expect((await call(s1, { action: 'move', gameKey: 'dreidel-championship', roomCode: code, move: { ...FULL_SPIN, slot } })).ok).toBe(true);
  await expect.poll(async () => { const c = await champ(s1); return c && (c.serverIdx > idx || c.finished); }, { timeout: 60000 }).toBeTruthy();
  const now = await room(s1);
  expect(now.players.some((p: any) => p.name === alef[2].name), 'he is no longer listed at the table').toBe(false);
  expect(now.dreidel.champ.alive['test_student_alef3'], 'the boy who left has no dreidels in the Championship').toEqual([false, false, false]);
  await shot(s1, 'boy1-championship-carries-on-after-boy3-left');
});

test('the Arcade site lock and the per-game lock: a locked game cannot be joined', async () => {
  // The teacher turns Dreidel Distance off for the class; a boy's attempt to join it is refused. Then it is turned back on.
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#classGameStarter')).toBeVisible({ timeout: 60000 });
  await openArcade(s1, alef[0].name);
  const set = (mode: string, disabled?: Record<string, boolean>) => call(teacher, { action: 'set-game-switches', mode, disabled });
  const off = await set('x', { 'dreidel-distance': true });
  expect(off.ok, JSON.stringify(off)).toBe(true);
  try {
    const refused = await call(s1, { action: 'join-class-game', gameKey: 'dreidel-distance' });
    expect(refused.ok, 'the locked game is refused').toBe(false);
    expect(String((refused as any).message), 'with the teacher message').toMatch(/turned this game off/);
    await openArcade(s1, alef[0].name);
    await shot(s1, 'boy1-arcade-with-distance-switched-off');
  } finally {
    expect((await set('all-on')).ok).toBe(true);
  }
  expect((await call(s1, { action: 'join-class-game', gameKey: 'dreidel-distance' })).ok, 'and it works again once it is back on').toBe(true);
});
