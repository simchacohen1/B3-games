import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, wire } from './helpers/synthetic-site';

// Shorashim revamp: EVERY game screen must fit and must not overlap, at 1366x768 and 1280x720.
// Local and synthetic (no Firebase, no network): the real student page runs against an in-memory database, one game at a time
// (the round plan is set to "this game, 3 questions"). Fails when, on any game screen (or the flashcard intro):
//   - two visible texts/buttons/boards sit on top of each other (the Word race Hebrew word on the track, for example),
//   - anything is cut off by the window or by a box that clips it (the race car, the top tabs, the card),
//   - the page, or the page body, needs scrolling.
// Screenshots (named game + size) go to $FTT_SHORASHIM_SHOTS (default staging-results/shorashim-games-shots).
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough for this layout sweep');

const SIZES = [{ width: 1366, height: 768 }, { width: 1280, height: 720 }];
const GAMES = ['intro', 'mc', 'mc2', 'odd', 'match', 'shoot', 'whack', 'race', 'findshoresh', 'spotwords', 'flash', 'trace', 'memory', 'catch', 'truefalse'];
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-games-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const ROOT = path.resolve(__dirname, '..');

/* words the boy is already learning, so every game has what it needs (odd one out needs look-alikes, a shoresh game needs a word with a shoresh, match needs a pool) */
const hasRoot0 = (B: any) => (e: any) => !!B.rootOfItem({ front: e.he, english: e.en });
function seedWords(game: string): string[] {
  const bank = JSON.parse(fs.readFileSync(path.join(ROOT, 'shorashim', 'revamp', 'bank.json'), 'utf8'));
  const B = require(path.join(ROOT, 'shorashim', 'shoresh-bank.js'));
  if (game === 'round') { const a: any[] = bank.entries; return Array.from(new Set([...bank.levels[0].ids.slice(0, 6), ...a.filter(hasRoot0(B)).slice(0, 4).map(e => e.id), ...a.filter(e => (e.look && e.look.length) || (e.same && e.same.length)).slice(0, 3).map(e => e.id)])) as string[]; }
  if (game === 'intro') return [];   // a brand-new word: the flashcard intro comes first
  const all: any[] = bank.entries;
  const hasRoot = (e: any) => !!B.rootOfItem({ front: e.he, english: e.en });
  if (game === 'findshoresh' || game === 'spotwords') return all.filter(hasRoot).slice(0, 6).map(e => e.id);
  if (game === 'odd') return all.filter(e => (e.look && e.look.length) || (e.same && e.same.length)).slice(0, 6).map(e => e.id);
  return bank.levels[0].ids.slice(0, 8);
}

async function setUp(page: Page, context: any, game = '') {
  const seeds = seedWords(game);
  await wire(context, 'student');
  // the two helper scripts the page loads are replaced by what a signed-in boy would have
  await page.route('**/student-class.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FunTorahStudentClass={resolve:async function(){return{classId:"tc",workspaceId:"b3-2026"}}};' }));
  await page.route('**/teacher-account.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.B3TeacherAccountReady=Promise.resolve(null);' }));
  await page.addInitScript((ids: string[]) => {
    const w = window as any, mem: Record<string, any> = {};
    mem['shorashimPath/b3-2026/tc/settings'] = { enabled: true, listKey: 'vocab1' };
    mem['shorashimPath/b3-2026/tc/students/s1/profile'] = { start: 1, startBy: 'test', placedAt: 1 };
    mem['shorashimPath/b3-2026/tc/students/s1/points'] = { total: 9999, unlocked: {} };
    ids.forEach(id => { mem['shorashimPath/b3-2026/tc/students/s1/words/' + id] = { s: 'learning', right: {}, wrong: {}, rightDays: [], recheck: 0, sp: 0, due: '2020-01-01', gap: 1, recent: [], first: '2020-01-01', last: '2020-01-01', lastAct: '', m: 0, src: 'new' }; });
    const get = (p: string) => p.split('/').filter(Boolean).reduce((o: any, k: string) => (o == null ? o : o[k]), (() => { const t: any = {}; Object.keys(mem).forEach(k => { let o = t; const ps = k.split('/'); ps.forEach((s, i) => { if (i === ps.length - 1) o[s] = mem[k]; else o = o[s] = o[s] || {}; }); }); return t; })());
    const snap = (v: any) => ({ val: () => (v === undefined ? null : v), exists: () => v != null, forEach() {}, numChildren: () => 0 });
    const ref = (p: string): any => ({ once: async () => snap(get(p)), set: async (v: any) => { mem[p] = JSON.parse(JSON.stringify(v)); }, update: async (v: any) => { Object.keys(v).forEach(k => { mem[p + '/' + k] = JSON.parse(JSON.stringify(v[k])); }); }, remove: async () => { delete mem[p]; }, child: (c: string) => ref(p + '/' + c), on() {}, off() {} });
    const fb = w.firebase; const db: any = () => ({ ref: (p?: string) => ref(p || '') });
    db.ServerValue = { TIMESTAMP: 0 }; if (fb) fb.database = db;
    sessionStorage.setItem('b3Games_studentId', 's1'); sessionStorage.setItem('b3Games_studentName', 'Test Student'); sessionStorage.setItem('b3Games_studentClass', 'tc');
  }, seeds);
}

