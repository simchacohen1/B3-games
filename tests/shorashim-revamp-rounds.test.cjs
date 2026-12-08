const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs');
const E = require('../shorashim/revamp/engine.js');
const Q = require('../shorashim/revamp/quiz.js');
const R = require('../shorashim/revamp/rounds.js');
const W = require('../shorashim/revamp/rewards.js');
const bank = require('../shorashim/revamp/bank.json');
const app = fs.readFileSync('shorashim/revamp/app.js', 'utf8');
const games = fs.readFileSync('shorashim/revamp/games.js', 'utf8');
const html = fs.readFileSync('shorashim/revamp/index.html', 'utf8');
const store = fs.readFileSync('shorashim/revamp/store.js', 'utf8');

const masteredWord = () => Object.assign(E.newWord('2026-12-01'), { s: 'mastered', sp: 4, right: { heb_to_meaning: 2, meaning_to_heb: 1, match: 1 }, due: '2099-01-01', masteredOn: '2026-12-01' });
const withMastered = (n, lvl = 1) => { const w = {}; bank.levels[lvl - 1].ids.slice(0, n).forEach(id => { w[id] = masteredWord(); }); return w; };

/* ---------- levels: 8 of 10 opens the next 10, 10 of 10 is the real level-up ---------- */
test('reachLevel: 7 of 10 mastered keeps him on level 1 words, 8 of 10 opens level 2', () => {
  assert.equal(E.reachLevel(bank, withMastered(7), { start: 1 }), 1);
  assert.equal(E.reachLevel(bank, withMastered(8), { start: 1 }), 2);
  assert.equal(E.reachLevel(bank, withMastered(10), { start: 1 }), 2);
});
test('reachLevel: a completed level counts as fully mastered, and it never goes past the last level', () => {
  assert.equal(E.reachLevel(bank, {}, { start: 1, completed: [1] }), 2);
  assert.equal(E.reachLevel(bank, {}, { start: 1, completed: bank.levels.map((_, i) => i + 1) }), bank.levels.length);
  assert.equal(E.reachLevel(bank, {}, { start: 5 }), 5);
});
test('new words only come from the levels he has reached; with 7 of 10 level 2 words are not started', () => {
  const words = withMastered(7);
  const l1 = new Set(bank.levels[0].ids);
  let fresh = 0;
  for (let s = 1; s < 40; s++) {
    const r = E.pickNext({ bank, words, profile: { start: 1 }, hist: [{ id: 'x', ok: true }, { id: 'y', ok: true }, { id: 'z', ok: true }], day: '2026-12-02', rand: E.mulberry32(s), recent: [] });
    if (r && r.reason === 'new') { fresh++; assert.ok(l1.has(r.id), 'a new word from beyond level 1 was started'); }
  }
  assert.ok(fresh > 0);
});
test('a wrong answer is worth 1 point for trying, a right one on a new word 10', () => {
  assert.equal(E.questionPoints(false, 1, 'learn'), 1);
  assert.equal(E.questionPoints(true, 1, 'learn'), 10);
  assert.equal(E.questionPoints(true, 1, 'review'), 3);
});
test('no listening question is ever offered, even for an old record that has hear_to_heb counts', () => {
  for (const e of bank.entries.slice(0, 200)) assert.ok(!E.availableActivities(e).includes('hear_to_heb'));
  assert.equal(Q.build({ bank, words: {}, id: bank.entries[0].id, activity: 'hear_to_heb', rand: E.mulberry32(1) }).type, 'meaning_to_heb');
});

