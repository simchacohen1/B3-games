'use strict';
/* Shorashim "Play with Friends": the questions of one race, made only from words EVERY starting boy has learned (owner 2026-12-29, issue 1637). Pure: no database.
   A word is the same word for two boys when its Hebrew (without nekudos) and its English are the same, whatever list each of them learned it on. */
const COUNT = 10, MIN = 4;
const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'or', 'be']);   // the same meaning check as shorashim/revamp/quiz.js
const parts = en => String(en || '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9']+/).filter(w => w && !STOP.has(w));
const sameMeaning = (a, b) => { const A = new Set(parts(a)); return parts(b).some(w => A.has(w)); };
const hebKey = he => String(he || '').replace(/[\u0591-\u05c7]/g, '');
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const keyOf = w => clean(hebKey(w.he)) + '|' + clean(w.en).toLowerCase();
const mix = (a, rand) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

/* the words one boy has learned: { key: { he, en } }. saved = his words record; built = shorashim-friends-words.json; own = his class's own lists, { id: { he, en } } */
function learned(saved, built, own) {
  const out = new Map(), has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  Object.keys(saved || {}).forEach(id => {
    if (!saved[id] || saved[id].s !== 'mastered') return;
    const main = has(built.same, id) ? built.same[id] : id, b = has(built.words, main) ? built.words[main] : null, w = b ? { he: b[0], en: b[1] } : has(own, id) ? own[id] : null;
    if (w && w.he && w.en) out.set(keyOf(w), { he: String(w.he), en: String(w.en) });
  });
  return out;
}
/* the words all of them learned */
function shared(boys) { if (!boys.length) return []; return Array.from(boys[0].keys()).filter(k => boys.every(b => b.has(k))).sort().map(k => boys[0].get(k)); }

/* Up to 10 questions, or [] when there are not 4 words with really different meanings. Wrong answers come from the same words, so nobody meets a word he did not learn. */
function questions(words, rand = Math.random) {
  const pool = [];
  mix(words, rand).forEach(w => { if (parts(w.en).length && pool.every(p => !sameMeaning(p.en, w.en) && hebKey(p.he) !== hebKey(w.he))) pool.push(w); });
  if (pool.length < MIN) return [];
  return pool.slice(0, COUNT).map(x => ({ prompt: 'What does this word mean?', big: x.he, bigClass: 'he', bigDir: 'rtl', answer: x.en, explain: x.he + ' = ' + x.en,
    choices: mix([x.en].concat(mix(pool.filter(y => y !== x), rand).slice(0, 3).map(y => y.en)), rand) }));
}
module.exports = { COUNT, MIN, learned, shared, questions, keyOf };
