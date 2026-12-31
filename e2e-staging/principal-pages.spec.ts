import { test, expect, type Browser, type Page } from '@playwright/test';
import { credentials, teacher, teacherPage, openPosuk, wholePosuk, shooter, LAUNCH, VIEW } from './posuk-smaller-common';
import { signInAdult } from './staging-common';
import { branchBuild } from './branch-build';

// Principal Home's three pages (issue 347) with the real staging rules and functions. (1) His own sign-in: find the boy, open his page, Posuk
// Practice opens on him, his made-up recording plays, and the class name leads back; "Continue" shows him.
// (2) The owner's "view as": the same pages say in words that these reports open only from the principal's own sign-in; nothing is remembered.
// Only his teacher record gets the class. The link from him to the boys (teacherStudentIndex) must be made by the server itself.
// Staging only. Everything it adds is taken away at the end, also when it fails.
const SITE = (process.env.FTT_PPAGES_SITE || '').replace(/\/$/, '');
const CLASS = process.env.FTT_PPAGES_CLASS || '';
const TOKEN = String(process.env.ACCESS_TOKEN || '');
const shot = shooter(process.env.FTT_PPAGES_SHOTS || '');
const principal = credentials?.adultAccounts.find(a => a.role === 'principal'), owner = credentials?.adultAccounts.find(a => a.role === 'owner');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com', FN = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/', WS = 'b3Games/workspaces/b3-2026';
test.skip(!SITE || !/^TEST-[A-Z0-9-]+$/.test(CLASS) || !principal || !owner || !TOKEN, 'NOT VERIFIED: the run\'s own class, the fictional credentials and a staging token are required');
test.use({ launchOptions: LAUNCH });
test.setTimeout(10 * 60 * 1000);

