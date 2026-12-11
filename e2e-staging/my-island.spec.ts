import { test, expect, type Page, type Browser } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// My Island, end to end on a staging preview with fictional accounts only:
//  1. a class teacher gives a boy points (Student Rewards, as in a real class);
//  2. the boy opens My Island, buys land, buys a Bakery, places it, upgrades it; each spend takes points from his
//     Student Rewards balance (done by the server, myIslandAction);
//  3. something he cannot afford is refused, in the page (disabled, "Need X more") AND by the server (402, balance unchanged);
//  4. every spend shows in his Student Rewards point history ("My Island: Bakery" -120), for the boy and for his teacher;
//  5. the owner adds a new item on the Add item page; it shows in the boy's shop; then the owner hides it again.
// Run it with FRESH boys (workflow input students=5, which sets FTT_ISLAND_BOYS): a boy who is only in this run's class
// and starts at 0 points. The fixed boys (A1...) are in every session's class at once and other runs spend their points.
// The fresh class starts with every tool closed: the spec checks My Island is closed, then opens it for the class
// (the same itemAccess record the teacher's 🔒 panel writes), and removes the boy's island and history at the end.
const SITE = String(process.env.FTT_ISLAND_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ISLAND_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_ISLAND_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_ISLAND_BOYS, 'utf8')) as { classId: string; className: string; boys: { id: string; name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const CLASS_LABEL = FRESH?.className || '';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const TOKEN = process.env.ACCESS_TOKEN || '';
const SHOTS = process.env.FTT_ISLAND_SHOTS || path.join('staging-results', 'my-island-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const student = FRESH?.boys[0];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
const HIDE = '#fttTeacherLessonOverlay,#fttActivityScreenShare{display:none!important}';
const NEED = 400; // land 60 + bakery 120 + bakery level 2 180 = 360, plus a little

async function db(method: 'PUT' | 'DELETE' | 'GET', at: string, body?: unknown) {
  const r = await fetch(`${DB}/${at}.json`, { method, headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${at}: ${r.status} ${await r.text()}`);
  return r.json();
}
let rewardId = '';
test.afterAll(async () => {
  if (!TOKEN || !rewardId) return;
  for (const at of [`myIsland/islands/${rewardId}`, `studentRewards/myIslandSpendsByStudent/${rewardId}`]) await db('DELETE', at).catch(() => undefined);
});

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test.skip(!SITE || !CLASS || !student || !teacherAccount || !ownerAccount || !TOKEN, 'NOT VERIFIED: needs the workflow with students=5 (preview, fresh boys, fictional staging accounts)');
// Steps build on each other (points, then spends, then history): no retries, a retry would start from a changed island.
test.describe.configure({ mode: 'serial', retries: 0 });

async function signInBoy(page: Page) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 30000 });
  await page.locator('#studentNameInput').fill(student!.name);
  await page.locator('#classPinInput').fill(student!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: CLASS_LABEL || 'no class picker', exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}

async function teacherPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('dialog', d => { if (d.type() === 'prompt') d.accept(/Adjust/i.test(d.message()) ? String(NEED) : 'My Island test points').catch(() => undefined); else d.accept().catch(() => undefined); });
  await signInAdult(page, teacherAccount!, SITE);
  await page.goto(`${SITE}/student-rewards/teacher.html?class=${CLASS}&tab=Students`, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: HIDE });
  await page.locator('.points-student-card', { hasText: student!.name }).first().click({ timeout: 90000 });
  await expect(page.locator('#adjustPoints')).toBeVisible({ timeout: 30000 });
  return { ctx, page };
}
const teacherBalance = async (page: Page) => Number((await page.locator('#adjustPoints b').innerText()).replace(/[^0-9-]/g, ''));
// The uploaded picture really shows: an <img> inside the box that has finished loading and has a size.
const pictureShown = (page: Page, box: string) => expect.poll(() => page.locator(box + ' img').first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().width > 10).catch(() => false), { timeout: 30000 }).toBe(true);
const islandPoints = async (page: Page) => Number((await page.locator('#points').innerText()).replace(/[^0-9-]/g, ''));

async function openIsland(page: Page) {
  await page.goto(SITE + '/my-island/index.html', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: HIDE });
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60000 });
  await expect(page.locator('#islandName')).not.toContainText(/preview/i);
}
async function buyFromDetail(page: Page, act: string, okText: RegExp) {
  const btn = page.locator(`#detail [data-act="${act}"]`);
  await expect(btn).toBeEnabled({ timeout: 30000 });
  await btn.click();
  await expect(page.locator('#confirm')).toBeVisible();
  await page.locator('#confirmYes').click();
  await expect(page.locator('#status')).toContainText(okText, { timeout: 45000 });
}

let startBalance = 0;

test('teacher gives points; the boy grows his island (land, Bakery, place, upgrade) and each spend comes off his balance', async ({ browser }) => {
  test.setTimeout(300000);
  // 1. Teacher gives the boy points (a fresh temporary class starts at 0).
  const t = await teacherPage(browser);
  const before = await teacherBalance(t.page);
  await t.page.locator('#adjustPoints').click();
  await expect.poll(() => teacherBalance(t.page), { timeout: 60000 }).toBe(before + NEED);
  startBalance = before + NEED;
  await shot(t.page, 'teacher-gave-the-boy-points');
  await t.ctx.close();

  // 2. My Island starts closed for a new class (closed by default, like every tool).
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  page.on('response', async r => { if (/\/studentRewardsLogin/.test(r.url()) && r.ok()) { const j = await r.json().catch(() => ({})); if (j.studentId) rewardId = String(j.studentId); } });
  await signInBoy(page);
  const access = `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/itemAccess/defaultOn/my-island`;
  expect(await db('GET', access), 'a new class starts with My Island closed').toBeNull();
  await page.goto(SITE + '/my-island/index.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText(/Closed right now/i, { timeout: 60000 });
  await shot(page, 'my-island-closed-by-default');
  // The teacher opens it for the class (the record the 🔒 panel writes).
  await db('PUT', access, true);
  await openIsland(page);
  await expect.poll(() => rewardId, { timeout: 30000 }).not.toBe('');
  await expect.poll(() => islandPoints(page), { timeout: 30000 }).toBe(startBalance);
  const scroll = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, vh: innerHeight, vw: innerWidth }));
  expect(scroll.h, 'no page scrolling at 1366x768').toBeLessThanOrEqual(scroll.vh + 1);
  expect(scroll.w).toBeLessThanOrEqual(scroll.vw + 1);
  // The page hides overflow, so also check nothing is cut off at the bottom (the staging banner sits above the page here).
  const bottoms = await page.evaluate(() => ['hint', 'detail', 'island'].map(id => Math.round(document.getElementById(id)!.getBoundingClientRect().bottom)));
  for (const b of bottoms) expect(b, 'the hint bar, the shop panel and the island fit on the screen').toBeLessThanOrEqual(scroll.vh + 1);
  await shot(page, 'boy-starter-island-1366x768');
  const tilesBefore = await page.locator('#island .tile[data-c]').count();

  // Land
  await page.locator('#tabs [data-tab="land"]').click();
  await page.locator('[data-pick-shop="land"]').click();
  await buyFromDetail(page, 'land', /grew/i);
  await expect.poll(() => page.locator('#island .tile[data-c]').count()).toBeGreaterThan(tilesBefore);
  await expect.poll(() => islandPoints(page)).toBe(startBalance - 60);
  await shot(page, 'bought-more-land-island-grew');

  // Bakery: buy, then place it on a free spot
  await page.locator('#tabs [data-tab="buildings"]').click();
  await page.locator('[data-pick-shop="bakery"]').click();
  await buyFromDetail(page, 'buy', /bought bakery/i);
  await expect.poll(() => islandPoints(page)).toBe(startBalance - 180);
  await expect(page.locator('#hint')).toHaveClass(/placing/);
  await page.locator('#island .tile.free[data-c]').nth(3).click();
  await expect(page.locator('#status')).toContainText(/placed/i, { timeout: 30000 });
  await shot(page, 'bakery-bought-and-placed');

  // Upgrade to level 2
  await page.locator('#tabs [data-tab="mine"]').click();
  await page.locator('#cards [data-pick-thing]').first().click();
  await buyFromDetail(page, 'upgrade', /level 2/i);
  await expect.poll(() => islandPoints(page)).toBe(startBalance - 360);
  await shot(page, 'bakery-upgraded-to-level-2');

  // Reload: everything was saved by the server.
  await openIsland(page);
  await expect.poll(() => islandPoints(page), { timeout: 30000 }).toBe(startBalance - 360);
  await page.locator('#tabs [data-tab="mine"]').click();
  await expect(page.locator('#cards')).toContainText(/Level 2 of 3/);
  await ctx.close();
});

test('something he cannot afford is refused by the page and by the server, and his balance never goes below zero', async ({ browser }) => {
  test.setTimeout(180000);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  let apiUrl = '';
  page.on('request', r => { if (/\/myIslandAction/.test(r.url())) apiUrl = r.url(); });
  await signInBoy(page);
  await openIsland(page);
  // His points load live from Student Rewards: wait for them (400 given - 360 spent in the test before).
  const have = startBalance - 360;
  await expect.poll(() => islandPoints(page), { timeout: 30000 }).toBe(have);
  expect(have).toBeLessThan(180);
  await page.locator('#tabs [data-tab="buildings"]').click();
  await page.locator('[data-pick-shop="beis-chabad"]').click();
  await expect(page.locator('#detail [data-act="buy"]')).toBeDisabled();
  await expect(page.locator('#detail')).toContainText(/Need \d+ more/i);
  await shot(page, 'cannot-afford-beis-chabad-need-more');
  // Straight to the server, as if the page had let it through.
  expect(apiUrl, 'the page talked to myIslandAction').toContain('fun-torah-tools-staging');
  const res = await page.evaluate(async (url) => {
    const fb = (window as any).firebase;
    const user = fb.app('MyIslandStudent').auth().currentUser;
    const token = await user.getIdToken();
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'buy', itemId: 'beis-chabad', purchaseId: 'pwrefused' + Date.now() }) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }, apiUrl);
  expect(res.status, JSON.stringify(res.body)).toBe(402);
  expect(res.body.need).toBe(180 - have);
  await openIsland(page);
  await expect.poll(() => islandPoints(page), { timeout: 30000 }).toBe(have);
  await ctx.close();
});

test('every My Island spend shows in the Student Rewards point history, for the boy and for his teacher', async ({ browser }) => {
  test.setTimeout(240000);
  const lines = [/My Island: more land \(step 1\)/, /My Island: Bakery(?! →)/, /My Island: Bakery → level 2/];
  // Boy
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  // Student Rewards is closed by default for a new class too: the teacher opens it (the same record the 🔒 panel writes).
  await db('PUT', `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/itemAccess/defaultOn/student-rewards`, true);
  await signInBoy(page);
  await page.goto(SITE + '/student-rewards/student.html', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: HIDE });
  const panel = page.locator('.points-history-panel');
  await expect(page.getByText('Closed right now')).toHaveCount(0, { timeout: 30000 });
  await expect(panel).toBeVisible({ timeout: 60000 });
  for (const l of lines) await expect(panel).toContainText(l, { timeout: 60000 });
  await expect(panel).toContainText('-120');
  await expect(panel).toContainText('-180');
  await expect(panel).toBeInViewport({ ratio: 0.1 });
  await panel.getByText(/My Island: Bakery → level 2/).first().scrollIntoViewIfNeeded();
  await expect(page.getByText('Closed right now')).toHaveCount(0);
  await shot(page, 'boy-point-history-shows-my-island-spends');
  await ctx.close();

  // Teacher
  const t = await teacherPage(browser);
  await expect(t.page.locator('body')).toContainText(/My Island: Bakery → level 2/, { timeout: 60000 });
  for (const l of lines) await expect(t.page.locator('body')).toContainText(l);
  await t.page.getByText(/My Island: Bakery → level 2/).first().scrollIntoViewIfNeeded();
  await shot(t.page, 'teacher-sees-my-island-spends-for-the-boy');
  await t.ctx.close();
});

