const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../shorashim/revamp/engine.js');
const bank = require('../shorashim/revamp/bank.json');

const A = (activity, correct, day) => ({ activity, correct, day });
const D = n => E.addDays('2026-01-01', n);

test('a word can never be mastered on day one, even with many right answers in many activities', () => {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'match', 'spot_base', 'word_family']) w = E.applyAnswer(w, A(a, true, D(0)));
  assert.equal(E.statusOf(w), 'learning');
  assert.equal(w.rightDays.length, 1);
});

test('two-day rule: mastered on the first right answer of a later day once 5 rights, 3 activities, 2 days', () => {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'match']) w = E.applyAnswer(w, A(a, true, D(0)));
  assert.equal(E.statusOf(w), 'learning');
  w = E.applyAnswer(w, A('spot_base', true, D(1)));
  assert.equal(E.statusOf(w), 'mastered');
  assert.equal(w.masteredOn, D(1));
  assert.equal(w.due, D(1 + E.RULES.maintenanceGaps[0]));
});

test('five right answers in only 2 activity types is not enough', () => {
  let w = null;
  for (let i = 0; i < 3; i++) w = E.applyAnswer(w, A('heb_to_meaning', true, D(0)));
  for (let i = 0; i < 3; i++) w = E.applyAnswer(w, A('match', true, D(1)));
  assert.equal(E.statusOf(w), 'learning');
  w = E.applyAnswer(w, A('hear_to_heb', true, D(2)));
  assert.equal(E.statusOf(w), 'mastered');
});

test('one mistake resets nothing: counts stay, 3 rechecks owed, checked the next day', () => {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb']) w = E.applyAnswer(w, A(a, true, D(0)));
  const before = JSON.stringify(w.right);
  w = E.applyAnswer(w, A('match', false, D(0)));
  assert.equal(JSON.stringify(w.right), before, 'right counts are untouched by a wrong answer');
  assert.deepEqual(w.rightDays, [D(0)]);
  assert.equal(w.recheck, 3);
  assert.equal(w.due, D(1));
  assert.equal(w.wrong.match, 1);
});

test('after a mistake the word is not mastered until the owed rechecks are right, even on a later day', () => {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'match', 'spot_base']) w = E.applyAnswer(w, A(a, true, D(0)));
  w = E.applyAnswer(w, A('word_family', false, D(0)));
  w = E.applyAnswer(w, A('heb_to_meaning', true, D(1)));
  assert.equal(E.statusOf(w), 'learning');
  assert.equal(w.recheck, 2);
  w = E.applyAnswer(w, A('hear_to_heb', true, D(1)));
  w = E.applyAnswer(w, A('match', true, D(1)));
  assert.equal(w.recheck, 0);
  assert.equal(E.statusOf(w), 'mastered');
});

test('a wrong answer during a recheck puts the owed count back to 3', () => {
  let w = E.applyAnswer(null, A('heb_to_meaning', false, D(0)));
  w = E.applyAnswer(w, A('match', true, D(0)));
  assert.equal(w.recheck, 2);
  w = E.applyAnswer(w, A('hear_to_heb', false, D(0)));
  assert.equal(w.recheck, 3);
});

function mastered(day = 0) {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'match']) w = E.applyAnswer(w, A(a, true, D(day)));
  return E.applyAnswer(w, A('spot_base', true, D(day + 1)));
}

test('mastered word: one wrong check keeps it mastered, due the next day', () => {
  let w = mastered();
  w = E.applyAnswer(w, A('heb_to_meaning', false, D(10)));
  assert.equal(E.statusOf(w), 'mastered');
  assert.equal(w.due, D(11));
});

test('mastered word: two wrong among the last 3 checks slips it back to needs mastering', () => {
  let w = mastered();
  w = E.applyAnswer(w, A('heb_to_meaning', true, D(5)));
  w = E.applyAnswer(w, A('match', false, D(12)));
  assert.equal(E.statusOf(w), 'mastered');
  w = E.applyAnswer(w, A('meaning_to_heb', false, D(13)));
  assert.equal(E.statusOf(w), 'needs');
  assert.ok(w.recheck > 0);
  assert.ok(sumRight(w) >= 5, 'its history of right answers is kept');
});

const sumRight = w => Object.values(w.right).reduce((a, b) => a + b, 0);

test('a slipped word comes back with fewer right answers than a new word needs', () => {
  let w = mastered();
  w = E.applyAnswer(w, A('match', false, D(12)));
  w = E.applyAnswer(w, A('match', false, D(12)));
  assert.equal(E.statusOf(w), 'needs');
  w = E.applyAnswer(w, A('hear_to_heb', true, D(13)));
  w = E.applyAnswer(w, A('heb_to_meaning', true, D(13)));
  assert.equal(E.statusOf(w), 'needs', 'same day: not yet');
  w = E.applyAnswer(w, A('meaning_to_heb', true, D(13)));
  w = E.applyAnswer(w, A('spot_base', true, D(14)));
  assert.equal(E.statusOf(w), 'mastered');
  assert.ok(sumRight(w) < 20);
});

