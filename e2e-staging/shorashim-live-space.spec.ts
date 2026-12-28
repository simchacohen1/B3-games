import { test, expect, type Page } from '@playwright/test';
import { A, B, READY, fits, fitsLongest, openClass, problems, shooter } from './shorashim-live-common';
// Shorashim live game "Space words" (issue 1603): the meanings move, the same words and the same end for everyone, and the 🔊 never answers.
/* named here because staging-ci-run.cjs sets only the settings that the spec file itself names; the shared helpers read them */
const CI_SETS = [process.env.FTT_SHORASHIM_PREVIEW, process.env.FTT_SHORASHIM_SHOTS];
test.skip(!READY || !CI_SETS[0], 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const shot = shooter('shorashim-live-space-shots');

test('a teacher runs Space words for two boys until the time is up', async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  const { a, b, t, room, joinBoth, heard, errors, close } = await openClass(browser, 'shorashim-live-space');
  const score = (p: Page) => p.locator('#liveScore').innerText();
  const tap = async (p: Page, q: any, right: boolean) => { await expect(p.locator('.spword .he')).toHaveText(q.he, { timeout: 10000 }); await p.locator(right ? `.spsky .choice[data-id="${q.answer}"]` : `.spsky .choice:not([data-id="${q.answer}"])`).first().click({ force: true }); await expect(p.locator('#liveNote')).toContainText(right ? 'Right!' : 'Not quite'); };
  try {
    await t.locator('#lMode').selectOption('space'); await expect(t.locator('#lCountRow')).toBeHidden(); await t.locator('#lTime').selectOption('2'); await t.locator('#lWords').selectOption('c-perek1'); await fits(t, 'teacher picks'); await shot(t, 'teacher-picks-space'); await t.locator('#lOpen').click();
    await joinBoth(); await expect(a.locator('#liveHow')).toContainText('Space words'); await shot(a, 'boy-lobby');
    const r = await room(), qs: any[] = r.questions; expect(r.mode).toBe('space'); expect(r.seconds).toBe(120); expect(qs.length).toBe(60);
    await t.locator('#lStart').click(); await expect(a.locator('.spsky')).toBeVisible({ timeout: 15000 }); await expect(b.locator('.spsky')).toBeVisible({ timeout: 15000 });
    // ---- the planets move and never touch; each stays whole on the screen
    const where = () => a.locator('.spplanet').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.x) + ',' + Math.round(r.y); })); const p0 = await where();
    for (let i = 0; i < 12; i++) { await a.waitForTimeout(250); expect(await problems(a)).toEqual([]); } expect(await where(), 'they move').not.toEqual(p0); await shot(a, 'boy-space');
    await fits(a, 'space', [{ width: 1093, height: 614 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]); await fitsLongest(a, 'space', [{ width: 1093, height: 614 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]);
    // ---- Hebrew alone, all meanings with a picture or none, and the 🔊 only speaks English
    expect(await a.locator('.spword img, .spword .cpic, .spword [data-say]').count()).toBe(0); expect([0, 4]).toContain(await a.locator('.spsky .cpic').count()); expect(heard).toEqual([]);
    await a.locator('.spsky [data-say]').first().click({ force: true }); await expect.poll(() => heard.length).toBe(1); expect(heard[0]).not.toMatch(/[\u0590-\u05ff]/); expect(await score(a)).toBe('0 right'); await expect(a.locator('.spword .he')).toHaveText(qs[0].he);
    // ---- the clocks agree
    const left = async (p: Page, sel: string) => { const [m, s] = (await p.locator(sel).innerText()).replace(/[^\d:]/g, '').split(':').map(Number); return m * 60 + s; }; const c = await Promise.all([left(a, '#liveClock'), left(b, '#liveClock'), left(t, '#lClock')]); expect(Math.max(...c) - Math.min(...c), 'clocks ' + c).toBeLessThanOrEqual(2);
    // ---- answers: right and wrong, the same words for both, the teacher sees it
    await tap(a, qs[0], true); await shot(a, 'boy-right'); await tap(a, qs[1], false); await shot(a, 'boy-wrong'); await tap(a, qs[2], true); await tap(b, qs[0], true);
    await expect(t.locator(`.lboard li[data-id="${A}"]`)).toContainText('2 right'); await expect(t.locator(`.lboard li[data-id="${B}"]`)).toContainText('1 right'); await fits(t, 'teacher watches'); await shot(t, 'teacher-watches-space');
    await a.reload({ waitUntil: 'domcontentloaded' }); await expect(a.locator('.spword .he')).toHaveText(qs[3].he, { timeout: 45000 }); expect(await score(a)).toBe('2 right');
    // ---- the time runs out for both, and the game ends by itself
    await expect(a.locator('.lres')).toBeVisible({ timeout: 130000 }); await expect(t.locator('#lGame')).toContainText('Final scores', { timeout: 15000 }); await expect(a.locator('.lres')).toContainText('number 1 of 2'); await expect(b.locator('.lres')).toContainText('number 2 of 2'); await shot(a, 'boy-final'); await shot(t, 'teacher-final');
    // ---- the next round may be another game
    await t.locator('#lMode').selectOption('race'); await t.locator('#lAgain').click(); await expect(a.locator('#liveHow')).toContainText('Race', { timeout: 15000 }); await t.locator('#lStart').click(); await expect(a.locator('.lq')).toBeVisible({ timeout: 15000 }); await expect(a.locator('#liveClock')).toHaveCount(0); await t.locator('#lEnd').click(); await expect(a.locator('.lres')).toBeVisible({ timeout: 15000 });
    await t.locator('#lClose').click(); await expect(a.locator('#liveBox')).toContainText('closed the game', { timeout: 15000 }); expect(errors).toEqual([]);
  } finally { await close(); }
});
