import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { problems } from '../e2e/helpers/shorashim-layout';
// Shorashim Print cards, "Show shoresh on cards" (owner 2026-12-30, issue 1692), on and off, for Perek 24, pesukim 1 to 20 without the words of perakim 18 to 23.
// The teacher's page only, fictional staging account, the run's OWN temporary class. Nothing is saved: the class's settings are the same before and after.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-print-shoresh-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !teacherAccount || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
/* what the printer gets: every card, its root and its place on the sheet, and what is cut off or not behind its own Hebrew */
const printed = (p: Page) => p.evaluate(() => {
  const area = document.getElementById('printArea')!, bad: string[] = [], cards: any[] = []; area.style.cssText = 'display:block;position:absolute;left:0;top:0';
  area.querySelectorAll('.psheet').forEach((s, n) => s.querySelectorAll('.pc[data-id]').forEach(c => {
    if (c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1) bad.push('cut off ' + (c as HTMLElement).dataset.id);
    const r = c.getBoundingClientRect(), a = s.getBoundingClientRect(), text = (q: string) => c.querySelector(q)?.textContent || '';
    cards.push({ n, id: (c as HTMLElement).dataset.id, at: [r.left - a.left, r.top - a.top, a.right - r.right].map(Math.round), he: text('.phe'), root: text('.proot'), en: text('.pen'), pic: !!c.querySelector('.ppic') });
  }));
  cards.filter(c => c.n % 2 === 0).forEach(f => { const b = cards.find(c => c.n === f.n + 1 && c.id === f.id); if (!b || Math.abs(b.at[0] - f.at[2]) > 1 || Math.abs(b.at[1] - f.at[1]) > 1) bad.push('not behind it ' + f.id); });
  area.style.cssText = ''; return { bad, cards };
});

test('print cards: the shoresh under the Hebrew, on and off', async ({ browser }) => {
  test.setTimeout(5 * 60 * 1000);
  const C = tempClass('create', '--name', 'shorashim-shoresh-' + Date.now().toString(36), '--teacher', teacherAccount.uid), ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }), t = await ctx.newPage(), errors: string[] = [];
  t.setDefaultTimeout(45000); t.on('pageerror', e => errors.push(String(e))); await ctx.addInitScript(() => { (window as any).__prints = 0; window.print = () => { (window as any).__prints++; }; });
  const range = async (a: number, b: number) => { await t.locator('#prA').selectOption(String(a)); await t.locator('#prB').selectOption(String(b)); await t.locator('#prAB').click(); };
  const look = async (name: string) => { for (const z of [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, { width: 1366, height: 768 }]) { await t.setViewportSize(z); await expect.poll(() => problems(t), { message: name + ' ' + z.width, timeout: 60000 }).toEqual([]); await t.screenshot({ path: path.join(SHOTS, name + '-' + z.width + 'x' + z.height + '.png') }); } };
  const print = async (paper: string) => { const was = await t.evaluate(() => (window as any).__prints); await t.locator('#prGo').click(); await expect.poll(() => t.evaluate(() => (window as any).__prints), { timeout: 60000 }).toBe(was + 1); const r = await printed(t); expect(r.bad).toEqual([]);
    await t.pdf({ path: path.join(SHOTS, paper + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await t.evaluate(() => { document.getElementById('printArea')!.style.cssText = 'display:block;position:fixed;inset:0 auto auto 0;z-index:9999;zoom:.65'; }); for (const [i, side] of [[0, 'front'], [1, 'back']] as const) await t.locator('#printArea .psheet').nth(i).screenshot({ path: path.join(SHOTS, paper + '-' + side + '.png') }); await t.evaluate(() => { document.getElementById('printArea')!.style.cssText = ''; });
    return r.cards; };
  const saved = () => t.evaluate(async cls => JSON.stringify(await (window as any).ShorashimStore.readSettings((window as any).firebase.database(), 'b3-2026', cls)), C);
  try {
    await signInAdult(t, teacherAccount, SITE); await t.goto(SITE + '/shorashim/revamp/index.html?class=' + C + '&open=cards', { waitUntil: 'domcontentloaded' }); await expect(t.locator('#v-print')).toBeVisible({ timeout: 60000 });
    const before = await saved(); await expect(t.locator('#prShoresh')).toBeHidden();
    await t.locator('#prWhat').selectOption('p24'); await expect(t.locator('#prShoreshOn')).not.toBeChecked(); await t.locator('#prPesukim').click(); await range(1, 20); await t.locator('#prSkip').click(); await range(18, 23); await t.locator('#prDone').click();
    await expect(t.locator('#prShoresh')).toHaveText('Show shoresh on cards (6 of 9)'); await look('1-off'); const off = await print('3-paper-off'); expect(off.filter(c => c.root)).toEqual([]);
    await t.locator('#prShoreshOn').check(); await expect(t.locator('#prSheets .proot')).toHaveCount(6); await look('2-on'); const on = await print('4-paper-on');
    const same = (l: any[]) => l.map(c => [c.n, c.id, c.at, c.he, c.en, c.pic]); expect(same(on), 'only the root is new').toEqual(same(off)); const of = (en: string) => on.find(c => c.he && c.id === on.find(b => b.en === en).id).root;
    expect(['Ruled', 'River', 'Camel', 'Pitcher', 'Unmarried girl'].map(of)).toEqual(['מ.ש.ל', 'נ.ה.ר', '', '', '']);
    await t.locator('#prPesukim').click(); await t.locator('#prChipAll').click(); await t.locator('#prSkip').click(); await t.locator('#prChipNone').click(); await t.locator('#prDone').click(); await t.locator('#prAll').click();
    await expect(t.locator('#prShoresh')).toHaveText('Show shoresh on cards (97 of 170)'); await look('5-whole-perek'); expect((await print('6-paper-whole-perek')).filter(c => c.root)).toHaveLength(97);
    await t.locator('#prWhat').selectOption('p23'); await expect(t.locator('#prShoresh')).toBeHidden();
    expect(await saved(), 'the class settings are not touched').toBe(before); expect(errors).toEqual([]);
  } finally {
    await ctx.close().catch(() => undefined);
    try { tempClass('delete', C); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); }
  }
});
