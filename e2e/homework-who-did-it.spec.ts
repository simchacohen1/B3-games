import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from './helpers/overlap-detector';

// Assignments "Who did it?" grid (draft, Dec 2026): rows = boys, columns = assignments oldest first under the day
// they were given, one mark per cell from the page's own status rules. A cell opens that boy's real work on that
// assignment beside the grid (Mark done, Absent / Excused, Previous / Next boy); a name opens his page with a status
// filter; closing keeps the grid where it was. Every change goes through the existing server calls and the grid then
// shows the saved status from the server. Local and synthetic: page files from disk, Firebase and the Homework server
// mocked with fictional boys. No network, no real classes.
const ROOT = process.env.FTT_ROOT || path.join(__dirname, '..'); // FTT_ROOT: run a copy of this spec from the shared Playwright folder
const HOST = 'https://fun-torah-tools-staging.web.app';
const DAY = 86400000;
const STUB = /teacher-page-guard\.js|b3-loading\.js|domain-redirect\.js|guest-mode\.js|owner-teacher-view\.js|back-nav\.js|\/vendor\/firebase\//;
const SHOTS = process.env.FTT_WHODIDIT_SHOTS;
type Rec = Record<string, any>;

const NAMES = ['Avi Fictional', 'Beni Sample', 'Chaim Example', 'Dovid Testman', 'Eli Placeholder', 'Feivel Demo', 'Gedalya Mock', 'Hershel Sample', 'Itzik Fictional', 'Yossi Example', 'Kalman Demo', 'Levi Testman'];
function rec(name: string, status: string, extra: Rec = {}) {
  return { name, status, late: false, answer: '', progress: 0, submittedAt: null, feedback: '', stars: null, itemsDone: {}, completedAt: null,
    updatedAt: null, messages: [], files: [], teacherDone: null, ...extra };
}
function world() {
  const now = Date.now();
  const students: Rec = {}; NAMES.forEach((n, i) => { students['b' + i] = { name: n }; });
  const ids = Object.keys(students);
  // status code per boy: d done, s submitted, m missing (past due, not started), p partial, r returned, n not started (not due),
  // a absent, e excused, x not given, u unknown status
  const plan: [string, string, number, number | null, string, Rec?][] = [
    ['h1', 'Chumash perek 1', 13, -10, 'dddddmddaddd'],
    ['h2', 'Mishnayos 2 mishnayos', 12, -9, 'ddsddmdedddd'],
    ['h3', 'Workbook page 4', 11, -8, 'ddddpmdddrdd', { items: [{ id: 'i1', type: 'other', note: 'Page 4' }, { id: 'i2', type: 'other', note: 'Page 5' }] }],
    ['h4', 'Write two lines', 9, -6, 'dddddmdddxdd'],
    ['h5', 'Posuk practice', 8, -5, 'dsdddmddddud'],
    ['h6', 'Chumash perek 2', 6, -3, 'ddddddddadds'],
    ['h7', 'Halacha review', 5, -2, 'ddrddmdddddd'],
    ['h8', 'Workbook page 6', 3, -1, 'dddsdmdddedd'],
    ['h9', 'Mishnayos review', 2, 2, 'dnnndndnndnd'],
    ['h10', 'Chumash perek 3', 1, 3, 'nnnnsnnnnnnn'],
  ];
  const assignments = plan.map(([id, title, ago, due, codes, extra]) => {
    const st: Rec = {};
    ids.forEach((sid, i) => {
      const c = codes[i], n = students[sid].name;
      if (c === 'x') return;
      st[sid] = c === 'd' ? rec(n, 'approved', { completedAt: now - (ago - 1) * DAY })
        : c === 's' ? rec(n, 'submitted', { submittedAt: now - DAY, answer: 'I did it' })
        : c === 'm' ? rec(n, 'assigned', { late: true })
        : c === 'p' ? rec(n, 'in_progress', { itemsDone: { i1: now - DAY } })
        : c === 'r' ? rec(n, 'returned', { feedback: 'Please fix line 2' })
        : c === 'a' ? rec(n, 'assigned', { excused: 'absent' })
        : c === 'e' ? rec(n, 'assigned', { excused: 'excused' })
        : c === 'u' ? rec(n, 'mystery-status')
        : rec(n, 'assigned');
    });
    return { id, type: 'other', label: 'homework', title, details: 'Fictional instructions for ' + title + '.', subject: '', assignedAt: now - ago * DAY, dueAt: due == null ? null : now + due * DAY,
      targetAmount: null, targetUnit: '', publicationState: 'published', createdAt: now - ago * DAY, publishedAt: now - ago * DAY, items: [], autoDone: false, instructionVoice: false,
      ownedByMe: true, counts: {}, ...(extra || {}), students: st };
  });
  return { students, assignments };
}

