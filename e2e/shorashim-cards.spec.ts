import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE } from './helpers/synthetic-site';
import { problems } from './helpers/shorashim-layout';
import { setUp } from './helpers/shorashim-local';

// Continue Learning starts with the day's review cards, then new words (owner 2026-12-26, phase 2). Local and synthetic, a made-up boy.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough for this layout sweep');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-cards-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const SIZES = [{ width: 1366, height: 768 }, { width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 1093, height: 614 }, { width: 820, height: 1180 }, { width: 390, height: 844 }];
const BANK = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'shorashim', 'revamp', 'bank.json'), 'utf8'));
const ALL: string[] = BANK.levels.flatMap((l: any) => l.ids), EN = new Map<string, any>(BANK.entries.map((e: any) => [e.id, e]));
const MASTERED = { s: 'mastered', right: { heb_to_meaning: 2, meaning_to_heb: 1 }, wrong: {}, rightDays: ['2020-01-01'], recheck: 0, sp: 4, due: '2099-01-01', gap: 30, recent: [], first: '2020-01-01', last: '2020-01-01', lastAct: '', m: 0, src: 'new', masteredOn: '2020-01-01' };
const known = (n: number) => Object.fromEntries(ALL.slice(0, n).map(id => [id, MASTERED]));
const mem = (page: Page) => page.evaluate(() => { const m = (window as any).__mem, o: any = {}; Object.keys(m).filter(k => /\/(words|points)/.test(k)).forEach(k => { o[k] = m[k]; }); return JSON.stringify(o); });
const open = async (page: Page) => { await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await page.locator('#startBtn').waitFor({ state: 'visible', timeout: 20_000 }); };
const card = async (page: Page, got = true) => { await page.locator('#cdFace').click(); await page.locator(got ? '#cdGot' : '#cdAgain').click(); };
const sweep = async (page: Page, name: string) => { for (const z of SIZES) { await page.setViewportSize(z); await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, `${name}-${z.width}x${z.height}.png`) }); expect(await problems(page), `${name} ${z.width}x${z.height}`).toEqual([]); } await page.setViewportSize(SIZES[0]); };
const pair = async (page: Page, id: string) => { await page.locator(`#cdBoard .choice.he[data-id="${id}"]`).click(); await page.locator(`#cdBoard .cdtile[data-id="${id}"]`).click(); };

