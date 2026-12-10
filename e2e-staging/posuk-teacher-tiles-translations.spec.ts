import { test, expect, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// Posuk Practice teacher page:
//  - By Posuk: small 60px tiles colored by how many boys recorded (all = full green, fewer = paler, none = white dashed),
//    tapping a tile opens a side panel (posuk text on top, one row per boy with grade + ▶, gray chips for boys not yet recorded).
//  - Translations: posuk text as large as the boys see it, buttons right next to it; one recording is saved to ALL the
//    teacher's classes, "Which classes" turns one class off and on again; ▶ plays it back; Delete removes it everywhere.
// Two own temporary fictional classes and fictional staging accounts only.
//   FTT_PTT_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_PTT_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_PTT_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_PTT_SHOTS || path.join('staging-results', 'posuk-teacher-tiles-translations-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
type Adult = { role: string; email: string; password: string; uid?: string; classId?: string };
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as Adult | undefined;
test.skip(!SITE || !teacher?.uid, 'NOT VERIFIED: needs FTT_PTT_PREVIEW and the fictional staging credentials file.');
test.describe.configure({ mode: 'serial' });
test.setTimeout(300000);
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } });

let CLS_A = '', CLS_B = '';
const helper = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim();
const idOf = (out: string) => out.split(/\s+/).pop()!;
test.beforeAll(() => {
  const run = String(process.env.GITHUB_RUN_ID || Date.now()).slice(-8);
  CLS_A = idOf(helper('create', '--name', 'ptta-' + run, '--student', 'test_student_alef', '--student', 'test_student_alef2', '--teacher', teacher!.uid!));
  CLS_B = idOf(helper('create', '--name', 'pttb-' + run, '--student', 'test_student_alef', '--teacher', teacher!.uid!));
});
test.afterAll(() => {
  for (const c of [CLS_A, CLS_B]) if (c) { try { helper('delete', c); } catch { console.error('Could not delete the temporary class ' + c); } }
});

