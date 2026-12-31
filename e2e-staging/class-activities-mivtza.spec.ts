import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { branchBuild } from './branch-build';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// The mivtza (issue #1683): only it opens while Class Activities is locked, and only approved acts count, with the real sign-ins, database and
// rules. Fictional people only. Two temporary classes of this run, both boys are in both: A2 uses the first, A1 the second, then the first too.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="class-activities-mivtza.spec.ts" -f students=2
// Needs the staging classActivities AND classActivityServe functions from this branch.
const SITE = String(process.env.FTT_ACTMIVTZA_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ACTMIVTZA_PREVIEW must be a fun-torah-tools-staging address.');
const ONE = String(process.env.FTT_ACTMIVTZA_CLASS || ''), TWO = String(process.env.FTT_ACTMIVTZA_CLASS2 || '');
for (const c of [ONE, TWO]) if (c && (!/^TEST-[A-Z0-9-]+$/.test(c) || ['TEST-ALEF', 'TEST-BEIS'].includes(c))) throw new Error('Use your own temporary classes (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_ACTMIVTZA_SHOTS || path.join('staging-results', 'class-activities-mivtza-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), adults = credentials?.adultAccounts || [];
const [a1, a2] = ['Test Student A1', 'Test Student A2'].map(n => credentials?.studentAccounts.find(s => s.name === n));
const ownerAccount = adults.find(a => a.role === 'owner'), adult = (cls: string) => adults.find(a => a.role === 'teacher' && a.classId === cls);
const contexts: BrowserContext[] = [], TITLE = 'Mivtza sample ' + ONE.slice(5), label = (c: string) => 'Temp Test ' + c.slice(5);
let n = 0, id = '', other = '', owner: Page, teacher: Page, stranger: Page, inOne: Page, inTwo: Page;
const shot = async (page: Page, name: string) => { n += 1; await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
async function newPage(browser: Browser) { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; }
async function signIn(page: Page, s: { name: string; passcode: string }, name: string) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(s.name, { timeout: 30000 }); await page.locator('#classPinInput').fill(s.passcode); await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name, exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
async function signOut(page: Page) { await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' }); await page.evaluate(async () => { await (window as any).firebase.auth().signOut(); sessionStorage.clear(); }); }
const call = (page: Page, body: Record<string, unknown>) => page.evaluate(async b => {
  const auth = (window as any).firebase.auth(); await auth.authStateReady?.();
  for (let i = 0; !auth.currentUser && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await auth.currentUser.getIdToken() }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}, body);
const inside = (p: Page) => p.frameLocator('iframe[sandbox]');
const open = async (p: Page, counts: string) => { await p.goto(`${SITE}/class-activities/mivtza.html`, { waitUntil: 'domcontentloaded' }); await expect(inside(p).locator('#counts')).toHaveText(counts, { timeout: 60000 }); };
const send = async (p: Page, text: string) => { await inside(p).locator('#text').fill(text); await inside(p).locator('#send').click(); await expect(inside(p).locator('li', { hasText: text })).toBeVisible({ timeout: 30000 }); };
const list = async (p: Page, cls: string) => { await p.goto(`${SITE}/class-activities/approvals.html?class=${cls}`, { waitUntil: 'domcontentloaded' }); await expect(p.locator('#app')).toBeVisible({ timeout: 60000 }); await expect(p.locator('#cls')).toHaveValue(cls); };
const HTML = fs.readFileSync(path.join(__dirname, 'fixtures', 'class-activity-approval.html'), 'utf8');
const save = async (more: Record<string, unknown> = {}) => { const r = await call(owner, { action: 'mivtzaSave', id, on: true, title: 'Yud Shevat Mivtza', day: '2027-01-18', classes: [ONE, TWO], ...more }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
const nums = async (p: Page) => { const m = (await call(p, { action: 'approvalState', id })).data.mivtza; return [m.mine, m.classTotal]; };
const acts = async (cls: string) => (await call(teacher, { action: 'approvals', classId: cls })).data.activities.find((a: any) => a.id === id)?.students || [];
const decide = async (cls: string, words: string, decision: string) => { for (const s of await acts(cls)) for (const e of s.entries) if (e.text === words) return (await call(teacher, { action: 'approvalDecide', id, classId: cls, studentId: s.studentId, entryId: e.id, rev: e.rev, decision, ...(decision === 'sendBack' ? { note: 'With whom?' } : {}) })).status; return 0; };
// The class's own teacher locks his temporary class, the way the lock page does.
const lock = (cls: string, on: boolean) => teacher.evaluate(([c, v]) => (window as any).firebase.database().ref(`b3Games/workspaces/b3-2026/classes/${c}/siteEnabled`).set(v), [cls, !on] as [string, boolean]);

test.describe.configure({ mode: 'serial' });
test.setTimeout(4 * 60 * 1000);
test.skip(!SITE || !ONE || !TWO || !a1 || !a2 || !ownerAccount || !adult('TEST-ALEF') || !adult('TEST-BEIS'), 'NOT VERIFIED: run on GitHub, which makes the two temporary classes');

test.beforeAll(async ({ browser: plain }) => {
  const browser = await branchBuild(plain, SITE); // also without a free preview place
  [owner, teacher, stranger, inOne, inTwo] = await Promise.all([1, 2, 3, 4, 5].map(() => newPage(browser)));
  await signInAdult(owner, ownerAccount!, SITE); await signInAdult(teacher, adult('TEST-ALEF')!, SITE); await signInAdult(stranger, adult('TEST-BEIS')!, SITE);
  await Promise.all([signIn(inOne, a2!, label(ONE)), signIn(inTwo, a1!, label(TWO))]);
});
test.afterAll(async () => { try { for (const x of [id, other]) if (x) await call(owner, { action: 'delete', id: x }); } finally { for (const c of contexts) await c.close(); } });

test('1. everything is locked; the owner opens only the mivtza', async () => {
  for (const name of [TITLE, TITLE + ' other']) { const r = await call(owner, { action: 'upload', name, classIds: [ONE, TWO], html: HTML }); expect(r.status, JSON.stringify(r.data)).toBe(200); if (name === TITLE) id = r.data.id; else other = r.data.id; }
  await lock(ONE, true); await lock(TWO, true);
  await expect(inOne.locator('#lockedCard')).toBeVisible({ timeout: 45000 }); await expect(inOne.locator('#mivtzaPanel')).toBeHidden(); await shot(inOne, 'home-locked');
  expect((await call(inOne, { action: 'open', id })).status).toBe(403);
  await save({ classes: [ONE] });
  await expect(inOne.locator('#mivtzaPanel')).toBeVisible({ timeout: 45000 }); await expect(inOne.locator('#lockedCard')).toBeVisible(); await shot(inOne, 'home-mivtza');
  await expect(inTwo.locator('#mivtzaPanel')).toBeHidden(); expect((await call(inTwo, { action: 'open', id })).status, 'a class that was not chosen').toBe(403);
  await save(); await expect(inTwo.locator('#mivtzaPanel')).toBeVisible({ timeout: 45000 });
  expect((await call(inOne, { action: 'open', id: other })).status, 'another activity stays locked').toBe(403); expect((await call(inOne, { action: 'list' })).data.locked).toBe(true);
  for (const p of [teacher, stranger, inOne]) expect((await call(p, { action: 'mivtzaSave', id, on: true, title: 'x', classes: [ONE] })).status).toBe(403);
});
test('2. waiting counts nothing; approved counts once; sent back can be fixed', async () => {
  await inOne.locator('#mivtzaPanel').getByRole('link', { name: 'Open Mivtza' }).click(); await expect(inside(inOne).locator('#counts')).toHaveText('0 approved, 0 waiting, 0 sent back', { timeout: 60000 });
  await send(inOne, 'I helped my brother'); await send(inOne, 'I shared'); expect(await nums(inOne)).toEqual([0, 0]); await shot(inOne, 'boy-waiting');
  expect(await decide(ONE, 'I helped my brother', 'approve')).toBe(200); expect(await decide(ONE, 'I helped my brother', 'approve')).toBe(200); expect(await decide(ONE, 'I shared', 'sendBack')).toBe(200);
  await open(inOne, '1 approved, 0 waiting, 1 sent back'); expect((await nums(inOne))[0]).toBe(1); await shot(inOne, 'boy-approved');
  await inside(inOne).locator('li', { hasText: 'I shared' }).getByRole('button', { name: 'Fix' }).click(); await inside(inOne).locator('#text').fill('I shared with Dovi'); await inside(inOne).locator('#send').click();
  await expect(inside(inOne).locator('#counts')).toHaveText('1 approved, 1 waiting, 0 sent back', { timeout: 30000 }); expect((await nums(inOne))[0]).toBe(1);
});
test('3. one boy in both classes: his number is one number, his acts stay in their class', async () => {
  await open(inTwo, '0 approved, 0 waiting, 0 sent back'); await send(inTwo, 'Act of the second class'); expect(await decide(TWO, 'Act of the second class', 'approve')).toBe(200);
  await signOut(inTwo); await signIn(inTwo, a1!, label(ONE)); await open(inTwo, '0 approved, 0 waiting, 0 sent back');
  expect((await nums(inTwo))[0]).toBe(1); expect(JSON.stringify(await acts(ONE))).not.toContain('second class');
  expect((await call(owner, { action: 'mivtzaTotals', id })).data).toMatchObject({ total: 2, twice: 0 });
});
test('4. the rebbi pauses it: an open copy closes, and going on brings everything back', async () => {
  await open(inOne, '1 approved, 1 waiting, 0 sent back');
  expect((await call(stranger, { action: 'mivtzaPause', id, classId: ONE, paused: true })).status).toBe(403); expect((await call(teacher, { action: 'mivtzaPause', id, classId: ONE, paused: true })).status).toBe(200);
  await expect(inOne.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 30000 }); await expect(inOne.locator('iframe')).toHaveCount(0); await shot(inOne, 'paused');
  expect((await call(teacher, { action: 'mivtzaPause', id, classId: ONE, paused: false })).status).toBe(200); await open(inOne, '1 approved, 1 waiting, 0 sent back');
  // His class is open now, so only the mivtza's own switch can stop him: the rebbi presses Pause on the Approvals page.
  await lock(ONE, false); await list(teacher, ONE); await teacher.locator('#mivtza').getByRole('button', { name: 'Pause for my class' }).click(); await expect(teacher.locator('#mivtza')).toContainText('Paused.', { timeout: 30000 }); await shot(teacher, 'rebbi-paused');
  await expect(inOne.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 30000 }); expect((await call(inOne, { action: 'open', id })).status, 'paused, class open').toBe(403); expect((await call(inOne, { action: 'open', id: other })).status, 'the class really is open').toBe(200);
  await teacher.locator('#mivtza').getByRole('button', { name: 'Open it again' }).click(); await expect(teacher.locator('#mivtza')).toContainText('Open for your class', { timeout: 30000 }); await open(inOne, '1 approved, 1 waiting, 0 sent back'); await lock(ONE, true);
  await save({ on: false }); await expect(inOne.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 30000 });
  await inOne.goto(SITE + '/'); await expect(inOne.locator('#lockedCard')).toBeVisible({ timeout: 45000 }); await expect(inOne.locator('#mivtzaPanel')).toBeHidden();
});
test('5. the same act in both classes counts once; undo, leaving a class and coming back lose and double nothing', async () => {
  const words = 'Same act in both', again = (cls: string, decision: string) => decide(cls, words, decision);
  const entry = { id: 'same-act', date: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), category: 'Help', text: words };
  const program = async () => { const d = (await call(owner, { action: 'mivtzaTotals', id })).data; return [d.total, d.twice]; };
  await save(); const start = (await nums(inTwo))[0], [all, twice] = await program(); // inTwo is A1, signed in to the first class since test 3
  expect((await call(inTwo, { action: 'approvalSubmit', id, entry })).status).toBe(200); expect(await again(ONE, 'approve')).toBe(200); expect((await nums(inTwo))[0]).toBe(start + 1);
  await signOut(inTwo); await signIn(inTwo, a1!, label(TWO));
  const sent = await call(inTwo, { action: 'approvalSubmit', id, entry }); expect(sent.status).toBe(200); expect(sent.data.entry.status, 'the other rebbi has not looked yet').toBe('pending');
  expect((await nums(inTwo))[0]).toBe(start + 1); expect(await again(TWO, 'approve')).toBe(200); expect((await nums(inTwo))[0]).toBe(start + 1); expect(await program()).toEqual([all + 1, twice + 1]);
  await inTwo.goto(`${SITE}/class-activities/mivtza.html`, { waitUntil: 'domcontentloaded' }); await expect(inside(inTwo).locator('li', { hasText: words })).toBeVisible({ timeout: 60000 }); await shot(inTwo, 'same-act-counted-once');
  // One rebbi takes it back: the other approval holds. Both take it back: gone. Approved again: back, once.
  expect(await again(ONE, 'undo')).toBe(200); expect((await nums(inTwo))[0]).toBe(start + 1); expect(await program()).toEqual([all + 1, twice]);
  expect(await again(TWO, 'undo')).toBe(200); expect((await nums(inTwo))[0]).toBe(start); expect(await program()).toEqual([all, twice]);
  expect(await again(ONE, 'approve')).toBe(200); expect(await again(TWO, 'approve')).toBe(200); expect(await program()).toEqual([all + 1, twice + 1]);
  // He leaves the first class (his place in this run's own temporary class is switched off, then on again).
  const studentId = (await acts(TWO)).find((s: any) => s.entries.some((e: any) => e.text === words)).studentId;
  const member = (on: boolean) => owner.evaluate(([c, s, v]) => (window as any).firebase.database().ref(`b3Games/workspaces/b3-2026/classes/${c}/members/${s}/active`).set(v), [ONE, studentId, on] as [string, string, boolean]);
  await member(false);
  try { expect((await nums(inTwo))[0]).toBe(start + 1); expect(await program()).toEqual([all + 1, twice + 1]); } finally { await member(true); }
  // The first class is taken out of the mivtza: closed there, and what was approved there still counts.
  await save({ classes: [TWO] }); expect((await call(inOne, { action: 'open', id })).status).toBe(403); expect((await nums(inTwo))[0]).toBe(start + 1); expect(await program()).toEqual([all + 1, twice + 1]);
  await save(); expect((await call(inOne, { action: 'open', id })).status).toBe(200); expect(await program()).toEqual([all + 1, twice + 1]);
});
