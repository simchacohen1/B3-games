import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
// Shared by the staging tests of the Shorashim live games: one teacher, two fictional boys, the run's own temporary class.
export const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const credentials = loadCredentials(), boyOf = (name: string) => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === name);
const boyA = boyOf('Test Student A1'), boyB = boyOf('Test Student A2'), teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
export const READY = !!(SITE && boyA && boyB && teacher), A = 'test_student_alef', B = 'test_student_alef2', WS = 'b3-2026';
export const VIEW = { width: 1366, height: 768 }, SIZES = [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW];
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
export const shooter = (dir: string) => { const d = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', dir); fs.mkdirSync(d, { recursive: true }); let n = 0; return async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(d, String(n).padStart(2, '0') + '-' + name + '.png') }); }; };
/* nothing overlaps, nothing is outside the window, the page does not scroll */
export const problems = (p: Page) => p.evaluate(() => {
  const out: string[] = [], shown = (e: Element) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none'; };
  const els = Array.from(document.querySelectorAll('button, a, select, input, h1, h2, .rule, .lcount, .lchip, .lclock, .lboard li, .prompt .he, .feedback, .count, .big-note')).filter(shown), name = (e: Element) => (e.id ? '#' + e.id : e.tagName + '.' + e.className);
  const inList = (e: Element) => e.closest('.lboard, .lchips, .lset');
  els.forEach((a, i) => { const x = a.getBoundingClientRect(); if (!inList(a) && (x.left < -1 || x.top < -1 || x.right > innerWidth + 1 || x.bottom > innerHeight + 1)) out.push('OUTSIDE ' + name(a)); if (a.matches('.choice') && (a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1)) out.push('CUT OFF ' + name(a) + ' ' + a.textContent);
    els.slice(i + 1).forEach(b => { if (a.contains(b) || b.contains(a)) return; const y = b.getBoundingClientRect(); if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) out.push('OVERLAP ' + name(a) + ' / ' + name(b)); }); });
  const set = document.querySelector('.lset'); document.querySelectorAll('.lset #lCount, .lset #lTime, .lset #lMode').forEach(x => { const s = x as HTMLSelectElement; if (!shown(s)) return; const c = document.createElement('canvas').getContext('2d')!; c.font = getComputedStyle(s).font; if (c.measureText(s.selectedOptions[0].text).width + 34 > s.clientWidth) out.push('CUT OFF #' + s.id); }); if (set && set.scrollHeight > set.clientHeight + 1) out.push('SETTINGS SCROLL ' + set.scrollHeight + ' > ' + set.clientHeight); const d = document.documentElement; if (d.scrollHeight > innerHeight + 1 || d.scrollWidth > innerWidth + 1) out.push('PAGE SCROLLS'); return out;
});
export const fits = async (p: Page, what: string, sizes = SIZES) => { for (const z of sizes) { await p.setViewportSize(z); await p.waitForTimeout(300); await expect.poll(() => problems(p), { message: what + ' ' + z.width, timeout: 6000 }).toEqual([]); } };
/* the longest words of the bank in this question, without and with pictures, so a screen is never right only because the words were short; then everything is put back */
const LONG_HE = ['פֵּרֵשׁ/פָּרַשׁ/פָּרָשׁ', 'הִשְׁתַחַוֶה', 'אַרְבָּעִים', 'מִשְׁפָּחָה', 'אֶפְרוֹחִים', 'הַשְׁכָּמָה'], LONG_EN = ['Explained/separated/horse rider', 'Stretched out/took off clothes', 'Stretched out/turned away', 'Weight (like in a scale)', 'Rode (like on a horse)', 'Separation'];
export const fitsLongest = async (p: Page, what: string, sizes: { width: number; height: number }[]) => { for (const pics of [false, true]) {
  await p.evaluate(([he, en, pics]: any) => { const w = window as any, back: (() => void)[] = w.__back = []; const put = (e: Element, t: string) => { const h = e.innerHTML; back.push(() => { e.innerHTML = h; }); e.innerHTML = t.replace(/\//g, '/<wbr>'); };
    document.querySelectorAll('.spword .he, .mggrid .choice.he').forEach((e, i) => put(e, he[i % he.length])); document.querySelectorAll('.spsky .ctext, .mggrid .ctext').forEach((e, i) => { put(e, en[i % en.length]); const b = e.closest('.choice')!, had = b.querySelector('.cpic') as HTMLElement | null;
      if (pics && !had) { const s = document.createElement('span'); s.className = 'cpic picemoji n1'; s.dataset.e = '🐟'; b.prepend(s); b.classList.add('withpic'); back.push(() => { s.remove(); b.classList.remove('withpic'); }); } if (!pics && had) { had.style.display = 'none'; b.classList.remove('withpic'); back.push(() => { had.style.display = ''; b.classList.add('withpic'); }); } }); }, [LONG_HE, LONG_EN, pics] as any);
  try { for (const z of sizes) { await p.setViewportSize(z); await p.waitForTimeout(300); await expect.poll(async () => (await problems(p)).concat(await p.evaluate(() => Array.from(document.querySelectorAll('.spplanet')).filter(e => (e as HTMLElement).offsetHeight > e.parentElement!.clientHeight + 1 || (e as HTMLElement).offsetWidth > e.parentElement!.clientWidth + 1).map(e => 'TOO BIG FOR ITS SKY ' + e.textContent))), { message: what + ', longest words' + (pics ? ' with pictures ' : ' ') + z.width, timeout: 5000 }).toEqual([]); } }
  finally { await p.evaluate(() => { (window as any).__back.reverse().forEach((f: () => void) => f()); }); }
} };
async function signInBoy(p: Page, acct: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(acct.name); await p.locator('#classPinInput').fill(acct.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
/* the game of this class, taken away by the teacher who opened it: deleting the temp class cannot (the rules give it to its host), and a game left open would be picked up by the next run */
export const clearGames = (t: Page, cls: string) => t.evaluate(async base => { const db = (window as any).firebase.database(), v = (await db.ref(base + '/games/shorashim-live/rooms').once('value')).val() || {}; for (const k of Object.keys(v)) { await db.ref(base + '/games/shorashim-live/rooms/' + k).remove(); await db.ref(base + '/rooms/shorashim-live-' + k).remove(); } }, `multiplayerCenter/workspaces/${WS}/classes/${cls}`);
const clearLast = async (t: Page | undefined, cls: string) => { if (t) await Promise.race([clearGames(t, cls), new Promise(r => setTimeout(r, 15000))]).catch(e => console.error('the game was not cleared', String(e).slice(0, 160))); };
/* a teacher on the live game page and two boys waiting; what boy A's page asks to have read aloud goes to heard */
export async function openClass(browser: Browser, slug: string) {
  const id = 'TEST-' + slug.toUpperCase(); try { tempClass('delete', id); } catch (_) { /* nothing left over */ }
  const cls = tempClass('create', '--name', slug, '--student', A, '--student', B, '--teacher', teacher.uid), ctx: BrowserContext[] = [], heard: string[] = [], errors: string[] = [];
  let last: Page | undefined; const close = async () => { await clearLast(last, cls); await Promise.all(ctx.map(c => c.close())); tempClass('delete', cls); };
  try {
    for (let i = 0; i < 3; i++) ctx.push(await browser.newContext({ viewport: VIEW }));
    await ctx[0].exposeFunction('__heard', (t: string) => { heard.push(t); });
    await ctx[0].addInitScript(() => { let v: any; Object.defineProperty(window, 'SolsVoice', { configurable: true, get: () => v, set: x => { x.speak = (t: string) => { (window as any).__heard(String(t)); }; v = x; } }); });
    const [a, b, t] = await Promise.all(ctx.map(c => c.newPage())); for (const p of [a, b, t]) { p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept().catch(() => undefined)); p.setDefaultTimeout(60000); } last = t;
    await signInBoy(a, boyA!, cls); await signInBoy(b, boyB!, cls); await signInAdult(t, teacher, SITE);
    await t.goto(SITE + '/shorashim/revamp/live-teacher.html?class=' + cls, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#l-body')).toBeVisible({ timeout: 60000 }); await clearGames(t, cls); await expect(t.locator('#lOpen')).toBeVisible();
    for (const p of [a, b]) { await p.goto(SITE + '/shorashim/revamp/live.html', { waitUntil: 'domcontentloaded' }); await expect(p.locator('#liveBox')).toContainText('no game open right now', { timeout: 60000 }); }
    const rooms = `multiplayerCenter/workspaces/${WS}/classes/${cls}/games/shorashim-live/rooms`;
    const room = async () => t.evaluate(async r => Object.values((await (window as any).firebase.database().ref(r).once('value')).val() || {})[0], rooms) as Promise<any>;
    const joinBoth = async () => { for (const p of [a, b]) { await expect(p.locator('#liveJoin')).toBeVisible({ timeout: 20000 }); await p.locator('#liveJoin').click(); await expect(p.locator('#liveBox')).toContainText('You are in!'); } await expect(t.locator('.lchip')).toHaveCount(2); };
    return { a, b, t, cls, room, joinBoth, heard, errors, close };
  } catch (e) { await close().catch(() => undefined); throw e; }
}
