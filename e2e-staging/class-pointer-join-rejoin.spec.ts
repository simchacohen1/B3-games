import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Class Pointer join, leave and rejoin (PR #1453: the join server reads only the small class fields, not the whole class).
// A teacher starts a whiteboard lesson and shares it; five fresh fictional boys:
//   1. boys 1-3 join at the start;                  4. boy 1 goes to another page and comes back;
//   2. boy 2 closes his page, then signs in again;  5. boys 4 and 5 join late (a minute later);
//   3. boy 3 reloads his page;                      6. boy 4 reloads twice in a row.
// After every step each boy must be admitted by the teacher's page, see the lesson and follow it (the teacher's lines reach
// him), every join ticket the server gave must be a success, and the teacher's page must list exactly the boys still in.
// Run on GitHub (Staging browser tests, students=5): FTT_CPJOIN_PREVIEW / _BOYS / _SHOTS are filled in by the run.
const SITE = String(process.env.FTT_CPJOIN_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CPJOIN_PREVIEW must be a fun-torah-tools-staging address.');
const BOYS_FILE = String(process.env.FTT_CPJOIN_BOYS || '');
const FRESH: { classId: string; boys: { id: string; name: string; passcode: string }[] } | null =
  BOYS_FILE && fs.existsSync(BOYS_FILE) ? JSON.parse(fs.readFileSync(BOYS_FILE, 'utf8')) : null;
const CLASS = FRESH?.classId || '';
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use the temporary class only, never a shared one.');
const SHOTS = process.env.FTT_CPJOIN_SHOTS || path.join('staging-results', 'cp-join-rejoin-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const teacherAccount = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const boys = FRESH ? FRESH.boys.slice(0, 5) : [];
test.skip(!SITE || !teacherAccount || boys.length < 5 || !CLASS, 'NOT RUN: needs the preview, the staging credentials and 5 fresh boys in a temporary class (students=5).');
test.setTimeout(25 * 60 * 1000);
test.use({ actionTimeout: 60000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }).catch(() => undefined); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });

// Every call a page makes to the join server: which action, and the answer's status.
type Call = { who: string; action: string; status: number; ms: number };
const calls: Call[] = [];
function watchJoin(page: Page, who: string) {
  page.on('request', req => {
    if (!/classPointerShareAuth/.test(req.url()) || req.method() !== 'POST') return;
    let action = ''; try { action = JSON.parse(req.postData() || '{}').action || ''; } catch { action = '?'; }
    if (!/^join/.test(action)) return;
    const row: Call = { who, action, status: 0, ms: Date.now() }; calls.push(row);
    req.response().then(r => { row.status = r?.status() || -1; row.ms = Date.now() - row.ms; }, () => { row.status = -1; });
  });
}

async function newPage(browser: Browser, who: string) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  watchJoin(page, who);
  return page;
}

async function signInBoy(page: Page, boy: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await page.locator('#studentNameInput').fill(boy.name);
  await page.locator('#classPinInput').fill(boy.passcode);
  await page.locator('#studentSignInBtn').click();
  await expect(page.locator('#studentBar:not(.hidden)')).toBeVisible({ timeout: 60000 });
}

const connState = (page: Page) => page.evaluate(() => (window as any).ClassPointerConn?.state() || null).catch(() => null);
const strokesOn = (page: Page) => page.evaluate(() => { const b = (window as any).ClassPointerBridge; return b && b.highlights ? b.highlights().length : -1; }).catch(() => -2);
// The boy sees the teacher's lesson as a live picture (a video on his page). A small fingerprint of the current picture:
// null while no picture is playing. When the teacher draws, the fingerprint changes: he follows the lesson.
const picture = (page: Page) => page.evaluate(() => {
  const v = Array.from(document.querySelectorAll('video')).find(x => (x as HTMLVideoElement).srcObject && (x as HTMLVideoElement).videoWidth > 0) as HTMLVideoElement | undefined;
  if (!v || v.paused) return null;
  const c = document.createElement('canvas'); c.width = 96; c.height = 54;
  const g = c.getContext('2d')!; g.drawImage(v, 0, 0, 96, 54);
  const d = g.getImageData(0, 0, 96, 54).data; let h = 0;
  for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + 7 * d[i + 1] + 13 * d[i + 2]) % 1000000007;
  return String(h);
}).catch(() => null);
const inLesson = (teacher: Page) => teacher.evaluate(() => {
  const p = (window as any).ClassPointerBridge?.presence?.();
  // One line per boy, like the teacher's own list (an old closed connection of the same boy is not a second boy).
  return p ? Array.from(new Set(Array.from(p.values()).map((e: any) => e.studentId).filter(Boolean))).sort() : [];
}).catch(() => [] as string[]);

