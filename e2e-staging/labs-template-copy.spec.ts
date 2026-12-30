import { test, expect, type Browser, type BrowserContext, type Page, type FrameLocator } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult, signInStudent as signInFixedStudent } from './staging-common';

// Teacher Labs, boys using a teacher's OWN COPY of a ready tool (labs/templates), on a staging preview, fictional accounts and the
// run's own temporary class only. The teacher makes TWO copies of the same tool, so anything that leaks between copies shows up:
//   closed until opened -> a boy's answers are kept after a reload, are his alone, and stay in that copy -> Follow me on copy A holds
//   only the boys in copy A; a boy in copy B moves freely -> a boy of another class sees neither copy, its work nor its Follow me
//   -> replacing a copy keeps the boys' answers -> deleting one copy leaves the other.
// Run on GitHub with students=5 (fresh boys who are only in this run's class), which sets FTT_LABS_BOYS.
const SITE = String(process.env.FTT_LABS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_LABS_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_LABS_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_LABS_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_LABS_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const FN = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/teacherLabs';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const LAB = 'ci-copies';
const SHOTS = process.env.FTT_LABS_SHOTS || path.join('staging-results', 'labs-template-copy-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boys = FRESH ? FRESH.boys.slice(0, 2) : [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
const otherClassBoy = credentials?.studentAccounts.find(s => s.classId === 'TEST-BEIS');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const contexts: BrowserContext[] = [];
async function newPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  return page;
}
async function signInStudent(page: Page, s: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(s.name);
  await page.locator('#classPinInput').fill(s.passcode);
  await page.locator('#studentSignInBtn').click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const call = (page: Page, body: Record<string, unknown>) => page.evaluate(async ([url, b]) => {
  const token = await (window as any).firebase.auth().currentUser.getIdToken();
  const r = await fetch(url as string, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}, [FN, body] as const);
const tool = (page: Page): FrameLocator => page.frameLocator('iframe[sandbox]');
async function expectOnPage(page: Page, p: number, locked: boolean) {
  const f = tool(page);
  await expect(page.locator('#follow'), 'boys never see the Follow me switch').toBeHidden();
  await expect(f.locator('#pageNum')).toHaveText(`Page ${p} of 4`, { timeout: 30000 });
  if (locked) {
    await expect(f.locator('#next')).toBeDisabled({ timeout: 15000 });
    await expect(f.locator('#back')).toBeDisabled();
    await expect(f.locator('#lockNote')).toBeVisible();
    await expect(page.locator('#locked')).toBeVisible();
  } else {
    await expect(f.locator('#lockNote')).toBeHidden({ timeout: 15000 });
    await expect(page.locator('#locked')).toBeHidden();
  }
}
const view = (id: string) => `${SITE}/labs/view.html?id=${id}&lab=${LAB}`;
async function openTool(boy: Page, id: string) { await boy.goto(view(id), { waitUntil: 'domcontentloaded' }); await expect(tool(boy).locator('#pageNum')).toHaveText(/Page \d of 4/, { timeout: 45000 }); }
async function answer(boy: Page, text: string) {
  await tool(boy).locator('#answer-1').fill(text);
  await expect(tool(boy).locator('#saved')).toHaveText('Saved', { timeout: 20000 });
}

let teacher: Page, owner: Page, boy1: Page, boy2: Page, outsider: Page;
let teacherUid = '', a = '', b = '';

test.describe.configure({ mode: 'serial' });
test.setTimeout(4 * 60 * 1000);
test.skip(!SITE || !CLASS || boys.length < 2 || !teacherAccount || !ownerAccount || !otherClassBoy, 'NOT VERIFIED: run on GitHub with students=5 (fresh boys)');

test.beforeAll(async ({ browser }) => {
  teacher = await newPage(browser); owner = await newPage(browser); boy1 = await newPage(browser); boy2 = await newPage(browser); outsider = await newPage(browser);
  await signInAdult(teacher, teacherAccount!, SITE);
  await signInAdult(owner, ownerAccount!, SITE);
  teacherUid = await teacher.evaluate(() => (window as any).firebase.auth().currentUser.uid);
  const on = await call(owner, { action: 'setBuilder', uid: teacherUid, on: true, lab: LAB });
  expect(on.status, JSON.stringify(on.data)).toBe(200);
  await signInStudent(boy1, boys[0]); await signInStudent(boy2, boys[1]);
  await signInFixedStudent(outsider, otherClassBoy!, SITE);
});
test.afterAll(async () => {
  try {
    if (teacher) for (const id of [a, b]) if (id) await call(teacher, { action: 'delete', id });
    if (owner && teacherUid) await call(owner, { action: 'setBuilder', uid: teacherUid, on: false });
    if (process.env.ACCESS_TOKEN && CLASS) for (const p of ['labWork', 'labFollow']) await fetch(`${DB}/${p}/b3-2026/${CLASS}.json`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + process.env.ACCESS_TOKEN } });
  } finally { for (const c of contexts) await c.close(); }
});

async function makeCopy(name: string) {
  await teacher.goto(SITE + '/labs/manage.html', { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#app')).toBeVisible({ timeout: 45000 });
  await teacher.getByRole('button', { name: 'Start from an existing tool' }).click();
  await teacher.locator('[data-template="page-questions"]').getByRole('button', { name: 'Make my own copy' }).click();
  await expect(teacher.locator('#fileNote')).toContainText('Your own copy');
  await teacher.locator('#name').fill(name);
  await teacher.locator(`#classes input[value="${CLASS}"]`).check();
  await teacher.locator('#save').click();
  const row = teacher.locator('#tools .tool', { hasText: name });
  await expect(row).toBeVisible({ timeout: 45000 });
  return (await row.getAttribute('data-tool')) || '';
}

test('1. two copies of one tool are two tools, closed for the boys until the teacher opens them', async () => {
  a = await makeCopy('Copy one'); b = await makeCopy('Copy two');
  expect(a).toMatch(/^lb_[a-z0-9]{16}$/); expect(b).toMatch(/^lb_[a-z0-9]{16}$/); expect(a).not.toBe(b);
  const list = async () => ((await call(boy1, { action: 'forClass' })).data.tools || []).filter((t: any) => [a, b].includes(t.id)).map((t: any) => [t.name, t.open]).sort();
  await expect.poll(list, { timeout: 30000 }).toEqual([['Copy one', false], ['Copy two', false]]);
  expect((await call(boy1, { action: 'open', id: a })).status, 'a closed copy cannot be opened by its address').toBeGreaterThanOrEqual(400);
  await teacher.goto(`${SITE}/multiplayer/index.html?classId=${CLASS}&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await teacher.locator('#whatBoysBtn').click();
  const dialog = teacher.locator('#itemChooser');
  await expect(dialog.locator(`[data-item="lab-${a.slice(3)}"]`)).toBeVisible({ timeout: 45000 });
  await dialog.locator(`[data-switch="lab-${a.slice(3)}"]`).click();
  await expect.poll(list, { timeout: 45000, message: 'opening one copy opens only that copy' }).toEqual([['Copy one', true], ['Copy two', false]]);
  await dialog.locator(`[data-switch="lab-${b.slice(3)}"]`).click();
  await expect.poll(list, { timeout: 45000 }).toEqual([['Copy one', true], ['Copy two', true]]);
});

test('2. a boy\'s answers are kept after a reload, are his alone, and stay in that copy', async () => {
  await openTool(boy1, a); await answer(boy1, 'Adam');
  await openTool(boy1, a);
  await expect(tool(boy1).locator('#answer-1')).toHaveValue('Adam', { timeout: 20000 });
  await shot(boy1, '01-boy-finds-his-answer-after-reload');
  await openTool(boy2, a);
  await expect(tool(boy2).locator('#answer-1'), 'another boy starts empty').toHaveValue('');
  await openTool(boy1, b);
  await expect(tool(boy1).locator('#answer-1'), 'the other copy starts empty').toHaveValue('');
  await answer(boy1, 'Second copy');
  await openTool(boy1, a);
  await expect(tool(boy1).locator('#answer-1')).toHaveValue('Adam', { timeout: 20000 });
});

test('3. Follow me on one copy never moves or locks a boy in the other copy', async () => {
  await openTool(boy1, a); await openTool(boy2, b);
  await teacher.goto(view(a) + '&class=' + CLASS, { waitUntil: 'domcontentloaded' });
  await expect(tool(teacher).locator('#pageNum')).toHaveText('Page 1 of 4', { timeout: 45000 });
  await tool(teacher).locator('#next').click(); await tool(teacher).locator('#next').click();
  await expect(teacher.locator('#followBtn')).toBeEnabled({ timeout: 15000 });
  await teacher.locator('#followBtn').click();
  await expectOnPage(boy1, 3, true);
  await expect(teacher.locator('#followCount'), 'only the boy in this copy is counted').toHaveText('1 / 1 following', { timeout: 45000 });
  await expectOnPage(boy2, 1, false);
  await tool(boy2).locator('#next').click();
  await expectOnPage(boy2, 2, false);
  await shot(teacher, '02-teacher-follow-me-copy-one'); await shot(boy1, '03-boy-in-copy-one-follows'); await shot(boy2, '04-boy-in-copy-two-is-free');
});

test('4. a boy of another class sees neither copy, nor its answers, nor its Follow me; a boy of the class cannot change Follow me', async () => {
  expect(((await call(outsider, { action: 'forClass' })).data.tools || []).filter((t: any) => [a, b].includes(t.id))).toEqual([]);
  expect((await call(outsider, { action: 'open', id: a })).status).toBeGreaterThanOrEqual(400);
  const read = (page: Page) => page.evaluate(async ([cls, id]) => {
    const db = (window as any).firebase.database(), tryIt = (p: Promise<unknown>) => p.then(() => 'ALLOWED', () => 'refused');
    return { work: await tryIt(db.ref(`labWork/b3-2026/${cls}/${id}`).once('value')), follow: await tryIt(db.ref(`labFollow/b3-2026/${cls}/${id}/state`).once('value')),
      change: await tryIt(db.ref(`labFollow/b3-2026/${cls}/${id}/state`).set({ on: false, page: 1, total: 4, at: (window as any).firebase.database.ServerValue.TIMESTAMP })) };
  }, [CLASS, a]);
  expect(await read(outsider)).toEqual({ work: 'refused', follow: 'refused', change: 'refused' });
  expect(await read(boy2)).toEqual({ work: 'refused', follow: 'ALLOWED', change: 'refused' });
  await expectOnPage(boy1, 3, true);
  await teacher.locator('#followBtn').click();
  await expectOnPage(boy1, 3, false);
});

test('5. replacing a copy keeps the boys\' answers; deleting one copy leaves the other and its answers', async () => {
  await teacher.goto(SITE + '/labs/manage.html', { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#app')).toBeVisible({ timeout: 45000 });
  await teacher.locator(`[data-tool="${a}"]`).getByRole('button', { name: 'Change or replace' }).click();
  const page = fs.readFileSync(path.join(__dirname, '..', 'labs', 'samples', 'follow-me-sample.html'), 'utf8').replace(/<title>[^<]*<\/title>/, '<title>Changed copy</title>');
  await teacher.locator('#files').setInputFiles({ name: 'index.html', mimeType: 'text/html', buffer: Buffer.from(page) });
  await teacher.locator('#save').click();
  await expect(teacher.locator(`[data-tool="${a}"]`)).toContainText('version 2', { timeout: 45000 });
  await openTool(boy1, a);
  await expect(tool(boy1).locator('#answer-1')).toHaveValue('Adam', { timeout: 20000 });
  expect((await call(teacher, { action: 'delete', id: b })).status).toBe(200);
  expect((await call(boy1, { action: 'open', id: b })).status).not.toBe(200);
  await openTool(boy1, a);
  await expect(tool(boy1).locator('#answer-1')).toHaveValue('Adam', { timeout: 20000 });
});
