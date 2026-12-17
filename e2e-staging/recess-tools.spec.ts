import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { classAccess, freshBoys, signInFreshBoy, stagingDb, stagingSite } from './fresh-boys';

// Scheduled recess for the tools whose own server function decides what is open: My Island (myIslandAction), a tool a teacher made
// (teacherLabs), and the Class Activities page. Staging must have this branch's version of those two functions.
// Run this file in its OWN workflow run: recess-times.spec.ts writes the same class's recess, and two files in one run go at the same time.
// Run with the workflow input students=5. The lab tool here belongs to a made-up teacher and is deleted afterwards.
const SITE = stagingSite(process.env.FTT_RECESS_PREVIEW), FRESH = freshBoys(process.env.FTT_RECESS_BOYS);
const SHOTS = process.env.FTT_RECESS_SHOTS || path.join('staging-results', 'recess-shots');
fs.mkdirSync(SHOTS, { recursive: true });
test.skip(!SITE || !FRESH || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: needs the workflow with students=5');
test.setTimeout(6 * 60 * 1000);

const CLASS = FRESH?.classId || '', FN = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/';
const RECESS = `b3Games/workspaces/b3-2026/classes/${CLASS}/locks/recess`;
const KEY = Date.now().toString(36).padStart(16, '0').slice(-16), LAB_TOOL = 'lb_' + KEY, LAB_ITEM = 'lab-' + KEY, MAKER = 'recess-maker-' + KEY, SLUG = 'recess-' + KEY.slice(-10);
const fixture: Record<string, unknown> = {
  [`b3Games/workspaces/b3-2026/teachers/${MAKER}`]: { active: true, name: 'Recess Test' },
  [`teacherLabs/builders/${MAKER}`]: { active: true, lab: SLUG, name: 'Recess Test' },
  [`teacherLabs/slugs/${SLUG}`]: MAKER,
  [`teacherLabs/tools/${LAB_TOOL}`]: { owner: MAKER, lab: SLUG, name: 'Recess test tool', classIds: { [CLASS]: true }, version: 1, updatedAt: Date.now() },
  [`teacherLabs/byClass/${CLASS}/${LAB_TOOL}`]: true
};
// The owner's ON/OFF switch for My Island is one value for the whole staging site: changed only for a moment and always put back.
const SWITCH = 'b3Games/siteSettings/games/my-island';
let before: unknown, touched = false;
const setSwitch = async (on: boolean) => { if (!touched) { before = await stagingDb('GET', SWITCH); touched = true; } await stagingDb('PUT', SWITCH, on); };
const putBack = async () => { if (!touched) return; if (before === null || before === undefined) await stagingDb('DELETE', SWITCH); else await stagingDb('PUT', SWITCH, before); touched = false; };
test.afterEach(async () => { await putBack(); for (const at of [RECESS, ...Object.keys(fixture).reverse()]) await stagingDb('DELETE', at).catch(() => undefined); });
const ny = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const gate = (page: Page) => page.locator('#b3GateTitle');
const ask = async (fn: string, auth: string, body: unknown) => { const r = await fetch(FN + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };

test('recess opens and closes My Island, a Lab tool and Class Activities, on the page and on the server', async ({ browser }) => {
  const items = ['my-island', LAB_ITEM, 'class-activities'];
  await setSwitch(true);
  for (const [at, value] of Object.entries(fixture)) await stagingDb('PUT', at, value);
  await stagingDb('DELETE', RECESS);
  for (const id of items) { await stagingDb('PUT', `${classAccess(CLASS)}/openUntil/${id}`, null); await stagingDb('PUT', `${classAccess(CLASS)}/closedUntil/${id}`, Date.now() + 3600000); }
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }), page = await ctx.newPage();
  await signInFreshBoy(page, SITE, FRESH!, FRESH!.boys[2]);
  const boy = 'Bearer ' + await page.evaluate(() => (window as any).firebase.auth().currentUser.getIdToken());
  const lab = () => ask('teacherLabs', boy, { action: 'check', id: LAB_TOOL });
  expect(await lab()).toEqual({ status: 200, open: false });
  for (const at of ['my-island', 'class-activities']) { await page.goto(`${SITE}/${at}/index.html`, { waitUntil: 'domcontentloaded' }); await expect(gate(page)).toHaveText(/Closed right now/, { timeout: 45000 }); }

  const now = Date.now(), end = now + 30 * 60000, day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(now).toLowerCase();
  await stagingDb('PUT', RECESS, { breaks: { b1: { label: 'Lunch', days: [day], start: ny(now), end: ny(end), items } }, updatedAt: now });
  expect(await lab()).toEqual({ status: 200, open: true });
  await expect(gate(page)).toBeHidden({ timeout: 45000 });
  await page.screenshot({ path: path.join(SHOTS, 'tools-1-class-activities-open-in-recess.png') });
  let island = '';
  page.on('request', r => { if (/\/myIslandAction/.test(r.url()) && r.headers().authorization) island = r.headers().authorization; });
  await page.goto(`${SITE}/my-island/index.html`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => island, { timeout: 45000 }).not.toBe('');
  await expect(gate(page)).toBeHidden(); await expect(page.locator('#loading')).toBeHidden({ timeout: 45000 });
  await page.screenshot({ path: path.join(SHOTS, 'tools-2-my-island-open-in-recess.png') });
  expect((await ask('myIslandAction', island, { action: 'coin-info' })).open, 'My Island server during recess').toBe(true);

  // The owner switches My Island OFF for the whole school: recess does not bring it back, and the rest of recess stays open.
  await setSwitch(false);
  await page.goto(`${SITE}/my-island/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(gate(page)).toHaveText(/Coming soon/, { timeout: 45000 });
  await page.screenshot({ path: path.join(SHOTS, 'tools-3-my-island-switched-off-stays-closed-in-recess.png') });
  expect((await ask('myIslandAction', island, { action: 'coin-info' })).open, 'My Island server in recess, switched OFF').toBe(false);
  expect(await lab()).toEqual({ status: 200, open: true });
  await setSwitch(true);
  await page.goto(`${SITE}/my-island/index.html`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45000 }); await expect(gate(page)).toBeHidden({ timeout: 45000 });
  expect((await ask('myIslandAction', island, { action: 'coin-info' })).open, 'switched ON again').toBe(true);

  // The teacher stops recess (what the button writes): everything closes again.
  await stagingDb('PUT', `${RECESS}/stopped`, Object.fromEntries(items.map(id => [id, end + 60000])));
  expect(await lab()).toEqual({ status: 200, open: false });
  expect((await ask('myIslandAction', island, { action: 'coin-info' })).open, 'My Island server after recess').toBe(false);
  await expect(gate(page)).toHaveText(/Closed right now/, { timeout: 45000 });
  await ctx.close();
});
