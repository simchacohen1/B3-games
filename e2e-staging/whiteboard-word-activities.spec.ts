import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Student Whiteboards → 🔤 Hebrew tiles → 🧱 Build the word and ✂️ Break down the word (the eight pilot words of Bereishis 23).
// The teacher picks words, tries them privately, and sends fresh copies. One boy uses a mouse, the other a touch screen.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="whiteboard-word-activities.spec.ts" -f students=5
const SITE = String(process.env.FTT_WORDACT_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_WORDACT_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_WORDACT_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_WORDACT_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_WORDACT_SHOTS || path.join('staging-results', 'word-activities-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const boys = FRESH ? FRESH.boys.slice(0, 2) : [];
test.skip(!SITE || !CLASS || !teacher || boys.length < 2, 'NOT VERIFIED: needs FTT_WORDACT_PREVIEW, the fictional credentials and 2 fresh boys (students=5).');
test.setTimeout(600000);
test.use({ actionTimeout: 30000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });

// Used only when the pesukim site refuses the test machine: Bereishis 23, Hebrew only (pesukim 6 and 13; the others are not opened here).
const SIX = 'שְׁמָעֵנוּ אֲדֹנִי נְשִׂיא אֱלֹהִים אַתָּה בְּתוֹכֵנוּ בְּמִבְחַר קְבָרֵינוּ קְבֹר אֶת־מֵתֶךָ אִישׁ מִמֶּנּוּ אֶת־קִבְרוֹ לֹא־יִכְלֶה מִמְּךָ מִקְּבֹר מֵתֶךָ׃';
const THIRTEEN = 'וַיְדַבֵּר אֶל־עֶפְרוֹן בְּאׇזְנֵי עַם־הָאָרֶץ לֵאמֹר אַךְ אִם־אַתָּה לוּ שְׁמָעֵנִי נָתַתִּי כֶּסֶף הַשָּׂדֶה קַח מִמֶּנִּי וְאֶקְבְּרָה אֶת־מֵתִי שָׁמָּה׃';
const FALLBACK = { he: Array.from({ length: 20 }, (_, i) => i === 12 ? THIRTEEN : SIX) };

type Tile = { id: string; x: number; y: number; box: string };
type Made = { activity: any; answers: Record<string, string[] | { all: string[] }> };
const board = (p: Page) => p.evaluate(() => (window as any).ClassPointerBoards.exportBoard()) as Promise<any>;
const state = async (p: Page, i: number) => (await board(p)).pages[i] as { act: any; tiles: Tile[] };
const boxSpot = (p: Page, act: any, id: string) => p.evaluate(({ act, id }) => { const b = (window as any).ClassPointerTiles.boxLayout(act).find((x: any) => x.id === id); return { x: b.x, y: b.y + b.h * .2 }; }, { act, id });
async function drag(p: Page, where: string, from: { x: number; y: number }, to: { x: number; y: number }) {
  const r = (await p.locator(where + ' .boards-focus canvas').first().boundingBox())!;
  await p.mouse.move(r.x + from.x * r.width, r.y + from.y * r.height); await p.mouse.down();
  await p.mouse.move(r.x + (from.x + to.x) / 2 * r.width, r.y + (from.y + to.y) / 2 * r.height, { steps: 4 });
  await p.mouse.move(r.x + to.x * r.width, r.y + to.y * r.height, { steps: 4 }); await p.mouse.up();
}
// A tap on the piece, then a tap on the box. No dragging.
async function taps(p: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const r = (await p.locator('#myBoard .boards-focus canvas').first().boundingBox())!;
  for (const s of [from, to]) { await p.touchscreen.tap(r.x + s.x * r.width, r.y + s.y * r.height); await p.waitForTimeout(120); }
}
async function put(p: Page, i: number, pairs: [string, string][], touch = false) {
  for (const [id, box] of pairs) {
    const now = await state(p, i), from = now.tiles.find(t => t.id === id)!, to = await boxSpot(p, now.act, box);
    if (touch) await taps(p, from, to); else await drag(p, '#myBoard', from, to);
    await expect.poll(async () => (await state(p, i)).tiles.find(t => t.id === id)?.box, { timeout: 10000 }).toBe(box);
  }
}
const right = (m: Made) => m.activity.boxes.flatMap((b: any) => { const a = m.answers[b.id]; return (Array.isArray(a) ? a.slice(0, 1) : a.all).map((id: string) => [id, b.id]); }) as [string, string][];

// No two buttons or labels of a bar touch each other, and the whiteboard fits on the screen.
const crowded = (p: Page, bar: string) => p.evaluate(bar => {
  const seen = [...document.querySelectorAll(bar + ' button,' + bar + ' .boards-check-note,' + bar + ' .boards-title,' + bar + ' .boards-demo-private,' + bar + ' .board-score-large')].map(e => ({ t: (e.textContent || '').trim(), r: e.getBoundingClientRect() })).filter(x => x.r.width && x.r.height && x.t);
  const bad: string[] = [];
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) { const a = seen[i].r, b = seen[j].r; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(seen[i].t + ' / ' + seen[j].t); }
  // (On a boy's computer the whiteboard covers his home page, so the whiteboard itself is measured, not the page under it.)
  const view = document.querySelector(bar)!.parentElement!, v = view.getBoundingClientRect();
  if (view.scrollHeight > view.clientHeight + 1 || v.bottom > innerHeight + 1) bad.push('the whiteboard does not fit on the screen');
  return bad;
}, bar);

test('one word on each board: words picked, tried privately, sent as fresh copies, built and taken apart by mouse and by touch', async ({ browser }) => {
  const mk = async (w = 1366, h = 768, hasTouch = false) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch }); contexts.push(ctx);
    // A preview address is not in the staging bucket's CORS list, so opening a saved file would be blocked by the browser here only.
    await ctx.route(/firebasestorage\.googleapis\.com/, async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      try { const response = await route.fetch(); await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } }); } catch (_) { await route.abort().catch(() => undefined); }
    });
    const p = await ctx.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const t = await mk();
  let source = 'the real pesukim';
  await t.route(/www\.sefaria\.org\/api\/texts\//, async route => {
    try { const r = await route.fetch({ timeout: 15000 }); const body = await r.json(); if (Array.isArray(body.he) && body.he.length) { await route.fulfill({ response: r, json: body }); return; } } catch (_) { /* refused */ }
    source = 'the built-in copy (the pesukim site refused the test machine)';
    await route.fulfill({ json: FALLBACK, headers: { 'access-control-allow-origin': '*' } });
  });
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 90000 }).toBe(true);

  const A = await mk(), B = await mk(1280, 720, true);
  await Promise.all([A, B].map(async (p, i) => {
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await p.locator('#studentNameInput').fill(boys[i].name); await p.locator('#classPinInput').fill(boys[i].passcode); await p.locator('#studentSignInBtn').click();
    await expect(p.locator('#studentBar')).toBeVisible({ timeout: 60000 });
  }));
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 180000 }).toBeGreaterThanOrEqual(2);
  await t.getByRole('button', { name: /^Student Whiteboards/ }).click();
  for (const p of [A, B]) await expect(p.locator('#myBoard .boards-bar')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => t.locator('.board-tile').count(), { timeout: 60000 }).toBe(2);



  const dialog = t.getByRole('dialog', { name: 'Hebrew word tiles' }), picker = dialog.locator('.boards-tiles-pick');
  const nums = picker.getByRole('group', { name: 'Posuk', exact: true }), words = dialog.locator('.boards-word'), chips = words.locator('.boards-word-chip');
  const practice = t.getByRole('dialog', { name: 'My practice board' });
  const fitsScreen = () => dialog.locator('.boards-tiles-panel').evaluate(e => { const r = e.getBoundingClientRect(); return e.scrollHeight <= e.clientHeight + 1 && r.top >= 0 && r.bottom <= innerHeight; });
  const tile = (i: number) => t.locator('.board-tile').filter({ has: t.locator('.board-name', { hasText: boys[i].name }) }).first();

  // ---- Picking: only words that are in the pasuk are ticked ----
  await t.getByRole('button', { name: /Hebrew tiles/ }).click();
  await picker.getByRole('button', { name: 'בראשית' }).click({ timeout: 30000 });
  await picker.getByLabel('Perek 23', { exact: true }).click();
  await nums.getByLabel('Posuk 1', { exact: true }).click({ timeout: 30000 });
  await nums.getByLabel('Posuk 1', { exact: true }).click();
  await nums.getByLabel('Posuk 6', { exact: true }).click(); await nums.getByLabel('Posuk 13', { exact: true }).click();
  await expect(picker.getByText('5 words here')).toBeVisible({ timeout: 30000 });
  await nums.getByLabel('Posuk 13', { exact: true }).click();
  await expect(picker.getByText('2 words here')).toBeVisible();
  // A look for the words, chosen the usual way.
  await picker.locator('.boards-src-picked .boards-style-open').click();
  await dialog.locator('.boards-style').getByRole('button', { name: 'Blue' }).click();
  await dialog.getByRole('button', { name: /Use this style/ }).click();
  expect(await fitsScreen()).toBe(true);
  await shot(t, 'teacher-two-new-buttons-under-the-pasuk');
  // What the teacher's page makes, noted so the test knows the right places. The boys' pages never have this.
  await t.evaluate(() => { const w = window as any, W = w.ClassPointerWords, make = W.make; w.__made = []; W.make = (...a: any[]) => { const m = make(...a); w.__made.push(m); return m; }; });
  const madeNow = () => t.evaluate(() => (window as any).__made) as Promise<Made[]>;
  await picker.getByRole('button', { name: /Build the word/ }).click();
  await expect(chips).toHaveCount(4);
  await expect(words.locator('.boards-word-chip[aria-pressed=true]')).toHaveCount(2);
  await chips.nth(2).click();
  await expect(chips.nth(2)).toContainText('same shoresh');
  expect(await fitsScreen()).toBe(true);
  await shot(t, 'teacher-picks-words-and-a-practice-word');

  // ---- The practice board: private ----
  await words.getByRole('button', { name: /Try them/ }).click();
  await expect(practice).toBeVisible();
  const tried = (await madeNow())[0], check = practice.getByRole('button', { name: /Check answers/ });
  await expect(check).toBeDisabled();
  const home = await t.evaluate(a => (window as any).ClassPointerTiles.defaultState(a), tried.activity) as Tile[];
  for (const [id, box] of right(tried)) await drag(t, '.boards-demo', home.find(x => x.id === id)!, await boxSpot(t, tried.activity, box));
  await check.click();
  await expect(practice.locator('.boards-check-note')).toHaveText(/All 2 right/);
  expect(await crowded(t, '.boards-demo .boards-bar')).toEqual([]);
  await shot(t, 'teacher-private-practice-board');
  for (const p of [A, B]) expect((await board(p))?.pages, 'nothing reached a boy').toBeUndefined();
  await practice.getByRole('button', { name: '✕' }).click();

  // ---- One list: three words to build, then two to take apart, one with the meanings shown and one to match ----
  await t.evaluate(() => { (window as any).__made.length = 0; });
  await words.getByRole('button', { name: /Add to list/ }).click();
  await expect(picker.locator('.boards-src-chip')).toHaveCount(3);
  await nums.getByLabel('Posuk 6', { exact: true }).click();
  await picker.getByRole('button', { name: /Break down the word/ }).click();
  // After Add to list the ticks start fresh: the practice word is not ticked by itself.
  await expect(words.locator('.boards-word-chip[aria-pressed=true]')).toHaveCount(2);
  await chips.nth(1).click();
  await shot(t, 'teacher-break-down-choices');
  await words.getByRole('button', { name: /Add to list/ }).click();
  await nums.getByLabel('Posuk 13', { exact: true }).click();
  await picker.getByRole('button', { name: /Break down the word/ }).click();
  await words.getByRole('button', { name: 'Boys match the meanings' }).click();
  for (let i = 0; i < 2; i++) await words.locator('.boards-word-chip[aria-pressed=true]').first().click();
  await words.getByRole('button', { name: /Add to list/ }).click();
  await expect(picker.locator('.boards-src-chip')).toHaveCount(5);
  expect(await fitsScreen()).toBe(true);
  await shot(t, 'teacher-list-of-five-boards');
  const made = await madeNow(); expect(made.length).toBe(5);
  await picker.getByRole('button', { name: /Send to every student/ }).click();
  await expect(dialog).toBeHidden({ timeout: 30000 });
  for (const p of [A, B]) {
    await expect.poll(async () => (await board(p))?.pages?.length, { timeout: 45000 }).toBe(5);
    const pages = (await board(p)).pages;
    pages.forEach((x: any, i: number) => { expect({ ...x.act, style: undefined }).toEqual({ ...made[i].activity, style: undefined }); expect(x.act.style?.color).toBe(i < 3 ? '#1d4ed8' : x.act.style?.color); });
    expect(pages.every((x: any) => x.tiles.every((y: Tile) => !y.box))).toBe(true);
    expect(JSON.stringify(pages)).not.toMatch(/answers|"all"/i);
  }
  expect(await A.evaluate(() => typeof (window as any).ClassPointerWords), 'the word list is not on a boy’s page').toBe('undefined');

  // ---- Boy A, mouse: a wrong piece, his private score, try again. The English can be heard. ----
  const goOf = (p: Page) => p.locator('#myBoard').getByRole('button', { name: /Check answers/ }), noteOf = (p: Page) => p.locator('#myBoard .boards-check-note');
  await A.waitForTimeout(1000);
  await shot(A, 'boy-A-build-the-word');
  const spoken = A.waitForResponse(r => /spokenWord/.test(r.url()) && r.request().method() === 'POST', { timeout: 60000 });
  await A.locator('#myBoard .boards-sounds button').first().click();
  const voice = await spoken; console.log('Voice answered ' + voice.status() + ' from ' + new URL(voice.url()).host);
  console.log('Voice was asked to say ' + (voice.request().postData() || '').slice(0, 200) + '; it sent ' + (await voice.body()).length + ' bytes of ' + voice.headers()['content-type']);
  expect(voice.status()).toBe(200);
  const first = made[0], ok = right(first), spare = first.activity.tiles.find((x: any) => !ok.some(([id]) => id === x.id)).id;
  await put(A, 0, [[spare, ok[0][1]], ok[1]]);
  await goOf(A).click();
  await expect(noteOf(A)).toHaveText('1 of 2 right', { timeout: 15000 });
  expect(await crowded(A, '#myBoard .boards-bar')).toEqual([]);
  await shot(A, 'boy-A-one-piece-wrong');
  await A.locator('#myBoard').getByRole('button', { name: /Try again/ }).click();
  await expect.poll(async () => (await state(A, 0)).tiles.filter(x => x.box).length).toBe(1);
  await put(A, 0, [ok[0]]); await goOf(A).click();
  await expect(noteOf(A)).toHaveText(/All 2 right/, { timeout: 15000 });
  await shot(A, 'boy-A-word-built');
  await expect(tile(0)).toContainText('1 of 5 checked', { timeout: 15000 });

  // ---- Boy B, touch: taps only. Letters into parts, then meanings to match. ----
  const next = B.locator('#myBoard').getByRole('button', { name: 'Next page' });
  for (let i = 0; i < 3; i++) await next.click();
  await B.waitForTimeout(500);
  await shot(B, 'boy-B-break-down-small-laptop');
  const letters = made[3], parts = right(letters), slip = parts.map(([id, box], i) => [id, i === 0 ? parts[parts.length - 1][1] === box ? 'b1' : parts[parts.length - 1][1] : box]) as [string, string][];
  await put(B, 3, slip, true); await goOf(B).click();
  await expect(noteOf(B)).toHaveText('1 of 3 right', { timeout: 15000 });
  expect(await crowded(B, '#myBoard .boards-bar')).toEqual([]);
  await shot(B, 'boy-B-letters-in-the-wrong-part');
  await B.locator('#myBoard').getByRole('button', { name: /Try again/ }).click();
  await expect.poll(async () => (await state(B, 3)).tiles.filter(x => x.box).length).toBe(0);
  await put(B, 3, parts, true); await goOf(B).click();
  await expect(noteOf(B)).toHaveText(/All 3 right/, { timeout: 15000 });
  await shot(B, 'boy-B-word-taken-apart');
  await next.click(); await B.waitForTimeout(400);
  await shot(B, 'boy-B-match-the-meanings-of-the-parts');
  await put(B, 4, right(made[4]), true); await goOf(B).click();
  await expect(noteOf(B)).toHaveText(/All 6 right/, { timeout: 15000 });
  expect(await crowded(B, '#myBoard .boards-bar')).toEqual([]);
  await shot(B, 'boy-B-meanings-matched');
  // Boy A's own copy did not change.
  expect((await state(A, 3)).tiles.every(x => !x.box)).toBe(true);
  await expect(tile(1)).toContainText('2 of 5 checked', { timeout: 15000 });
  await shot(t, 'teacher-grid-with-both-scores');

  // ---- A refresh keeps the words, the places and the score; opening the same board again changes nothing ----
  const before = await board(B);
  await B.reload({ waitUntil: 'domcontentloaded' });
  await expect(B.locator('#myBoard .boards-bar')).toBeVisible({ timeout: 90000 });
  await expect.poll(async () => { const now = await board(B); return JSON.stringify(now?.pages?.map((x: any) => [x.act, x.tiles])) === JSON.stringify(before.pages.map((x: any) => [x.act, x.tiles])); }, { timeout: 30000 }).toBe(true);
  expect(await B.evaluate(file => (window as any).ClassPointerBoards.importBoard(file), before)).toBe(true);
  expect((await board(B)).pages.map((x: any) => [x.act, x.tiles])).toEqual(before.pages.map((x: any) => [x.act, x.tiles]));
  test.info().annotations.push({ type: 'pesukim', description: source });
  console.log('Pesukim came from: ' + source);
});
