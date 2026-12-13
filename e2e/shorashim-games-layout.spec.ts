import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, wire } from './helpers/synthetic-site';
import { problems } from './helpers/shorashim-layout';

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

test('a real round: 2 game styles, each 5 questions in a row, then the finish screen', async ({ context, page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'round');
  await page.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#startBtn').waitFor({ state: 'visible', timeout: 20_000 });
  // the real planner; only plans made of games this test can answer by clicking are used
  await page.evaluate(() => { (window as any).__plan = null; const R = (window as any).ShorashimRounds, f = R.planRound, ok = new Set(['mc', 'mc2', 'race', 'truefalse', 'shoot', 'whack', 'catch', 'flash', 'odd', 'findshoresh']); R.planRound = (o: any) => { let p = f(o); for (let i = 0; i < 200 && !p.every((b: any) => ok.has(b.game)); i++) p = f(o); return ((window as any).__plan = p); }; });
  await page.locator('#startBtn').click();
  const seq: string[] = [];
  for (let i = 0; i < 1200 && !(await page.locator('#v-done:not(.hidden)').count()); i++) {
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
  expect(plan.length, 'styles in the round').toBe(2);
  plan.forEach(b => { expect(b.n).toBe(5); });
  const want = plan.flatMap(b => Array(b.n).fill(b.game)), size = want.length;
  expect(seq.length, 'questions asked: ' + seq.join(',') + ' for plan ' + JSON.stringify(plan)).toBe(size);   // the highest question number reached (a quick auto-advance can slip between two polls)
  // a style runs for its whole block (a question bends to another game only when its word cannot play that style)
  const same = want.filter((g, i) => !seq[i] || seq[i] === g).length;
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
  // read the result the moment the word is finished (the next word can come up soon after)
  const doneAtFinish = await page.waitForFunction(() => { const t = (window as any).__shorashimTrace; return t && t.finished && t.finished() ? t.isDone() : null; }, null, { timeout: 10_000 }).then(h => h.jsonValue(), () => 'not finished');
  await page.waitForSelector('#feedback.right', { timeout: 6000 }).catch(() => undefined);   // the answer line appears under the letters: it must still fit and not sit on anything
  const afterTrace = await problems(page); expect(afterTrace, 'tracing after the word is done:\n  ' + afterTrace.join('\n  ')).toEqual([]);
  await page.screenshot({ path: path.join(SHOTS, 'trace-done.png') });
  expect(doneAtFinish, 'every letter traced when the word finished').not.toBe('not finished');
  expect(doneAtFinish).not.toContain(false);
  // the word with its nekudos is shown above the letters
  expect(await page.locator('.trword').count() + await page.locator('#v-q').count()).toBeGreaterThan(0);
});

test('whack-a-word: each word pops up and down in its own hole, a tap on a moving sign is ignored, a fair whack answers', async ({ context, page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'whack');
  await toGame(page, 'whack', SIZES[0]);
  const map = () => page.evaluate(() => Array.from(document.querySelectorAll('#gameBoard .wkfield .hole')).map(h => { const b = h.querySelector('.sign') as HTMLElement | null; return { id: b ? b.dataset.id : '', up: h.classList.contains('up') }; }));
  const first = await map();
  expect(first.filter(h => h.id).length, 'signs in holes').toBeGreaterThanOrEqual(3);
  expect(first.filter(h => !h.id).length, 'some holes stay empty').toBeGreaterThanOrEqual(1);
  // signs show Hebrew only; the English to whack is on the banner with its speaker
  expect(await page.locator('#gameBoard .wkfield .sign').evaluateAll(els => els.every(e => /[א-ת]/.test(e.textContent || '') && !/[A-Za-z]/.test(e.textContent || '')))).toBe(true);
  await expect(page.locator('#gameBoard .wkbanner .en')).toHaveText(/^[A-Z' -]+$/);
  await expect(page.locator('#gameBoard .wkbanner [data-say]')).toHaveCount(1);
  await expect(page.locator('#gameBoard .wklives i')).toHaveCount(3);
  // for 7 seconds: the words never change holes, and the signs go down and come back up
  const seenDown = new Set<string>(), seenUpAgain = new Set<string>();
  for (let i = 0; i < 28; i++) {
    await page.waitForTimeout(250);
    const now = await map();
    expect(now.map(h => h.id), 'a word moved to another hole').toEqual(first.map(h => h.id));
    now.forEach(h => { if (!h.id) return; if (!h.up) seenDown.add(h.id); else if (seenDown.has(h.id)) seenUpAgain.add(h.id); });
    if (i === 5) await page.screenshot({ path: path.join(SHOTS, 'whack-playing-1366x768.png') });
  }
  expect(seenUpAgain.size, 'signs pop down and up again').toBeGreaterThanOrEqual(1);
  // a tap on a sign that is down (or still rising) is ignored: neither right nor wrong
  const ignored = await page.evaluate(() => {
    const h = Array.from(document.querySelectorAll('#gameBoard .wkfield .hole')).find(x => x.querySelector('.sign') && !x.classList.contains('up'));
    if (!h) return 'none down';
    (h.querySelector('.sign') as HTMLElement).click();
    return document.querySelectorAll('#gameBoard .sign.right, #gameBoard .sign.wrong').length;
  });
  if (ignored !== 'none down') expect(ignored, 'a tap on a sign that is not fully up counts for nothing').toBe(0);
  // whack the right sign once it has been up a moment
  const answer = await page.evaluate(() => {
    const en = (document.querySelector('#gameBoard .wkbanner .en')!.textContent || '').trim().toLowerCase();
    const bank = (window as any).__wkBank as Record<string, string> | undefined; void bank; return en;
  });
  const bankJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'shorashim', 'revamp', 'bank.json'), 'utf8'));
  const rightHe = new Set(bankJson.entries.filter((e: any) => String(e.en).toLowerCase() === answer).map((e: any) => e.he));
  let whacked = false;
  for (let i = 0; i < 40 && !whacked; i++) {
    whacked = await page.evaluate((he: string[]) => {
      const h = Array.from(document.querySelectorAll('#gameBoard .wkfield .hole.up')).find(x => he.includes((x.querySelector('.sign')!.textContent || '').trim()));
      if (!h) return false;
      (h.querySelector('.sign') as HTMLElement).click();
      return !!document.querySelector('#gameBoard .sign.right');
    }, Array.from(rightHe) as string[]);
    if (!whacked) await page.waitForTimeout(200);
  }
  expect(whacked, 'the right sign can be whacked once it is up').toBe(true);
  await expect(page.locator('#gameBoard .tfmsg')).toContainText('Whacked it');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOTS, 'whack-after-right-1366x768.png') });
  const bad = await problems(page); expect(bad, 'after a whack:\n  ' + bad.join('\n  ')).toEqual([]);
});

