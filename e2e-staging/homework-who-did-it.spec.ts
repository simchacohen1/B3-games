import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, watchPage, signInStudent, signInAdult, FORBIDDEN_HOSTS } from './staging-common';
import { branchBuild } from './branch-build';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// #1663 Who did it?, on the REAL staging homework server (no mocks), with fresh fictional boys made for this run.
// The fictional teacher gives three homeworks (one past due, one given to only some boys); two boys really hand work in.
// Checked, as a teacher who never picked a view:
//   - Assignments opens on Who did it?; one row per boy, the homeworks oldest first; each mark is what the server says
//     (waiting, past due, not due yet, not given), with Done x/y per boy;
//   - looking saves nothing (only read calls are sent);
//   - a mark opens that boy's real work beside the grid: his hand-in, the instructions, the dates, Previous / Next boy;
//   - Mark done, Absent, Excused and Send back are saved by the server through the existing calls, and after a reload the grid
//     shows exactly what was saved: Done, Absent, Excused and Sent back each with its own mark;
//   - a name opens his whole history with the status filter, and Back comes to the grid;
//   - By assignment is still one tap away and remembered; nothing overlaps at laptop, small laptop and Chromebook sizes.
// Only the fictional teacher's own test homework is made (and deleted at the end, also when the test fails). No rules,
// functions, permissions, points or real records are touched.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="homework-who-did-it.spec.ts" -f students=5
// students=5 is required: fewer gives no fresh boys and the test skips itself (NOT VERIFIED).
const SITE = String(process.env.FTT_HWWDI_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HWWDI_PREVIEW must be a fun-torah-tools-staging address.');
const HW_SITE = 'https://fun-torah-tools-staging.web.app';
const BOYS_FILE = process.env.FTT_HWWDI_BOYS || '';
const SHOTS = process.env.FTT_HWWDI_SHOTS || path.join('staging-results', 'hwwdi-shots');
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF' && /^teacher\.alef@/.test(a.email));
const boys: { classId: string; boys: { id: string; name: string; passcode: string }[] } | null =
  BOYS_FILE && fs.existsSync(BOYS_FILE) ? JSON.parse(fs.readFileSync(BOYS_FILE, 'utf8')) : null;
test.skip(!SITE || !teacherAccount || !boys || boys.boys.length < 5, 'NOT VERIFIED: needs FTT_HWWDI_PREVIEW, fresh boys (students=5) and the fictional teacher');
test.setTimeout(420000);

const shot = async (page: Page, name: string) => { await page.mouse.move(2, 2); await page.waitForTimeout(500); return page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
const LIVE_SERVERS = FORBIDDEN_HOSTS.filter(h => /firebaseio|cloudfunctions|firebaseapp|firebasestorage/.test(h));
const namesLiveServer = (text: string) => { const t = text.toLowerCase(); return LIVE_SERVERS.some(h => t.includes(h)); };
// The main staging address may hold an older build, so every file on it comes from this run's own preview.
async function serveBranch(page: Page) {
  if (SITE === HW_SITE) return;   // no free preview place: branchBuild already gives this browser the branch's own pages
  await page.route(u => u.origin === HW_SITE, async r => {
    if (r.request().method() !== 'GET') return r.continue();
    const u = new URL(r.request().url());
    const resp = await r.fetch({ url: SITE + u.pathname + u.search }).catch(() => null);
    if (!resp || !resp.ok()) return r.continue();
    const type = resp.headers()['content-type'] || '';
    let body: Buffer;
    try { body = await resp.body(); } catch { return r.continue().catch(() => undefined); }
    if (!u.pathname.startsWith('/staging/') && /text|javascript|json/.test(type) && namesLiveServer(body.toString('utf8'))) throw new Error(u.pathname + ' on the branch preview still names a live server; refusing to serve it.');
    return r.fulfill({ status: 200, headers: { 'content-type': type, 'cache-control': 'no-store' }, body }).catch(() => undefined);
  });
}
const READS = ['authorizedClasses', 'teacherList', 'dmUnread', 'dmInbox', 'fileRead', 'instructionVoiceRead'];

test('Who did it? on the real server: opens first, honest marks, real work beside the grid, saved changes after a reload', async ({ browser: real }) => {
  const browser = await branchBuild(real, SITE);   // a preview address: unchanged; the main staging address: this branch's own build
  fs.mkdirSync(SHOTS, { recursive: true });
  const classId = boys!.classId, B = boys!.boys;
  const now = Date.now(), day = 86400000, stamp = now.toString(36).slice(-5);
  const T = (n: string) => n + ' · ' + stamp;
  const INSTR = 'Do pages 4 and 5. Show your work.';
  const tCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const t = await tCtx.newPage();
  const tw = await watchPage(t);
  await serveBranch(t);
  const sent: { action: string; classId: string }[] = [];
  t.on('request', r => {
    if (r.method() !== 'POST' || !/\/homeworkPortal$/.test(new URL(r.url()).pathname)) return;
    try { const b = JSON.parse(r.postData() || '{}'); sent.push({ action: String(b.action || ''), classId: String(b.classId || '') }); } catch { /* not JSON */ }
  });
  const id: Record<string, string> = {};
  const api = (body: any) => t.evaluate(async b => (window as any).HomeworkCommon.call(b, await (window as any).firebase.auth().currentUser.getIdToken()), { classId, ...body });
  async function boySubmits(boy: { id: string; name: string; passcode: string }, assignmentId: string, answer: string) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }), s = await ctx.newPage();
    try {
      const sw = await watchPage(s); await serveBranch(s);
      await signInStudent(s, { name: boy.name, passcode: boy.passcode, classId }, HW_SITE);
      await s.goto(HW_SITE + '/assignment-center/student.html', { waitUntil: 'domcontentloaded' });
      await expect(s.locator('[data-assignment-card="' + assignmentId + '"]')).toBeVisible({ timeout: 45000 });
      await s.evaluate(async b => { const ss = (k: string) => sessionStorage.getItem(k) || localStorage.getItem(k) || '';
        return (window as any).HomeworkCommon.call({ studentId: ss('b3Games_studentId'), studentName: ss('b3Games_studentName'), pin: ss('b3Games_classPin'),
          classId: ss('b3Games_studentClass'), ...b }); }, { action: 'submit', assignmentId, answer });
      expect(sw.productionRequests).toEqual([]);
    } finally { await ctx.close(); }
  }
  async function openTeacher() {
    for (let tries = 0; tries < 3; tries++) {
      await t.goto(HW_SITE + '/assignment-center/teacher.html?class=' + classId, { waitUntil: 'domcontentloaded' });
      if (await t.locator('#app').waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)) break;
    }
    await expect(t.locator('#app')).toBeVisible({ timeout: 15000 });
    await t.locator('#openAssignments').click();
  }
  const cell = (aid: string, boy: string) => t.locator(`#wdTable [data-assignment-id="${aid}"][data-boy="${boy}"]`);
  const total = (boy: string) => t.locator(`#wdTable tr[data-boy="${boy}"] td.wd-tot`);
  const panel = t.locator('#boyPanel');
  try {
    await signInAdult(t, teacherAccount!, HW_SITE);   // no saved view: a teacher who never picked one
    await t.getByText('Teacher Home').first().waitFor({ timeout: 30000 }).catch(() => undefined);
    await t.goto(HW_SITE + '/assignment-center/teacher.html?class=' + classId, { waitUntil: 'domcontentloaded' });
    await expect(t.locator('#app')).toBeVisible({ timeout: 45000 });
    await t.evaluate(() => { try { localStorage.removeItem('hwReportView'); } catch (e) { /* none */ } });
    await t.evaluate(async ({ cls, until }) => { await (window as any).firebase.database().ref('multiplayerCenter/workspaces/b3-2026/classes/' + cls + '/itemAccess/openUntil/homework').set(until); },
      { cls: classId, until: Date.now() + 60 * 60 * 1000 });
    const all = B.map(b => b.id);
    id.past = (await api({ action: 'create', title: T('Chumash past'), details: 'Fictional test homework.', studentIds: all,
      items: [{ type: 'other', note: 'Chumash' }], publishNow: true, assignedAt: now - 4 * day, dueAt: now - day })).id;
    id.wb = (await api({ action: 'create', title: T('Workbook 4-5'), details: INSTR, studentIds: all,
      items: [{ type: 'other', note: 'Pages 4 and 5' }], publishNow: true, assignedAt: now - 2 * 3600000, dueAt: now + 3 * day })).id;
    id.some = (await api({ action: 'create', title: T('Halacha some'), details: 'Fictional test homework.', studentIds: all.slice(0, 3),
      items: [{ type: 'other', note: 'Halacha' }], publishNow: true, assignedAt: now - 3600000, dueAt: now + 2 * day })).id;
    await boySubmits(B[0], id.wb, 'My pages 4 and 5, fictional hand-in.');
    await boySubmits(B[1], id.wb, 'Fictional hand-in from the second boy.');
    await boySubmits(B[1], id.past, 'Late, fictional.');

    // ---------- Opens on Who did it?, honest marks; looking saves nothing ----------
    const lookFrom = sent.length;
    await openTeacher();
    await expect(t.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true');
    await expect(t.locator('#wdTable tbody tr')).toHaveCount(B.length, { timeout: 30000 });   // one row per boy of the class
    const cols = await t.locator('#wdTable .wd-asg').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.assignmentId));
    expect(cols.filter(c => [id.past, id.wb, id.some].includes(String(c)))).toEqual([id.past, id.wb, id.some]);  // oldest first
    await expect(cell(id.wb, B[0].id)).toHaveAttribute('data-cell', 'waiting');
    await expect(cell(id.wb, B[2].id)).toHaveAttribute('data-cell', 'notdue');
    await expect(cell(id.past, B[0].id)).toHaveAttribute('data-cell', 'missing');
    await expect(cell(id.past, B[1].id)).toHaveAttribute('data-cell', 'waiting');
    await expect(cell(id.some, B[3].id)).toHaveCount(0);                               // not given to him: nothing to open
    await expect(t.locator(`#wdTable tr[data-boy="${B[3].id}"] .wd-none`)).not.toHaveCount(0);
    await expect(total(B[0].id)).toHaveText('0/3');
    await expect(total(B[3].id)).toHaveText('0/2');
    expect(await fits(t)).toBe(true);
    await shot(t, '01-opens-on-who-did-it');
    expect(sent.slice(lookFrom).filter(x => !READS.includes(x.action))).toEqual([]);

    // ---------- A mark opens his real work; Mark done through the existing check ----------
    await cell(id.wb, B[0].id).click();
    await expect(panel.locator('h2')).toHaveText(B[0].name);
    await expect(panel).toContainText('My pages 4 and 5, fictional hand-in.');
    await expect(t.locator('#wdFacts')).toContainText('Due');
    await t.locator('#wdFacts summary').click();
    await expect(t.locator('#wdFacts')).toContainText(INSTR);
    expect(await fits(t)).toBe(true);
    await shot(t, '02-mark-opens-his-hand-in');
    expect(await overlapsAtEverySize(t)).toEqual([]);
    await t.setViewportSize({ width: 1366, height: 768 });
    await t.locator('#wdNextBoy').click();
    await expect(panel.locator('h2')).toHaveText(B[1].name);
    await expect(panel).toContainText('Fictional hand-in from the second boy.');
    await t.locator('#wdPrevBoy').click();
    await expect(panel.locator('h2')).toHaveText(B[0].name);
    await panel.locator('button', { hasText: '✓ Mark done' }).first().click();
    await expect(cell(id.wb, B[0].id)).toHaveAttribute('data-cell', 'done', { timeout: 30000 });
    await expect(total(B[0].id)).toHaveText('1/3');

    // ---------- Send back (Sent back), Absent and Excused, each through the server ----------
    await cell(id.wb, B[1].id).click();
    await expect(panel.locator('h2')).toHaveText(B[1].name);
    await panel.getByRole('button', { name: 'Send back to ' + B[1].name }).click();
    await panel.getByLabel('Note for ' + B[1].name).fill('Page 5 is missing.');
    await panel.getByRole('button', { name: 'Send back to ' + B[1].name + ' with this note' }).click();
    await expect(cell(id.wb, B[1].id)).toHaveAttribute('data-cell', 'returned', { timeout: 30000 });
    await cell(id.past, B[2].id).click();
    await panel.locator('[data-excuse="absent"]').click();
    await expect(cell(id.past, B[2].id)).toHaveAttribute('data-cell', 'absent', { timeout: 30000 });
    await cell(id.past, B[3].id).click();
    await panel.locator('[data-excuse="excused"]').click();
    await expect(cell(id.past, B[3].id)).toHaveAttribute('data-cell', 'excused', { timeout: 30000 });
    await t.locator('#wdBack').click();
    await expect(panel).toHaveCount(0);

    // ---------- After a reload: exactly what the server saved ----------
    await openTeacher();
    await expect(t.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true');
    await expect(cell(id.wb, B[0].id)).toHaveAttribute('data-cell', 'done', { timeout: 30000 });
    await expect(cell(id.wb, B[1].id)).toHaveAttribute('data-cell', 'returned');
    await expect(cell(id.past, B[2].id)).toHaveAttribute('data-cell', 'absent');
    await expect(cell(id.past, B[3].id)).toHaveAttribute('data-cell', 'excused');
    await expect(cell(id.past, B[4].id)).toHaveAttribute('data-cell', 'missing');
    await expect(total(B[0].id)).toHaveText('1/3');
    await expect(total(B[2].id)).toHaveText('0/2');     // Absent is left out of y
    await expect(total(B[3].id)).toHaveText('0/1');     // Excused left out; the homework not given to him too
    await shot(t, '03-after-reload-saved-marks');
    expect(await overlapsAtEverySize(t)).toEqual([]);
    await t.setViewportSize({ width: 1366, height: 768 });

    // ---------- A name: his whole history with the filter; Back to the grid ----------
    await t.locator(`#wdTable tr[data-boy="${B[0].id}"] .wd-name`).click();
    await expect(t.locator('#oneStudentHeading')).toHaveText(B[0].name);
    const rows = t.locator('#oneStudent table tbody tr');
    await expect(rows.filter({ hasText: stamp })).toHaveCount(3);
    const f = t.locator('#studentStatusFilter');
    await f.selectOption('done');
    await expect(rows.filter({ hasText: stamp })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'Workbook 4-5' })).toHaveCount(1);
    await f.selectOption('missing');
    await expect(rows.filter({ hasText: 'Chumash past' })).toHaveCount(1);
    expect(await fits(t)).toBe(true);
    await shot(t, '04-name-opens-his-history-filtered');
    await t.locator('#screenStudent .backReports').click();
    await expect(t.locator('#wdTable')).toBeVisible();

    // ---------- By assignment still there, and remembered ----------
    await t.locator('#viewAssignments').click();
    await expect(t.locator('[data-assignment-id="' + id.wb + '"] .track-tile[data-boy="' + B[0].id + '"]')).toBeVisible({ timeout: 30000 });
    await openTeacher();
    await expect(t.locator('#viewAssignments')).toHaveAttribute('aria-pressed', 'true');
    await shot(t, '05-by-assignment-remembered');
    await t.locator('#viewMatrix').click();
    await expect(t.locator('#wdTable')).toBeVisible();

    expect(sent.filter(x => x.classId && x.classId !== classId)).toEqual([]);
    expect(tw.productionRequests).toEqual([]);
    expect(tw.pageErrors).toEqual([]);
  } finally {
    if (!/assignment-center\/teacher\.html/.test(t.url())) await openTeacher().catch(() => undefined);
    for (const k of Object.keys(id)) await api({ action: 'deletePermanently', assignmentId: id[k], confirm: true }).catch(() => undefined);
    await tCtx.close();
  }
});
