import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE } from './helpers/synthetic-site';
import { setUp } from './helpers/shorashim-local';
import { problems } from './helpers/shorashim-layout';

// Shorashim Print cards, "Show shoresh on cards" (owner 2026-12-30, issue 1692), as a made-up teacher on an in-memory database: off = the cards as before; on = the listed root under the Hebrew,
// nothing for a word without one, and every card stays in its place on both sides. Nothing is saved.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough for this layout sweep');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-print-shoresh-shots'); fs.mkdirSync(SHOTS, { recursive: true });
/* the pages the printer gets: the cards, their roots, where each card is, and what is cut off */
const printed = (page: Page) => page.evaluate(() => {
  const area = document.getElementById('printArea')!, bad: string[] = [], cards: any[] = []; area.style.cssText = 'display:block;position:absolute;left:0;top:0';
  const box = (c: Element, s: Element) => { const r = c.getBoundingClientRect(), a = s.getBoundingClientRect(); return [r.left - a.left, r.top - a.top, r.width, r.height].map(Math.round); };
  area.querySelectorAll('.psheet').forEach((s, n) => s.querySelectorAll('.pc[data-id]').forEach(c => {
    if (c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1) bad.push('cut off ' + (c as HTMLElement).dataset.id);
    const he = c.querySelector('.phe'), root = c.querySelector('.proot'), pic = c.querySelector('.ppic'), hit = (a: Element, b: Element) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
    if (root && (hit(root, he!) || (pic && hit(root, pic)))) bad.push('on top of another ' + (c as HTMLElement).dataset.id);
    cards.push({ n, id: (c as HTMLElement).dataset.id, at: box(c, s), he: he && he.textContent, root: root && root.textContent, en: c.querySelector('.pen')?.textContent, size: root && parseFloat(getComputedStyle(root).fontSize), heSize: he && parseFloat(getComputedStyle(he).fontSize), pic: pic ? 1 : 0 });
  }));
  area.style.cssText = ''; return { bad, cards, pages: area.querySelectorAll('.psheet').length };
});
for (const size of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }, { width: 1093, height: 614 }]) {
  test(`the shoresh on the printed cards, on and off, ${size.width}x${size.height}`, async ({ context, page }) => {
    test.setTimeout(60_000); page.setDefaultTimeout(10_000); const errors: string[] = []; page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize(size); await setUp(page, context, 'intro', { pics: true });
    await page.route('**/teacher-account.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.B3TeacherAccountReady=Promise.resolve({user:{uid:"t1"},authorized:true,access:{role:"teacher",classIds:["tc"]}});' }));
    await page.addInitScript(() => { ['studentId', 'studentName', 'studentClass'].forEach(k => sessionStorage.removeItem('b3Games_' + k)); (window as any).B3SiteSettings.getActingStudent = () => null; (window as any).__prints = 0; window.print = () => { (window as any).__prints++; }; });
    await page.goto(BASE + '/shorashim/revamp/index.html?class=tc&open=cards', { waitUntil: 'domcontentloaded' }); await expect(page.locator('#v-print')).toBeVisible({ timeout: 20_000 });
    const memory = () => page.evaluate(() => JSON.stringify((window as any).__mem)), before = await memory(), box = page.locator('#prShoresh'), on = page.locator('#prShoreshOn');
    const look = async (name: string) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, `${name}-${size.width}x${size.height}.png`) }); expect.soft(await problems(page), name).toEqual([]); };
    const print = async () => { const was = await page.evaluate(() => (window as any).__prints); await page.locator('#prGo').click(); await expect.poll(() => page.evaluate(() => (window as any).__prints)).toBe(was + 1); const r = await printed(page); expect(r.bad).toEqual([]); return r; };
    const range = async (a: string, b: string) => { await page.locator('#prA').selectOption(a); await page.locator('#prB').selectOption(b); await page.locator('#prAB').click(); };
    await expect(box).toBeHidden();
    // Perek 24, pesukim 1 to 20, without the words of perakim 18 to 23: 9 cards, 6 with a listed root
    await page.locator('#prWhat').selectOption('p24'); await expect(box).toBeVisible(); await expect(on).not.toBeChecked();
    await page.locator('#prPesukim').click(); await range('1', '20'); await page.locator('#prSkip').click(); await range('18', '23'); await page.locator('#prDone').click();
    await expect(box).toHaveText('Show shoresh on cards (6 of 9)'); await look('1-off'); const off = await print(); expect(off.cards.filter(c => c.root)).toEqual([]); expect(off.pages).toBe(4);
    await on.check(); await expect(page.locator('#prSheets .proot')).toHaveCount(6); await look('2-on'); const withRoot = await print();
    const roots = Object.fromEntries(off.cards.filter(c => c.en).map(c => [c.en, withRoot.cards.find(x => x.id === c.id && x.he)!.root])); expect(roots).toMatchObject({ Ruled: 'מ.ש.ל', River: 'נ.ה.ר', Camel: null, Pitcher: null, 'Unmarried girl': null });
    // the same cards in the same places on both sides, the same pictures; only the root is new, and it is smaller than the word
    const place = (r: any) => r.cards.map((c: any) => [c.n, c.id, c.at, c.he, c.en, c.pic]); expect(place(withRoot)).toEqual(place(off));
    withRoot.cards.filter(c => c.he).forEach(f => { const b = withRoot.cards.find(c => c.id === f.id && c.en)!; expect([b.n, b.at[1]]).toEqual([f.n + 1, f.at[1]]); expect(Math.abs(b.at[0] + f.at[0] + f.at[2] - 816)).toBeLessThanOrEqual(1); if (f.root) { expect(f.size).toBeLessThan(f.heSize!); expect(f.size).toBeGreaterThanOrEqual(24); } });
    if (size.width === 1366) {   // the paper itself
      for (const [name, tick] of [['3-paper-on', true], ['3-paper-off', false]] as const) { await on.setChecked(tick); await print(); await page.pdf({ path: path.join(SHOTS, name + '.pdf'), preferCSSPageSize: true, printBackground: true }); }
      await on.check();
    }
    // the whole perek: every root fits its card; two words of one root both show it; a word that is written as its root does not say it twice
    await page.locator('#prPesukim').click(); await page.locator('#prChipAll').click(); await page.locator('#prSkip').click(); await page.locator('#prChipNone').click(); await page.locator('#prDone').click(); await page.locator('#prAll').click();
    await expect(box).toHaveText('Show shoresh on cards (97 of 170)'); const all = await print(), front = (en: string) => all.cards.find(c => c.he && c.id === all.cards.find(b => b.en === en)!.id)!; expect(all.pages).toBe(44); expect(all.cards.filter(c => c.root)).toHaveLength(97);
    expect([front('Saw').root, front('Appearance').root, front('Said').root, front('Cattle').root, front('drink').root]).toEqual(['ר.א.ה', 'ר.א.ה', 'א.מ.ר', 'ב.ק.ר', null]); await look('4-whole-perek');
    // a perek whose roots were not listed yet: the choice is not there, and nothing is printed under the words
    await page.locator('#prWhat').selectOption('p23'); await expect(box).toBeHidden(); expect((await print()).cards.filter(c => c.root)).toEqual([]);
    await page.locator('#prWhat').selectOption('p24'); await expect(on).toBeChecked(); await on.uncheck(); await expect(page.locator('#prSheets .proot')).toHaveCount(0);
    expect(await memory(), 'printing saves nothing').toBe(before); expect(errors).toEqual([]);
  });
}
test('a boy does not get this choice', async ({ context, page }) => {
  await page.setViewportSize({ width: 1366, height: 768 }); await setUp(page, context, 'intro', { pics: true }); await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#printBtn').click({ timeout: 20_000 }); await expect(page.locator('#v-print')).toBeVisible(); await expect(page.locator('#prShoresh')).toBeHidden();
});
