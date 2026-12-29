import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Issue #1586: My Files has its own lock, against the real staging server (oneLockSave and oneLockStatus with the item "my-files").
// The new lock is on ONLY for this run's own two fictional classes (oneLockSwitch/testClasses/<TEST-...>).
//   1. Nothing opened: no My files button on Home; the direct address (also with another or a made-up class) is covered; signed out: nothing.
//   2. The worksheet his teacher sent still opens, on My worksheets, without his own files.
//   3. The teacher opens My Files on "What's open, when": his library is there. His other class cannot open it for him in this class's time.
//   4. The teacher closes it while he draws on the worksheet: covered at once, his drawing saved, every file still there.
//   5. A board the teacher gives and takes back while My Files is closed: the board works, My Files stays closed before, during and after.
// The same with made-up servers and many more cases: e2e/my-files-own-lock.spec.ts. Run on GitHub (Staging browser tests).
const SITE = String(process.env.FTT_MFLOCK_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_MFLOCK_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_MFLOCK_SHOTS || path.join('staging-results', 'my-files-lock-shots');
const CLASS = String(process.env.FTT_MFLOCK_CLASS || '');
const CLASS2 = String(process.env.FTT_MFLOCK_CLASS2 || '');
const TOKEN = String(process.env.ACCESS_TOKEN || '');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const W = 'b3Games/workspaces/b3-2026';
const SCHED = (c: string) => `multiplayerCenter/workspaces/b3-2026/classes/${c}/schedule`;
const SHEETS = `${SITE}/class-pointer-prototype/worksheet.html`;
const PAGE = `${SITE}/class-pointer-prototype/my-files.html`;
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownClass = (c: string) => /^TEST-[A-Z0-9-]+$/.test(c) && !['TEST-ALEF', 'TEST-BEIS'].includes(c);
test.skip(!SITE || !ownClass(CLASS) || !ownClass(CLASS2) || !TOKEN || !teacher, 'NOT VERIFIED: run on GitHub (Staging browser tests).');
test.setTimeout(12 * 60 * 1000);
test.use({ actionTimeout: 45000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const rest = (p: string, init?: RequestInit) => fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(TOKEN)}`, init);
const get = async (p: string) => (await rest(p)).json() as Promise<any>;
const put = async (p: string, v: unknown) => expect((await rest(p, { method: 'PUT', body: JSON.stringify(v) })).ok).toBe(true);
const clear = async () => { for (const c of [CLASS, CLASS2]) if (TOKEN && ownClass(c)) for (const p of [`${W}/oneLockSwitch/testClasses/${c}`, `${W}/oneLock/${c}`, SCHED(c)]) await rest(p, { method: 'DELETE' }); };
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

const cover = (page: Page) => page.locator('#b3-gate-overlay, #b3StudentLockCover').filter({ visible: true }).first();
async function expectLibraryClosed(page: Page) {
  await expect(cover(page)).toContainText('closed right now', { timeout: 60000 });
  await expect(page.locator('article.mf-item')).toHaveCount(0);
}
// A class time of this class that is running now, so this class alone decides for him.
const meetsNow = (c: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const now = Number(p.hour) * 60 + Number(p.minute), hhmm = (m: number) => { m = Math.max(0, Math.min(1439, m)); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  return put(SCHED(c), { days: { [String(p.weekday).toLowerCase().slice(0, 3)]: { a: { start: hhmm(now - 10), end: hhmm(now + 50) } } } });
};
const myOpen = async (page: Page) => ((await lockState(page))?.open || []).includes('my-files');
// The teacher's own page: one item, for the whole class.
const lockItem = (page: Page) => page.locator('#rows .item[data-item="my-files"]');
async function teacherSets(page: Page, open: boolean) {
  await page.locator('#nowWho').getByRole('button', { name: 'The whole class' }).click();
  await lockItem(page).getByRole('button', { name: open ? /^Open / : /^Close / }).click();
  await expect(lockItem(page)).toHaveAttribute('data-state', open ? 'open' : 'closed', { timeout: 60000 });
}

test('My Files follows its own lock on the real staging server; sent worksheets and the teacher\'s board still work', async ({ browser }) => {
  await meetsNow(CLASS);
  for (const c of [CLASS, CLASS2]) await put(`${W}/oneLockSwitch/testClasses/${c}`, true);
  const boy = await newPage(browser), t = await newPage(browser);
  await signInBoy(boy);
  await signInAdult(t, teacher!, SITE);
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 90000 }).toBe(true);
  const stamp = Date.now().toString(36), own = 'Own PDF ' + stamp, board = 'Board ' + stamp, sheet = 'Worksheet ' + stamp;
  const names = (page: Page) => page.evaluate(async mark => (await (window as any).FTTSavedWork.store.list()).filter((f: any) => f.name.includes(mark)).map((f: any) => f.id).sort(), stamp);
  const filled = (page: Page, id: string) => page.evaluate(async sheetId => (await (window as any).FTTSavedWork.store.list()).filter((f: any) => f.worksheet && f.sheetId === sheetId).length, id);

  const sent = await test.step('the teacher sends a worksheet; the boy has a PDF and a board of his own', async () => {
    const it = await t.evaluate(async ({ bytes, name }) => {
      const f = (window as any).firebase, id = crypto.randomUUID() + '.pdf', ref = f.storage().ref('pointerPdfLibrary/' + f.auth().currentUser.uid + '/' + id);
      await ref.put(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), { contentType: 'application/pdf', customMetadata: { displayName: name, lastPage: '1' } });
      try { return await (window as any).FTTSavedWork.worksheets.send(id, name); } finally { await ref.delete(); }
    }, { bytes: pdf(), name: sheet });
    cleanFiles.push(() => t.evaluate(async id => { await (window as any).FTTSavedWork.worksheets.remove(id); }, it.id));
    await boy.goto(SHEETS, { waitUntil: 'domcontentloaded' });
    await expect(item(boy, sheet)).toBeVisible({ timeout: 60000 });
    cleanFiles.push(async () => {
      await boy.goto(SHEETS, { waitUntil: 'domcontentloaded' });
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
    return it;
  });
  const mine = await names(boy);
  expect(mine.length).toBe(2);

  await test.step('1. closed: no button, and the address does not get him in', async () => {
    await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect.poll(async () => (await lockState(boy))?.on, { timeout: 60000 }).toBe(true);
    await expect(boy.locator('#studentWorksheetsLink')).toBeVisible({ timeout: 30000 });
    await expect(boy.locator('#studentSavedFilesLink')).toBeHidden();
    await shot(boy, 'home-my-files-closed-worksheets-button');
    for (const q of ['', `?liveClass=${CLASS2}`, '?liveClass=TEST-NOT-HIS-CLASS']) { await boy.goto(PAGE + q, { waitUntil: 'domcontentloaded' }); await expectLibraryClosed(boy); }
    await shot(boy, 'direct-address-closed');
    const stranger = await newPage(browser);
    await stranger.goto(PAGE, { waitUntil: 'domcontentloaded' });
    await stranger.waitForTimeout(8000);
    await expect(stranger.locator('article.mf-item')).toHaveCount(0);
    await expect(stranger.locator('#addPdf')).toBeHidden();
  });

  await test.step('2. the sent worksheet still opens, without his own files', async () => {
    await boy.goto(SHEETS, { waitUntil: 'domcontentloaded' });
    await expect(item(boy, sheet)).toBeVisible({ timeout: 60000 });
    await expect(boy.locator('body')).not.toContainText(own);
    await expect(boy.locator('body')).not.toContainText(board);
    await expect(boy.locator('#addPdf').filter({ visible: true })).toHaveCount(0);
    await item(boy, sheet).getByRole('button', { name: 'Open', exact: true }).click();
    await expect(boy.locator('#viewerPage canvas').first()).toBeVisible({ timeout: 45000 });
    await expect(boy.locator('#fttAnnotate button[data-tool="pen"]')).toBeVisible({ timeout: 30000 });
    await shot(boy, 'sent-worksheet-open-while-my-files-closed');
    await boy.locator('#viewerBack').click();
  });

  const lockPage = await t.context().newPage();
  await test.step('3. his other class cannot open it now; his teacher can, on the real page', async () => {
    await put(`${W}/oneLock/${CLASS2}`, { now: { t1: { who: 'class', items: { 'my-files': true }, at: Date.now(), until: Date.now() + 3600000, by: 'Rabbi Test' } }, changed: { at: Date.now(), by: 'Rabbi Test' } });
    await boy.goto(PAGE, { waitUntil: 'domcontentloaded' });
    await expectLibraryClosed(boy);
    await lockPage.goto(`${SITE}/one-lock.html?class=${encodeURIComponent(CLASS)}`, { waitUntil: 'domcontentloaded' });
    await expect(lockItem(lockPage)).toHaveAttribute('data-state', 'closed', { timeout: 60000 });
    await teacherSets(lockPage, true);
    await shot(lockPage, 'teacher-opened-my-files');
    await expectLibraryOpen(boy);   // the page he had in front of him opens by itself
    for (const name of [own, board, sheet]) await expect(item(boy, name)).toBeVisible({ timeout: 60000 });
    await shot(boy, 'my-files-open');
  });

  await test.step('4. closed while he draws on the worksheet: covered, saved, nothing deleted', async () => {
    await item(boy, sheet).getByRole('button', { name: 'Open', exact: true }).click();
    const pen = boy.locator('#fttAnnotate button[data-tool="pen"]');
    await expect(pen).toBeVisible({ timeout: 45000 });
    await pen.click();
    const at = (await boy.locator('#viewerPage canvas').first().boundingBox())!;
    const y = Math.max(at.y, 0) + 200;
    await boy.mouse.move(at.x + 120, y); await boy.mouse.down();
    await boy.mouse.move(at.x + 260, y + 60, { steps: 12 }); await boy.mouse.up();
    await shot(boy, 'drawing-on-the-worksheet');
    await teacherSets(lockPage, false);
    await expect(cover(boy)).toContainText('closed right now', { timeout: 60000 });
    await expect(tools(boy)).toHaveCount(0);
    await expect.poll(() => filled(boy, sent.id), { timeout: 60000, message: 'his drawing is saved' }).toBe(1);
    expect(await names(boy)).toEqual(expect.arrayContaining(mine));
    await shot(boy, 'closed-while-drawing');
    await boy.goto(`${SHEETS}?sheet=${sent.id}`, { waitUntil: 'domcontentloaded' });
    await expect(boy.locator('#viewerPage canvas').first()).toBeVisible({ timeout: 60000 });
    await shot(boy, 'his-drawing-is-still-there');
  });

  await test.step('5. a board given and taken back while My Files is closed', async () => {
    await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 180000, message: 'the boy joins the lesson' }).toBeGreaterThanOrEqual(1);
    await t.getByRole('button', { name: /^Student Whiteboards/ }).click();
    await expect(boy.locator('#myBoard .boards-bar')).toBeVisible({ timeout: 90000 });
    expect(await myOpen(boy)).toBe(false);
    await shot(boy, 'teacher-gave-a-board-my-files-closed');
    const opened = boy.context().waitForEvent('page');
    await boy.evaluate(url => { window.open(url, '_blank'); }, `${PAGE}?liveClass=${CLASS}`);
    const files = await opened;
    await expectLibraryClosed(files);
    await t.getByRole('button', { name: /Close boards/ }).click();
    await expect(boy.locator('#myBoard .boards-bar')).toBeHidden({ timeout: 60000 });
    await files.reload({ waitUntil: 'domcontentloaded' });
    await expectLibraryClosed(files);
    // Opened again by his teacher: everything he had is there.
    await teacherSets(lockPage, true);
    await files.reload({ waitUntil: 'domcontentloaded' });
    await expectLibraryOpen(files);
    for (const name of [own, board, sheet]) await expect(item(files, name)).toBeVisible({ timeout: 60000 });
    expect(await names(files)).toEqual(expect.arrayContaining(mine));
    await shot(files, 'opened-again-everything-still-there');
  });
});
