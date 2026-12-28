import { test, expect, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { studentPage } from './posuk-smaller-common';
import { findOverlaps } from '../e2e/helpers/overlap-detector';

// Issue #1577: "Did you understand this mitzvah?" and word choices that do not show the answer (pilot Dec 27, 2026 - Jan 2, 2027).
// Fictional boy and teacher, the run's own temporary class, staging preview only.
const SITE = String(process.env.FTT_SEFERUND_SITE || '').replace(/\/$/, ''), CLASS = process.env.FTT_SEFERUND_CLASS || '', SHOTS = process.env.FTT_SEFERUND_SHOTS || '';
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('Staging addresses only.');
const credentials = loadCredentials();
test.skip(!SITE || !CLASS || !credentials, 'NOT VERIFIED: FTT_SEFERUND_SITE, FTT_SEFERUND_CLASS and credentials are required');
test.setTimeout(240000);
const shot = async (p: Page, name: string) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const question = (p: Page) => p.evaluate(() => { const w = window as any, ref = w.eval('refByCard')[w.eval('num')]; return { ref, ...w.FTTSeferQuestions.forRef(ref), meaning: w.FTTSeferVocabulary.forRef(ref)[0].english }; });
const choice = (p: Page, box: string, text: string) => p.locator(box + ' .answer-choice').filter({ hasText: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') });
const pictureReady = (p: Page, card: number) => p.waitForFunction(c => { const w = window as any; return w.eval('num') === c && !w.eval('paintLoading') && !!w.eval('regionMask'); }, card, { timeout: 40000 });
// A boy on the page, with his clock at noon of a day in the pilot.
async function boyOn(browser: Browser, day: string, card: number) {
  const boy = await studentPage(browser, SITE, CLASS);
  await boy.goto(SITE + '/sefer-hamitzvos/', { waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#dayCards button').first()).toBeVisible({ timeout: 45000 });
  await boy.clock.setFixedTime(new Date(day + 'T17:00:00Z'));
  await boy.locator('#today').click();
  await pictureReady(boy, card);
  return boy;
}

test('boy: wrong, hint, retry, right; the word; cards, dates and the future lock', async ({ browser }) => {
  const boy = await boyOn(browser, '2026-12-28', 578);
  let q = await question(boy);
  expect(q.ref).toBe('P174');
  await expect(boy.locator('#understandAsk')).toHaveText(q.ask);
  await expect(boy.locator('#understandChoices .answer-choice')).toHaveCount(3);
  await shot(boy, '1-boy-question-and-one-word');
  expect.soft(await findOverlaps(boy)).toEqual([]);
  await choice(boy, '#understandChoices', q.choices[1]).click();
  await expect(boy.locator('#understandStatus')).toContainText(q.hint);
  await expect(boy.locator('#understandStatus')).not.toContainText(q.choices[0]);
  await shot(boy, '2-boy-wrong-choice-gets-a-hint');
  await choice(boy, '#understandChoices', q.choices[0]).click();
  await expect(boy.locator('#understandStatus')).toContainText(q.why);
  // One word: three meanings, only one right.
  await expect(boy.locator('#vocabMatches .answer-choice')).toHaveCount(3);
  const other = await boy.locator('#vocabMatches .answer-choice').evaluateAll((b, m) => b.map(x => x.textContent!).find(t => t !== m)!, q.meaning);
  await choice(boy, '#vocabMatches', other).click();
  await expect(boy.locator('#vocabStatus')).toContainText('Try again');
  await choice(boy, '#vocabMatches', q.meaning).click();
  await expect(boy.locator('#vocabStatus')).toContainText('right');
  await shot(boy, '3-boy-both-answered');
  expect.soft(await findOverlaps(boy)).toEqual([]);
  // Another card of the day, then the day before: the question follows the card.
  await boy.locator('#dayCards [data-card="581"]').click(); await pictureReady(boy, 581);
  q = await question(boy); expect(q.ref).toBe('N314');
  await expect(boy.locator('#understandAsk')).toHaveText(q.ask); await expect(boy.locator('#understandStatus')).toHaveText('');
  await boy.locator('#yesterday').click(); await pictureReady(boy, 577);
  expect((await question(boy)).ref).toBe('P180');
  await expect(boy.locator('#understandAsk')).toContainText('two other witnesses');
  // Dec 26 has no question yet: nothing is shown in its place.
  await boy.locator('#yesterday').click(); await pictureReady(boy, 576);
  await expect(boy.locator('#understand')).toBeHidden(); await expect(boy.locator('#mitzvahVocabulary')).toBeVisible();
  await boy.locator('#today').click(); await pictureReady(boy, 578);
  await expect(boy.locator('#tomorrow')).toBeDisabled();
});

test('boy: longest card on a laptop, Chromebook and narrow screen; coloring still saves and comes back', async ({ browser }) => {
  const boy = await boyOn(browser, '2026-12-30', 586);
  // The two longest questions: N195 (586) and P180 (577) also keep the layout, answered.
  for (const [card, ref] of [[586, 'N195'], [577, 'P180']] as const) {
    if (card === 577) {
      // The date lock: a card of another day does not open from here. He goes back day by day, as a boy does.
      await boy.evaluate(() => (window as any).eval('load')(577)); expect(await boy.evaluate(() => (window as any).eval('num'))).toBe(586);
      for (let i = 0; i < 3; i++) await boy.locator('#yesterday').click();
    }
    await pictureReady(boy, card); const long = await question(boy); expect(long.ref).toBe(ref);
    for (const [name, width, height] of [['laptop', 1366, 768], ['chromebook', 1280, 640]] as const) {
      await boy.setViewportSize({ width, height }); await boy.waitForTimeout(500);
      if (name === 'laptop') { await shot(boy, 'long-' + ref + '-question'); await choice(boy, '#understandChoices', long.choices[0]).click(); await expect(boy.locator('#understandStatus')).toContainText(long.why); }
      expect.soft(await findOverlaps(boy), ref + ' ' + name).toEqual([]);
      expect.soft(await boy.evaluate(() => document.getElementById('colorControls')!.getBoundingClientRect().top - document.getElementById('workspace')!.getBoundingClientRect().bottom), ref + ' ' + name + ': colors right under the picture').toBeLessThan(20);
      await shot(boy, 'long-' + ref + '-answered-' + name);
    }
  }
  await boy.locator('#today').click(); await pictureReady(boy, 586);
  await boy.locator('#dayCards [data-card="587"]').click(); await pictureReady(boy, 587);
  for (const [name, width, height] of [['laptop', 1366, 768], ['chromebook', 1280, 640], ['narrow', 600, 900]] as const) {
    await boy.setViewportSize({ width, height }); await boy.waitForTimeout(500);
    // On a narrow screen the site's own floating Report/Suggest buttons lie over the picture, with or without this activity.
    expect.soft((await findOverlaps(boy)).filter(o => !(name === 'narrow' && /b3rb/.test(JSON.stringify(o)) && /img#outline/.test(JSON.stringify(o)))), name).toEqual([]);
    if (name !== 'narrow') expect.soft(await boy.evaluate(() => document.getElementById('colorControls')!.getBoundingClientRect().top - document.getElementById('workspace')!.getBoundingClientRect().bottom), name + ': colors right under the picture').toBeLessThan(20);
    expect.soft(await boy.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' has no sideways scrolling').toBe(true);
    await shot(boy, '4-' + name); if (name === 'narrow') { await boy.locator('#understand').scrollIntoViewIfNeeded(); await shot(boy, '5-narrow-question'); }
  }
  await boy.setViewportSize({ width: 1366, height: 768 });
  const strokes = () => boy.evaluate(() => (window as any).eval('strokes').length);
  expect(await strokes()).toBe(0);
  const spot = await boy.evaluate(() => { const w = window as any, m = w.eval('regionMask'), cv = w.eval('cv'), n = new Map<number, number>(); for (const id of m.labels) if (id) n.set(id, (n.get(id) || 0) + 1); const id = [...n].sort((a, b) => b[1] - a[1])[0][0], at: number[] = []; m.labels.forEach((x: number, i: number) => { if (x === id) at.push(i); }); const i = at[Math.floor(at.length / 2)]; return { x: (i % cv.width) / cv.width, y: Math.floor(i / cv.width) / cv.height }; });
  await boy.locator('#fill').click();
  const paint = boy.locator('#paint'); await paint.scrollIntoViewIfNeeded(); const box = (await paint.boundingBox())!;
  await paint.click({ position: { x: spot.x * box.width, y: spot.y * box.height } });
  await expect.poll(strokes).toBe(1);
  const q = await question(boy);
  await choice(boy, '#understandChoices', q.choices[0]).click();
  await expect(boy.locator('#understandStatus')).toContainText(q.why);
  expect(await strokes()).toBe(1);
  await boy.waitForTimeout(2500);
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#dayCards button').first()).toBeVisible({ timeout: 45000 });
  await boy.locator('#today').click();
  await boy.locator('#dayCards [data-card="587"]').click(); await pictureReady(boy, 587);
  await expect.poll(strokes, { timeout: 20000 }).toBe(1);
  await shot(boy, '6-coloring-back-after-reload');
});

test('teacher: every pilot card shows its own question; a card with three words has mixed columns', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await signInAdult(page, credentials!.adultAccounts.find(a => a.email === 'teacher.alef@funtorahtools-staging.test')!, SITE);
  await page.goto(`${SITE}/sefer-hamitzvos/?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#teacherBrowse')).toBeVisible({ timeout: 45000 });
  await page.locator('#teacherBrowse summary').click();
  const go = async (card: number) => { await page.evaluate(c => (window as any).eval('load')(c), card); await page.waitForFunction(c => (window as any).eval('num') === c, card); await page.waitForTimeout(400); };
  for (let card = 577; card <= 590; card++) {
    await go(card); const q = await question(page);
    await expect(page.locator('#understandAsk')).toHaveText(q.ask);
    expect((await page.locator('#understandChoices .answer-choice').allTextContents()).sort()).toEqual([...q.choices].sort());
    await shot(page, 'card-' + card + '-' + q.ref);
    expect.soft(await findOverlaps(page), 'card ' + card).toEqual([]);
  }
  await shot(page, '7-teacher-last-card');
  const three = await page.evaluate(() => { const r = (window as any).eval('refByCard'); return Number(Object.keys(r).find(k => r[k] === 'P169')); });
  let apart = 0;
  for (let i = 0; i < 8; i++) {
    await go(three);
    const ids = await page.locator('#vocabMatches button').evaluateAll(b => b.map(x => (x as HTMLElement).dataset.word));
    expect(ids).toHaveLength(6);
    if ([0, 2, 4].some(n => ids[n] !== ids[n + 1])) apart++;
    if (i < 7) await go(590);
  }
  expect(apart).toBeGreaterThan(0);
  for (const he of await page.locator('#vocabMatches .vocab-he').all()) {
    const id = await he.getAttribute('data-word');
    await page.locator(`#vocabMatches .vocab-en[data-word="${id}"]`).click(); await he.click();
  }
  await expect(page.locator('#vocabStatus')).toContainText('Fantastic');
  await shot(page, '8-three-words-matched');
});