async function openPage(page: Page, w: Rec, calls: Rec[]) {
  await page.addInitScript(() => {
    const user = { uid: 'fictional-teacher', email: 'teacher@fictional.test', getIdToken: async () => 'fixture', getIdTokenResult: async () => ({ claims: {} }) };
    const authI = { currentUser: user, onAuthStateChanged(cb: (u: unknown) => void) { setTimeout(() => cb(user), 0); return () => undefined; }, signOut: async () => undefined };
    const authF: any = () => authI; authF.GoogleAuthProvider = function () {};
    const apps: unknown[] = [];
    (window as any).firebase = { apps, initializeApp(o: unknown) { apps.push(o); }, auth: authF, database() { return { ref: () => ({ once: async () => ({ val: () => null }) }) }; } };
  });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/homeworkPortal')) {
      const b = route.request().postDataJSON(); calls.push(b);
      let r: Rec = { ok: true };
      const one = () => w.assignments.find((a: Rec) => a.id === b.assignmentId).students[b.studentId];
      if (b.action === 'authorizedClasses') r = { ok: true, classes: [{ id: 'TEST-WDI', name: 'Fictional Class' }] };
      else if (b.action === 'teacherList') r = { ok: true, students: w.students, assignments: w.assignments, messages: {}, features: { instructionVoice: true, simpleAssignments: true, files: true, sendBack: true } };
      else if (b.action === 'markComplete') { const s = one(); if (b.done === false) Object.assign(s, { status: 'assigned', teacherDone: null }); else Object.assign(s, { status: 'approved', late: false, completedAt: Date.now(), teacherDone: { at: Date.now(), note: b.note || '' } }); }
      else if (b.action === 'approve') { const s = one(); Object.assign(s, { status: 'approved', late: false, completedAt: Date.now(), feedback: b.feedback || '', stars: b.stars || null }); }
      else if (b.action === 'markExcused') { const s = one(); if (b.why) s.excused = b.why; else delete s.excused; }
      else if (b.action === 'dmUnread') r = { ok: true, unread: 0 };
      else if (b.action === 'dmInbox') r = { ok: true, contacts: [], unread: 0 };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r) });
    }
    if (u.origin === HOST) {
      const p = decodeURIComponent(u.pathname);
      if (STUB.test(p)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
      if (p.endsWith('/firebase-config.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.B3_FIREBASE_CONFIG={projectId:"fun-torah-tools-staging"};' });
      if (p.endsWith('/class-confirm-gate.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.B3ClassGate={choose:async o=>o.ids[0]};' });
      const f = path.join(ROOT, p);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ status: 200, path: f });
      return route.fulfill({ status: 404, body: '' });
    }
    return route.abort();
  });
  await page.goto(HOST + '/assignment-center/teacher.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toBeVisible();
}
const fitsOneScreen = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
const cell = (page: Page, aid: string, boy: string) => page.locator(`#wdTable [data-assignment-id="${aid}"][data-boy="${boy}"]`);
const shot = async (page: Page, name: string) => { if (SHOTS) { await page.mouse.move(2, 2); await page.screenshot({ path: path.join(SHOTS, name) }); } };

test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough for this page');