test('the whole day: cards, a matching check, cards, a multiple choice check, stopping and going on, then new words', async ({ context, page }) => {
  test.setTimeout(180_000); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
  await page.setViewportSize(SIZES[0]); await setUp(page, context, '', { cards: true, pics: true, words: known(24) }); await open(page);
  await expect(page.locator('#planText')).toContainText('24 words to review first, then new words'); const before = await mem(page);
  await page.locator('#startBtn').click(); await expect(page.locator('#cdCount')).toHaveText('🔁 Review 1 of 24');
  await expect(page.locator('#cdPic')).toBeVisible(); await expect(page.locator('#cdEn')).toBeEmpty(); await expect(page.locator('#cdGot')).toBeHidden(); await sweep(page, 'card-front');
  await page.locator('#cdFace').click(); await expect(page.locator('#cdEn .en')).toBeVisible(); await expect(page.locator('#cdEn [data-say]')).toBeVisible(); await sweep(page, 'card-open');
  await page.locator('#cdGot').click(); await card(page, false);   // one to practice again
  for (let i = 0; i < 7; i++) await card(page);
  expect(await mem(page), 'what he says about himself changes no word and no points').toBe(before);
  // stop, and go on where he was
  const he = await page.locator('#cdHe').innerText(), at = await page.locator('#cdCount').innerText(); await page.locator('#cdStop').click(); await expect(page.locator('#v-home')).toBeVisible();
  await open(page); await page.locator('#startBtn').click(); await expect(page.locator('#cdCount')).toHaveText(at); await expect(page.locator('#cdHe')).toHaveText(he);
  while (await page.locator('#cdMain').isVisible()) await card(page);
  // 6 pairs: 12 tiles; one wrong pair is that word's answer, and the word comes back as a card
  await expect(page.locator('#cdBoard .choice')).toHaveCount(12); await expect(page.locator('#cdBoard .cdtile .cpic')).toHaveCount(6); await expect(page.locator('#cdBoard [data-say]')).toHaveCount(6); await sweep(page, 'pairs');
  const ids = await page.locator('#cdBoard .choice.he').evaluateAll(l => l.map(e => (e as HTMLElement).dataset.id!));
  await page.locator(`#cdBoard .choice.he[data-id="${ids[0]}"]`).click(); await page.locator(`#cdBoard .cdtile[data-id="${ids[1]}"]`).click(); await expect(page.locator('#cdMsg')).toContainText('Not a pair'); await page.waitForTimeout(700);
  for (const id of ids) await pair(page, id);
  await expect(page.locator('#cdMain')).toBeVisible({ timeout: 10_000 });
  const m = JSON.parse(await mem(page)), w = (id: string) => m['shorashimPath/b3-2026/tc/students/s1/words/' + id], pts = () => page.evaluate(() => { const m = (window as any).__mem, p = 'shorashimPath/b3-2026/tc/students/s1/points'; return m[p + '/total'] ?? m[p].total; });
  expect(w(ids[0]).wrong).toEqual({ match: 1 }); expect(w(ids[0]).s, 'one miss keeps a mastered word').toBe('mastered'); expect(w(ids[1]).right.match, 'a right pair counts once').toBe(1);
  expect(await pts()).toBe(9999 + 5 * 3 + 1);
  let back = false; while (await page.locator('#cdMain').isVisible()) { if ((await page.locator('#cdHe').innerText()) === EN.get(ids[0]).he) back = true; await card(page); } expect(back, 'the missed word came back').toBe(true);
  // multiple choice, with the pictures
  await expect(page.locator('#cdAsk')).toContainText('What does this word mean? 1 of 4'); await expect(page.locator('#cdBoard .choice .cpic'), 'every answer has its own picture').toHaveCount(4); await sweep(page, 'choice');
  for (let i = 1; i <= 4; i++) { await expect(page.locator('#cdAsk')).toContainText(`${i} of 4`, { timeout: 5000 }); const h = (await page.locator('#cdBoard .prompt .he').innerText()).trim(), on = await page.locator('#cdBoard .choice').evaluateAll(l => l.map(e => (e as HTMLElement).dataset.id!)); await page.locator(`#cdBoard .choice[data-id="${on.find(x => EN.get(x).he === h)}"]`).click(); }
  for (let i = 0; i < 80 && !(await page.locator('#cdDone').isVisible()); i++) {
    if (await page.locator('#cdMain').isVisible()) { await card(page); continue; }
    const he = page.locator('#cdBoard.cdpairs .choice.he:not(.done)'); if (await he.count()) { await pair(page, (await he.first().getAttribute('data-id'))!); continue; }
    const q = page.locator('#cdBoard.cdchoice .choice:not([disabled])'); if (await q.count()) await q.first().click(); await page.waitForTimeout(300);
  }
  await expect(page.locator('#cdText')).toContainText('You reviewed 24 words today'); await sweep(page, 'done');
  await page.locator('#cdGo').click(); await expect(page.locator('#v-meet, #v-q').locator('visible=true').first()).toBeVisible({ timeout: 10_000 });
  // the same day again: no second review
  await open(page); await expect(page.locator('#planText')).not.toContainText('to review first'); await page.locator('#startBtn').click(); await expect(page.locator('#v-meet, #v-q').locator('visible=true').first()).toBeVisible({ timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('a boy who knows no words yet starts with new words; New words skips the cards; a word without an approved picture shows none', async ({ context, page }) => {
  await page.setViewportSize(SIZES[0]); await setUp(page, context, '', { cards: true }); await open(page); await page.locator('#startBtn').click(); await expect(page.locator('#v-meet')).toBeVisible({ timeout: 10_000 });
  const p = await context.newPage(); await p.setViewportSize(SIZES[0]); await setUp(p, context, '', { cards: true, words: known(60) }); await open(p); await p.locator('#startBtn').click();
  await expect(p.locator('#cdCount')).toHaveText('🔁 Review 1 of 50'); await expect(p.locator('#cdPic')).toBeHidden(); expect(await problems(p)).toEqual([]);
  await p.locator('#cdSkip').click(); await expect(p.locator('#v-meet, #v-q').locator('visible=true').first()).toBeVisible({ timeout: 10_000 });
});