const rest = (p: string, method = 'GET', body?: unknown) => fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(TOKEN)}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const read = async (p: string) => { const r = await rest(p); if (!r.ok) throw new Error('staging read failed ' + r.status); return r.json(); };
const patch = async (v: Record<string, unknown>) => { const r = await rest('', 'PATCH', v); if (!r.ok) throw new Error('staging write failed ' + r.status); };
const uidOf = (page: Page) => page.evaluate(() => (window as any).firebase.auth().currentUser.uid as string);
const call = (page: Page, fn: string, body: unknown) => page.evaluate(async ({ url, body }) => {
  const token = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); return { status: r.status, studentId: j.studentId as string | undefined, link: !!j.url };
}, { url: FN + fn, body });
// The recording file of the made-up boy. Only the boy himself may delete it (storage rules), so his own sign-in is used. Says plainly when it is left.
const files: { token: string; path: string }[] = [];
const dropFile = async (f: { token: string; path: string }) => { const r = await fetch('https://firebasestorage.googleapis.com/v0/b/fun-torah-tools-staging.firebasestorage.app/o/' + encodeURIComponent(f.path), { method: 'DELETE', headers: { Authorization: 'Firebase ' + f.token } }); return r.ok ? 'deleted' : 'NOT DELETED ' + r.status; };
type Boy = { id: string; name: string; passcode: string };
const boys: Boy[] = []; let undo: Record<string, unknown> | null = null;
test.afterAll(async () => {
  for (const f of files.splice(0)) console.log(`cleanup, recording file of this run's made-up boy: ${await dropFile(f)}`);
  if (undo) await patch(undo);
  for (const { id } of boys) {
    if (!/^student_[0-9a-f]{32}$/.test(id)) continue;   // only the boys this run added
    for (const p of [`b3Games/students/${id}`, `b3Private/passcodes/${id}`, `${WS}/classes/${CLASS}/members/${id}`, `${WS}/students/${id}`,
      ...['submissions', 'attempts', 'reviews', 'excusals', 'allowedStudents'].map(k => `posukPractice/${k}/${id}`)]) await rest(p, 'DELETE');
  }
});
async function addBoy(page: Page, cls: string, label: string): Promise<Boy> {
  const name = label + ' ' + Math.random().toString(36).slice(2, 7), passcode = 'p' + Math.random().toString(36).slice(2, 10);
  const made = await call(page, 'funTorahManageStudents', { action: 'create', classId: cls, name, passcode }), members = await read(`${WS}/classes/${cls}/members`) || {};
  const id = made.studentId || Object.keys(members).find(k => members[k].name === name) || '';
  expect(id, 'the boy was added: ' + made.status).toMatch(/^student_[0-9a-f]{32}$/);
  const boy = { id, name, passcode }; boys.push(boy); return boy;
}
async function sendOne(browser: Browser, boy: Boy): Promise<string> {
  const ctx = await browser.newContext({ viewport: VIEW, permissions: ['microphone'] }), page = await ctx.newPage();
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(boy.name); await page.locator('#classPinInput').fill(boy.passcode); await page.locator('#studentSignInBtn').click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  await openPosuk(page, SITE, 23, 3); await wholePosuk(page);
  await page.locator('#combinedRecordBtn').click(); await expect(page.locator('#combinedRecordBtn')).toHaveText('⏹️', { timeout: 15000 });
  await page.waitForTimeout(3500); await page.locator('#combinedRecordBtn').click();
  await expect(page.locator('#combinedStatus')).toContainText(/Recorded and saved/, { timeout: 40000 });
  page.once('dialog', d => d.accept()); await page.locator('#combinedSubmitBtn').click();
  await expect(page.locator('#combinedStateBox')).toContainText(/sent this to your teacher/i, { timeout: 60000 }); const token = await page.evaluate(() => (window as any).firebase.auth().currentUser.getIdToken() as Promise<string>); await ctx.close();
  const saved = Object.values(await read(`posukPractice/submissions/${boy.id}`) as Record<string, any>); expect(saved).toHaveLength(1);
  files.push({ token, path: String(saved[0].audioStoragePath) }); return String(saved[0].audioStoragePath);
}
const playing = (page: Page, root: string) => page.waitForFunction(q => [...document.querySelectorAll(q + ' audio')].some(a => !(a as HTMLAudioElement).paused && (a as HTMLAudioElement).currentTime > 0.2), root, { timeout: 30000 }).then(() => true, () => false);