test('applyAnswer never changes the old state object', () => {
  const w0 = E.applyAnswer(null, A('match', true, D(0)));
  const snap = JSON.stringify(w0);
  E.applyAnswer(w0, A('match', false, D(1)));
  assert.equal(JSON.stringify(w0), snap);
});

test('unknown activity names are refused', () => {
  assert.throws(() => E.applyAnswer(null, A('typing', true, D(0))));
});

test('a word record stays small: at most 12 right days kept, the first one always', () => {
  let w = null;
  for (let i = 0; i < 100; i++) w = E.applyAnswer(w, A(E.ACTIVITIES[i % 5], true, D(i)));
  assert.equal(w.rightDays.length, 12);
  assert.equal(w.rightDays[0], D(0));
  assert.equal(w.rightDays[11], D(99));
  assert.ok(Object.keys(w.right).length <= 8);
});

test('a record read back from Firebase (no empty lists or objects, lists as objects) still works', () => {
  let w = null;
  for (const a of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb']) w = E.applyAnswer(w, A(a, true, D(0)));
  const stored = JSON.parse(JSON.stringify(w));
  delete stored.wrong; delete stored.recent;
  stored.rightDays = { 0: D(0) };
  const back = E.applyAnswer(stored, A('match', true, D(1)));
  assert.equal(back.rightDays.length, 2);
  assert.ok(Array.isArray(back.recent));
  const plan = E.buildPlan({ bank, words: { [bank.entries[0].id]: stored }, profile: { openLevels: [1] }, day: D(1), minutes: 8, lastActiveDay: D(0), rand: E.mulberry32(1) });
  assert.ok(plan.items.some(i => i.id === bank.entries[0].id));
});

test('every field a word record can hold is in the list the database rules accept', () => {
  const rand = E.mulberry32(9);
  let w = null;
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    w = E.applyAnswer(w, A(E.ACTIVITIES[Math.floor(rand() * E.ACTIVITIES.length)], rand() < 0.6, D(Math.floor(i / 3))));
    Object.keys(w).forEach(k => seen.add(k));
    assert.ok(w.rightDays.length <= 12 && (!w.sl || w.sl.days.length <= 12));
  }
  for (const k of seen) assert.ok(E.WORD_FIELDS.includes(k), 'field not allowed by the rules: ' + k);
  const migrate = require('../shorashim/revamp/migrate.js');
  const r = migrate.migrateStudent({ cards: { 'shorashim:chumash-vocab-l1-001': { learnedAt: 1 } }, practice: { 'shorashim:chumash-vocab-l1-001': { legacy: true } } }, bank, '2026-12-10');
  for (const word of Object.values(r.words)) for (const k of Object.keys(word)) assert.ok(E.WORD_FIELDS.includes(k), 'migrated field not allowed: ' + k);
});

/* ---------- levels ---------- */
function fakeWords(ids, status = 'mastered') { const o = {}; for (const id of ids) { const w = E.newWord(D(0)); w.s = status; o[id] = w; } return o; }

test('level 2 opens at 8 of 10 mastered, but the level-up (badge) waits for 10 of 10', () => {
  const l1 = bank.levels[0].ids;
  let words = fakeWords(l1.slice(0, 7));
  let r = E.updateProfile(bank, words, null);
  assert.deepEqual(r.profile.openLevels, [1]);
  words = fakeWords(l1.slice(0, 8));
  r = E.updateProfile(bank, words, null);
  assert.deepEqual(r.profile.openLevels, [1, 2]);
  assert.deepEqual(r.profile.completed, []);
  assert.equal(r.profile.level, 1, 'still on level 1 until all 10');
  words = fakeWords(l1);
  r = E.updateProfile(bank, words, r.profile);
  assert.deepEqual(r.profile.completed, [1]);
  assert.equal(r.profile.level, 2);
  assert.ok(r.events.some(e => e.type === 'levelUp' && e.level === 1));
});

test('a level badge and an opened level are never taken back when a word slips', () => {
  const l1 = bank.levels[0].ids;
  let r = E.updateProfile(bank, fakeWords(l1), null);
  const w = fakeWords(l1); w[l1[0]].s = 'needs';
  r = E.updateProfile(bank, w, r.profile);
  assert.deepEqual(r.profile.completed, [1]);
  assert.ok(r.profile.openLevels.includes(2));
});

test('level size is 10 and every entry is in exactly one level', () => {
  const seen = new Set();
  for (const l of bank.levels) { assert.ok(l.ids.length <= 10); for (const id of l.ids) { assert.ok(!seen.has(id)); seen.add(id); } }
  assert.equal(seen.size, bank.entries.length);
  assert.ok(bank.levels.slice(0, -1).every(l => l.ids.length === 10));
});

