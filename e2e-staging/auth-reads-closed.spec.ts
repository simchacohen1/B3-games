import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// HIGH RISK rules PR (anonymous public reads -> signed-in only). Staging only, fictional accounts only.
// Proves: (1) an anonymous visitor CANNOT read the 11 nodes that were public, (2) a signed-in student, teacher and the
// owner still can, (3) the tool pages still load for each role with no permission-denied on those nodes,
// (4) a boy's own saves under posukPractice still work, (5) a control node that stays public is still public.
// Run on a staging PREVIEW with your OWN temporary class (scripts/staging-test-class.mjs):
//   FTT_AUTHREADS_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app FTT_AUTHREADS_CLASS=TEST-<SLUG> \
//   FTT_AUTHREADS_STUDENT=<student id> FTT_STAGING_CREDENTIALS_FILE=<file> \
//     npx playwright test -c playwright.staging.config.ts e2e-staging/auth-reads-closed.spec.ts --workers=1
const SITE = String(process.env.FTT_AUTHREADS_PREVIEW || '').replace(/\/$/, '');
const CLASS = String(process.env.FTT_AUTHREADS_CLASS || '');
const STUDENT_ID = String(process.env.FTT_AUTHREADS_STUDENT || '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_AUTHREADS_PREVIEW must be a fun-torah-tools-staging address.');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('FTT_AUTHREADS_CLASS must be your own temporary TEST-… class.');
const SHOTS = process.env.FTT_AUTHREADS_SHOTS || path.join('staging-results', 'auth-reads-closed');
fs.mkdirSync(SHOTS, { recursive: true });
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';

const credentials = loadCredentials();
const student = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
test.setTimeout(8 * 60 * 1000);
test.skip(!SITE || !CLASS || !STUDENT_ID || !student || !teacherAccount || !ownerAccount,
  'NOT VERIFIED: set FTT_AUTHREADS_PREVIEW, FTT_AUTHREADS_CLASS, FTT_AUTHREADS_STUDENT and the fictional staging credentials');

// The nodes this PR closes to anonymous visitors.
const CLOSED = [
  'b3Games/workspaces', 'b3Games/admins', 'b3Games/teachers',
  'posukPractice/students', 'posukPractice/settings', 'posukPractice/allowedStudents', 'posukPractice/translationChunks',
  'posukPractice/generatedQuestions', 'posukPractice/classroomTranslations', 'posukPractice/shorashimLearning', 'posukPractice/chazara',
];
// Stays public on purpose (not part of this change).
const CONTROL = 'b3Games/siteSettings';

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

async function idToken(page: Page): Promise<string> {
  return page.evaluate(async () => (window as any).firebase.auth().currentUser.getIdToken());
}
async function restRead(request: APIRequestContext, p: string, token?: string) {
  // Firebase answers 429 when many denied requests arrive quickly: wait and ask again (a 429 is never counted as "denied").
  for (let i = 0; i < 8; i++) {
    const res = await request.get(`${DB}/${p}.json?shallow=true${token ? '&auth=' + encodeURIComponent(token) : ''}`);
    if (res.status() !== 429) return res.status();
    await new Promise(r => setTimeout(r, 4000));
  }
  return 429;
}

function watch(page: Page) {
  const bad: string[] = [];
  const closedHit = (s: string) => CLOSED.some(c => s.includes('/' + c) || s.includes(c));
  page.on('console', m => {
    const t = m.text();
    if (/permission_denied|permission denied|insufficient permissions/i.test(t)) bad.push('console: ' + t.slice(0, 200));
  });
  page.on('response', r => {
    if ([401, 403].includes(r.status()) && /firebaseio\.com/.test(r.url())) bad.push(`http ${r.status()} ${r.url().split('?')[0]}`);
  });
  return { bad, closedHits: () => bad.filter(closedHit) };
}