/* ---------- rounds ---------- */
test('a round is 8 to 10 questions', () => { assert.ok(R.ROUND_SIZE >= 8 && R.ROUND_SIZE <= 10); });
test('every engine activity maps to games that exist, and every game maps back to an activity (or is an effort game)', () => {
  for (const [act, gs] of Object.entries(R.GAME_FOR)) for (const g of gs) { assert.ok(R.GAMES[g], g); assert.ok(R.ACTIVITY_OF[g] || g === 'race', g); }
  for (const g of Object.keys(R.GAMES)) if (!R.GAMES[g].effort) assert.ok(Object.values(R.GAME_FOR).some(l => l.includes(g)), 'unused game ' + g);
});
test('all the games of the live tool are brought over: flashcard, tracing, multiple choice, match, target shoot, whack, race, find the shoresh, spot the words', () => {
  for (const g of ['flash', 'trace', 'mc', 'mc2', 'match', 'shoot', 'whack', 'race', 'findshoresh', 'spotwords']) { assert.ok(R.GAMES[g] && R.GAMES[g].from === 'live', g); assert.match(games + app, new RegExp('\\b' + g + '\\b'), g); }
  for (const g of ['memory', 'catch', 'truefalse', 'odd']) assert.equal(R.GAMES[g].from, 'new');
});
test('a round of 9 questions uses different games: with plenty of points no game repeats more than twice', () => {
  for (let seed = 1; seed < 60; seed++) {
    const rand = E.mulberry32(seed), used = [], acts = ['heb_to_meaning', 'meaning_to_heb', 'match', 'heb_to_meaning', 'meaning_to_heb', 'odd_one_out', 'shoresh', 'heb_to_meaning', 'meaning_to_heb'];
    for (const a of acts) used.push(R.chooseGame({ activity: a, used, total: 9999, hasRoot: true, rand }));
    const count = {}; used.forEach(g => { count[g] = (count[g] || 0) + 1; });
    assert.ok(Math.max(...Object.values(count)) <= 2, JSON.stringify(count));
    assert.ok(new Set(used).size >= 6, 'too little variety: ' + used);
    for (let i = 1; i < used.length; i++) assert.notEqual(used[i], used[i - 1]);
  }
});
test('locked games are never chosen until his points reach them', () => {
  for (let s = 1; s < 80; s++) for (const a of Object.keys(R.GAME_FOR)) {
    const g = R.chooseGame({ activity: a, used: [], total: 0, hasRoot: true, rand: E.mulberry32(s) });
    assert.equal(R.GAMES[g].unlock, 0, g + ' is locked at 0 points');
  }
  const seen = new Set();
  for (let s = 1; s < 200; s++) seen.add(R.chooseGame({ activity: 'match', used: [], total: 60, hasRoot: false, rand: E.mulberry32(s) }));
  assert.ok(seen.has('memory'));
});
test('a shoresh question without a shoresh for that word falls back to a normal game', () => {
  const g = R.chooseGame({ activity: 'shoresh', used: [], total: 0, hasRoot: false, rand: E.mulberry32(1) });
  assert.ok(!['findshoresh', 'spotwords'].includes(g));
});
test('flashcard and tracing are effort games: at most one each per round, only on a word he is learning, never first or last', () => {
  let got = 0;
  for (let s = 1; s < 200; s++) {
    const r = E.mulberry32(s);
    assert.equal(R.effortGame({ reason: 'review', position: 3, size: 9, used: [], rand: r }), null);
    assert.equal(R.effortGame({ reason: 'learn', position: 0, size: 9, used: [], rand: r }), null);
    assert.equal(R.effortGame({ reason: 'learn', position: 8, size: 9, used: [], rand: r }), null);
    assert.equal(R.effortGame({ reason: 'learn', position: 3, size: 9, used: ['flash', 'trace'], rand: r }), null);
    const g = R.effortGame({ reason: 'learn', position: 3, size: 9, used: ['flash'], rand: r });
    if (g) { got++; assert.equal(g, 'trace'); }
  }
  assert.ok(got > 20);
});
test('stars and the finish text', () => {
  assert.equal(R.stars(9, 9), 3); assert.equal(R.stars(6, 9), 2); assert.equal(R.stars(3, 9), 1); assert.equal(R.stars(0, 0), 1);
  assert.equal(R.newWordsText(2), '2 new words learned!'); assert.equal(R.newWordsText(1), '1 new word learned!'); assert.equal(R.newWordsText(0), '');
});

/* ---------- the new quick games ---------- */
test('memory flip has 3 pairs on 6 numbered cards, tap only', () => {
  for (let s = 1; s < 20; s++) {
    const g = Q.buildGame({ bank, words: {}, id: bank.entries[s].id, rand: E.mulberry32(s), game: 'memory' });
    assert.equal(g.pairs.length, 3); assert.equal(g.cards.length, 6);
    assert.deepEqual(g.cards.map(c => c.n).sort(), [1, 2, 3, 4, 5, 6]);
    assert.equal(new Set(g.pairs.map(p => p.he)).size, 3);
  }
});
test('true or false has 5 statements, exactly 2 of them false, and the false ones are really wrong', () => {
  for (let s = 1; s < 20; s++) {
    const e = bank.entries[s * 3], g = Q.buildGame({ bank, words: {}, id: e.id, rand: E.mulberry32(s), game: 'truefalse' });
    assert.equal(g.rounds.length, 5); assert.equal(g.rounds.filter(r => !r.yes).length, 2);
    for (const r of g.rounds) { const real = bank.entries.find(x => x.he === r.he); if (real && r.yes) assert.equal(real.en, r.en); if (real && !r.yes) assert.notEqual(real.en, r.en); }
  }
});
test('no game asks for typing', () => { assert.ok(!/<input|<textarea|contenteditable/.test(games + app)); });

