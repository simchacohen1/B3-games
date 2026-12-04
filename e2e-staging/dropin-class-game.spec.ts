import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// Drop-in class games on staging: "Join class game" from the Arcade, no host and no Start button, boys joining and leaving mid-game,
// the next game starting by itself, an optional dreidel picker, and the teacher starting a game for the whole class.
// Fictional staging accounts only, in this session's OWN temporary class; never real students, never live.
// Set FTT_DROPIN_PREVIEW to the preview address and FTT_STAGING_CREDENTIALS_FILE to the ignored credentials file.
const SITE = String(process.env.FTT_DROPIN_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_DROPIN_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_DROPIN_SHOTS || path.join('staging-results', 'dropin-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
let CLASS = '';
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(8 * 60 * 1000);
test.skip(!SITE || alef.length < 3 || !teacherAccount, 'NOT VERIFIED: set FTT_DROPIN_PREVIEW and the fictional staging credentials to run this');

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
// One real spin through the same server action the screen uses (the full drag-and-hold control is covered by dreidel.spec.ts).
const spinByCall = async (page: Page, code: string, key: string) => page.evaluate(async ({ code, key, cls }) => {
  try {
    const r = await (window as any).firebase.app().functions('us-central1').httpsCallable('multiplayerGameAction')({ workspaceId: 'b3-2026', classId: cls, action: 'move', gameKey: key, roomCode: code, move: { type: 'spin', power: 0.7, aim: 0.1, steady: 0.7 } });
    return { ok: true, round: r.data?.public?.dreidel?.round, state: r.data?.public?.state };
  } catch (e: any) { return { ok: false, message: String(e?.message || e) }; }
}, { code, key, cls: CLASS });

let s1: Page, s2: Page, s3: Page, teacher: Page;
test.beforeAll(async ({ browser }) => {
  try { tempClass('delete', 'TEST-DROPIN'); } catch (_) { /* nothing left over from an earlier run */ }
  CLASS = tempClass('create', '--name', 'dropin', '--student', 'test_student_alef', '--student', 'test_student_alef2', '--student', 'test_student_alef3', '--teacher', teacherAccount!.uid!);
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

test('one tap on "Join class game" puts the first boy straight into a running game: no host, no Start button, no waiting', async () => {
  await openArcade(s1, alef[0].name);
  const join = card(s1, 'Dreidel Battle');
  await expect(join).toBeVisible();
  await expect(s1.locator('.game-dreidel-battle .game-play-label')).toHaveText(/Join class game/);
  await shot(s1, 'boy1-arcade-join-class-game-button');
  await join.click();
  await expect(s1.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await room(s1))?.state, { timeout: 20000 }).toBe('playing');
  const r = await room(s1);
  expect(r.classGame).toBe(true);
  expect(humans(r).map((p: any) => p.name)).toHaveLength(1);
  await expect(s1.getByRole('button', { name: /Start game/ })).toHaveCount(0);
  await expect(s1.getByRole('button', { name: /Close room/ })).toHaveCount(0);
  await expect(s1.getByRole('button', { name: 'Leave game' })).toBeVisible();
  await shot(s1, 'boy1-in-the-running-game-no-start-button');
});

test('a second and a third boy jump into the round that is going; the computer steps out', async () => {
  await openArcade(s2, alef[1].name);
  // The card shows the game is running.
  await expect(s2.locator('.game-dreidel-battle .game-type')).toContainText(/playing now/, { timeout: 30000 });
  await shot(s2, 'boy2-arcade-shows-a-game-is-running');
  await card(s2, 'Dreidel Battle').click();
  await expect(s2.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 20000 }).toBe(2);
  expect((await room(s1)).players.some((p: any) => p.role === 'computer' && p.active !== false), 'the computer left when a classmate arrived').toBe(false);
  expect((await room(s2)).state).toBe('playing');
  await openArcade(s3, alef[2].name);
  await card(s3, 'Dreidel Battle').click();
  await expect(s3.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 20000 }).toBe(3);
  expect((await room(s1)).dreidel.order).toHaveLength(3);
  await shot(s2, 'boy2-joined-mid-round');
  await shot(s3, 'boy3-joined-mid-round');
  await shot(s1, 'boy1-sees-three-boys-playing');
});

test('choosing a dreidel is optional: a default is picked, and he can change it before he spins', async () => {
  const r = await room(s2);
  const mine = r.dreidel.picks[(await s2.evaluate(() => sessionStorage.getItem('b3Games_studentId')))!];
  expect(mine, 'a default dreidel was picked').toEqual(['classic']);
  await s2.getByText('Choose a different dreidel (optional)').click();
  await expect(s2.locator('.dr-lobby')).toBeVisible();
  await shot(s2, 'boy2-optional-dreidel-picker-open');
  const cards = s2.locator('.dr-lobby .dr-cards > *');
  const total = await cards.count();
  expect(total).toBeGreaterThan(2);
  await cards.nth(2).click();
  await expect.poll(async () => {
    const id = await s2.evaluate(() => sessionStorage.getItem('b3Games_studentId'));
    return (await room(s2))?.dreidel?.picks?.[id!]?.[0];
  }, { timeout: 15000 }).not.toBe('classic');
});

test('a boy can leave without ending the game for the others', async () => {
  await s3.getByRole('button', { name: 'Leave game' }).click();
  await s3.waitForURL(/multiplayer\/index\.html/, { timeout: 30000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 20000 }).toBe(2);
  expect((await room(s1)).state).toBe('playing');
  await shot(s1, 'boy1-game-goes-on-after-boy3-left');
  // He can drop straight back in.
  await openArcade(s3, alef[2].name);
  await card(s3, 'Dreidel Battle').click();
  await expect(s3.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 20000 }).toBe(3);
});

