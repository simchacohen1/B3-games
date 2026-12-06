import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// The site (class) lock and the teacher's per-game switch must block EVERY Dreidel game, including joining one that is already running
// (a late join), the class-table join, creating a room, and opening the game page. Own temporary fictional class, never TEST-ALEF.
// Set FTT_DRLOCK_PREVIEW to the preview address and FTT_STAGING_CREDENTIALS_FILE to the ignored credentials file.
const SITE = String(process.env.FTT_DRLOCK_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_DRLOCK_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_DRLOCK_SHOTS || path.join('staging-results', 'dreidel-lock-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
let CLASS = '';
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
const ALL = ['dreidel-classic', 'dreidel-battle', 'dreidel-target', 'dreidel-longest', 'dreidel-bowling', 'dreidel-gelt', 'dreidel-letter', 'dreidel-distance', 'dreidel-championship'];
const TABLES = ALL.filter(k => k !== 'dreidel-championship');

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(10 * 60 * 1000);
test.skip(!SITE || alef.length < 3 || !teacherAccount, 'NOT VERIFIED: set FTT_DRLOCK_PREVIEW and the fictional staging credentials to run this');

const contexts: BrowserContext[] = [];
const watches: { who: string; watch: PageWatch }[] = [];
let shotNo = 0;
const shot = async (page: Page, name: string) => { shotNo += 1; await page.screenshot({ path: path.join(SHOTS, String(shotNo).padStart(2, '0') + '-' + name + '.png') }); };
async function newPage(browser: Browser, who: string) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 860 } });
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
const arcadeUrl = () => `${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`;
async function openArcade(page: Page, name?: string) {
  await page.goto(arcadeUrl(), { waitUntil: 'domcontentloaded' });
  if (name) await expect(page.locator('#accountStatus')).toContainText(name, { timeout: 45000 });
  await expect(page.locator('.game-launch').first()).toBeEnabled({ timeout: 30000 });
}
const room = (page: Page) => page.evaluate(() => (window as any).__dreidelRoom || null);
const humans = (r: any) => (r?.players || []).filter((p: any) => p.active !== false && p.role !== 'computer');
const call = (page: Page, payload: Record<string, unknown>) => page.evaluate(async ({ payload, cls }) => {
  try {
    const r = await (window as any).firebase.app().functions('us-central1').httpsCallable('multiplayerGameAction')({ workspaceId: 'b3-2026', classId: cls, ...payload });
    return { ok: true, message: '', data: r.data };
  } catch (e: any) { return { ok: false, message: String(e?.message || e), data: null }; }
}, { payload, cls: CLASS });
const lockedTitle = (page: Page) => page.locator('#b3-gate-overlay, #b3StudentLockCover').filter({ hasText: 'Games are locked right now' }).first();