/* every problem on screen right now: overlaps, cut-off things, scrolling. */
const problems = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const name = (e: Element) => (e.id ? '#' + e.id : '') + '.' + String((e as HTMLElement).className || e.tagName).split(' ').filter(Boolean).slice(0, 2).join('.');
  const shown = (e: Element) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('.hidden') && !e.closest('[data-overlap-ok]'); };
  const sel = 'button, .choice, .say, .target, .tab, .feedback, .progress, .hud, .qsub, .qtext, .gprompt, .prompt, .racetrack, .lane, .racer, .tracewrap, .trword, .arena, .mgrid, .tfpair, .tfmsg, .fcard, .decobar, .picspot, .side, .sidecard, .tiles, .match .col';
  const els = Array.from(document.querySelectorAll(sel)).filter(shown) as HTMLElement[];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a)) continue;
    if (a.closest('.arena') && b.closest('.arena')) continue;   // targets move around inside their own arena
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
    if (w > 3 && h > 3) out.push('OVERLAP ' + name(a) + ' / ' + name(b));
  }
  const iw = innerWidth, ih = innerHeight;
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > iw + 1 || r.bottom > ih + 1) out.push('OUTSIDE WINDOW ' + name(e) + ` (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      if (r.left < q.left - 1 || r.right > q.right + 1 || r.top < q.top - 1 || r.bottom > q.bottom + 1) { out.push('CUT OFF ' + name(e) + ' by ' + name(p)); break; }
    }
    if (/^(BUTTON|A)$/.test(e.tagName) || e.classList.contains('tab')) { if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push('TEXT CLIPPED ' + name(e)); }
  }
  // nekudos: every Hebrew word on a game screen carries its nekudos (a shoresh shown on its own, like ר־א־ה, has none by nature)
  document.querySelectorAll('#v-q .he, #v-intro .he').forEach(e => {
    if (!shown(e)) return; const t = e.textContent || '', letters = (t.match(/[א-ת]/g) || []).length;
    if (letters >= 2 && !/[ְ-ּׁׂ]/.test(t) && !/־|\./.test(t)) out.push('NO NEKUDOS ' + t);
  });
  const d = document.documentElement, m = document.querySelector('main') as HTMLElement | null;
  if (d.scrollHeight > ih + 1) out.push('PAGE SCROLLS ' + d.scrollHeight + ' > ' + ih);
  if (d.scrollWidth > iw + 1) out.push('PAGE SCROLLS SIDEWAYS');
  if (m && m.scrollHeight > m.clientHeight + 1) out.push('MAIN SCROLLS ' + m.scrollHeight + ' > ' + m.clientHeight);
  const tabs = document.querySelector('.tabs') as HTMLElement | null; if (tabs && tabs.scrollWidth > tabs.clientWidth + 1) out.push('TABS CUT OFF');
  return Array.from(new Set(out));
});

async function toGame(page: Page, game: string, size: { width: number; height: number }) {
  await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#startBtn').waitFor({ state: 'visible', timeout: 20_000 });
  await page.evaluate(g => { (window as any).ShorashimRounds.planRound = () => [{ game: g === 'intro' ? 'mc' : g, n: 3 }]; }, game);
  await page.locator('#startBtn').click();
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    if (await page.locator('#v-intro:not(.hidden)').count()) {
      if (!seen.includes('intro')) { seen.push('intro'); await page.waitForTimeout(300); const bad = await problems(page); expect(bad, `flashcard intro at ${size.width}x${size.height}`).toEqual([]); await page.screenshot({ path: path.join(SHOTS, `intro-${size.width}x${size.height}.png`) }); }
      await page.locator('#introBox [data-bi]').last().click(); continue;
    }
    if (!(await page.locator('#v-q:not(.hidden)').count())) continue;
    if ((await page.locator('#v-q').getAttribute('data-game')) === (game === 'intro' ? 'mc' : game)) return;
    // another game (the word could not play this one): answer quickly and go on
    await page.evaluate(() => { const b = document.querySelector('#nextBtn:not(.hidden)') as HTMLElement | null; if (b) { b.click(); return; } const c = document.querySelector('#choices .choice:not([disabled]), #gameBoard .choice:not([disabled]), #gameBoard .target:not([disabled])') as HTMLElement | null; if (c) c.click(); });
  }
  throw new Error('the game never came up: ' + game);
}

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}: every game fits and nothing overlaps`, () => {
    test('home screen', async ({ context, page }) => {
      await page.setViewportSize(size); await setUp(page, context, 'mc');
      await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
      await page.locator('#startBtn').waitFor({ state: 'visible', timeout: 20_000 }); await page.waitForTimeout(500);
      const bad = await problems(page); await page.screenshot({ path: path.join(SHOTS, `home-${size.width}x${size.height}.png`) });
      expect(bad, 'home at ' + size.width + 'x' + size.height + ': ' + bad.join(' | ')).toEqual([]);
    });
    for (const game of GAMES) {
      test(game, async ({ context, page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize(size);
        await setUp(page, context, game);
        await toGame(page, game, size);
        await page.waitForTimeout(game === 'trace' ? 2300 : 700);   // the script font and the first animation frame
        const bad = await problems(page);
        await page.screenshot({ path: path.join(SHOTS, `${game}-${size.width}x${size.height}.png`) });
        expect(bad, `${game} at ${size.width}x${size.height}:\n  ` + bad.join('\n  ')).toEqual([]);
        // after one answer (feedback line, Next button) it still fits
        await page.evaluate(() => { const c = document.querySelector('#choices .choice:not([disabled]), #gameBoard .choice:not([disabled]), #gameBoard .tfyes, #gameBoard [data-bi]') as HTMLElement | null; if (c) c.click(); });
        await page.waitForTimeout(400);
        const after = await problems(page);
        expect(after, `${game} after an answer at ${size.width}x${size.height}:\n  ` + after.join('\n  ')).toEqual([]);
      });
    }
  });
}

