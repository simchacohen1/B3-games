import { test, expect, type BrowserContext, type FrameLocator, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { menuAction, openUpload } from './class-activities-ui';

// One HTML file in both places, with a teacher and a fresh boy. The file (fixtures/activity-both.html) is written by the shared text for ChatGPT.
//   Class Activities: upload with "Use in both" -> it is in Class Pointer's My files too; the boy's progress, score and "finished" work there.
//   Class Pointer: opened from My files, own copy: saved answers and Follow me work; closed and opened again next time: his answers are still there.
//   A replaced file is replaced in both. From Class Pointer: "Also add it to Class Activities" in watch mode: kept in My files, hidden for the boys.
// Run on GitHub (Staging browser tests, students=5): FTT_ACTBOTH_PREVIEW / _BOYS / _SHOTS are filled in by the run.
const SITE = String(process.env.FTT_ACTBOTH_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ACTBOTH_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_ACTBOTH_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_ACTBOTH_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_ACTBOTH_SHOTS || path.join('staging-results', 'activity-both-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const teacher = loadCredentials()?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-BEIS') as any; // ci:teacher=teacher.beis (teacher.alef's My files is full of other tests' leftovers)
const boy = FRESH?.boys[0] as { name: string; passcode: string };
const HTML = fs.readFileSync(path.join(__dirname, 'fixtures', 'activity-both.html'), 'utf8');
const STAMP = 'Both ' + Date.now().toString(36), WATCH = STAMP + ' watch';
const file = (name: string, html = HTML) => ({ name: name + '.html', mimeType: 'text/html', buffer: Buffer.from(html) });
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test.skip(!SITE || !teacher?.email || !boy, 'NOT VERIFIED: run on GitHub with students=5');
test.describe.configure({ mode: 'serial' });
test.setTimeout(8 * 60 * 1000);
test.use({ actionTimeout: 60000 });
const contexts: BrowserContext[] = [];
let t: Page, b: Page, id = '', fileId = '';

const call = (body: Record<string, unknown>) => t.evaluate(async x => {
  const token = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(x) });
  return r.json();
}, body);
const activity = async (name: string) => (await call({ action: 'mine' })).activities.find((a: any) => a.name === name);
const activitiesPage = async () => { await t.goto(`${SITE}/class-activities/teacher.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#app')).toBeVisible({ timeout: 60000 }); };
const inside = (p: Page): FrameLocator => p.frameLocator('iframe[sandbox]');
const own = (): FrameLocator => b.frameLocator('#cpIaOwnFrame');
const lead = (): FrameLocator => t.frameLocator('#cpInteractive iframe');
async function lesson() {
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(t.locator('[data-source="openWhiteboard"]')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 180000 }).toBe(true);
  const open = t.locator('#cpOpenCheckOpen');
  await open.click({ timeout: 8000 }).catch(() => undefined);
}
const boyJoined = () => expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 240000 }).toBeGreaterThanOrEqual(1);
const row = (name: string) => t.evaluate(async x => (await (window as any).FTTSavedWork.store.list()).find((f: any) => f.name === x) || null, name);
// "Open" in My files, for this row.
async function openKept(name: string) {
  const f = await row(name); expect(f, name + ' is in My files').toBeTruthy();
  await t.evaluate(x => { const w = window as any; w.__opened = 'waiting'; w.ClassPointerInteractive.openSaved(x).then((ok: unknown) => { w.__opened = String(ok); }, (e: Error) => { w.__opened = 'error: ' + e.message + ' ' + (e.stack || ''); }); }, f);
  await t.locator('#cpiaChoose').waitFor({ timeout: 30000 }).catch(() => undefined);
  if (!await t.locator('#cpiaChoose').isVisible()) throw new Error('Open in My files showed no choice: ' + await t.evaluate(() => (window as any).__opened + ' | teach-here: ' + !!document.getElementById('cpTeachHere') + ' | status: ' + (document.getElementById('status')?.textContent || '')));
  return f;
}

// A preview address is not on the staging Storage CORS list; the test passes My files downloads along (as in class-pointer-interactive-fit-width).
async function relayMyFiles(page: Page) {
  await page.route(/firebasestorage\.googleapis\.com\/v0\/b\/fun-torah-tools-staging[^/]*\/o\/[^?]+\?alt=media/, async route => {
    const req = route.request(), origin = req.headers()['origin'] || SITE;
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET, OPTIONS', vary: 'Origin' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
  });
}
test.beforeAll(async ({ browser }) => {
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); await relayMyFiles(p); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  t = await mk(); b = await mk();
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  await b.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(b.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await b.locator('#studentNameInput').fill(boy.name); await b.locator('#classPinInput').fill(boy.passcode); await b.locator('#studentSignInBtn').click();
  await expect(b.locator('#studentBar:not(.hidden)')).toBeVisible({ timeout: 60000 });
});
test.afterAll(async () => {
  try {
    if (t) {
// Its own files only ("Both my1mfleg"), also those of a run that broke off. My files is on the Class Pointer page.
      await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await t.waitForFunction(() => !!(window as any).FTTSavedWork?.store, null, { timeout: 60000 }).catch(() => undefined);
      const left = await t.evaluate(async () => { const s = (window as any).FTTSavedWork.store, own = (f: any) => /^Both m[0-9a-z]{7}( watch)?$/.test(f.name); for (const f of await s.list()) if (own(f)) await s.remove(f); return (await s.list()).filter(own).length; }).catch(e => 'error ' + e.message);
      console.log('own files left in My files: ' + left);
      for (const a of (await call({ action: 'mine' }).catch(() => ({}))).activities || []) if (a.name.startsWith(STAMP)) await call({ action: 'delete', id: a.id });
    }
  } finally { for (const c of contexts) await c.close().catch(() => undefined); }
});

test('0. the test teacher has room in My files', async () => {
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).FTTSavedWork?.store, null, { timeout: 60000 });
  const all = await t.evaluate(async () => (await (window as any).FTTSavedWork.store.list()).map((f: any) => ({ name: String(f.name), kind: f.kind, at: f.savedAt || f.updated || '' })));
  const groups: Record<string, number> = {};
  for (const f of all) { const k = f.kind + ' | ' + f.name.replace(/[0-9a-z]*\d[0-9a-z]*/gi, '#').slice(0, 40); groups[k] = (groups[k] || 0) + 1; }
  console.log('My files of the shared test teacher: ' + all.length + '\n' + Object.entries(groups).sort((x, y) => y[1] - x[1]).slice(0, 25).map(([k, c]) => c + ' x ' + k).join('\n'));
  expect(all.length, 'the shared test teacher\'s My files is nearly full (limit 200): leftovers of other tests').toBeLessThan(195);
});

test('1. Class Activities: uploaded once with "Use in both"; the pop-up fits and has the shared ChatGPT text', async () => {
  await activitiesPage(); await openUpload(t);
  await expect(t.locator('#howText')).toContainText('SolsLab.onGoToPage');
  await t.locator('#title').fill(STAMP);
  // Too big for Class Pointer: it says so, and a smaller file can be kept again.
  await t.locator('#file').setInputFiles(file('big', HTML + ' '.repeat(5 * 1024 * 1024)));
  await expect(t.locator('#keepBoth')).toBeDisabled(); await expect(t.locator('#keepBothText')).toContainText('too big for Class Pointer');
  await t.locator('#file').setInputFiles(file(STAMP));
  await expect(t.locator('#keepBoth')).toBeChecked();
  const box = await t.locator('#classes input').evaluateAll((l, c) => l.map(x => x as HTMLInputElement).map(x => { if (x.checked !== (x.value === c)) x.click(); return x.value; }), CLASS);
  expect(box).toContain(CLASS);
  await t.locator('#keepBoth').scrollIntoViewIfNeeded();
  await shot(t, 'teacher-upload-Use-in-both');
  await t.locator('#upload').click();
  await expect(t.locator('#uploadErr')).toContainText('also in Class Pointer, My files', { timeout: 60000 });
  await shot(t, 'teacher-uploaded-in-both');
  id = (await activity(STAMP)).id;
});

test('2. Class Activities: the boy\'s score counts, "finished" is recorded, and his place comes back after a refresh', async () => {
  await t.goto(`${SITE}/class-activities/view.html?id=${id}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await t.locator('#compete').click({ timeout: 60000 });
  // The run's class opens only Class Pointer: his teacher opens Class Activities too ("What can the boys use?").
  await t.evaluate(cls => (window as any).firebase.database().ref('multiplayerCenter/workspaces/b3-2026/classes/' + cls + '/itemAccess/defaultOn/class-activities').set(true), CLASS);
  const go = () => b.goto(`${SITE}/class-activities/view.html?id=${id}`, { waitUntil: 'domcontentloaded' });
  await go();
  await expect(b.locator('#hold')).toContainText('Get ready!', { timeout: 60000 });
  await t.locator('#lsStart').click();
  await expect(b.locator('#hold')).toBeHidden({ timeout: 20000 });
  await inside(b).getByRole('button', { name: 'Noach' }).click();
  await expect(t.locator('#live .ls-row').first()).toContainText('10', { timeout: 15000 });
  await shot(t, 'teacher-competition-score');
  await t.locator('#lsEnd').click();
  await inside(b).locator('#next').click(); await inside(b).getByRole('button', { name: 'Eisav' }).click();
  await b.waitForTimeout(7000); // his last save: 3 seconds between saves, then 1.5 on the page
  await go();
  await expect(inside(b).locator('#pageNum')).toHaveText('Page 2 of 2', { timeout: 60000 });
  await expect(inside(b).locator('#note')).toHaveText('Eisav (wrong)');
  await shot(b, 'boy-Class-Activities-his-place-is-back');
  const a = (await call({ action: 'report', classId: CLASS })).activities.find((x: any) => x.id === id);
  expect(Object.values(a.students as Record<string, any>)[0].done).toBeGreaterThan(0);
});

