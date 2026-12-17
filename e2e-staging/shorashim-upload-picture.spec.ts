import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
// Owner 2026-12-16: "Upload picture" on the Picture Suggestions page. The owner chooses a file, sees it, presses Use: it is stored and
// PROPOSED only. A boy sees it only after Approve. Fictional staging accounts and the run's own class; the one word used is put back after.
const SITE = String(process.env.FTT_SHORASHIM_UPLOAD_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_UPLOAD_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_UPLOAD_SHOTS || path.join('staging-results', 'shorashim-upload-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const creds = loadCredentials();
const boy = creds?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === 'Test Student A1');
const teacher = creds?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const owner = creds?.adultAccounts.find(a => a.role === 'owner') as any;
test.skip(!SITE || !boy || !teacher || !owner, 'NOT VERIFIED: set FTT_SHORASHIM_UPLOAD_PREVIEW and the fictional staging credentials');
const BOY_ID = 'test_student_alef', LEVEL = 41;   // A1: shorashim-pictures-tabs uses (and cleans up) A2 in the same run
const tempClass = (...a: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...a], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
let n = 0;
const shot = (p: Page, name: string) => p.screenshot({ path: path.join(SHOTS, String(++n).padStart(2, '0') + '-' + name + '.png') });
const db = (p: Page, op: 'get' | 'set', at: string, value?: any) => p.evaluate(async ([o, a, v]: any) => {
  const r = (window as any).firebase.database().ref(a);
  if (o === 'get') return (await r.once('value')).val();
  await r.set(v); return null;
}, [op, at, value === undefined ? null : value]);

async function boyMeetsWord(p: Page) {
  await p.goto(`${SITE}/shorashim/revamp/index.html`, { waitUntil: 'domcontentloaded' });
  await p.locator('#startBtn').click({ timeout: 60000 });
  await expect(p.locator('#v-meet')).toBeVisible({ timeout: 30000 });
  return (await p.locator('#meetHe').innerText()).trim();
}

test('owner uploads a picture; it waits for Approve; a boy sees it only after Approve', async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const own = !process.env.FTT_SHORASHIM_UPLOAD_CLASS;
  if (own) { try { tempClass('delete', 'TEST-SHORASHIM-UPLOAD'); } catch { /* nothing left over */ } }
  const CLASS = process.env.FTT_SHORASHIM_UPLOAD_CLASS || tempClass('create', '--name', 'shorashim-upload', '--student', BOY_ID, '--teacher', teacher.uid);
  const view = { width: 1366, height: 768 };
  const oCtx = await browser.newContext({ viewport: view }), sCtx = await browser.newContext({ viewport: view });
  const o = await oCtx.newPage(), s = await sCtx.newPage();
  const bank = await (await fetch(SITE + '/shorashim/revamp/bank.json?v=' + Date.now())).json();
  const start = `shorashimPath/b3-2026/${CLASS}/students/${BOY_ID}`;
  let word: any = null, before: any = null;
  try {
    await signInAdult(o, owner, SITE);
    await o.goto(`${SITE}/shorashim/revamp/pictures.html`, { waitUntil: 'domcontentloaded' });
    await expect(o.locator('#p-body')).toBeVisible({ timeout: 60000 });
    await db(o, 'set', start + '/teacher', { startLevel: LEVEL, updatedAt: Date.now() });

    await s.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await s.locator('#studentNameInput').fill(boy!.name);
    await s.locator('#classPinInput').fill(boy!.passcode);
    await s.locator('#studentSignInBtn').click();
    const pick = s.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5) });
    await pick.or(s.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
    if (await pick.isVisible()) await pick.click();
    await expect(s.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    const he = await boyMeetsWord(s);
    word = bank.entries.find((e: any) => e.level === LEVEL && e.he === he);
    expect(word, 'the word the boy meets is in level ' + LEVEL).toBeTruthy();

    const A = 'shorashimPictures/approved/' + word.id, P = 'shorashimPictures/proposed/' + word.id;
    before = { A: await db(o, 'get', A), P: await db(o, 'get', P) };
    await db(o, 'set', A, null); await db(o, 'set', P, null);
    await o.reload({ waitUntil: 'domcontentloaded' });
    await expect(o.locator('#p-body')).toBeVisible({ timeout: 60000 });
    await o.locator('[data-show="all"]').click();
    await o.locator('#pSearch').fill(word.he);
    const card = o.locator(`.p2card[data-id="${word.id}"]`);
    await card.getByRole('button', { name: 'Replace' }).click();
    await expect(o.locator('#pUpBtn')).toBeVisible();
    await shot(o, 'owner-upload-picture-button');

    // a file that is not a picture is refused and nothing is picked
    await o.locator('#pUpFile').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
    await expect(o.locator('#pUpMsg')).toHaveClass(/err/);
    await expect(o.locator('#pUpImg')).toBeHidden();

    const png = await o.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 1400; const x = c.getContext('2d')!; x.fillStyle = '#bae6fd'; x.fillRect(0, 0, 1400, 1400); x.fillStyle = '#16a34a'; x.fillRect(0, 950, 1400, 450); x.fillStyle = '#f59e0b'; x.beginPath(); x.arc(700, 600, 300, 0, 7); x.fill(); return c.toDataURL('image/png').split(',')[1]; });
    await o.locator('#pUpFile').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(o.locator('#pUpImg')).toBeVisible();
    const card0 = await o.locator('#pDlg .card').boundingBox();
    expect(card0!.y, 'the window fits on the screen').toBeGreaterThanOrEqual(0);
    expect(card0!.y + card0!.height, 'the window fits on the screen').toBeLessThanOrEqual(768);
    await shot(o, 'owner-chosen-picture-before-use');
    expect(await db(o, 'get', P), 'nothing is saved before Use').toBeNull();

    await o.locator('#pUse').click();
    await expect(o.locator('#pDlg')).toBeHidden({ timeout: 30000 });
    await expect(card.getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect.poll(() => card.locator('.picimg').evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 20000 }).toBeGreaterThan(0);
    const proposed = await db(o, 'get', P) as any;
    expect(proposed.url).toContain('/o/shorashim-teacher-pictures%2F');
    expect(await db(o, 'get', A), 'the upload approves nothing').toBeNull();
    await shot(o, 'owner-uploaded-picture-waits-for-approve');

    expect(await boyMeetsWord(s)).toBe(he);
    await expect(s.locator('#meetPic'), 'a boy does not see it before Approve').toBeHidden();
    await shot(s, 'boy-before-approve-no-picture');

    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card).toContainText('Approved');
    expect((await db(o, 'get', A) as any).url).toBe(proposed.url);
    await shot(o, 'owner-approved');
    expect(await boyMeetsWord(s)).toBe(he);
    await expect.poll(() => s.locator('#meetPic .picimg').evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 20000 }).toBeGreaterThan(0);
    await shot(s, 'boy-after-approve-sees-the-picture');
  } finally {
    if (word && before) {
      await db(o, 'set', 'shorashimPictures/approved/' + word.id, before.A).catch(e => console.warn('put back failed', e));
      await db(o, 'set', 'shorashimPictures/proposed/' + word.id, before.P).catch(e => console.warn('put back failed', e));
    }
    await db(o, 'set', start, null).catch(() => undefined);
    if (own) { try { tempClass('delete', CLASS); } catch (e) { console.warn('class delete failed', e); } }
    await Promise.all([oCtx, sCtx].map(c => c.close().catch(() => undefined)));
  }
});