async function signedIn(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', e => problems.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('dialog', d => d.accept().catch(() => undefined));
  await page.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await page.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher!.email, password: teacher!.password });
  return { ctx, page, problems };
}
async function openTeacher(page: Page, cls: string) {
  await page.goto(`${SITE}/record_pesukim/teacher.html?class=${cls}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#gradeList, .cr')).toBeVisible({ timeout: 90000 });
}
const noPageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.body.scrollHeight <= innerHeight + 1);
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const has = (page: Page, p: string) => page.evaluate(async p => (await (window as any).firebase.database().ref(p).once('value')).exists(), p);
const KEY = 'Bereishis_2_3';
const trPath = (cls: string) => 'posukPractice/translationAudio/' + cls + '/' + KEY;

test('By Posuk: small tiles colored by how many boys recorded, details in a side panel', async ({ browser }) => {
  const { ctx, page, problems } = await signedIn(browser);
  await openTeacher(page, CLS_A);
  await page.locator('#summaryTabBtn').click();
  await expect(page.locator('#summaryTabBtn')).toHaveClass(/active/);
  const tiles = page.locator('.bp .posuk-tile');
  await expect(tiles.first()).toBeVisible({ timeout: 90000 });
  await expect(page.locator('.bp-legend')).toContainText('All boys');
  await expect(page.locator('.bp-legend')).toContainText('paler = fewer');
  await expect(page.locator('.bp-legend')).toContainText('Nobody yet');
  // The top of the tab is not cut off: the heading sits fully inside the work area.
  const [headBox, mainBox] = await Promise.all([page.locator('.bp-head h2').boundingBox(), page.locator('#mainContent').boundingBox()]);
  expect(headBox!.y, 'the heading is not cut off at the top').toBeGreaterThanOrEqual(mainBox!.y);
  // Small tiles, many per row; the whole open perek is visible without scrolling the tile area.
  const box = await tiles.first().boundingBox();
  expect(Math.round(box!.width)).toBeGreaterThanOrEqual(58); expect(Math.round(box!.width)).toBeLessThanOrEqual(62);
  expect(Math.round(box!.height)).toBeGreaterThanOrEqual(58); expect(Math.round(box!.height)).toBeLessThanOrEqual(62);
  const count = await tiles.count();
  const firstY = box!.y, rowsY = new Set<number>();
  for (let i = 0; i < count; i++) rowsY.add(Math.round((await tiles.nth(i).boundingBox())!.y));
  expect(count / rowsY.size, 'many tiles per row').toBeGreaterThanOrEqual(Math.min(count, 8));
  const [lastBox, scrollBox] = await Promise.all([tiles.nth(count - 1).boundingBox(), page.locator('#bpMain').boundingBox()]);
  expect(lastBox!.y + lastBox!.height, 'the whole perek fits without scrolling').toBeLessThanOrEqual(scrollBox!.y + scrollBox!.height + 1);
  expect(firstY).toBeGreaterThanOrEqual(scrollBox!.y);
  // Colors follow the count: all boys = full green, some = paler (class cov-some), none = white with dashes.
  const total = 2;
  const colors = await tiles.evaluateAll(els => els.map(e => ({ done: Number((e as HTMLElement).dataset.done), cls: e.className, bg: getComputedStyle(e).backgroundColor, label: e.querySelector('.tile-score')!.textContent })));
  for (const c of colors) {
    expect(c.label).toBe(c.done + '/' + total);
    if (c.done === 0) { expect(c.cls).toContain('tile-none'); expect(c.bg).toBe('rgb(255, 255, 255)'); }
    else if (c.done === total) { expect(c.cls).toContain('cov-full'); expect(c.bg).toBe('rgb(22, 163, 74)'); }
    else expect(c.cls).toContain('cov-some');
  }
  expect(colors.some(c => c.done > 0), 'the test boy has recorded something in this class').toBe(true);
  expect(await noPageScroll(page), 'By Posuk fits 1366x768').toBe(true);
  await shot(page, '01-by-posuk-tiles-1366x768');
  // Tap a recorded tile: the details open in the side panel to the right, not below.
  const pickIdx = colors.findIndex(c => c.done > 0);
  const picked = tiles.nth(pickIdx);
  await picked.click();
  await expect(picked).toHaveClass(/selected/);
  const side = page.locator('#bpSide');
  await expect(side.locator('.bp-row')).toHaveCount(colors[pickIdx].done);
  await expect(side.locator('.bp-chip')).toHaveCount(total - colors[pickIdx].done);
  await expect(side.locator('.bp-text')).not.toHaveText(/^…?$/, { timeout: 30000 });
  const [sideBox, gridBox] = await Promise.all([side.boundingBox(), page.locator('#bpMain').boundingBox()]);
  expect(sideBox!.x, 'side panel is to the right of the tiles').toBeGreaterThanOrEqual(gridBox!.x + gridBox!.width - 1);
  const textSize = await side.locator('.bp-text').evaluate(e => parseFloat(getComputedStyle(e).fontSize));
  expect(textSize, 'the posuk is large').toBeGreaterThanOrEqual(26);
  // Each row: the name, the grade right next to it, a ▶ for his recording.
  const row = side.locator('.bp-row').first();
  await expect(row.locator('.bp-name')).toHaveText(/Test Student/);
  const play = row.locator('.bp-play');
  if (await play.count()) {
    await play.click();
    await expect.poll(() => page.evaluate(() => (document.getElementById('bpAudio') as HTMLAudioElement).src), { timeout: 30000 }).not.toBe('');
    await expect(play).toHaveText(/⏸|▶/);
  } else test.info().annotations.push({ type: 'note', description: 'the chosen boy has no saved recording on this posuk' });
  expect(await noPageScroll(page)).toBe(true);
  await shot(page, '02-by-posuk-side-panel');
  const overlaps = await overlapsAtEverySize(page);
  expect(overlaps, 'By Posuk overlaps:\n' + overlaps.join('\n')).toEqual([]);
  expect(problems, 'no script errors').toEqual([]);
  await ctx.close();
});

test('Translations: large posuk, buttons beside it, one recording for all classes, Which classes, play, delete', async ({ browser }) => {
  const { ctx, page, problems } = await signedIn(browser);
  const openRow = async (cls: string) => {
    await openTeacher(page, cls);
    await page.locator('#translationsTabBtn').click();
    await expect(page.locator('#trPerek')).toBeVisible({ timeout: 60000 });
    await page.locator('#trPerek').selectOption('Bereishis|2');
    const r = page.locator('.tr-row[data-posuk="3"]');
    await expect(r.locator('.tr-controls button').first()).toBeVisible({ timeout: 60000 });
    return r;
  };
  try {
    let row = await openRow(CLS_A);
    if (await row.locator('button[data-role="delete"]').count()) { await row.locator('button[data-role="delete"]').click(); await expect(row.locator('button[data-role="record"]')).toBeVisible({ timeout: 30000 }); }
    // As large as the boys see it (2rem), with the Record button right next to the text.
    expect(await row.locator('.tr-text').evaluate(e => getComputedStyle(e).fontSize)).toBe('32px');
    const [t, c] = await Promise.all([row.locator('.tr-text').boundingBox(), row.locator('.tr-controls').boundingBox()]);
    expect(t!.x - (c!.x + c!.width), 'the buttons sit right next to the posuk').toBeLessThanOrEqual(30);
    expect(t!.x - (c!.x + c!.width)).toBeGreaterThanOrEqual(0);
    await shot(page, '03-translations-before');
    // Record once.
    await row.locator('button[data-role="record"]').click();
    await expect(row.locator('button[data-role="stop"]')).toBeVisible();
    await page.waitForTimeout(2500);
    await row.locator('button[data-role="stop"]').click();
    await expect(row.locator('.tr-done')).toHaveText('✓ Recorded', { timeout: 30000 });
    for (const r of ['play', 'rerecord', 'delete', 'classes']) await expect(row.locator(`button[data-role="${r}"]`)).toBeVisible();
    // Saved for BOTH of the teacher's test classes.
    expect(await has(page, trPath(CLS_A))).toBe(true);
    expect(await has(page, trPath(CLS_B))).toBe(true);
    // ▶ plays it back.
    await row.locator('button[data-role="play"]').click();
    expect(await row.locator('audio').getAttribute('src')).toMatch(/^data:audio\//);
    await shot(page, '04-translations-recorded');
    // Which classes: turn class B off, then on again.
    await row.locator('button[data-role="classes"]').click();
    const boxB = row.locator(`.tr-classes input[data-class="${CLS_B}"]`);
    await expect(boxB).toBeChecked();
    await shot(page, '05-translations-which-classes');
    await boxB.uncheck();
    await expect.poll(() => has(page, trPath(CLS_B)), { timeout: 20000 }).toBe(false);
    expect(await has(page, trPath(CLS_A))).toBe(true);
    await expect(row.locator('button[data-role="classes"]')).toContainText('/');
    await boxB.check();
    await expect.poll(() => has(page, trPath(CLS_B)), { timeout: 20000 }).toBe(true);
    expect(await noPageScroll(page), 'Translations fits 1366x768').toBe(true);
    const overlaps = await overlapsAtEverySize(page);
    expect(overlaps, 'Translations overlaps:\n' + overlaps.join('\n')).toEqual([]);
    // Opening the OTHER class shows the same recording.
    row = await openRow(CLS_B);
    await expect(row.locator('.tr-done')).toHaveText('✓ Recorded');
    await row.locator('button[data-role="play"]').click();
    await expect.poll(() => row.locator('audio').getAttribute('src'), { timeout: 20000 }).toMatch(/^data:audio\//);
    await shot(page, '06-translations-other-class');
    // Delete removes it from every class.
    await row.locator('button[data-role="delete"]').click();
    await expect(row.locator('button[data-role="record"]')).toBeVisible({ timeout: 30000 });
    expect(await has(page, trPath(CLS_A))).toBe(false);
    expect(await has(page, trPath(CLS_B))).toBe(false);
    expect(problems, 'no script errors').toEqual([]);
  } finally {
    // Leave nothing behind in any of this teacher's classes, also when a step failed.
    await page.evaluate(async key => {
      const ids: string[] = ((0, eval)('typeof trClasses !== "undefined" ? trClasses : []') as any[]).map((c: any) => c.id);
      await Promise.all(ids.map(id => (window as any).firebase.database().ref('posukPractice/translationAudio/' + id + '/' + key).remove().catch(() => undefined)));
    }, KEY).catch(() => undefined);
    await ctx.close();
  }
});