test('3. Class Pointer: opened from My files, own copy: Follow me and saved answers work', async () => {
  await lesson();
  await b.goto(SITE + '/', { waitUntil: 'domcontentloaded' }); await boyJoined();
  const f = await openKept(STAMP); fileId = f.id; expect(f.activityId).toBe(id);
  await expect(t.locator('#cpiaChoose .cpia-also')).toHaveText('✓ Also in Class Activities');
  await shot(t, 'teacher-My-files-open-already-in-both');
  await t.locator('#cpiaChoose [data-mode="own"]').click();
  await expect(own().locator('#pageNum')).toHaveText('Page 1 of 2', { timeout: 90000 });
  await own().getByRole('button', { name: 'Noach' }).click();
  await lead().locator('#next').click(); await t.locator('#cpiaFollow').click();
  await expect(own().locator('#pageNum')).toHaveText('Page 2 of 2', { timeout: 45000 }); await expect(own().locator('#back')).toBeDisabled();
  await expect(t.locator('#cpiaCount')).toHaveText('1 / 1 following', { timeout: 45000 });
  await t.locator('#cpiaAnswersBtn').click();
  await expect(t.locator('#cpiaAnswers')).toContainText('Q1 Who built the teiva: Noach (right)', { timeout: 45000 });
  await shot(t, 'teacher-Class-Pointer-answers'); await shot(b, 'boy-Class-Pointer-own-copy-following');
});

