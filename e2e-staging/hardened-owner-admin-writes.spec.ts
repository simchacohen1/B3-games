import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Hardened rules (PR #1133), owner fixes found right after the 2026-12-10 live switch. Real Owner Admin page, real writes:
//   owner : deletes a throwaway class from Classes & Students (one update: the class AND its contentGrants), and gives then takes
//           away the Yiddish "Wine Merchant" story for the run's temporary class (contentGrants/<class>/yiddishWineMerchant).
//   teacher (the run's class teacher): the same three writes, sent straight to the database from his signed-in page, are refused,
//           and he cannot read or write the owner's Class Dashboard saved messages (studentRewards/privateClassDashboardTemplates).
//   owner : saves a Class Dashboard saved message with the page's own save code (studentRewards/privateClassDashboardTemplates).
// Fictional staging accounts only; the throwaway class is made by the owner here and is gone at the end (deleted by the test,
// or removed in afterAll if the test failed before that).
const SITE = String(process.env.FTT_OWNERFIX_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_OWNERFIX_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = process.env.FTT_OWNERFIX_CLASS || '';
const SHOTS = process.env.FTT_OWNERFIX_SHOTS || path.join('staging-results', 'hardened-owner-admin-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const owner = credentials?.adultAccounts.find(a => a.role === 'owner');
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !owner || !teacher, 'NOT VERIFIED: needs FTT_OWNERFIX_PREVIEW, FTT_OWNERFIX_CLASS and the fictional staging credentials');
test.describe.configure({ mode: 'serial' });
test.setTimeout(300000);

const WS = 'b3Games/workspaces/b3-2026';
const THROWAWAY = 'TEST-OWNERFIX-' + Date.now().toString(36);
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

// Direct database calls from the signed-in page: { ok } or { ok: false, code }.
const dbCall = (page: Page, op: 'get' | 'set' | 'update', at: string, value?: unknown) => page.evaluate(async ({ op, at, value }) => {
  const ref = (window as any).firebase.database().ref(at);
  try {
    if (op === 'get') return { ok: true, value: (await ref.once('value')).val() };
    if (op === 'set') await ref.set(value); else await ref.update(value as object);
    return { ok: true };
  } catch (e: any) { return { ok: false, code: String(e?.code || e?.message || e) }; }
}, { op, at, value });

async function signIn(ctx: BrowserContext, who: { email: string; password: string }) {
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  await page.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await page.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, who);
  return page;
}

let octx: BrowserContext, tctx: BrowserContext, ownerPage: Page, teacherPage: Page, school = '';

test.beforeAll(async ({ browser }) => {
  octx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  tctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  ownerPage = await signIn(octx, owner!);
  teacherPage = await signIn(tctx, teacher!);
  const cls = await dbCall(ownerPage, 'get', `${WS}/classes/${CLASS}`);
  expect(cls.ok, 'the owner reads the run class').toBe(true);
  school = String((cls as any).value?.schoolId || '');
  expect(school, 'the run class belongs to a school').not.toBe('');
  // The throwaway class: same school, no students (Owner Admin offers Delete only for an empty class), plus a story grant,
  // so deleting it really clears contentGrants too.
  expect((await dbCall(ownerPage, 'set', `${WS}/classes/${THROWAWAY}`, { name: 'Owner fix delete test', active: true, schoolId: school, createdAt: Date.now() })).ok).toBe(true);
  expect((await dbCall(ownerPage, 'set', `${WS}/contentGrants/${THROWAWAY}/yiddishWineMerchant`, true)).ok, 'owner writes a content grant').toBe(true);
});

test.afterAll(async () => {
  if (ownerPage) {
    await dbCall(ownerPage, 'update', WS, { [`classes/${THROWAWAY}`]: null, [`contentGrants/${THROWAWAY}`]: null }).catch(() => undefined);
    await dbCall(ownerPage, 'set', `${WS}/contentGrants/${CLASS}`, null).catch(() => undefined);
  }
  await octx?.close().catch(() => undefined);
  await tctx?.close().catch(() => undefined);
});

test('a teacher is refused all three owner writes and the owner saved messages', async () => {
  const story = `${WS}/contentGrants/${CLASS}/yiddishWineMerchant`;
  const denied = (r: any) => expect(r.ok === false && /permission/i.test(r.code), JSON.stringify(r)).toBe(true);
  denied(await dbCall(teacherPage, 'set', story, true));
  denied(await dbCall(teacherPage, 'update', WS, { [`classes/${THROWAWAY}`]: null, [`contentGrants/${THROWAWAY}`]: null }));
  denied(await dbCall(teacherPage, 'set', `${WS}/contentGrants/${THROWAWAY}`, null));
  const tuid = await teacherPage.evaluate(() => (window as any).firebase.auth().currentUser.uid);
  const ouid = await ownerPage.evaluate(() => (window as any).firebase.auth().currentUser.uid);
  denied(await dbCall(teacherPage, 'set', `studentRewards/privateClassDashboardTemplates/${tuid}`, { t1: { name: 'x', text: 'y', updatedAt: Date.now() } }));
  denied(await dbCall(teacherPage, 'get', `studentRewards/privateClassDashboardTemplates/${ouid}`));
  // Nothing changed: the throwaway class and its grant are still there.
  expect(((await dbCall(ownerPage, 'get', `${WS}/classes/${THROWAWAY}/name`)) as any).value).toBe('Owner fix delete test');
  expect(((await dbCall(ownerPage, 'get', `${WS}/contentGrants/${THROWAWAY}/yiddishWineMerchant`)) as any).value).toBe(true);
});

test('owner: deletes the empty throwaway class from Classes & Students', async () => {
  const page = ownerPage;
  await page.goto(`${SITE}/owner-admin.html#${encodeURIComponent(school)}/roster`, { waitUntil: 'domcontentloaded' });
  const del = page.locator(`[data-delete-class="${THROWAWAY}"]`);
  await expect(del).toBeVisible({ timeout: 90000 });
  await del.scrollIntoViewIfNeeded();
  await shot(page, 'owner-throwaway-class-before-delete');
  await del.click();
  await expect(page.locator('#status')).toContainText('Class deleted.', { timeout: 30000 });
  await expect(page.locator(`[data-rcard="${THROWAWAY}"]`)).toHaveCount(0, { timeout: 30000 });
  await shot(page, 'owner-throwaway-class-deleted');
  expect(((await dbCall(page, 'get', `${WS}/classes/${THROWAWAY}`)) as any).value).toBe(null);
  expect(((await dbCall(page, 'get', `${WS}/contentGrants/${THROWAWAY}`)) as any).value, 'its content grant went with it').toBe(null);
});

test("owner: Class Dashboard saves a saved message (the page's own save code)", async () => {
  const page = ownerPage;
  await page.goto(SITE + '/class-dashboard/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { try { return typeof saveCurrentTemplate === 'function' && !!(window as any).firebase?.auth?.().currentUser; } catch (_) { return false; } }, null, { timeout: 60000 });
  const uid = await page.evaluate(() => (window as any).firebase.auth().currentUser.uid);
  const at = 'studentRewards/privateClassDashboardTemplates/' + uid;
  const before = await dbCall(page, 'get', at);
  expect(before.ok, 'the owner reads his saved messages: ' + JSON.stringify(before)).toBe(true);
  try {
    const note = await page.evaluate(async () => {
      TEMPLATES = [];
      (document.getElementById('msgText') as HTMLTextAreaElement).value = "didn't finish his work today";
      (document.getElementById('tplName') as HTMLInputElement).value = 'Owner fix check';
      await saveCurrentTemplate();
      return document.getElementById('tplNote')?.textContent || '';
    });
    expect(note).toContain('Saved "Owner fix check"');
    const after = await dbCall(page, 'get', at);
    expect(JSON.stringify((after as any).value)).toContain('Owner fix check');
  } finally {
    await dbCall(page, 'set', at, (before as any).value ?? null);
  }
});

test('owner: Yiddish story given and taken away on the class page', async () => {
  const page = ownerPage;
  const logs: string[] = [];
  page.on('console', m => { if (/error|warn/i.test(m.type())) logs.push(m.type() + ': ' + m.text().slice(0, 300)); });
  page.on('pageerror', e => logs.push('pageerror: ' + String(e).slice(0, 300)));
  await page.goto(`${SITE}/owner-admin.html#${encodeURIComponent(school)}/classes/${encodeURIComponent(CLASS)}`, { waitUntil: 'domcontentloaded' });
  const btn = page.locator('#toggleStory');
  try { await expect(btn).toBeVisible({ timeout: 90000 }); }
  catch (e) {
    const diag = await page.evaluate(() => ({ status: document.getElementById('status')?.textContent, tools: (document.getElementById('toolList')?.innerHTML || '').length, res: (document.getElementById('resourceList')?.innerHTML || '').slice(0, 300), hash: location.hash }));
    await shot(page, 'owner-class-page-no-story-button');
    throw new Error('No Yiddish story button. Page: ' + JSON.stringify(diag) + ' Console: ' + JSON.stringify(logs.slice(-12)));
  }
  // Start from "not given".
  if (/Take the story away/.test(await btn.innerText())) { await btn.click(); await expect(page.locator('#toggleStoryMsg')).toHaveText('Removed ✓', { timeout: 30000 }); }
  await expect(btn).toHaveText(/Give this class the Wine Merchant story/, { timeout: 30000 });
  await page.locator('#toggleStory').click();
  await expect(page.locator('#toggleStoryMsg')).toContainText('Given ✓', { timeout: 30000 });
  await shot(page, 'owner-yiddish-story-given');
  expect(((await dbCall(page, 'get', `${WS}/contentGrants/${CLASS}/yiddishWineMerchant`)) as any).value).toBe(true);
  await page.locator('#toggleStory').click();
  await expect(page.locator('#toggleStoryMsg')).toHaveText('Removed ✓', { timeout: 30000 });
  await shot(page, 'owner-yiddish-story-taken-away');
  expect(((await dbCall(page, 'get', `${WS}/contentGrants/${CLASS}/yiddishWineMerchant`)) as any).value).toBe(null);
  await expect(page.locator('#status')).not.toContainText('Could not save');
});
