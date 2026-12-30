import { test, expect, type Page } from '@playwright/test';
import { A, READY, fits, fitsLongest, openClass, shooter } from './shorashim-live-common';
// Shorashim live game "Matching" (issue 1603): the same pairs for everyone, a wrong try is tried again, a refresh keeps his pairs, the first to finish is first.
/* named here because staging-ci-run.cjs sets only the settings that the spec file itself names; the shared helpers read them */
const CI_SETS = [process.env.FTT_SHORASHIM_PREVIEW, process.env.FTT_SHORASHIM_SHOTS];
test.skip(!READY || !CI_SETS[0], 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const shot = shooter('shorashim-live-match-shots');

test('a teacher runs Matching for two boys', async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  const { a, b, t, room, joinBoth, heard, errors, close } = await openClass(browser, 'shorashim-live-match');
  const he = (p: Page, id: string) => p.locator(`.mggrid .choice.he[data-id="${id}"]`), en = (p: Page, id: string) => p.locator(`.mggrid .choice:not(.he)[data-id="${id}"]`);
  const pair = async (p: Page, id: string, n: number) => { await he(p, id).click(); await expect(he(p, id)).toHaveClass(/sel/); await en(p, id).click(); await expect(p.locator('#liveNote')).toContainText('A pair!'); if (n % 6) await expect(p.locator('#liveScore')).toContainText(n + ' of '); };
  const spots = (p: Page) => p.locator('.mggrid .choice').evaluateAll(l => l.map(e => (e as HTMLElement).dataset.id + (e.classList.contains('he') ? 'h' : 'e')).join(' '));
  try {
    await t.locator('#lMode').selectOption('match'); await expect(t.locator('#lCount option').first()).toHaveText('12 pairs'); await t.locator('#lWords').selectOption('c-perek1'); await fits(t, 'teacher picks matching'); await shot(t, 'teacher-picks-matching'); await t.locator('#lOpen').click(); await joinBoth(); await expect(a.locator('#liveHow')).toContainText('Matching');
    const r = await room(), boards: any[] = r.questions.map((q: any) => q.pairs); expect(r.total).toBe(12); expect(boards.map(x => x.length)).toEqual([6, 6]); const ids: string[] = boards.flat().map((p: any) => p.id);
    await t.locator('#lStart').click(); for (const p of [a, b]) { await expect(p.locator('.mggrid .choice')).toHaveCount(12, { timeout: 15000 }); }
    expect((await spots(a)).split(' ').sort(), 'the same words').toEqual((await spots(b)).split(' ').sort()); await fits(a, 'matching', [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]); await fitsLongest(a, 'matching', [{ width: 1093, height: 614 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]); await shot(a, 'boy-matching');
    expect(await a.locator('.mggrid .choice.he .cpic, .mggrid .choice.he img').count(), 'the Hebrew stands alone').toBe(0); expect([0, 6]).toContain(await a.locator('.mggrid .cpic').count()); expect(heard).toEqual([]);
    await a.locator('.mggrid [data-say]').first().click(); await expect.poll(() => heard.length).toBe(1); expect(heard[0]).not.toMatch(/[\u0590-\u05ff]/); await expect(a.locator('.mggrid .sel'), 'the 🔊 chooses nothing').toHaveCount(0);
    // ---- a wrong try: nothing is lost, he tries again
    await he(a, ids[0]).click(); await en(a, ids[1]).click(); await expect(a.locator('#liveNote')).toContainText('Not a pair'); await shot(a, 'boy-not-a-pair'); await expect(a.locator('.mggrid .wrong')).toHaveCount(0, { timeout: 5000 }); await expect(a.locator('#liveScore')).toHaveText('0 of 12 pairs');
    await pair(a, ids[0], 1); await en(a, ids[1]).click(); await he(a, ids[1]).click(); await expect(a.locator('#liveScore')).toHaveText('2 of 12 pairs'); await expect(t.locator(`.lboard li[data-id="${A}"]`)).toContainText('2 pairs'); await fits(t, 'teacher watches'); await shot(t, 'teacher-watches-matching');
    await a.reload({ waitUntil: 'domcontentloaded' }); await expect(a.locator('#liveScore')).toHaveText('2 of 12 pairs', { timeout: 45000 }); await expect(a.locator('.mggrid .done')).toHaveCount(4); await shot(a, 'boy-after-a-refresh');
    for (let i = 2; i < 6; i++) await pair(a, ids[i], i + 1); await expect(he(a, ids[6])).toBeVisible({ timeout: 5000 }); for (let i = 6; i < 12; i++) await pair(a, ids[i], i + 1);
    await expect(a.locator('.lres')).toContainText('You got 12 pairs', { timeout: 10000 }); await expect(t.locator('#lGame')).toContainText('1 finished');
    for (let i = 0; i < 6; i++) await pair(b, ids[i], i + 1); await expect(he(b, ids[6])).toBeVisible({ timeout: 5000 }); for (let i = 6; i < 12; i++) await pair(b, ids[i], i + 1);
    await expect(t.locator('#lGame')).toContainText('Final scores', { timeout: 15000 }); await expect(a.locator('.lres')).toContainText('number 1 of 2'); await expect(b.locator('.lres')).toContainText('number 2 of 2'); await shot(a, 'boy-final'); await shot(t, 'teacher-final');
    await t.locator('#lClose').click(); await expect(a.locator('#liveBox')).toContainText('closed the game', { timeout: 15000 }); expect(errors).toEqual([]);
  } finally { await close(); }
});