test('4. next lesson: opened again from My files, the boy\'s answers are still there', async () => {
  await t.locator('.cpia-stop').click();
  await expect(b.locator('#cpIaView')).toHaveCount(0, { timeout: 45000 });
  await lesson(); await b.reload({ waitUntil: 'domcontentloaded' }); await boyJoined();
  expect((await openKept(STAMP)).id).toBe(fileId);
  await t.locator('#cpiaChoose [data-mode="own"]').click();
  // Back where he stopped (page 2), and one page back his answer is there.
  await expect(own().locator('#pageNum')).toHaveText('Page 2 of 2', { timeout: 90000 });
  await own().locator('#back').click();
  await expect(own().getByRole('button', { name: 'Noach' })).toBeDisabled();
  await expect(own().locator('#note')).toHaveText('Noach (right)');
  await shot(b, 'boy-next-lesson-his-answer-is-still-there');
  await t.locator('.cpia-stop').click();
});

test('5. Class Pointer, watch mode: a new file is kept in My files and also added to Class Activities, hidden', async () => {
  const chooser = t.waitForEvent('filechooser');
  await t.locator('[data-source="openInteractive"]').click();
  await (await chooser).setFiles(file(WATCH));
  const dialog = t.locator('#cpiaChoose');
  await expect(dialog.locator('#cpiaBoth')).not.toBeChecked();
  await dialog.locator('#cpiaBoth').check();
  await shot(t, 'teacher-Class-Pointer-also-add-to-Class-Activities');
  await dialog.locator('[data-mode="watch"]').click();
  await expect(b.locator('#cpIaView')).toBeVisible({ timeout: 90000 });
  await expect.poll(async () => (await row(WATCH))?.activityId || '', { timeout: 60000 }).toMatch(/^ad_/);
  const a = await activity(WATCH);
  expect([a.id, a.hidden, a.classIds]).toEqual([(await row(WATCH)).activityId, true, [CLASS]]);
  await t.locator('.cpia-stop').click();
  // Deleted in Class Activities: the choice to add it is offered again.
  await call({ action: 'delete', id: a.id });
  await openKept(WATCH);
  await expect(dialog.locator('#cpiaBoth')).toBeVisible({ timeout: 20000 });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

test('6. replacing the file in Class Activities replaces it in Class Pointer too, as the same file', async () => {
  await activitiesPage();
  await menuAction(t, t.locator(`.row[data-id="${id}"]`), 'Replace file');
  const chooser = t.waitForEvent('filechooser');
  await t.getByRole('button', { name: 'Choose file…' }).click();
  await (await chooser).setFiles(file('new', HTML.replace('Who built the teiva', 'Who made the teiva')));
  await expect(t.locator('#status')).toContainText('in Class Pointer too', { timeout: 60000 });
  await shot(t, 'teacher-replaced-in-both');
  await lesson(); expect((await openKept(STAMP)).id).toBe(fileId);
  await t.locator('#cpiaChoose [data-mode="watch"]').click();
  await expect(lead().locator('#q')).toHaveText('Who made the teiva?', { timeout: 45000 });
  await t.locator('.cpia-stop').click();
});