// Admitted by the teacher's page, connection open, and the teacher's lesson picture is playing on his page.
async function expectInLesson(page: Page, label: string) {
  const t0 = Date.now();
  await expect.poll(async () => { const s = await connState(page); return !!(s && s.admitted && s.open && s.conn === 'ok'); },
    { timeout: 120000, message: label + ': admitted into the lesson' }).toBe(true);
  const admittedMs = Date.now() - t0;
  await expect(page.getByText('Your teacher’s lesson').first(), label + ': sees the lesson').toBeVisible({ timeout: 60000 });
  await expect.poll(() => picture(page), { timeout: 60000, message: label + ': the lesson picture is playing' }).not.toBeNull();
  return admittedMs;
}

test('boys join, leave, reload, rejoin and join late: every join works and follows the lesson', async ({ browser }) => {
  const results: Record<string, unknown> = { classId: CLASS, steps: [] as unknown[] };
  const step = (name: string, data: Record<string, unknown>) => { (results.steps as unknown[]).push({ name, ...data }); console.log('STEP', name, JSON.stringify(data)); };

  // Teacher: a whiteboard lesson, shared with the boys.
  const teacher = await newPage(browser, 'teacher');
  await teacher.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await teacher.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await teacher.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacherAccount!.email, password: teacherAccount!.password });
  await teacher.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await teacher.locator('.cp-source-tile[data-source="openWhiteboard"]').click({ timeout: 60000 });
  await expect.poll(() => teacher.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 180000 }).toBe(true);
  const openCheck = teacher.locator('#cpOpenCheckOpen');
  if (await openCheck.isVisible({ timeout: 8000 }).catch(() => false)) await openCheck.click();
  await teacher.locator('#cpBoardShare').click({ timeout: 30000 }).catch(() => undefined);
  await teacher.waitForTimeout(2000);
  let lines = 0;
  const draw = async () => {
    const box = (await teacher.locator('#stage').boundingBox())!;
    await teacher.locator('#fttAnnotate button[data-tool="pen"]').click().catch(() => undefined);
    const y = box.y + box.height * (0.2 + lines * 0.12);
    await teacher.mouse.move(box.x + box.width * 0.2, y); await teacher.mouse.down();
    for (let i = 1; i <= 12; i++) await teacher.mouse.move(box.x + box.width * (0.2 + i * 0.05), y + (i % 3) * 8);
    await teacher.mouse.up();
    lines += 1;
    await expect.poll(() => strokesOn(teacher), { timeout: 15000, message: 'the teacher’s line is on his board' }).toBeGreaterThanOrEqual(lines);
  };
  await draw();
  await shot(teacher, 'teacher-lesson-started-line-1');

  const pages: (Page | null)[] = [null, null, null, null, null];
  const ids = boys.map(b => b.id);
  const expectRoster = async (label: string, want: number[]) => {
    const wanted = want.map(i => ids[i]).sort();
    await expect.poll(() => inLesson(teacher), { timeout: 120000, message: label + ': the teacher’s page lists exactly the boys in the lesson' }).toEqual(wanted);
  };
  // Not part of the join check (this PR does not touch it): how long the teacher's list keeps a boy after he left. Recorded only.
  const observeGone = async (i: number) => {
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) { if (!(await inLesson(teacher)).includes(ids[i])) return Math.round((Date.now() - t0) / 1000) + ' s'; await teacher.waitForTimeout(1000); }
    return 'still listed after 90 s';
  };
  // The teacher draws a line; every boy in `who` must see his lesson picture change (he follows the lesson live).
  const drawAndFollow = async (who: number[], label: string) => {
    const before = await Promise.all(who.map(i => picture(pages[i]!)));
    await draw();
    for (const [k, i] of who.entries())
      await expect.poll(() => picture(pages[i]!), { timeout: 30000, message: label + ': boy ' + (i + 1) + ' sees the teacher’s new line' }).not.toBe(before[k]);
  };

  // 1. Boys 1-3 join at the start.
  await Promise.all([0, 1, 2].map(async i => { pages[i] = await newPage(browser, 'boy' + (i + 1)); await signInBoy(pages[i]!, boys[i]); }));
  const startMs = await Promise.all([0, 1, 2].map(i => expectInLesson(pages[i]!, 'boy ' + (i + 1) + ' at the start')));
  await expectRoster('start', [0, 1, 2]);
  await drawAndFollow([0, 1, 2], 'start');
  step('boys 1-3 join at the start and follow a new line', { admittedMs: startMs });
  await shot(teacher, 'teacher-3-boys-in'); await shot(pages[0]!, 'boy1-follows-lesson');

  // 2. Boy 2 closes his page (leaves), then signs in again on a fresh page.
  await pages[1]!.context().close(); pages[1] = null;
  step('boy 2 leaves (closes his page)', { teacherListDropsHimAfter: await observeGone(1) });
  pages[1] = await newPage(browser, 'boy2-again'); await signInBoy(pages[1], boys[1]);
  step('boy 2 rejoins after leaving', { admittedMs: await expectInLesson(pages[1], 'boy 2 rejoined') });
  await expectRoster('boy 2 back', [0, 1, 2]);
  await shot(pages[1], 'boy2-rejoined-in-lesson');

  // 3. Boy 3 reloads his page.
  await pages[2]!.reload({ waitUntil: 'domcontentloaded' });
  step('boy 3 reloads', { admittedMs: await expectInLesson(pages[2]!, 'boy 3 after reload') });
  await expectRoster('boy 3 reloaded', [0, 1, 2]);
  await shot(pages[2]!, 'boy3-after-reload-in-lesson');

  // 4. Boy 1 goes to another page and comes back to his home page.
  await pages[0]!.goto(SITE + '/daily-checklist/index.html', { waitUntil: 'domcontentloaded' });
  step('boy 1 on another page', { teacherListDropsHimAfter: await observeGone(0) });
  await pages[0]!.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  step('boy 1 leaves to another page and comes back', { admittedMs: await expectInLesson(pages[0]!, 'boy 1 came back') });
  await expectRoster('boy 1 back', [0, 1, 2]);

  // The teacher draws again: the three boys who left / reloaded follow it.
  await drawAndFollow([0, 1, 2], 'after leaving and reloading');
  await shot(pages[1]!, 'boy2-after-rejoin-follows-line-2');

  // 5. Boys 4 and 5 join late.
  await teacher.waitForTimeout(60000);
  await Promise.all([3, 4].map(async i => { pages[i] = await newPage(browser, 'boy' + (i + 1)); await signInBoy(pages[i]!, boys[i]); }));
  step('boys 4-5 join late', { admittedMs: await Promise.all([3, 4].map(i => expectInLesson(pages[i]!, 'boy ' + (i + 1) + ' joined late'))) });
  await expectRoster('all five', [0, 1, 2, 3, 4]);
  await shot(pages[3]!, 'boy4-joined-late-in-lesson');

  // 6. Boy 4 reloads twice in a row.
  await pages[3]!.reload({ waitUntil: 'domcontentloaded' });
  await pages[3]!.waitForTimeout(1500);
  await pages[3]!.reload({ waitUntil: 'domcontentloaded' });
  step('boy 4 reloads twice in a row', { admittedMs: await expectInLesson(pages[3]!, 'boy 4 after two reloads') });

  // Last line: every boy follows it, and the teacher lists all five.
  await drawAndFollow([0, 1, 2, 3, 4], 'end');
  await expectRoster('end', [0, 1, 2, 3, 4]);
  await shot(teacher, 'teacher-all-5-boys-in');
  await shot(pages[3]!, 'boy4-after-two-reloads-follows-last-line');
  await shot(pages[4]!, 'boy5-late-follows-last-line');

  // Every join call the server answered was a success.
  await teacher.waitForTimeout(3000);
  const byAction: Record<string, { calls: number; ok: number; other: number[] }> = {};
  for (const c of calls) {
    const row = byAction[c.action] ||= { calls: 0, ok: 0, other: [] };
    row.calls += 1; if (c.status === 200) row.ok += 1; else row.other.push(c.status);
  }
  results.joinCalls = byAction;
  results.joinIssueMs = calls.filter(c => c.action === 'joinIssue' && c.status === 200).map(c => c.ms);
  fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 1));
  console.log('JOIN CALLS', JSON.stringify(byAction), 'ISSUE MS', JSON.stringify(results.joinIssueMs));
  expect(byAction.joinIssue?.calls || 0, 'the boys asked for join tickets').toBeGreaterThanOrEqual(9);
  for (const [action, row] of Object.entries(byAction)) expect(row.other, action + ': every answer was a success').toEqual([]);
});