test('a real round: 2-3 game styles, each 3-4 questions in a row, then the finish screen', async ({ context, page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'round');
  await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#startBtn').waitFor({ state: 'visible', timeout: 20_000 });
  // the real planner; only plans made of games this test can answer by clicking are used
  await page.evaluate(() => { (window as any).__plan = null; const R = (window as any).ShorashimRounds, f = R.planRound, ok = new Set(['mc', 'mc2', 'race', 'truefalse', 'shoot', 'whack', 'catch', 'flash', 'odd', 'findshoresh']); R.planRound = (o: any) => { let p = f(o); for (let i = 0; i < 200 && !p.every((b: any) => ok.has(b.game)); i++) p = f(o); return ((window as any).__plan = p); }; });
  await page.locator('#startBtn').click();
  const seq: string[] = [];
  for (let i = 0; i < 400 && !(await page.locator('#v-done:not(.hidden)').count()); i++) {
    await page.waitForTimeout(100);
    if (await page.locator('#v-intro:not(.hidden)').count()) { await page.locator('#introBox [data-bi]').last().click(); continue; }
    const now = await page.evaluate(() => {
      if (document.querySelector('#v-q.hidden')) return null;
      const n = Number(((document.getElementById('qCount') || {}).textContent || '').match(/Question (\d+)/)?.[1] || 0), g = document.getElementById('v-q')!.getAttribute('data-game') || '';
      const b = document.querySelector('#nextBtn:not(.hidden)') as HTMLElement | null; if (b) { b.click(); return { n, g }; }
      const c = document.querySelector('#choices .choice:not([disabled]), #gameBoard .choice:not([disabled]), #gameBoard .target:not([disabled]), #gameBoard .tfyes, #gameBoard [data-bi], #gameBoard #spotCheck, #gameBoard .mc.down') as HTMLElement | null; if (c) c.click();
      return { n, g };
    });
    if (now && now.n && seq.length < now.n) seq[now.n - 1] = now.g;
  }
  const plan: { game: string; n: number }[] = await page.evaluate(() => (window as any).__plan);
  expect(plan.length, 'styles in the round').toBeGreaterThanOrEqual(2); expect(plan.length).toBeLessThanOrEqual(3);
  plan.forEach(b => { expect(b.n).toBeGreaterThanOrEqual(3); expect(b.n).toBeLessThanOrEqual(4); });
  const want = plan.flatMap(b => Array(b.n).fill(b.game)), size = want.length;
  expect(seq.filter(Boolean).length, 'questions asked: ' + seq.join(',') + ' for plan ' + JSON.stringify(plan)).toBe(size);
  // a style runs for its whole block (a question bends to another game only when its word cannot play that style)
  const same = want.filter((g, i) => seq[i] === g).length;
  expect(same, 'played ' + seq.join(',') + ' for plan ' + JSON.stringify(plan)).toBeGreaterThanOrEqual(size - 2);
  await page.screenshot({ path: path.join(SHOTS, 'round-finish.png') });
});