test('when the game ends the next one starts by itself within a few seconds', async () => {
  const code = await s1.evaluate(() => (window as any).__dreidelRoom.roomCode);
  let guard = 0;
  while ((await room(s1))?.state === 'playing' && (await room(s1)).round === 1 && guard < 12) {
    guard += 1;
    // Each boy spins the current round (their own browsers spin; the server settles the round when everybody has).
    for (const page of [s1, s2, s3]) await spinByCall(page, code, 'dreidel-battle');
    await s1.waitForTimeout(700);
  }
  await expect.poll(async () => (await room(s1))?.state, { timeout: 60000 }).toBe('finished');
  await expect(s1.locator('#roomState')).toContainText(/next game starts in a moment/i, { timeout: 15000 });
  await shot(s1, 'boy1-game-over-next-game-starts-in-a-moment');
  await expect.poll(async () => { const r = await room(s1); return r?.state === 'playing' ? r.round : 0; }, { timeout: 60000 }).toBe(2);
  expect(humans(await room(s1))).toHaveLength(3);
  await expect(s2.locator('.dr-stage')).toBeVisible();
  await shot(s2, 'boy2-next-game-started-by-itself');
});

test('the teacher starts a game for the whole class and every boy gets a Join pop-up', async () => {
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#classGameStarter')).toBeVisible({ timeout: 60000 });
  await teacher.locator('#classGamePick').selectOption('dreidel-longest');
  await shot(teacher, 'teacher-start-a-game-for-the-whole-class');
  await teacher.locator('#classGameStart').click();
  await expect(teacher.locator('#classGameStatus')).toContainText(/called for the whole class/, { timeout: 30000 });
  await shot(teacher, 'teacher-class-call-sent');
  // All three boys leave their game for the Arcade and see the pop-up there.
  await openArcade(s1, alef[0].name);
  const popup = s1.locator('#fttArcadeInvite[data-class-game-call="dreidel-longest"]');
  await expect(popup).toBeVisible({ timeout: 45000 });
  await expect(popup).toContainText(/started a game for the class/);
  await shot(s1, 'boy1-class-game-popup');
  await popup.getByRole('button', { name: 'Join' }).click();
  await expect(s1.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await room(s1))?.gameKey, { timeout: 20000 }).toBe('dreidel-longest');
  await openArcade(s2, alef[1].name);
  await expect(s2.locator('#fttArcadeInvite[data-class-game-call="dreidel-longest"]')).toBeVisible({ timeout: 45000 });
  await s2.locator('#fttArcadeInvite').getByRole('button', { name: 'Join' }).click();
  await expect(s2.locator('.dr-stage')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => humans(await room(s1)).length, { timeout: 30000 }).toBe(2);
  await shot(s2, 'boy2-joined-the-teachers-class-game');
  // The teacher withdraws the call.
  await teacher.locator('#classGameEnd').click();
  await expect(teacher.locator('#classGameStatus')).toContainText(/withdrawn/, { timeout: 30000 });
});

test('the Arcade offers no class table for games that cannot have one, and invitations still work', async () => {
  await openArcade(s3, alef[2].name);
  await expect(s3.locator('.game-connect-four .game-play-label')).toHaveText(/Play/);
  await expect(s3.locator('.game-connect-four .game-play-label')).not.toHaveText(/Join class game/);
  await expect(s3.locator('.game-dreidel-championship .game-play-label')).not.toHaveText(/Join class game/);
  await expect(s3.locator('#onlineSection')).toBeVisible({ timeout: 30000 });   // the "Online now" invite list is still there
  await shot(s3, 'boy3-arcade-other-games-keep-their-buttons');
});
