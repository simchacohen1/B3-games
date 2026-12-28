import { test, expect, type Page } from '@playwright/test';
import { BASE } from './helpers/synthetic-site';
import { isShoresh, setUp } from './helpers/shorashim-local';

// Shorashim never says Hebrew aloud (owner 2026-12-28, issue 1604). The computer in this test HAS a Hebrew voice. Every 🔊 of every game and screen is pressed, and
// what reaches the voice helper, the browser's own voice and the voice server is written down: no Hebrew letter, no Hebrew voice, and the English is there.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough: the text is the same');
const HEB = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
const GAMES = ['mc', 'mc2', 'odd', 'match', 'drag', 'shoot', 'whack', 'race', 'findshoresh', 'spotwords', 'flash', 'trace', 'memory', 'catch', 'truefalse'];

const spy = () => {
  const w = window as any, said: any[] = (w.__said = []), voices = [{ lang: 'he-IL', name: 'Hebrew Natural', default: true, localService: true }, { lang: 'en-US', name: 'Microsoft Guy Online (Natural)', default: false, localService: true }];
  w.SpeechSynthesisUtterance = class { text: string; lang = ''; voice: any = null; constructor(t: string) { this.text = t; } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => voices, speak(u: any) { said.push({ by: 'browser', t: u.text, l: u.lang || u.voice?.lang || '' }); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 5); }, cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {} } });
  let v: any; Object.defineProperty(window, 'SolsVoice', { configurable: true, get: () => v, set: x => { const f = x.speak; x.speak = function (t: string, ...r: any[]) { said.push({ by: 'asked', t, l: '' }); return f.call(this, t, ...r); }; v = x; } });
};
const open = async (p: Page, context: any, game: string, opts: any = {}) => { await setUp(p, context, game, opts); await p.addInitScript(spy); await p.goto(BASE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await p.locator('#startBtn').waitFor({ timeout: 20_000 }); };
/* presses every 🔊 that is on the screen now (the page's own click handler), and checks that each one said its English */
const pressAll = async (p: Page, what: string) => {
  const r = await p.evaluate(async () => {
    const all = Array.from(document.querySelectorAll('[data-say]')).filter(b => !b.closest('.hidden')) as HTMLElement[], from = (window as any).__said.length;
    for (const b of all.slice(0, 40)) { b.click(); await new Promise(r => setTimeout(r, 15)); }
    await new Promise(r => setTimeout(r, 150)); return { n: Math.min(40, all.length), labels: all.map(b => b.getAttribute('aria-label') || ''), said: (window as any).__said.slice(from) };
  });
  const asked = r.said.filter((x: any) => x.by === 'asked');
  expect(asked.length, what + ': every 🔊 asks for its word').toBe(r.n);
  for (const x of asked) expect(x.t, what).toMatch(/[a-z0-9]/i);
  for (const l of r.labels) expect(l, what + ': the name of the button').not.toMatch(HEB);
  return r.n;
};
const clean = async (p: Page, what: string) => { const s: any[] = await p.evaluate(() => (window as any).__said); for (const x of s) { expect(x.t, what).not.toMatch(HEB); if (x.by === 'browser') expect(x.l, what).toMatch(/^en/); } return s; };

for (const game of GAMES) test(`${game}: only English, on a computer with a Hebrew voice`, async ({ context, page }) => {
  test.setTimeout(120_000); await open(page, context, game);
  await page.evaluate(g => { const R = (window as any).ShorashimRounds, real = R.planShoresh; R.planRound = () => [{ game: g, n: 3 }]; R.planShoresh = (w: any, o: any) => real(w, o).filter((x: any) => x.game === g); }, game);
  if (isShoresh(game)) await page.locator('#moreActs').click();
  await page.locator(isShoresh(game) ? '#shoreshBtn' : '#startBtn').click();
  let pressed = 0, taps = 0, seen = false; const quiet = async (what: string) => expect((await clean(page, what)).filter(x => x.by === 'asked').length, what + ': nothing speaks without a tap on a 🔊').toBe(taps); const press = async (what: string) => { await quiet(what); const k = await pressAll(page, what); taps += k; pressed += k; };
  for (let i = 0; i < 40 && !seen; i++) {
    await page.waitForTimeout(250);
    if (await page.locator('#v-meet:not(.hidden)').count()) { await press('new word'); await page.locator('#meetGo').click(); continue; }
    if (!(await page.locator('#v-q:not(.hidden)').count())) continue;
    seen = (await page.locator('#v-q').getAttribute('data-game')) === game; await press(game);
    if (!seen) await page.evaluate(() => { const b = document.querySelector('#nextBtn:not(.hidden), #choices .choice:not([disabled]), #gameBoard .choice:not([disabled]), #gameBoard .target:not([disabled])') as HTMLElement | null; b?.click(); });
  }
  expect(seen, 'the game came up').toBe(true);
  // answers too: tap the cards of the game for a while. No answer, right or wrong, and no new screen may speak
  for (let i = 0; i < 6; i++) { await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#v-q button:not([disabled]):not([data-say]), #v-q [tabindex="0"]')).filter(e => !(e as HTMLElement).closest('.hidden') && !/skip|leave|quit|back/i.test((e as HTMLElement).id + (e as HTMLElement).textContent)) as HTMLElement[]; b[Math.floor(b.length / 2)]?.click(); }); await page.waitForTimeout(250); }
  await press(game + ' after answers'); await clean(page, game); if (game !== 'shoot') expect(pressed, game + ' has something to hear').toBeGreaterThan(0);
});

test('Dictionary, Words I know, review card: every 🔊, and the card says nothing when it is turned over', async ({ context, page }) => {
  await open(page, context, 'mc');
  for (const b of ['#dictBtn', '#knowBtn']) { await page.locator(b).click(); await page.waitForTimeout(400); await pressAll(page, b); await page.reload(); await page.locator('#startBtn').waitFor(); }
  const p2 = await context.newPage(); await open(p2, context, 'mc', { cards: true }); await p2.locator('#startBtn').click();
  if (await p2.locator('#v-cards').isVisible()) { await p2.locator('#cdFace').click(); await p2.waitForTimeout(400); expect(await clean(p2, 'turning the card')).toEqual([]); await pressAll(p2, 'review card'); }
  await clean(page, 'lists');
});

test('a meaning with Hebrew in it is said in English only; one with no English is not said', async ({ context, page }) => {
  await open(page, context, 'mc');
  await page.evaluate(async () => { for (const t of ['to eat אוכל', 'and (וַ־ can also be Vav HaHipuch)', 'אֶרֶץ', '\uFB2A']) { const b = document.createElement('button'); b.dataset.say = t; document.body.append(b); b.click(); b.remove(); await new Promise(r => setTimeout(r, 60)); } });
  expect((await clean(page, 'mixed')).filter(x => x.by === 'asked').map(x => x.t)).toEqual(['to eat', 'and']);
});

test('an old link to Shorashim brings a boy to this page', async ({ context, page }) => {
  await open(page, context, 'mc');
  // The shared stand-in calls every visitor an authorized teacher, and teachers stay on the old page. A boy is not one: that is what sends him on.
  await page.addInitScript(() => { const s = (window as any).B3SiteSettings; if (s && /\/shorashim\/index\.html$/.test(location.pathname)) s.onAuthStateChanged = (cb: Function) => { setTimeout(() => cb({ uid: 'student_s1' }, false, s.getAccess()), 0); return () => {}; }; });
  await page.goto(BASE + '/shorashim/index.html?class=tc', { waitUntil: 'commit' }); await page.waitForURL(/\/shorashim\/revamp\/index\.html\?.*class=tc/, { timeout: 20_000 });
  await page.locator('#startBtn').waitFor({ timeout: 20_000 }); await clean(page, 'old link');
});