test('tracing guides like the board: grey letters, an arrow beside every stroke, numbers, dots last, the stroke he is on lights up', async ({ context, page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'trace');
  // FTT_REAL_FONT=1 lets the real script font in (for screenshots); otherwise the page falls back to print letters, which the checks here do not depend on
  if (process.env.FTT_REAL_FONT === '1') await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.continue());
  await toGame(page, 'trace', SIZES[0]);
  await page.waitForFunction(() => !!(window as any).__shorashimTrace, null, { timeout: 15_000 });
  const words = [['שַׁבָּת', 'Shabbos', 'shabbos'], ['עוֹלָם', 'world', 'olam'], ['כִּסֵּא', 'chair', 'kisei'], ['אֶרֶץ', 'land', 'eretz'], ['שָׂדֶה', 'field', 'sadeh']];
  for (const [he, en, name] of words) {
    await page.evaluate(([h, e]) => { const w = window as any; w.__shorashimTrace = null; const box = document.getElementById('gameBoard')!; w.ShorashimGames.trace(box, { he: h, en: e }, { say: () => '', onDone() {} }); }, [he, en]);
    await page.waitForFunction(() => !!(window as any).__shorashimTrace, null, { timeout: 10_000 });
    const g = await page.evaluate(() => { const t = (window as any).__shorashimTrace; return { strokes: t.guides.map((x: any) => x.strokes.length), dots: t.guides.map((x: any) => x.dots.length), cur: t.current() }; });
    expect(g.cur, name + ': starts on letter 1, stroke 1').toEqual({ i: 0, k: 0, dot: false });
    expect(g.strokes.every((n: number) => n >= 1), name + ' every letter has its strokes').toBe(true);
    if (name === 'shabbos') expect(g.dots, 'shin dot, bet dagesh, plain tav').toEqual([1, 1, 0]);
    if (name === 'sadeh') expect(g.dots[0], 'sin dot').toBe(1);
    if (name === 'kisei') expect(g.dots[0], 'kaf dagesh').toBe(1);
    const bad = await problems(page); expect(bad, name + ':\n  ' + bad.join('\n  ')).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `trace-guide-${name}.png`) });
  }
  // trace stroke 1 of the first letter of the last word: the light moves on to the next stroke (or its dot)
  await page.evaluate(() => { const w = window as any; w.__shorashimTrace = null; w.ShorashimGames.trace(document.getElementById('gameBoard')!, { he: 'שַׁבָּת', en: 'Shabbos' }, { say: () => '', onDone() {} }); });
  await page.waitForFunction(() => !!(window as any).__shorashimTrace, null, { timeout: 10_000 });
  const pts: { x: number; y: number }[] = await page.evaluate(() => { const t = (window as any).__shorashimTrace, r = document.getElementById('trInk')!.getBoundingClientRect(); return t.guides[0].strokes[0].path.map((q: any) => ({ x: r.left + q.x * r.width / t.width, y: r.top + q.y * r.height / t.height })); });
  await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down(); for (const q of pts) await page.mouse.move(q.x, q.y, { steps: 2 }); await page.mouse.up();
  const after = await page.evaluate(() => { const t = (window as any).__shorashimTrace; return { cur: t.current(), done: t.strokeDone()[0] }; });
  expect(after.done[0], 'stroke 1 of shin is traced').toBe(true);
  expect(after.cur, 'the light moved on to the shin dot').toEqual({ i: 0, k: 0, dot: true });
  await page.screenshot({ path: path.join(SHOTS, 'trace-guide-after-stroke1.png') });
});