let s1: Page, s2: Page, s3: Page, teacher: Page, teacherArcade: Page;
async function setClassLock(locked: boolean) {
  await teacher.goto(`${SITE}/admin.html?tab=access&embed=1&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  const button = teacher.locator(`[data-cp-big="${locked ? 'locked' : 'open'}"]`);
  await expect(button).toBeVisible({ timeout: 60000 });
  await button.click();
  await expect(teacher.locator('.cp-status')).toContainText(locked ? 'LOCKED' : 'OPEN', { timeout: 30000 });
  await shot(teacher, locked ? 'teacher-class-access-LOCKED' : 'teacher-class-access-OPEN');
}
const gameUrl = (key: string, code: string, mode: string) => `${SITE}/multiplayer/game.html?game=${key}&classId=${CLASS}&class=${CLASS}&b3Multiplayer=${mode}&b3MultiplayerRoom=${code}`;
const PICKS = ['classic', 'classic', 'classic'];

// A running Championship (boys 1 and 2) and a running class Battle table (boy 3), so there is something to join late.
async function startRunningGames() {
  await Promise.all([openArcade(s1, alef[0].name), openArcade(s2, alef[1].name), openArcade(s3, alef[2].name)]);
  const made = await call(s1, { action: 'create', gameKey: 'dreidel-championship', dreidels: PICKS });
  expect(made.ok, made.message).toBe(true);
  const champ = made.data.roomCode as string;
  expect((await call(s2, { action: 'join', gameKey: 'dreidel-championship', roomCode: champ })).ok).toBe(true);
  expect((await call(s2, { action: 'dreidel-pick', gameKey: 'dreidel-championship', roomCode: champ, move: { dreidels: PICKS } })).ok).toBe(true);
  const st = await call(s1, { action: 'start', gameKey: 'dreidel-championship', roomCode: champ });
  expect(st.ok, st.message).toBe(true);
  await s1.goto(gameUrl('dreidel-championship', champ, 'host'), { waitUntil: 'domcontentloaded' });
  await s2.goto(gameUrl('dreidel-championship', champ, 'join'), { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => (await room(s1))?.state, { timeout: 60000 }).toBe('playing');
  await expect(s1.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  const bt = await call(s3, { action: 'join-class-game', gameKey: 'dreidel-battle' });
  expect(bt.ok, bt.message).toBe(true);
  const battle = bt.data.roomCode as string;
  await s3.goto(gameUrl('dreidel-battle', battle, 'join'), { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => (await room(s3))?.state, { timeout: 60000 }).toBe('playing');
  await expect(s3.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  return { champ, battle };
}
// Every way into every Dreidel game, as a boy who is not in it.
async function everyDoorIsShut(who: Page, champ: string, battle: string, pattern: RegExp) {
  const attempts: Record<string, { ok: boolean; message: string }> = {};
  for (const key of TABLES) attempts['table:' + key] = await call(who, { action: 'join-class-game', gameKey: key });
  for (const key of ALL) attempts['create:' + key] = await call(who, { action: 'create', gameKey: key, dreidels: PICKS });
  attempts['late-join:championship'] = await call(who, { action: 'join', gameKey: 'dreidel-championship', roomCode: champ });
  attempts['late-join:battle'] = await call(who, { action: 'join', gameKey: 'dreidel-battle', roomCode: battle });
  attempts['spectate:battle'] = await call(who, { action: 'spectate', gameKey: 'dreidel-battle', roomCode: battle });
  for (const [door, r] of Object.entries(attempts)) {
    expect(r.ok, door + ' must be refused').toBe(false);
    expect(r.message, door).toMatch(pattern);
  }
  expect(Object.keys(attempts)).toHaveLength(TABLES.length + ALL.length + 3);
}

test.beforeAll(async ({ browser }) => {
  try { tempClass('delete', 'TEST-DRLOCK'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'drlock', '--student', 'test_student_alef', '--student', 'test_student_alef2', '--student', 'test_student_alef3', '--teacher', teacherAccount!.uid!);
  [s1, s2, s3, teacher, teacherArcade] = await Promise.all([newPage(browser, 'boy1'), newPage(browser, 'boy2'), newPage(browser, 'boy3'), newPage(browser, 'teacher'), newPage(browser, 'teacher-arcade')]);
  const cn = 'Temp Test ' + CLASS.slice(5);
  await Promise.all([signInStudent(s1, alef[0], cn), signInStudent(s2, alef[1], cn), signInStudent(s3, alef[2], cn), signInAdult(teacher, teacherAccount!, SITE), signInAdult(teacherArcade, teacherAccount!, SITE)]);
  await setClassLock(false);
});
test.afterAll(async () => {
  try { await setClassLock(false); } catch (_) { /* the class is deleted next anyway */ }
  for (const { who, watch } of watches) {
    expect(watch.productionRequests, `${who} requests to production`).toEqual([]);
    expect(watch.pageErrors, `${who} browser errors`).toEqual([]);
  }
  for (const c of contexts) await c.close();
  if (CLASS) { try { tempClass('delete', CLASS); } catch (_) { console.error('Could not delete the temporary class ' + CLASS); } }
});

let rooms: { champ: string; battle: string };

test('site lock: kicks the boys out of running Dreidel games, the teacher stays, and every door into every Dreidel game is shut', async () => {
  rooms = await startRunningGames();
  await shot(s1, 'boy1-in-the-running-championship');
  await shot(s3, 'boy3-at-the-running-battle-table');
  await teacherArcade.goto(arcadeUrl(), { waitUntil: 'domcontentloaded' });
  await expect(teacherArcade.locator('.game-launch').first()).toBeVisible({ timeout: 60000 });

  await setClassLock(true);

  for (const [who, page] of [['boy1', s1], ['boy2', s2], ['boy3', s3]] as const) {
    await expect(page).toHaveURL(/multiplayer\/index\.html/, { timeout: 45000 });
    await expect(lockedTitle(page)).toBeVisible({ timeout: 30000 });
    await shot(page, `${who}-kicked-out-of-the-dreidel-game-locked`);
  }
  await expect(teacherArcade.locator('#b3-gate-overlay')).toHaveCount(0);
  await expect(teacherArcade.locator('.game-launch').first()).toBeVisible();
  await shot(teacherArcade, 'teacher-is-not-kicked');
  // A boy who was never in the games (and the boys who were) cannot get in any way while locked: the class table, a new room, a late join, watching.
  await everyDoorIsShut(s1, rooms.champ, rooms.battle, /locked/i);
  await everyDoorIsShut(s3, rooms.champ, rooms.battle, /locked/i);
  // Opening a game page directly (a class table, a running Championship by link) shows the lock, never the game.
  for (const [key, mode, code] of [['dreidel-distance', 'class', ''], ['dreidel-battle', 'join', rooms.battle], ['dreidel-championship', 'join', rooms.champ]] as const) {
    const url = code ? gameUrl(key, code, mode) : `${SITE}/multiplayer/game.html?game=${key}&classId=${CLASS}&class=${CLASS}&b3Multiplayer=${mode}`;
    await s2.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(lockedTitle(s2)).toBeVisible({ timeout: 45000 });
    await expect(s2.locator('.dr-stage')).toHaveCount(0);
  }
  await shot(s2, 'boy2-opening-a-dreidel-link-while-locked');
});

test('site lock lifted: the boys can join Dreidel games again, including late', async () => {
  await setClassLock(false);
  await openArcade(s1, alef[0].name);
  const r = await call(s1, { action: 'join-class-game', gameKey: 'dreidel-distance' });
  expect(r.ok, r.message).toBe(true);
  // Late join into the Battle table that kept running while it was locked (or a fresh one if it closed when everybody was kicked).
  const late = await call(s2, { action: 'join-class-game', gameKey: 'dreidel-battle' });
  expect(late.ok, late.message).toBe(true);
  await s2.goto(gameUrl('dreidel-battle', late.data.roomCode, 'join'), { waitUntil: 'domcontentloaded' });
  await expect(s2.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await shot(s2, 'boy2-plays-again-after-unlock');
  await call(s1, { action: 'leave', gameKey: 'dreidel-distance', roomCode: r.data.roomCode });
  await call(s2, { action: 'leave', gameKey: 'dreidel-battle', roomCode: late.data.roomCode });
});

test('per-game switch: with every Dreidel game switched off, no door into any of them opens, including a late join to a running one', async () => {
  rooms = await startRunningGames();
  await teacher.goto(arcadeUrl(), { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#classGameStarter')).toBeVisible({ timeout: 60000 });
  const disabled = Object.fromEntries(ALL.map(k => [k, true]));
  const off = await call(teacher, { action: 'set-game-switches', mode: 'x', disabled });
  expect(off.ok, off.message).toBe(true);
  try {
    // s3 is not in the running Championship: a late join must be refused. s1 is not in the Battle table: same.
    const lateChamp = await call(s3, { action: 'join', gameKey: 'dreidel-championship', roomCode: rooms.champ });
    expect(lateChamp.ok, 'late join to the running Championship').toBe(false);
    expect(lateChamp.message).toMatch(/turned this game off/);
    const lateBattle = await call(s1, { action: 'join', gameKey: 'dreidel-battle', roomCode: rooms.battle });
    expect(lateBattle.ok, 'late join to the running Battle table').toBe(false);
    expect(lateBattle.message).toMatch(/turned this game off/);
    await call(s3, { action: 'leave', gameKey: 'dreidel-battle', roomCode: rooms.battle });
    await everyDoorIsShut(s3, rooms.champ, rooms.battle, /turned this game off/);
    await openArcade(s3, alef[2].name);
    await shot(s3, 'boy3-arcade-with-every-dreidel-game-switched-off');
  } finally {
    const on = await call(teacher, { action: 'set-game-switches', mode: 'all-on' });
    expect(on.ok, on.message).toBe(true);
  }
  // Back on: the same late join works, so the refusal above was the switch and nothing else.
  const back = await call(s3, { action: 'join', gameKey: 'dreidel-championship', roomCode: rooms.champ });
  expect(back.ok, back.message).toBe(true);
  await s3.goto(gameUrl('dreidel-championship', rooms.champ, 'join'), { waitUntil: 'domcontentloaded' });
  await expect(s3.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s3)).length, { timeout: 30000 }).toBe(3);
  await shot(s3, 'boy3-late-joined-the-championship-once-the-switch-is-back-on');
});
