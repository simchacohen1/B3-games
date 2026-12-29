import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Issue #1586, step 1: what My Files lets a boy do TODAY, before it gets its own lock. It records, it changes no page.
// The new lock is on ONLY for this run's own two fictional classes (oneLockSwitch/testClasses/<TEST-...>); nothing is opened in them.
//   1. Nothing open, no lesson: the Home link and the direct address both open My Files (it follows Class Pointer, which is never locked).
//   2. "My Files" closed by the teacher: the server does not know that item, so the page stays open.
//   3. Two classes, a made-up class in the address, signed out.
//   4. What opens inside: his own PDF is read only, a saved board is a picture, a teacher's worksheet has the drawing tools.
//   5. A board the teacher gives and takes back: his file list stays open after it, and his saved work is still there.
// When My Files gets its own lock, parts 1 to 3 must be turned round on purpose. Run on GitHub (Staging browser tests).
const SITE = String(process.env.FTT_MFTODAY_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_MFTODAY_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_MFTODAY_SHOTS || path.join('staging-results', 'my-files-today-shots');
const CLASS = String(process.env.FTT_MFTODAY_CLASS || '');
const CLASS2 = String(process.env.FTT_MFTODAY_CLASS2 || '');
const TOKEN = String(process.env.ACCESS_TOKEN || '');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const W = 'b3Games/workspaces/b3-2026';
const PAGE = `${SITE}/class-pointer-prototype/my-files.html`;
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownClass = (c: string) => /^TEST-[A-Z0-9-]+$/.test(c) && !['TEST-ALEF', 'TEST-BEIS'].includes(c);
test.skip(!SITE || !ownClass(CLASS) || !ownClass(CLASS2) || !TOKEN || !teacher, 'NOT VERIFIED: run on GitHub (Staging browser tests).');
// It passed on 28 Dec 2026 and is kept as the record of what was there before. The pages on this branch now do the opposite on purpose
// (e2e/my-files-own-lock.spec.ts); parts 1 to 3 are turned round once staging has the new functions, which needs the owner's own OK.
test.skip(true, 'My Files has its own lock now: this records how it was before.');
test.setTimeout(12 * 60 * 1000);
test.use({ actionTimeout: 45000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const rest = (p: string, init?: RequestInit) => fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(TOKEN)}`, init);
const get = async (p: string) => (await rest(p)).json() as Promise<any>;
const put = async (p: string, v: unknown) => expect((await rest(p, { method: 'PUT', body: JSON.stringify(v) })).ok).toBe(true);
const clear = async () => { for (const c of [CLASS, CLASS2]) if (TOKEN && ownClass(c)) for (const p of [`${W}/oneLockSwitch/testClasses/${c}`, `${W}/oneLock/${c}`]) await rest(p, { method: 'DELETE' }); };
const contexts: BrowserContext[] = [];
const cleanFiles: (() => Promise<void>)[] = [];
test.beforeAll(clear);
test.afterAll(async () => {
  for (const run of cleanFiles.reverse()) await run().catch(e => console.log('cleanup: ' + e));
  await clear();
  for (const c of contexts) await c.close().catch(() => undefined);
});

async function newPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  contexts.push(ctx);
  // A preview address is not on the staging bucket's CORS list: give file answers the header (as worksheet-fill-in.spec.ts does).
  await ctx.route(/(firebasestorage|storage)\.googleapis\.com/, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    try { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); } catch { await route.abort().catch(() => undefined); }
  });
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  return page;
}
async function signInBoy(page: Page) {
  // The boy who is in both classes.
  const names = Object.values((await get(`${W}/classes/${CLASS2}/members`)) || {}).map((m: any) => String(m?.name || ''));
  const boy = credentials!.studentAccounts.find(s => names.includes(s.name));
  expect(boy, 'the boy in both classes has fictional credentials').toBeTruthy();
  const className = String(await get(`${W}/classes/${CLASS}/name`) || '');
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await page.locator('#studentNameInput').fill(boy!.name);
  await page.locator('#classPinInput').fill(boy!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: className, exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 60000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 60000 });
}
const lockState = (page: Page) => page.evaluate(() => (window as any).B3StudentLock?.oneLock?.() || null);
// The list is loaded, and neither cover is over the page, while the new lock really is the one deciding.
async function expectLibraryOpen(page: Page) {
  await expect.poll(async () => (await lockState(page))?.on, { timeout: 60000 }).toBe(true);
  await expect(page.locator('#addPdf')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#b3StudentLockCover').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('#b3-gate-overlay').filter({ visible: true })).toHaveCount(0);
}
const tools = (page: Page) => page.locator('#fttAnnotate button[data-tool]').filter({ visible: true });
const item = (page: Page, name: string) => page.locator('article.mf-item', { hasText: name }).first();
function pdf(): number[] {
  const text = 'BT /F1 20 Tf 50 700 Td (Fictional test page) Tj ET\n';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}endstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const at: number[] = [];
  objs.forEach((b, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return [...Buffer.from(out, 'latin1')];
}

test('My Files today: open with nothing opened, by link and by address, and what a boy can do inside', async ({ browser }) => {
  for (const c of [CLASS, CLASS2]) await put(`${W}/oneLockSwitch/testClasses/${c}`, true);
  const boy = await newPage(browser);
  await signInBoy(boy);

  // 1. Nothing is open for him, no lesson is running.
  await expect.poll(async () => (await lockState(boy))?.on, { timeout: 60000 }).toBe(true);
  expect((await lockState(boy)).open).toEqual(['class-pointer']);
  await expect(boy.locator('#studentSavedFilesLink')).toBeVisible();
  await shot(boy, 'home-nothing-open-link-still-there');
  await boy.locator('#studentSavedFilesLink').click();
  await expect(boy).toHaveURL(/my-files\.html/);
  await expectLibraryOpen(boy);
  await boy.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await expectLibraryOpen(boy);
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expectLibraryOpen(boy);
  await shot(boy, 'my-files-open-by-address');

  // 2. A teacher's "closed" for My Files means nothing yet, and the server refuses to save such an item.
  await put(`${W}/oneLock/${CLASS}`, { now: { t1: { who: 'class', items: { 'my-files': false }, at: Date.now(), until: Date.now() + 3600000, by: 'Rabbi Test' } }, changed: { at: Date.now(), by: 'Rabbi Test' } });
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expectLibraryOpen(boy);
  expect((await lockState(boy)).open).not.toContain('my-files');

  // 3. His other class, and a class he is not in.
  for (const c of [CLASS2, 'TEST-NOT-HIS-CLASS']) {
    await boy.goto(`${PAGE}?liveClass=${c}`, { waitUntil: 'domcontentloaded' });
    await expectLibraryOpen(boy);
    const folder = await boy.evaluate(async () => (await (window as any).firebase.auth().currentUser.getIdTokenResult()).claims.b3ClassId);
    expect(folder, 'the address never changes whose files are read').toBe(CLASS);
  }
  const stranger = await newPage(browser);
  await stranger.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await stranger.waitForTimeout(8000);
  await expect(stranger.locator('article.mf-item')).toHaveCount(0);
  await expect(stranger.locator('#addPdf')).toBeHidden();
  await shot(stranger, 'signed-out');

  // 4. Inside: his own PDF, a saved board, and a worksheet from the teacher.
  const t = await newPage(browser);
  await signInAdult(t, teacher!, SITE);
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 90000 }).toBe(true);
  const stamp = Date.now().toString(36), own = 'Own PDF ' + stamp, board = 'Board ' + stamp, sheet = 'Worksheet ' + stamp;
  const sent = await t.evaluate(async ({ bytes, name }) => {
    const f = (window as any).firebase, id = crypto.randomUUID() + '.pdf', ref = f.storage().ref('pointerPdfLibrary/' + f.auth().currentUser.uid + '/' + id);
    await ref.put(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), { contentType: 'application/pdf', customMetadata: { displayName: name, lastPage: '1' } });
    try { return await (window as any).FTTSavedWork.worksheets.send(id, name); } finally { await ref.delete(); }
  }, { bytes: pdf(), name: sheet });
  cleanFiles.push(() => t.evaluate(async id => { await (window as any).FTTSavedWork.worksheets.remove(id); }, sent.id));

  await boy.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await expectLibraryOpen(boy);
  cleanFiles.push(async () => {
    await boy.goto(PAGE, { waitUntil: 'domcontentloaded' });
    await boy.waitForFunction(() => !!(window as any).FTTSavedWork, null, { timeout: 45000 });
    await boy.evaluate(async mark => { const s = (window as any).FTTSavedWork.store; for (const f of await s.list()) if (f.name.includes(mark)) await s.remove(f); }, stamp);
  });
  await boy.evaluate(async ({ bytes, own, board }) => {
    const s = (window as any).FTTSavedWork.store;
    await s.savePdf(new File([new Uint8Array(bytes)], own + '.pdf', { type: 'application/pdf' }), { name: own });
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 300); x.fillStyle = '#c00'; x.fillRect(50, 50, 200, 100);
    const picture = await new Promise(r => c.toBlob(r, 'image/png'));
    await s.saveBoard({ name: board, data: { version: 2, kind: 'student-board', current: 0, activity: null, pages: [{ id: 'p1', strokes: [] }] }, picture });
  }, { bytes: pdf(), own, board });
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expect(item(boy, sheet)).toBeVisible({ timeout: 60000 });
  await shot(boy, 'my-files-three-kinds');

  await item(boy, own).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(boy.locator('#viewerPage canvas')).toBeVisible({ timeout: 45000 });
  await expect(tools(boy), 'his own PDF is read only').toHaveCount(0);
  await expect(boy.locator('#viewerSave')).toBeHidden();
  await shot(boy, 'own-pdf-read-only');
  await boy.locator('#viewerBack').click();

  await item(boy, board).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(boy.locator('dialog img.ftt-picture')).toBeVisible({ timeout: 45000 });
  await expect(tools(boy), 'a saved board is a picture').toHaveCount(0);
  await shot(boy, 'saved-board-is-a-picture');
  await boy.locator('dialog').getByRole('button', { name: 'Close' }).click();

  await item(boy, sheet).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(boy.locator('#viewerPage canvas')).toBeVisible({ timeout: 45000 });
  await expect(boy.locator('#fttAnnotate button[data-tool="pen"]'), 'a teacher\'s worksheet has the drawing tools').toBeVisible({ timeout: 30000 });
  await shot(boy, 'teacher-worksheet-has-drawing-tools');
  await boy.locator('#viewerBack').click();

  // 5. A board the teacher gives, then takes back by closing Student Whiteboards.
  await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 180000, message: 'the boy joins the lesson' }).toBeGreaterThanOrEqual(1);
  await t.getByRole('button', { name: /^Student Whiteboards/ }).click();
  await expect(boy.locator('#myBoard .boards-bar')).toBeVisible({ timeout: 90000 });
  await shot(boy, 'teacher-gave-a-board');
  // His own page opens the tab (as the board's "See all my files" button does), so the tab has his sign-in.
  const opened = boy.context().waitForEvent('page');
  await boy.evaluate(url => { window.open(url, '_blank'); }, `${PAGE}?liveClass=${CLASS}`);
  const files = await opened;
  await expectLibraryOpen(files);
  await t.getByRole('button', { name: /Close boards/ }).click();
  await expect(boy.locator('#myBoard .boards-bar')).toBeHidden({ timeout: 60000 });
  await expectLibraryOpen(files);   // the tab that was already open
  await files.reload({ waitUntil: 'domcontentloaded' });
  await expectLibraryOpen(files);
  for (const name of [own, board, sheet]) await expect(item(files, name)).toBeVisible({ timeout: 60000 });
  await shot(files, 'after-the-board-was-taken-back-still-open');
});