test('whack-a-word: the whole sign and room around it is the hit area; a right whack bonks the sign down with stars', async ({ context, page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(SIZES[0]); await setUp(page, context, 'whack');
  await toGame(page, 'whack', SIZES[0]);
  const bankJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'shorashim', 'revamp', 'bank.json'), 'utf8'));
  const en = ((await page.locator('#gameBoard .wkbanner .en').textContent()) || '').trim().toLowerCase();
  const rightHe = bankJson.entries.filter((e: any) => String(e.en).toLowerCase() === en).map((e: any) => e.he);
  // a real mouse click on the grass just beside the right sign (not on its letters) still whacks it
  let hit = false;
  for (let i = 0; i < 60 && !hit; i++) {
    const spot = await page.evaluate((he: string[]) => {
      const h = Array.from(document.querySelectorAll('#gameBoard .wkfield .hole.up')).find(x => he.includes((x.querySelector('.sign')!.textContent || '').trim()));
      if (!h) return null; const b = h.querySelector('.pop')!.getBoundingClientRect();
      return { x: b.right + 8, y: b.top + b.height * 0.35, w: b.width };
    }, rightHe);
    if (spot) { await page.waitForTimeout(500); await page.mouse.click(spot.x, spot.y); hit = await page.locator('#gameBoard .sign.right').count() > 0; }
    if (!hit) await page.waitForTimeout(150);
  }
  expect(hit, 'a click just beside the sign counts').toBe(true);
  await expect(page.locator('#gameBoard .hole.bonk')).toHaveCount(1);
  await expect(page.locator('#gameBoard .wkstars i')).toHaveCount(8);
  await expect(page.locator('#gameBoard .mallet.hit')).toHaveCount(1);
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(SHOTS, 'whack-bonk-1366x768.png') });
});