test('Who did it?: boys by assignments, honest marks and totals, fits one screen, nothing overlaps', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const w = world(), calls: Rec[] = [];
  await openPage(page, w, calls);
  await page.locator('#openAssignments').click();
  await expect(page.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true'); // a teacher who never picked: Who did it? first
  await expect(page.locator('#wdTable tbody tr')).toHaveCount(12);
  // Only the columns that fit, newest by default, oldest of them on the left; Earlier brings older ones.
  const shown = await page.locator('#wdTable .wd-asg').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.assignmentId));
  expect(shown.length).toBeGreaterThanOrEqual(5);
  expect(shown[shown.length - 1]).toBe('h10');
  // Each mark as the page decides it.
  await expect(cell(page, 'h8', 'b5')).toHaveAttribute('data-cell', 'missing');
  await expect(cell(page, 'h8', 'b3')).toHaveAttribute('data-cell', 'waiting');
  await expect(cell(page, 'h8', 'b9')).toHaveAttribute('data-cell', 'excused');
  await expect(cell(page, 'h6', 'b8')).toHaveAttribute('data-cell', 'absent');
  await expect(cell(page, 'h9', 'b1')).toHaveAttribute('data-cell', 'notdue'); // not due yet: never missing
  await expect(cell(page, 'h7', 'b2')).toHaveAttribute('data-cell', 'returned');
  await expect(cell(page, 'h8', 'b0')).toHaveAttribute('aria-label', 'Avi Fictional · Workbook page 6: Done');
  await expect(page.locator('#wdTable .wd-policy, .wd-policy')).toContainText('Absent, Excused, Not given to him and Status not known are left out');
  expect(await fitsOneScreen(page)).toBe(true);
  await shot(page, '01-who-did-it-grid.png');
  // The fixed headings and the Class total never sit on a boy's row: at the top the first boy is fully below the headings,
  // and scrolled to the end the last boy is fully above the Class total.
  const edges = async () => page.evaluate(() => {
    const wrap = document.getElementById('wdWrap')!, rows = wrap.querySelectorAll('tbody tr');
    return { head: wrap.querySelector('thead')!.getBoundingClientRect().bottom, foot: wrap.querySelector('tfoot')!.getBoundingClientRect().top,
      first: rows[0].getBoundingClientRect(), last: rows[rows.length - 1].getBoundingClientRect() };
  });
  let e = await edges();
  expect(e.first.top).toBeGreaterThanOrEqual(e.head - 0.5);
  await page.locator('#wdWrap').evaluate(w => { w.scrollTop = w.scrollHeight; });
  e = await edges();
  expect(e.last.bottom).toBeLessThanOrEqual(e.foot + 0.5);
  expect(e.last.top).toBeGreaterThanOrEqual(e.head - 0.5);
  await shot(page, '01b-grid-scrolled-to-last-boy.png');
  await page.locator('#wdWrap').evaluate(w => { w.scrollTop = 0; });
  // The whole cell carries the status colour; the symbol stays inside it.
  await expect(page.locator('#wdTable td.wd-t-done').first()).toHaveCSS('background-color', 'rgb(228, 245, 233)');
  await expect(page.locator('#wdTable td.wd-t-missing').first()).toHaveCSS('background-color', 'rgb(253, 230, 230)');
  await expect(page.locator('#wdTable td.wd-t-notdue').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.locator('#wdEarlier').click();
  await expect(page.locator('#wdTable .wd-asg').first()).toHaveAttribute('data-assignment-id', 'h1');
  await expect(cell(page, 'h3', 'b4')).toHaveAttribute('data-cell', 'partial');
  await expect(cell(page, 'h4', 'b9')).toHaveCount(0); // not given to him: a dash, nothing to open
  await expect(page.locator('#wdTable tr[data-boy="b9"] .wd-none')).not.toHaveCount(0);
  await expect(cell(page, 'h5', 'b10')).toHaveAttribute('data-cell', 'unknown');
  // Row total for Feivel (b5): done of counted only.
  const feivel = page.locator('#wdTable tr[data-boy="b5"] td.wd-tot');
  await expect(feivel).toHaveText(/^\d+\/\d+$/);
  await shot(page, '02-who-did-it-earlier.png');
  expect(await overlapsAtEverySize(page)).toEqual([]);
  // By assignment stays one tap away, and the teacher's own pick is remembered on this device.
  await page.locator('#viewAssignments').click();
  await expect(page.locator('#asgTabs')).toBeVisible();
  await page.reload();
  await page.locator('#openAssignments').click();
  await expect(page.locator('#viewAssignments')).toHaveAttribute('aria-pressed', 'true');
  await shot(page, '06-by-assignment-still-there.png');
  await page.locator('#viewMatrix').click();
  await page.reload();
  await page.locator('#openAssignments').click();
  await expect(page.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true');
  expect(calls.some(c => !['authorizedClasses', 'teacherList', 'dmUnread', 'dmInbox'].includes(c.action))).toBe(false); // looking saves nothing
});