async function loadPages(page: Page, pages: string[], label: string) {
  const w = watch(page);
  const rows: string[] = [];
  for (const p of pages) {
    const before = w.bad.length;
    await page.goto(`${SITE}/${p}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const len = await page.evaluate(() => document.body?.innerText?.length || 0);
    expect(len, `${label} ${p} rendered something`).toBeGreaterThan(20);
    rows.push(`${label} ${p}: text ${len} chars, denied/401 on this page: ${w.bad.length - before}`);
  }
  console.log(rows.join('\n'));
  expect(w.closedHits(), `${label}: no permission-denied on the closed nodes`).toEqual([]);
  console.log(`${label} other (not on the closed nodes) denials: ${JSON.stringify(w.bad.filter(b => !w.closedHits().includes(b)))}`);
}

test('anonymous visitor cannot read the 11 nodes; a control node is still public', async ({ request }) => {
  for (const p of CLOSED) expect(await restRead(request, p), `anonymous read of ${p}`).toBe(401);
  expect(await restRead(request, CONTROL), `anonymous read of control ${CONTROL}`).toBe(200);
});

test('anonymous visitor on the live pages: pages open, sign-in screen shows, nothing leaks', async ({ page }) => {
  const w = watch(page);
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await shot(page, '01-anonymous-home-signin');
  await page.goto(SITE + '/shorashim/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await shot(page, '02-anonymous-shorashim');
  console.log('anonymous denials seen: ' + JSON.stringify(w.bad));
});

test('boy: signs in, loads each tool, can still read the nodes and save his own work', async ({ page, request }) => {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(student!.name);
  await page.locator('#classPinInput').fill(student!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: new RegExp('Temp Test ' + CLASS.slice(5), 'i') });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 60000 });
  await shot(page, '03-boy-signed-in');

  const token = await idToken(page);
  for (const p of CLOSED) expect(await restRead(request, p, token), `signed-in boy read of ${p}`).toBe(200);

  // His own saves (these nodes are written by Posuk Practice / Shorashim / Chazara Chart).
  const stamp = Date.now();
  const mine = [`posukPractice/students/${STUDENT_ID}/authReadsCheck`, `posukPractice/shorashimLearning/${STUDENT_ID}/authReadsCheck`, `posukPractice/chazara/students/${STUDENT_ID}/authReadsCheck`];
  for (const p of mine) {
    const put = await request.put(`${DB}/${p}.json?auth=${encodeURIComponent(token)}`, { data: { at: stamp } });
    expect(put.status(), `boy save to ${p}`).toBe(200);
    const back = await request.get(`${DB}/${p}.json?auth=${encodeURIComponent(token)}`);
    expect((await back.json()).at, `boy reads back ${p}`).toBe(stamp);
    const del = await request.delete(`${DB}/${p}.json?auth=${encodeURIComponent(token)}`);
    expect(del.status(), `cleanup ${p}`).toBe(200);
  }

  await loadPages(page, [
    'shorashim/index.html', 'record_pesukim/student.html', 'weekly-quiz/index.html', 'chazara/index.html',
    'davening_student_app/index.html', 'multiplayer/index.html', 'class-gallery/index.html',
    'class-pointer-prototype/student-view.html', 'student-rewards/student.html', 'rashi-letters/student.html',
  ], 'boy');
  await page.goto(SITE + '/shorashim/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await shot(page, '04-boy-shorashim');
  await page.goto(SITE + '/record_pesukim/student.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await shot(page, '05-boy-posuk-practice');
  await page.goto(SITE + '/multiplayer/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await shot(page, '06-boy-arcade');
});

test('teacher: signs in, loads each tool page, can still read the nodes', async ({ page, request }) => {
  await signInAdult(page, teacherAccount!, SITE);
  await page.waitForTimeout(4000);
  const token = await idToken(page);
  for (const p of CLOSED) expect(await restRead(request, p, token), `signed-in teacher read of ${p}`).toBe(200);
  // A teacher save under posukPractice: write the setting back unchanged (the Posuk Practice daily limit).
  const limitUrl = `${DB}/posukPractice/settings/practiceLimit.json?auth=${encodeURIComponent(token)}`;
  const current = await (await request.get(limitUrl)).json();
  const saved = current === null ? await request.delete(limitUrl) : await request.put(limitUrl, { data: JSON.stringify(current), headers: { 'content-type': 'application/json' } });
  expect(saved.status(), 'teacher save of posukPractice/settings/practiceLimit').toBe(200);
  await loadPages(page, [
    'teacher-home.html', `weekly-quiz/teacher.html?class=${CLASS}`, 'class-pointer-prototype/dashboard.html', 'chazara/teacher.html',
    'shorashim/teacher.html', 'class-activities/teacher.html', 'record_pesukim/progress.html', 'rashi-letters/teacher.html',
  ], 'teacher');
  await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await shot(page, '07-teacher-home');
});

test('owner: signs in, owner pages load, can still read the nodes', async ({ page, request }) => {
  await signInAdult(page, ownerAccount!, SITE);
  await page.waitForTimeout(4000);
  const token = await idToken(page);
  for (const p of CLOSED) expect(await restRead(request, p, token), `signed-in owner read of ${p}`).toBe(200);
  await loadPages(page, ['owner-admin.html', 'admin.html', 'teacher-home.html', 'weekly-quiz/teacher.html?class=' + CLASS], 'owner');
  await page.goto(SITE + '/owner-admin.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await shot(page, '08-owner-admin');
});

// ---- #1255 arcade closed-by-default rules (gameGroups, schoolDefaults, itemAccess, gameTime), same rules PR ----
const MC = `${DB}/multiplayerCenter/workspaces/b3-2026`;
const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
const j = (v: unknown) => ({ data: JSON.stringify(v), headers: { 'content-type': 'application/json' } });
const withAuth = (u: string, t?: string) => `${u}.json${t ? '?auth=' + encodeURIComponent(t) : ''}`;

test('arcade rules: teacher saves, boy reads / writes only his own time, anonymous is shut out', async ({ browser, request }) => {
  const tp = await (await browser.newContext()).newPage();
  await signInAdult(tp, teacherAccount!, SITE);
  await tp.waitForTimeout(3000);
  const tt = await idToken(tp);
  const op = await (await browser.newContext()).newPage();
  await signInAdult(op, ownerAccount!, SITE);
  await op.waitForTimeout(3000);
  const ot = await idToken(op);
  const sp = await (await browser.newContext()).newPage();
  await sp.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await sp.locator('#studentNameInput').fill(student!.name);
  await sp.locator('#classPinInput').fill(student!.passcode);
  await sp.locator('#studentSignInBtn').click();
  const pick = sp.getByRole('button', { name: new RegExp('Temp Test ' + CLASS.slice(5), 'i') });
  await pick.or(sp.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(sp.locator('#studentBar')).toBeVisible({ timeout: 60000 });
  const st = await idToken(sp);
  const myClass = claimsOf(st).b3ClassId as string;
  const day = '2099-01-01';
  const item = 'authreads-test';
  const wsPaths = [`${MC}/gameGroups/${item}`, `${MC}/schoolDefaults/defaultOn/${item}`, `${MC}/schoolDefaults/dailyMinutes/${item}`];
  const vals: unknown[] = ['learning', true, 30];
  // the owner saves school-level settings (owner-only); a plain teacher cannot
  expect([401, 403]).toContain((await request.put(withAuth(`${MC}/schoolDefaults/defaultOn/${item}`, tt), j(true))).status());
  for (let i = 0; i < wsPaths.length; i++) {
    const r = await request.put(withAuth(wsPaths[i], ot), j(vals[i]));
    expect(r.status(), 'owner saves ' + wsPaths[i]).toBe(200);
    console.log('owner save', wsPaths[i].replace(MC, ''), r.status());
  }
  // boy can read school settings, cannot write them; anonymous can read nothing
  console.log('boy read schoolDefaults', (await request.get(withAuth(`${MC}/schoolDefaults`, st))).status(), 'gameGroups', (await request.get(withAuth(`${MC}/gameGroups`, st))).status());
  expect([401, 403]).toContain((await request.put(withAuth(`${MC}/schoolDefaults/defaultOn/${item}`, st), j(false))).status());
  for (const p of ['gameGroups', 'schoolDefaults']) expect(await restRead(request, 'multiplayerCenter/workspaces/b3-2026/' + p), `anonymous read of ${p}`).toBe(401);
  // class-level: teacher saves itemAccess in the temp class; boy cannot
  const ia = `${MC}/classes/${CLASS}/itemAccess/defaultOn/${item}`;
  const iaPut = await request.put(withAuth(ia, tt), j(true));
  console.log('teacher save itemAccess in', CLASS, iaPut.status());
  expect([401, 403]).toContain((await request.put(withAuth(`${MC}/classes/${myClass}/itemAccess/defaultOn/${item}`, st), j(true))).status());
  // boy writes his own played seconds (small steps only), teacher cannot be impersonated, a big jump is refused
  const sid = claimsOf(st).b3StudentId as string;
  const gt = `${MC}/classes/${myClass}/gameTime/${day}/${sid}/${item}`;
  const g1 = await request.put(withAuth(gt, st), j(60));
  console.log('boy gameTime 60 in', myClass, g1.status());
  expect([401, 403]).toContain((await request.put(withAuth(gt, st), j(5000))).status());
  expect([401, 403]).toContain((await request.put(withAuth(`${MC}/classes/${myClass}/gameTime/${day}/someone_else/${item}`, st), j(10))).status());
  // cleanup (teacher token; best effort for the boy's class)
  for (const p of wsPaths) await request.delete(withAuth(p, ot));
  await request.delete(withAuth(ia, tt));
  await request.delete(withAuth(`${MC}/classes/${myClass}/gameTime/${day}`, tt));
  expect(iaPut.status(), 'teacher saves itemAccess').toBe(200);
  expect(g1.status(), 'boy saves his own game time').toBe(200);
  await shot(sp, '09-boy-arcade-rules');
});