/* ---------- the daily plan ---------- */
const rnd = () => E.mulberry32(7);

test('a brand new boy gets only level-1 new words, at most 3, from the open level', () => {
  const p = E.buildPlan({ bank, words: {}, profile: { openLevels: [1] }, day: D(0), minutes: 8, rand: rnd() });
  assert.equal(p.items.length, 3);
  assert.ok(p.items.every(i => i.reason === 'new' && bank.levels[0].ids.includes(i.id)));
});

test('new words are not added when due work is at the cap', () => {
  const ids = bank.levels[0].ids.concat(bank.levels[1].ids).slice(0, 12);
  const words = {}; ids.forEach(id => { words[id] = E.newWord(D(0)); words[id].due = D(0); });
  const p = E.buildPlan({ bank, words, profile: { openLevels: [1, 2] }, day: D(0), minutes: 12, lastActiveDay: D(0), rand: rnd() });
  assert.equal(p.counts.fresh, 0);
  assert.ok(p.items.length <= 14);
});

test('mixing: in every 4 questions at least one is an older word', () => {
  const ids = bank.levels[0].ids.slice(0, 6);
  const words = {}; ids.forEach(id => { words[id] = E.newWord(D(0)); words[id].due = D(1); });
  const p = E.buildPlan({ bank, words, profile: { openLevels: [1, 2] }, day: D(1), minutes: 12, lastActiveDay: D(0), rand: rnd() });
  assert.ok(p.counts.fresh >= 1);
  for (let i = 0; i + 4 <= p.items.length; i++) assert.ok(p.items.slice(i, i + 4).some(x => x.reason !== 'new'), 'window at ' + i);
});

test('maintenance: at most 3 mastered words per session', () => {
  const ids = bank.levels[0].ids;
  const words = {}; ids.forEach(id => { const w = E.newWord(D(0)); w.s = 'mastered'; w.due = D(1); words[id] = w; });
  const p = E.buildPlan({ bank, words, profile: { openLevels: [1] }, day: D(1), minutes: 12, lastActiveDay: D(0), rand: rnd() });
  assert.equal(p.items.filter(i => i.reason === 'maintenance').length, 3);
});

test('skipped days: a gentle catch-up with no new words and at most 12', () => {
  const ids = bank.levels[0].ids.concat(bank.levels[1].ids);
  const words = {}; ids.forEach(id => { words[id] = E.newWord(D(0)); words[id].due = D(1); });
  const p = E.buildPlan({ bank, words, profile: { openLevels: [1, 2] }, day: D(9), minutes: 12, lastActiveDay: D(2), rand: rnd() });
  assert.equal(p.catchUp, true);
  assert.equal(p.counts.fresh, 0);
  assert.ok(p.items.length <= 12);
});

test('look-alike words that are both still learning are asked back to back as an odd-one-out', () => {
  const e = bank.entries.find(x => x.look && x.look.length && x.level <= 20);
  const other = e.look.find(id => bank.entries.find(y => y.id === id).level <= 40);
  const words = {}; for (const id of [e.id, other]) { words[id] = E.newWord(D(0)); words[id].due = D(1); }
  for (const id of bank.levels[0].ids.slice(0, 3)) if (!words[id]) { words[id] = E.newWord(D(0)); words[id].due = D(1); }
  const p = E.buildPlan({ bank, words, profile: { openLevels: [1] }, day: D(1), minutes: 12, lastActiveDay: D(0), rand: rnd() });
  const a = p.items.findIndex(i => i.id === e.id), b = p.items.findIndex(i => i.id === other);
  assert.ok(a >= 0 && b >= 0);
  assert.equal(Math.abs(a - b), 1);
  assert.equal(p.items[a].activity, 'odd_one_out');
});

test('the activity is never the one the word just had, and a recheck starts with an easy one', () => {
  const e = bank.entries[0];
  const w = E.newWord(D(0)); w.lastAct = 'heb_to_meaning';
  for (let i = 0; i < 50; i++) assert.notEqual(E.chooseActivity(e, w, rnd()), 'heb_to_meaning');
  assert.equal(E.chooseActivity(e, { lastAct: 'match' }, rnd(), true), 'hear_to_heb');
});

test('activities that need data are not offered when the word lacks it', () => {
  const noForms = { forms: [{ he: 'x', base: true }], look: [], same: [] };
  const a = E.availableActivities(noForms);
  assert.ok(!a.includes('word_family') && !a.includes('odd_one_out') && !a.includes('fill_pasuk') && !a.includes('spot_base'));
});