/* ---------- points, unlocks, badges ---------- */
test('unlocks: games, themes and badges come from his points and progress', () => {
  assert.deepEqual(W.earned({ total: 0 }).filter(k => k.startsWith('game:')), []);
  assert.ok(W.earned({ total: 60 }).includes('game:memory'));
  assert.ok(W.earned({ total: 500 }).includes('theme:forest') && !W.earned({ total: 99 }).includes('theme:ocean'));
  assert.ok(W.earned({ mastered: 1 }).includes('badge:first'));
  assert.ok(W.earned({ bestStreak: 5 }).includes('badge:streak5'));
  for (const k of W.earned({ total: 99999, mastered: 99, bestStreak: 99, completed: 9 })) assert.match(k, W.KEY_RE);
});
test('newlyUnlocked lists only what he did not already have', () => {
  const all = W.newlyUnlocked({}, { total: 130 }).map(x => x.id);
  assert.ok(all.includes('game:memory') && all.includes('game:catch') && all.includes('theme:ocean'));
  assert.deepEqual(W.newlyUnlocked({ 'game:memory': 1, 'game:catch': 1, 'theme:ocean': 1, 'theme:classic': 1, 'badge:pts100': 1 }, { total: 130 }), []);
});
test('bonus points: streaks of 3, 5 and 10 and a newly mastered word; wrong answers get none', () => {
  assert.equal(W.extras({ ok: true, streak: 3 }).bonus, 3);
  assert.equal(W.extras({ ok: true, streak: 4 }).bonus, 0);
  assert.equal(W.extras({ ok: true, streak: 1, nowMastered: true }).bonus, W.MASTERED_BONUS);
  assert.equal(W.extras({ ok: false, streak: 3, nowMastered: true }).bonus, 0);
  assert.equal(W.streakText(3), '🔥 3 in a row'); assert.equal(W.streakText(1), '');
});
test('points stay inside Shorashim: saved under the shorashim path, never Student Rewards', () => {
  assert.ok(/savePoints/.test(app)); assert.ok(!/studentRewards|rewards\//i.test(app + games + store.replace(/rewards\.js/g, '')));
});

/* ---------- auto-advance, Next, no scrolling ---------- */
test('right answers move on by themselves, a wrong answer keeps the feedback until Next', () => {
  assert.match(app, /RIGHT_PAUSE\s*=\s*1000/);
  assert.match(html, /id="nextBtn"[^>]*class="[^"]*hidden|class="[^"]*hidden[^"]*"[^>]*id="nextBtn"/);
  assert.match(app, /nextBtn'\)\.classList\.remove\('hidden'\)|\$\('nextBtn'\)\.classList\.remove\('hidden'\)/);
  assert.match(app, /setTimeout\([^)]*(RIGHT_PAUSE|BIG_PAUSE)/);
});
test('the placement test moves on by itself after every answer, with no feedback', () => {
  assert.ok(app.includes('st.pl.done ? placeFinish() : placeNext()), 350)'));
});

/* ---------- pictures: a spot, but nothing shows until the owner approves ---------- */
test('the picture spot only shows an approved https picture', () => {
  assert.match(games, /picspot/); assert.ok(games.includes('https:') && app.includes('https:'));
  assert.match(app, /readPictures/);
  assert.match(store, /\^\[a-z0-9-\]\{3,40\}\$/);
  assert.ok(!/<img[^>]*src="(?!\$\{)/.test(games + app), 'no fixed picture is shipped to boys');
});
test('the picture ids and urls the store accepts are checked', () => {
  require('../shorashim/revamp/store.js'); const S = globalThis.ShorashimStore;
  assert.equal(typeof S.approvePicture, 'function'); assert.equal(typeof S.proposePicture, 'function'); assert.equal(typeof S.readPictures, 'function');
});

test('badges count only words he mastered himself, not ones the word check placed as known (first-word badge was wrongly given after a placement)', () => {
  assert.match(app, /mastered: Object\.keys\(st\.words\)\.filter\(id => E\.statusOf\(st\.words\[id\]\) === 'mastered' && !st\.words\[id\]\.pk\)\.length/);
});
test('the page has the three tabs, the side panel and no Not sure outside the word check', () => {
  assert.match(html, /data-tab="vocab1"[\s\S]*data-tab="booklet"[\s\S]*data-tab="perek"/);
  for (const id of ['side', 'sideLvl', 'sideStreak', 'sideTotal', 'segs', 'roundNo', 'stC', 'stP', 'stN']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(app.includes("$('unsureBtn').classList.add('hidden')"), 'Not sure hidden when a round starts');
  assert.ok(app.includes("$('unsureBtn').classList.remove('hidden')"), 'and shown only in the placement test');
});
