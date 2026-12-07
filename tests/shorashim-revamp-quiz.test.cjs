const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../shorashim/revamp/engine.js');
const Q = require('../shorashim/revamp/quiz.js');
const bank = require('../shorashim/revamp/bank.json');

test('every word, in every question type, has exactly one right answer and 4 different choices', () => {
  for (const e of bank.entries) {
    for (const act of ['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'odd_one_out', 'match']) {
      for (let seed = 1; seed <= 3; seed++) {
        const w = { [e.id]: Object.assign(E.newWord('2026-12-01'), { right: { match: 1 } }) };
        const q = Q.build({ bank, words: w, id: e.id, activity: act, rand: E.mulberry32(seed) });
        if (q.type === 'match') {
          assert.equal(q.pairs.length, 4);
          assert.equal(new Set(q.pairs.map(p => p.en)).size, 4, 'meanings differ: ' + e.he);
          assert.equal(new Set(q.pairs.map(p => p.he)).size, 4);
          assert.ok(q.pairs.some(p => p.id === e.id));
          continue;
        }
        assert.equal(q.choices.length, 4, `${e.he} ${act}`);
        assert.equal(new Set(q.choices.map(c => c.label)).size, 4, 'labels differ');
        assert.equal(q.choices.filter(c => c.id === e.id).length, 1);
        for (const c of q.choices) if (c.id !== e.id) {
          const other = bank.entries.find(x => x.id === c.id);
          assert.ok(!Q.sameMeaning(other.en, e.en), `${e.en} and ${other.en} mean the same`);
        }
      }
    }
  }
});

test('look-alikes are only used as wrong answers after the word has been right once', () => {
  const e = bank.entries.find(x => x.look && x.look.length);
  let before = 0, after = 0;
  for (let s = 1; s <= 30; s++) {
    const q1 = Q.build({ bank, words: {}, id: e.id, activity: 'meaning_to_heb', rand: E.mulberry32(s) });
    before += q1.choices.filter(c => e.look.includes(c.id)).length;
    const w = { [e.id]: Object.assign(E.newWord('2026-12-01'), { right: { match: 1 } }) };
    const q2 = Q.build({ bank, words: w, id: e.id, activity: 'meaning_to_heb', rand: E.mulberry32(s) });
    after += q2.choices.filter(c => e.look.includes(c.id)).length;
  }
  assert.ok(after > before, `look-alikes used ${after} times after, ${before} before`);
});

test('question text matches the type and the hearing question carries the English to speak', () => {
  const e = bank.entries[0];
  assert.equal(Q.build({ bank, words: {}, id: e.id, activity: 'hear_to_heb', rand: E.mulberry32(1) }).prompt.speak, e.en);
  assert.equal(Q.build({ bank, words: {}, id: e.id, activity: 'heb_to_meaning', rand: E.mulberry32(1) }).prompt.he, e.he);
  assert.equal(Q.build({ bank, words: {}, id: e.id, activity: 'meaning_to_heb', rand: E.mulberry32(1) }).prompt.en, e.en);
});

test('a word with no look-alikes asked as odd-one-out falls back to a normal question', () => {
  const e = bank.entries.find(x => !(x.look && x.look.length));
  assert.equal(Q.build({ bank, words: {}, id: e.id, activity: 'odd_one_out', rand: E.mulberry32(1) }).type, 'meaning_to_heb');
});

test('"keep going" (noNew) never adds a new word', () => {
  const p = E.buildPlan({ bank, words: {}, profile: { openLevels: [1] }, day: '2026-12-01', minutes: 8, rand: E.mulberry32(1), noNew: true });
  assert.equal(p.items.length, 0);
});