test('after a wrong answer the word comes back 3 more times, in different types', () => {
  const e = bank.entries.find(x => E.availableActivities(x).length >= 5);
  const items = [{ id: e.id, activity: 'match', reason: 'due' }, ...bank.entries.slice(1, 12).map(x => ({ id: x.id, activity: 'match', reason: 'due' }))];
  const out = E.requeueAfterWrong(items, 0, e, E.newWord(D(0)), rnd());
  const again = out.slice(1).filter(i => i.id === e.id);
  assert.equal(again.length, 3);
  assert.equal(new Set([items[0].activity].concat(again.map(i => i.activity))).size, 4, 'each in a different type');
  assert.equal(out.length, items.length + 3);
});

test('distractors use look-alikes only after the word itself has been right once', () => {
  const e = bank.entries.find(x => x.look && x.look.length && x.level <= 30);
  const group = [].concat(e.look, e.same || []);
  for (let seed = 1; seed <= 40; seed++) {
    const before = E.distractors(bank, { [e.id]: E.newWord(D(0)) }, e.id, 3, E.mulberry32(seed));
    assert.equal(before.length, 3);
    assert.ok(!before.some(id => group.includes(id)), 'no look-alike before the first right answer');
  }
  const w = E.newWord(D(0)); w.right = { match: 1 };
  const after = E.distractors(bank, { [e.id]: w }, e.id, 1, E.mulberry32(1));
  assert.ok(group.includes(after[0]), 'a look-alike or same-meaning word is used after the first right answer');
});

test('points: 10 first try, 5 second, 0 wrong; effort never more than a quarter of the day', () => {
  assert.equal(E.questionPoints(true, 1), 10);
  assert.equal(E.questionPoints(true, 2), 5);
  assert.equal(E.questionPoints(false, 1), 0);
  const d = E.dayPoints({ questionPoints: 90, finishedPlan: true, streakDays: 9 });
  assert.ok(d.effort <= d.total / 4);
  assert.equal(E.dayPoints({ questionPoints: 0, finishedPlan: true, streakDays: 5 }).effort, 0);
});

/* ---------- thousands of fake days ---------- */
function simulate(accuracy, days, seed) {
  const rand = E.mulberry32(seed);
  let words = {}, profile = { level: 1, openLevels: [1], completed: [] }, last = null;
  const stats = { slips: 0, askedNew: 0, maxPlan: 0, maxLevel: 1 };
  for (let d = 0; d < days; d++) {
    const day = D(d);
    if (rand() < 0.2) continue;   // he skips about one day in five
    const p = E.buildPlan({ bank, words, profile, day, minutes: 8, lastActiveDay: last, rand });
    stats.maxPlan = Math.max(stats.maxPlan, p.items.length);
    let queue = p.items.slice(), n = 0;
    while (queue.length && n++ < 60) {
      const it = queue.shift();
      assert.ok(E.ACTIVITIES.includes(it.activity));
      const before = E.statusOf(words[it.id]);
      const ok = rand() < accuracy;
      words = Object.assign({}, words, { [it.id]: E.applyAnswer(words[it.id], { activity: it.activity, correct: ok, day }) });
      if (before === 'mastered' && E.statusOf(words[it.id]) === 'needs') stats.slips++;
      if (!ok) { const e = bank.entries.find(x => x.id === it.id); queue = E.requeueAfterWrong([it].concat(queue), 0, e, words[it.id], rand).slice(1); }
    }
    last = day;
    const r = E.updateProfile(bank, words, profile); profile = r.profile;
    stats.maxLevel = Math.max(stats.maxLevel, profile.completed.length);
  }
  return { words, profile, stats };
}

test('400 fake days, a strong boy: words reach mastered, levels open and complete, plans stay small', () => {
  const r = simulate(0.92, 400, 11);
  const s = E.summary(bank, r.words, r.profile);
  assert.ok(s.mastered > 150, 'mastered ' + s.mastered);
  assert.ok(r.stats.maxLevel >= 8, 'levels completed ' + r.stats.maxLevel);
  assert.ok(r.stats.maxPlan <= 14);
  for (const w of Object.values(r.words)) if (w.s === 'mastered') assert.ok(w.masteredOn > w.first, 'nobody mastered on day one');
});

test('400 fake days, a weak boy (55% right): never buried, still makes progress', () => {
  const r = simulate(0.55, 400, 5);
  const s = E.summary(bank, r.words, r.profile);
  assert.ok(r.stats.maxPlan <= 14);
  assert.ok(s.mastered >= 20, 'mastered ' + s.mastered);
  const dueNow = Object.values(r.words).filter(w => w.s !== 'mastered').length;
  assert.ok(dueNow < 400, 'learning pool stays bounded: ' + dueNow);
});

test('simulation is deterministic for a given seed', () => {
  const a = simulate(0.8, 120, 3), b = simulate(0.8, 120, 3);
  assert.equal(JSON.stringify(a.words), JSON.stringify(b.words));
});
