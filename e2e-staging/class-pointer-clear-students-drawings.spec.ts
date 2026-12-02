import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Class Pointer: the one-tap "Clear all students' drawings" button on the teacher's top bar (and the same choice in the
// ⋯ menu). Two boys draw on the teacher's shared whiteboard, on two different pages. One tap must remove every student
// mark on every page, on the teacher's screen and on each boy's screen, while the teacher's own mark stays.
// Runs on a preview channel of fun-torah-tools-staging in the session's own temporary class, never TEST-ALEF / TEST-BEIS.
//   FTT_CLEAR_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
//   FTT_STAGING_CREDENTIALS_FILE=<the ignored staging/test-credentials.local.json>
const SITE = String(process.env.FTT_CLEAR_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CLEAR_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_CLEAR_SHOTS || path.join('staging-results', 'clear-students-drawings-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as ({ email: string; password: string; uid?: string } | undefined);
const studentAccounts = credentials?.studentAccounts.filter(a => a.classId === 'TEST-ALEF' && (a.name === 'Test Student A1' || a.name === 'Test Student A2')) || [];
test.skip(!SITE || !teacherAccount?.uid || studentAccounts.length < 2, 'Needs FTT_CLEAR_PREVIEW and the fictional staging credentials file.');
test.setTimeout(300000);

let CLASS = '';
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
const helper = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim();
test.beforeAll(() => { CLASS = helper('create', '--name', 'clear-draw', '--student', 'test_student_alef', '--student', 'test_student_alef2', '--teacher', teacherAccount!.uid!).split(/\s+/).pop()!; });
test.afterAll(async () => {
  for (const c of contexts.splice(0)) await c.close().catch(() => undefined);
  if (CLASS) { try { helper('delete', CLASS); } catch { console.error('Could not delete the temporary class ' + CLASS); } }
});

async function newPage(browser: Browser, width = 1400, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  return page;
}
async function openTeacherClassroom(page: Page) {
  await page.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await page.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacherAccount!.email, password: teacherAccount!.password });
  await page.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-source="openWhiteboard"]')).toBeVisible({ timeout: 60000 });
}
async function signInStudent(page: Page, account: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(account.name);
  await page.locator('#classPinInput').fill(account.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
// Marks on the page the teacher is showing: [{owner, tool}], without pictures.
const marks = (teacher: Page) => teacher.evaluate(() => ((window as any).ClassPointerBridge.highlights() as any[]).filter(m => m.tool !== 'picture').map(m => ({ owner: m.owner, tool: m.tool })));
const studentMarks = async (teacher: Page) => (await marks(teacher)).filter(m => m.owner !== 'teacher').length;
// A student draws on the teacher's board through his own overlay (a drag on the lesson picture).
async function studentDraws(student: Page, fy: number) {
  const overlay = student.locator('#fttTeacherLessonOverlay');
  await expect(overlay).toBeVisible({ timeout: 90000 });
  const hit = overlay.locator('div[style*="crosshair"]:visible').first();
  await expect(hit).toBeVisible({ timeout: 60000 });
  const box = (await hit.boundingBox())!;
  const y = box.y + box.height * fy;
  await student.mouse.move(box.x + box.width * 0.2, y); await student.mouse.down();
  for (let i = 1; i <= 8; i++) await student.mouse.move(box.x + box.width * (0.2 + 0.05 * i), y + i * 3);
  await student.mouse.up();
}
// How many marks a boy's own screen is drawing (the mark layer over the teacher's lesson).
const screenMarks = (student: Page) => student.evaluate(() => document.querySelector('#fttTeacherLessonOverlay svg[viewBox="0 0 1000 1000"]')?.childElementCount ?? -1);
async function goToPage(teacher: Page, num: number) {
  await teacher.locator('.fa-pagebox input').fill(String(num));
  await teacher.locator('.fa-pagebox input').press('Enter');
  await expect(teacher.locator('.fa-pagebox input')).toHaveValue(String(num), { timeout: 15000 });
}

test('one tap on the top bar clears every student drawing, on every whiteboard page, for the teacher and each boy', async ({ browser }) => {
  const teacher = await newPage(browser);
  const s1 = await newPage(browser, 1100, 850);
  const s2 = await newPage(browser, 1100, 850);
  await openTeacherClassroom(teacher);
  await signInStudent(s1, studentAccounts[0]);
  await signInStudent(s2, studentAccounts[1]);
  await expect(teacher.getByText(/ of \d+ joined/)).toBeVisible({ timeout: 120000 });

  // No lesson yet: the button is not there. Then a whiteboard is shown to the class and it appears next to "Let students draw".
  await expect(teacher.locator('#cpClearStudentsDrawingsBtn')).toBeHidden();
  await teacher.locator('[data-source="openWhiteboard"]').click();
  await expect(teacher.locator('#cpBoardShare')).toBeVisible({ timeout: 30000 });
  await teacher.locator('[data-action="quick-stop"]').click();
  await expect(teacher.locator('[data-action="quick-stop"]')).toContainText('Stop sharing');
  await expect(teacher.locator('#cpClearStudentsDrawingsBtn')).toBeVisible({ timeout: 15000 });
  await expect(teacher.locator('#cpClearStudentsDrawingsBtn')).toContainText('Clear all students’ drawings');
  await teacher.evaluate(() => (window as any).ClassPointerRoster.setAll('pen'));

  // A second page, then back to page 1.
  await teacher.locator('[data-action="quick-more"]').click();
  await teacher.locator('#fttAnnotate').getByText('Add page', { exact: true }).first().click();
  await expect(teacher.locator('.fa-pagebox .fa-pagetotal')).toHaveText('/ 2', { timeout: 15000 });
  await goToPage(teacher, 1);

  // The teacher's own mark and boy 1's drawing on page 1.
  await teacher.evaluate(() => (window as any).ClassPointerBridge.submitStroke({ tool: 'pen', color: '#1d4ed8', size: 0.01, points: [{ x: 0.2, y: 0.8 }, { x: 0.5, y: 0.85 }] }));
  await studentDraws(s1, 0.3);
  await expect.poll(() => studentMarks(teacher), { timeout: 30000 }).toBeGreaterThan(0);
  // Page 2: boy 2's drawing.
  await goToPage(teacher, 2);
  await studentDraws(s2, 0.5);
  await expect.poll(() => studentMarks(teacher), { timeout: 30000 }).toBeGreaterThan(0);
  await shot(teacher, 'teacher-page-2-with-student-drawing-and-clear-button');
  await shot(s2, 'boy-2-sees-his-drawing-on-page-2');
  await goToPage(teacher, 1);
  expect(await studentMarks(teacher)).toBeGreaterThan(0);
  await shot(teacher, 'teacher-page-1-with-teacher-and-student-drawings');
  await shot(s1, 'boy-1-sees-drawings-on-page-1');
  await expect.poll(() => screenMarks(s1), { timeout: 30000 }).toBeGreaterThan(1);
  const s1Before = await screenMarks(s1);

  // One tap, from page 1.
  await teacher.locator('#cpClearStudentsDrawingsBtn').click();
  await expect.poll(() => studentMarks(teacher), { timeout: 15000 }).toBe(0);
  expect((await marks(teacher)).filter(m => m.owner === 'teacher').length).toBe(1); // the teacher's own mark stays
  await shot(teacher, 'teacher-page-1-after-one-tap-clear-only-teacher-mark-left');
  await expect.poll(() => screenMarks(s1), { timeout: 30000 }).toBeLessThan(s1Before); // boy 1's drawing is gone from his screen
  await shot(s1, 'boy-1-page-1-after-clear');
  // Page 2 is clean too (it was not on screen when the button was tapped).
  await goToPage(teacher, 2);
  expect(await studentMarks(teacher)).toBe(0);
  await shot(teacher, 'teacher-page-2-after-clear-also-empty');
  await shot(s2, 'boy-2-page-2-after-clear');
});

// The row under the top bar (Whiteboard/PDF, Live, Stop, Clear students' drawings) stays tidy while a lesson is live: nothing on it sits on top of anything else, nothing runs off the right edge.
for (const [label, width, height] of [['laptop', 1366, 768], ['small laptop', 1280, 720], ['Chromebook', 1024, 700]] as const) {
  test(`the row with the Clear button has no overlap (${label} ${width}px)`, async ({ browser }) => {
    const teacher = await newPage(browser, width, height);
    await openTeacherClassroom(teacher);
    await teacher.locator('[data-source="openWhiteboard"]').click();
    await expect(teacher.locator('#cpBoardShare')).toBeVisible({ timeout: 30000 });
    await teacher.locator('[data-action="quick-stop"]').click();
    await expect(teacher.locator('#cpClearStudentsDrawingsBtn')).toBeVisible({ timeout: 15000 });
    await shot(teacher, `teacher-clear-button-row-${width}px`);
    const report = await teacher.evaluate(() => {
      const bar = document.querySelector('.cp-tabs-row') as HTMLElement;
      const bb = bar.getBoundingClientRect();
      const items = Array.from(bar.children).map(n => n as HTMLElement).filter(n => n.getBoundingClientRect().width > 0).map(n => ({ name: (n.id || n.className || n.tagName).toString().slice(0, 40), r: n.getBoundingClientRect() }));
      const bad: string[] = [];
      for (const i of items) if (i.r.right > bb.right + 1 || i.r.left < bb.left - 1) bad.push('outside bar: ' + i.name);
      for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
        const x = items[a].r, y = items[b].r;
        if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) bad.push(items[a].name + ' overlaps ' + items[b].name);
      }
      return { bad, scroll: bar.scrollWidth - bar.clientWidth };
    });
    expect(report.bad).toEqual([]);
    expect(report.scroll).toBeLessThanOrEqual(1);
  });
}