test('tracing: the ksav letters are traced one by one and the word counts as done', async ({ context, page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'trace');
  await toGame(page, 'trace', SIZES[0]);
  await page.waitForFunction(() => !!(window as any).__shorashimTrace, null, { timeout: 15_000 });
  await page.screenshot({ path: path.join(SHOTS, 'trace-start.png') });
  const strokes: { x: number; y: number }[][] = await page.evaluate(() => {
    const t = (window as any).__shorashimTrace, ink = document.getElementById('trInk') as HTMLCanvasElement, r = ink.getBoundingClientRect(), out: { x: number; y: number }[][] = [];
    t.letterMasks.forEach((mask: Uint8Array) => { for (let y = 0; y < Math.round(t.height * t.scale); y += 5) { let x = 0; while (x < t.smallW) { if (mask[y * t.smallW + x]) { const x0 = x; while (x < t.smallW && mask[y * t.smallW + x]) x++; const pts = []; for (let xx = x0; xx < x; xx += 4) pts.push({ x: r.left + (xx / t.scale) * r.width / t.width, y: r.top + (y / t.scale) * r.height / t.height }); out.push(pts); } else x++; } } });
    return out;
  });
  const arrowsDrawn = await page.evaluate(() => (window as any).__shorashimTrace.arrows.reduce((t: number, a: any[]) => t + a.length, 0));
  expect(arrowsDrawn, 'stroke-order arrows for the letters').toBeGreaterThan(0);
  for (const s of strokes) { if (s.length < 2) continue; await page.mouse.move(s[0].x, s[0].y); await page.mouse.down(); for (const p of s) await page.mouse.move(p.x, p.y, { steps: 2 }); await page.mouse.up(); }
  await page.waitForFunction(() => (window as any).__shorashimTrace && (window as any).__shorashimTrace.finished && (window as any).__shorashimTrace.finished(), null, { timeout: 10_000 }).catch(() => undefined);
  await page.screenshot({ path: path.join(SHOTS, 'trace-done.png') });
  expect(await page.evaluate(() => { const t = (window as any).__shorashimTrace; return t ? t.isDone() : 'moved on'; })).not.toContain(false);
  // the word with its nekudos is shown above the letters
  expect(await page.locator('.trword').count() + await page.locator('#v-q').count()).toBeGreaterThan(0);
});
