'use strict';
// The teacher opens one boy's own words (issue 1616): the lists add up to the numbers in the table, one word is one word on every list, and nothing is read or saved for it.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const dir = path.join(__dirname, '..', 'shorashim', 'revamp'), read = f => fs.readFileSync(path.join(dir, f), 'utf8'), json = f => JSON.parse(read(f));
const E = require('../shorashim/revamp/engine.js'), L = require('../shorashim/revamp/lists.js'), W = require('../shorashim/revamp/teacher-words.js');
const vocab = json('bank.json'), builtin = json('lists.json').lists, perakim = json('perakim.json');
const word = s => Object.assign(E.newWord('2026-12-01'), { s, last: '2026-12-0' + (s === 'mastered' ? 2 : 1) });
const cat = (custom, bank) => W.catalog({ vocab, builtin, perakim, custom: custom || {}, bank });

test('every word of every list is known, and the cards of one word are one word', () => {
  const c = cat(); [vocab.entries, ...builtin.map(l => l.entries || [])].flat().forEach(e => assert.ok(c.has(e.id), e.id)); Object.keys(perakim.words).forEach(id => assert.ok(c.has(id), id));
  assert.equal(c.get('cv-l1-019').card, c.get('bk-w14-2').card); assert.equal(c.get('cv-l1-019').card, c.get('pk18-2-eretz').card);
});
test('the same spelling with another meaning is never the same word', () => {
  const c = cat(), saved = { 'cv-l1-013': word('mastered') };   // el, to  (al, not, has the same letters)
  assert.notEqual(c.get('cv-l1-013').card, c.get('cv-l1-122').card); assert.deepEqual(W.everywhere(c, saved).rows.map(r => r.id), ['cv-l1-013']);
  const cards = new Map(); vocab.entries.forEach(e => { const k = c.get(e.id).card; (cards.get(k) || cards.set(k, []).get(k)).push(e); });
  cards.forEach(es => es.slice(1).forEach(e => assert.ok(L.hebKey(e.he) === L.hebKey(es[0].he) && e.en.toLowerCase() === es[0].en.toLowerCase(), 'joined on the regular path: ' + es.map(x => x.id + ' ' + x.en).join(', '))));
});
test('all his words: one word on three lists is there once, with the best he reached', () => {
  const r = W.everywhere(cat(), { 'cv-l1-019': word('learning'), 'bk-w14-2': word('mastered'), 'pk18-2-eretz': word('needs'), 'x-00000000': word('mastered'), 'cv-l1-013': null });
  assert.equal(r.rows.length, 1); assert.equal(r.rows[0].status, 'mastered'); assert.equal(r.rows[0].last, '2026-12-02'); assert.equal(r.unknown, 1, 'a word of a deleted list is counted, never guessed');
});
test("the class's list gives exactly the numbers of the table, on the path, a perek and an own list", () => {
  const saved = {}; vocab.entries.slice(0, 40).forEach((e, i) => { saved[e.id] = word(['mastered', 'learning', 'needs'][i % 3]); });
  const custom = { 'c-mine': L.toStored('Mine', vocab.entries.slice(5, 20)) };
  for (const key of ['vocab1', 'c-perek5', 'c-mine']) {
    const act = L.activeFor({ settings: { listKey: key }, vocabBank: vocab, builtin, custom: custom[key], perakim }), rank = w => ({ mastered: 3, learning: 2, needs: 1 }[E.statusOf(w)] || 0); assert.ok(act.bank, key);
    const ids = new Set(act.bank.entries.map(e => e.id)), words = act.perek ? L.perekWords(act.bank, saved, rank).words : Object.fromEntries(Object.entries(saved).filter(([id]) => ids.has(id)));
    const n = W.counts(W.onList(act.bank, words)), sm = E.summary(act.bank, words, { level: 1 }); assert.ok(n.all > 0, key);
    assert.deepEqual([n.mastered, n.learning, n.needs], [sm.mastered, sm.learning, sm.needsWork], key);
  }
});
test('filters and search: Hebrew without nekudos, English in any case', () => {
  const rows = W.everywhere(cat(), { 'cv-l1-019': word('mastered'), 'cv-l1-108': word('learning'), 'cv-l1-013': word('needs') }).rows;
  assert.deepEqual(W.counts(rows), { mastered: 1, learning: 1, needs: 1, all: 3 }); assert.equal(W.pick(rows, 'mastered', '').length, 1); assert.equal(W.pick(rows, 'all', '').length, 3);
  assert.equal(W.pick(rows, 'all', 'ארץ')[0].id, 'cv-l1-019'); assert.equal(W.pick(rows, 'all', 'LAND')[0].id, 'cv-l1-019'); assert.equal(W.pick(rows, 'learning', 'land').length, 0); assert.equal(W.pick(rows, 'all', 'zzz').length, 0);
});
test('read only, no database, and an unreadable boy is never shown as 0', () => {
  const js = read('teacher-words.js'), t = read('teacher.js'), html = read('teacher.html');
  assert.doesNotMatch(js, /firebase|\.ref\(|fetch\(|\.set\(\{|\.update\(|localStorage|sessionStorage/); assert.match(t, /r\.data\._err\) return .*Could not read his record/);
  assert.ok(html.indexOf('teacher-words.js') < html.indexOf('src="teacher.js')); assert.match(html, /It does not mean he has none/);
});