test('a cell opens his real work; Mark done and Absent go through the server and the grid shows what was saved', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const w = world(), calls: Rec[] = [];
  await openPage(page, w, calls);
  await page.locator('#openAssignments').click();
  await cell(page, 'h8', 'b5').click();
  const panel = page.locator('#boyPanel');
  await expect(panel.locator('h2')).toHaveText('Feivel Demo');
  await expect(panel).toContainText('Workbook page 6');
  await expect(page.locator('#wdFacts')).toContainText('Due');
  await expect(page.locator('#wdFacts summary')).toHaveText('Instructions');
  await expect(panel.locator('[data-excuse="absent"]')).toBeVisible();
  await expect(cell(page, 'h8', 'b5')).toHaveClass(/wd-sel/);
  expect(await fitsOneScreen(page)).toBe(true);
  await shot(page, '03-cell-opens-his-work.png');
  expect(await overlapsAtEverySize(page)).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 768 });
  // Back, Previous and Next sit on one line.
  const navTops = await page.locator('.wd-panel-nav button').evaluateAll(bs => bs.map(x => Math.round(x.getBoundingClientRect().top)));
  expect(new Set(navTops).size).toBe(1);
  // Next boy on the same assignment.
  await page.locator('#wdNextBoy').click();
  await expect(panel.locator('h2')).toHaveText('Gedalya Mock');
  await page.locator('#wdPrevBoy').click();
  await expect(panel.locator('h2')).toHaveText('Feivel Demo');
  // Absent: saved by the server, then the grid shows it.
  await panel.locator('[data-excuse="absent"]').click();
  await expect.poll(() => calls.filter(c => c.action === 'markExcused').length).toBe(1);
  expect(calls.find(c => c.action === 'markExcused')).toMatchObject({ assignmentId: 'h8', studentId: 'b5', why: 'absent', classId: 'TEST-WDI' });
  await expect(cell(page, 'h8', 'b5')).toHaveAttribute('data-cell', 'absent');
  await page.locator('#wdBack').click();
  await expect(page.locator('#boyPanel')).toHaveCount(0);
  // Mark done on a waiting cell, through the existing check panel (it sends the existing approve call).
  await cell(page, 'h8', 'b3').click();
  await page.locator('#boyPanel button', { hasText: '✓ Mark done' }).first().click();
  await expect.poll(() => calls.filter(c => c.action === 'approve' || c.action === 'markComplete').length).toBe(1);
  expect(calls.find(c => c.action === 'approve' || c.action === 'markComplete')).toMatchObject({ assignmentId: 'h8', studentId: 'b3', classId: 'TEST-WDI' });
  await expect(cell(page, 'h8', 'b3')).toHaveAttribute('data-cell', 'done');
  await shot(page, '04-saved-status-in-grid.png');
  // Back keeps the grid where it was: in a short window the grid scrolls inside its box.
  await page.locator('#wdBack').click();
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.locator('#wdWrap').evaluate(e => { e.scrollTop = 40; e.dispatchEvent(new Event('scroll')); });
  expect(await page.locator('#wdWrap').evaluate(e => e.scrollTop)).toBe(40);
  await cell(page, 'h7', 'b2').click();
  await page.locator('#wdNextBoy').click();
  await page.locator('#wdBack').click();
  await expect(page.locator('#boyPanel')).toHaveCount(0);
  expect(await page.locator('#wdWrap').evaluate(e => e.scrollTop)).toBe(40);
});

test('a name opens his page with a status filter, and ← Assignments comes back to the grid', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const w = world(), calls: Rec[] = [];
  await openPage(page, w, calls);
  await page.locator('#openAssignments').click();
  await page.locator('#wdTable tr[data-boy="b5"] .wd-name').click();
  await expect(page.locator('#oneStudentHeading')).toHaveText('Feivel Demo');
  const f = page.locator('#studentStatusFilter');
  await expect(f).toBeVisible();
  await f.selectOption('missing');
  const rows = page.locator('#oneStudent table tbody tr');
  await expect(rows).not.toHaveCount(0);
  for (const r of await rows.all()) await expect(r.locator('.wd-ic')).toHaveClass(/wd-missing/);
  await shot(page, '05-boy-page-filter.png');
  expect(await fitsOneScreen(page)).toBe(true);
  // One of his assignments opens beside the grid with "← Back to Feivel".
  await rows.first().locator('button.link').click();
  await expect(page.locator('#backToStudent')).toBeVisible();
  await page.locator('#backToStudent').click();
  await expect(f).toHaveValue('missing');
  await page.locator('#screenStudent .backReports').click();
  await expect(page.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#wdTable')).toBeVisible();
});