test('the owner adds a new item on the Add item page and it shows in the boy\'s shop (then hides it again)', async ({ browser }) => {
  test.setTimeout(240000);
  const stamp = Date.now().toString(36);
  const name = 'Swing ' + stamp;
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const octx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const opage = await octx.newPage();
  await signInAdult(opage, ownerAccount!, SITE);
  await opage.goto(SITE + '/my-island/add-item.html', { waitUntil: 'domcontentloaded' });
  await expect(opage.locator('#app')).toBeVisible({ timeout: 60000 });
  await shot(opage, 'owner-add-item-page');
  // A small generated picture (a green square), uploaded like a real one.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR4nGNg2HqVJMQwqmFUw6iGoasBAEUeOgFj0QJnAAAAAElFTkSuQmCC', 'base64');
  await opage.locator('#picFile').setInputFiles({ name: 'swing.png', mimeType: 'image/png', buffer: png });
  await opage.locator('#name').fill(name);
  await opage.locator('#category').selectOption('details');
  await opage.locator('#levels [data-price]').first().fill('15');
  await opage.locator('#save').click();
  await expect(opage.locator('#status')).toContainText('Saved: ' + name, { timeout: 60000 });
  await expect(opage.locator('#items')).toContainText(name);
  await pictureShown(opage, '#bigPic');
  await pictureShown(opage, '#items .it.on .pic');
  await shot(opage, 'owner-saved-new-item');

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  await signInBoy(page);
  await openIsland(page);
  await page.locator('#tabs [data-tab="details"]').click();
  await expect(page.locator(`[data-pick-shop="${id}"]`)).toBeVisible({ timeout: 30000 });
  await page.locator(`[data-pick-shop="${id}"]`).click();
  await expect(page.locator('#detail')).toContainText(name);
  await pictureShown(page, `[data-pick-shop="${id}"] .pic`);
  await pictureShown(page, '#detail .big');
  await shot(page, 'new-item-shows-in-the-boys-shop');

  // Clean up: hide it, so staging's shop is not filled with test items.
  await opage.locator('#hidden').check();
  await opage.locator('#save').click();
  await expect(opage.locator('#status')).toContainText('Saved: ' + name, { timeout: 60000 });
  await openIsland(page);
  await page.locator('#tabs [data-tab="details"]').click();
  await expect(page.locator(`[data-pick-shop="${id}"]`)).toHaveCount(0);
  await ctx.close(); await octx.close();
});