test('principal: home, boy, his recording plays, and back; view-as says what does not open', async ({ browser: plain }) => {
  const browser = await branchBuild(plain, SITE), errors: string[] = [];
  const tp = await teacherPage(browser, SITE, CLASS), boy = await addBoy(tp, CLASS, 'Test Access Boy'); await sendOne(browser, boy);

  // ---- the class goes on his record only; the server links him to its boys
  const pp = await (await browser.newContext({ viewport: VIEW, timezoneId: 'America/New_York' })).newPage(); pp.on('pageerror', e => errors.push('principal: ' + e));
  await signInAdult(pp, principal!, SITE); const uid = await uidOf(pp), P = `${WS}/teachers/${uid}`;
  const add: Record<string, unknown> = { [`${P}/classIds/${CLASS}`]: true, [`${P}/supervisedTeachers/spec_access_${CLASS.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`]: { name: 'Spec Access Teacher', classIds: { [CLASS]: true } } };
  undo = Object.fromEntries(Object.keys(add).map(k => [k, null])); await patch(add);
  await expect.poll(() => read(`${WS}/teacherStudentIndex/${uid}/${boy.id}`), { message: 'the server linked the principal to the boy', timeout: 120000 }).toBe(true);

  // ---- 1. his own sign-in
  const posuk = (page: Page) => page.locator('.pf-reports .pf-row', { hasText: 'Posuk Practice' });
  await pp.goto(`${SITE}/teacher-home.html`, { waitUntil: 'domcontentloaded' }); await expect(pp.locator('.pf h1')).toHaveText('Principal Home', { timeout: 60000 }); await expect(pp.locator('.pf-grades button').first()).toBeVisible({ timeout: 60000 });
  await shot(pp, 'ppages-1-home'); await pp.fill('#pfQ', boy.name); await expect(pp.locator('#pfBoys .pf-boy')).toHaveCount(1, { timeout: 60000 }); await shot(pp, 'ppages-2-search'); await pp.locator('#pfBoys .pf-boy').click();
  await expect(pp.locator('.pf h1')).toHaveText(boy.name); await shot(pp, 'ppages-3-boy'); await expect(posuk(pp)).toHaveCount(1); await posuk(pp).click();
  await pp.waitForURL(/record_pesukim\/teacher\.html\?class=/, { timeout: 60000 }); await expect(pp.locator('#gate')).toBeHidden({ timeout: 60000 });
  await expect(pp.locator('#gradeBoyName')).toContainText(boy.name, { timeout: 60000 }); await expect(pp.locator('#gradeBoyList .gb-row')).toHaveCount(1, { timeout: 60000 }); await expect(pp.locator('html')).not.toHaveClass(/b3-loading/, { timeout: 30000 });
  await pp.locator('#gradeBoyList .gb-row').first().click(); await pp.locator('#gradeBoyOne .grade-card .gm-play').click();
  expect(await playing(pp, '#gradeBoyOne'), 'the recording plays for the principal').toBe(true); await shot(pp, 'ppages-4-recording-plays');
  await pp.locator('#ppWhere a').click(); await expect(pp.locator('#pfRoster')).toContainText(boy.name, { timeout: 60000 }); await shot(pp, 'ppages-5-back-on-his-class');
  await pp.locator('#pfHome').click(); await expect(pp.locator('.pf-last', { hasText: boy.name })).toContainText('Last report: Posuk Practice'); await shot(pp, 'ppages-6-continue');

  // ---- 2. the owner looking as this principal
  const op = await (await browser.newContext({ viewport: VIEW })).newPage(); await signInAdult(op, owner!, SITE);
  await op.goto(`${SITE}/teacher-home.html`, { waitUntil: 'domcontentloaded' });
  await op.waitForFunction(() => !!(window as any).B3TeacherPreview && !!(window as any).firebase?.auth?.().currentUser, null, { timeout: 60000 });
  const link = await op.evaluate(async cls => {
    const w = window as any, list = await w.B3TeacherPreview.list(w.firebase.database(), 'b3-2026', { authorized: true, role: 'admin' }, w.firebase.auth().currentUser.uid);
    const has = (c: any) => Array.isArray(c) ? c.includes(cls) : !!c && c[cls] === true;
    const t = list.find((x: any) => x.accountType === 'principal' && has(x.classIds)); return t ? `previewTeacher=${encodeURIComponent(t.id)}&previewType=${t.type}` : '';
  }, CLASS);
  expect(link, 'the principal with this class is in the view-as list').not.toBe('');
  await op.goto(`${SITE}/teacher-home.html?${link}&pc=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(op.locator('#teacherPreviewBanner')).toContainText('Viewing as', { timeout: 60000 });
  await expect(op.locator('#pfView')).toContainText('open only from the principal’s own sign-in', { timeout: 60000 });
  await expect(posuk(op)).toContainText('Opens from the principal’s own sign-in'); await expect(op.locator('.pf-reports a', { hasText: 'Posuk Practice' })).toHaveCount(0); await expect(op.locator('.pf-reports a', { hasText: 'Overall class report' })).toHaveCount(1); await shot(op, 'ppages-7-view-as-class');
  await op.locator('#pfHome').click(); await expect(op.locator('.pf')).toContainText('What opens in this view'); expect(await op.evaluate(() => sessionStorage.getItem('pfLast'))).toBeNull(); await shot(op, 'ppages-8-view-as-home');
  expect(errors, 'page errors').toEqual([]);
});
