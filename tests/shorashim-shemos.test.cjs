'use strict';
// Shorashim, all five Chumashim (owner 2026-12-28, issue 1602): the Shemos pilot. The same cards as everywhere, chosen by meaning, and nothing of Bereishis changes.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs');
const Src = require('../shorashim/revamp/source.js'), L = require('../shorashim/revamp/lists.js'), E = require('../shorashim/revamp/engine.js'), P = require('../shorashim/revamp/pics.js'), WB = require('../shorashim/revamp/wordbook.js');
const data = require('../shorashim/revamp/perakim.json'), src = require('../scripts/shorashim-revamp/perakim-words.json'), bank = require('../shorashim/revamp/bank.json'), builtin = require('../shorashim/revamp/lists.json').lists;
const REFS = ['shemos1', 'shemos2', 'shemos3'];
const active = (key, extra) => L.activeFor(Object.assign({ settings: { listKey: key }, vocabBank: bank, builtin, perakim: data }, extra));

test('Bereishis is exactly as it was: the same 50 perakim, the same word ids in the same order', () => {
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(data.perakim)).digest('hex'), 'a33bac8b70a3c1f98a4564e34707e037c6f2b4fa624f88a1946409e8c523254c');
});

test('the pilot: Shemos 1 to 3, every one a playable list under the key rule that is live today', () => {
  assert.deepEqual(Object.keys(data.more), REFS); assert.deepEqual(REFS.map(r => data.more[r].length), [67, 95, 96]);
  for (const r of REFS) {
    const key = Src.perekKey(r); assert.equal(key, 'c-' + r); assert.match(key, /^(vocab1|booklet|perek18|perek19|c-[a-z0-9]{3,38})$/); assert.equal(Src.perekOf(key), r);
    const act = active(key); assert.equal(act.error, undefined); assert.equal(act.count, data.more[r].length); assert.ok(L.validate(act.bank.entries).ok, r);
    assert.ok(act.bank.levels.every(l => l.ids.length >= 4 && l.ids.length <= 7), r);
  }
  assert.equal(active('c-shemos1').name, 'Shemos, Perek 1'); assert.equal(active('c-perek1').name, 'Perek 1');
});

test('a perek that was not checked yet is never opened, and a teacher\'s own list is never taken for a perek', () => {
  assert.ok(active('c-shemos4').error); assert.ok(active('c-vayikra1').error);
  for (const bad of ['c-shemos0', 'c-shemos41', 'c-vayikra28', 'c-bamidbar37', 'c-devarim35', 'c-shemos', 'c-bereishis1', 'c-shemos01', 'shemos1', 'c-mylist12']) assert.equal(Src.perekOf(bad), '', bad);
  assert.throws(() => Src.perekKey('shemos41')); for (let i = 0; i < 500; i++) assert.equal(Src.perekOf(L.newListId()), '');
});

test('same word, same card: a word of Shemos has the id it has in Bereishis or on the regular path, never a second card', () => {
  const alias = new Set(Object.values(src.sameWord).flat()), known = new Set(bank.entries.map(e => e.id).concat(Object.values(data.perakim).flat()));
  for (const r of REFS) for (const id of data.more[r]) { assert.ok(!alias.has(id), id); assert.ok(known.has(id), id + ' is a card the boys already have'); }
  // a class of the old booklet keeps its booklet history rule: Shemos brings no new booklet card
  for (const r of REFS) for (const id of data.more[r]) if (L.bookletWeekOf(id)) assert.ok(L.PEREK_CARDS.has(id), id);
});

test('words that only look like one of our cards are left out, each with its reason', () => {
  const he = r => src.leftOut[r].map(x => x[1].replace(/[^א-ת]/g, ''));
  assert.ok(he('shemos1').includes('ענתו')); assert.ok(he('shemos2').includes('בסוף')); assert.ok(he('shemos3').includes('עני'));
  const never = { shemos1: ['cv-l1-198', 'cv-l1-145', 'cv-l1-142', 'cv-l1-221', 'cv-l1-136'], shemos2: ['cv-l2-287', 'cv-l2-110', 'cv-l2-188', 'cv-l1-145'], shemos3: ['cv-l2-142', 'cv-l3-072', 'pk19-19-12-chatan', 'cv-l2-298', 'cv-l1-082'] };
  for (const r of REFS) { assert.ok(src.leftOut[r].every(x => x.length === 3 && x[2].length > 5)); for (const id of never[r]) assert.ok(!data.more[r].includes(id), r + ' ' + id); }
});

// review of draft 1607, 2026-12-28: the right root is not enough. A card stays out when its English teaches another sense, or turns around who does it.
test('a card is chosen only where its English is what the word means in that pasuk', () => {
  const has = (r, id) => data.more[r].includes(id), at = (r, id) => (src.more[r].find(x => x[0] === id) || [])[1];
  const out = { 'cv-l1-152': ['shemos2', 'shemos3'], 'cv-l1-120': ['shemos3'], 'cv-l2-090': ['shemos3'], 'cv-l1-187': REFS, 'cv-l1-190': ['shemos2'], 'cv-l1-194': ['shemos3'], 'cv-l1-156': ['shemos1', 'shemos3'], 'cv-l1-183': ['shemos2'] };   // gave birth, burned up, elders, enslaved or serve, no longer, bring up, take out, a baby
  for (const id of Object.keys(out)) for (const r of out[id]) assert.ok(!has(r, id), r + ' ' + id);
  // the same card where the pasuk does say it: every son that is born, they came, I will see, He said again
  assert.equal(at('shemos1', 'cv-l1-152'), 22); assert.equal(at('shemos2', 'cv-l1-026'), 17); assert.equal(at('shemos3', 'cv-l1-096'), 3); assert.equal(at('shemos3', 'cv-l1-190'), 15); assert.equal(at('shemos2', 'cv-l1-120'), 20);
});

test('"Check what I know" in Shemos 1 and in Bereishis 1 are two things, and both names fit the rule that is live today', () => {
  const rule = /^[a-z]{3,12}:[a-z0-9-]{1,30}$/, a = E.perekKey('1', 4), b = E.perekKey('shemos1', 7); assert.match(a, rule); assert.match(b, rule);
  const u = { [a]: 5, [b]: 9 }; assert.deepEqual(E.perekCheck(u, '1'), { start: 4, at: 5 }); assert.deepEqual(E.perekCheck(u, 'shemos1'), { start: 7, at: 9 }); assert.deepEqual(E.perekCheck(u, 'shemos2'), { start: 1, at: 0 });
});

test('progress is one: a word mastered in Bereishis or on another card of it is mastered in Shemos too', () => {
  const b = active('c-shemos1').bank, e = b.entries.find(x => x.same.length), done = Object.assign(E.newWord('2026-12-01'), { s: 'mastered' }), rank = w => (E.statusOf(w) === 'mastered' ? 3 : 1);
  assert.equal(L.perekWords(b, { [e.id]: done }, rank).words[e.id], done); assert.equal(L.perekWords(b, { [e.same[0]]: done }, rank).borrowed[e.id], done);
});

test('pictures: a word uses the picture approved for any card of the same word, its own first; "no picture" and cards with another meaning are respected', () => {
  const T = P.twins(data), url = x => ({ url: P.emojiUrl(x) }), land = 'cv-l1-019', [a, b] = data.words[land].same;
  assert.equal(P.pictureOf({}, land, T), ''); assert.equal(P.pictureOf({ [a]: url('🌍') }, land, T), P.emojiUrl('🌍')); assert.equal(P.pictureOf({ [a]: url('🌍') }, b, T), P.emojiUrl('🌍'));
  assert.equal(P.pictureOf({ [a]: url('🌍'), [land]: url('🏞️') }, land, T), P.emojiUrl('🏞️')); assert.equal(P.pictureOf({ [a]: url('🌍'), [land]: { url: P.NONE } }, land, T), '');
  assert.equal(P.pictureOf({ [a]: url('🌍') }, land), '', 'without the list of same words: only its own');
  assert.equal(data.noPicture.length, 11);
  for (const id of data.noPicture) { assert.ok(!T.has(id)); const own = Object.keys(data.words).find(k => (data.words[k].same || []).includes(id)); assert.equal(P.pictureOf({ [id]: url('🎉') }, own, T), ''); }
  assert.deepEqual(P.choicePics({ [a]: url('🌍'), 'cv-l1-074': url('👑') }, [land, 'cv-l1-074'], T), { [land]: P.emojiUrl('🌍'), 'cv-l1-074': P.emojiUrl('👑') });
});

test('dictionary and print: the words of one Shemos perek, in its order, on the same cards; Bereishis 1 is not mixed with Shemos 1', () => {
  const words = WB.book({ vocab: bank.entries, lists: builtin.filter(l => l.entries), perakim: data }), ids = (where, order) => WB.find(words, { where, order });
  const s1 = ids('pshemos1', data.more.shemos1); assert.equal(s1.length, 67); assert.ok(s1.every((c, i) => c.ids.includes(data.more.shemos1[i])));
  assert.equal(ids('p1', data.perakim[1]).length, data.perakim[1].length);
  assert.equal(words.length, WB.book({ vocab: bank.entries, lists: builtin.filter(l => l.entries), perakim: { words: data.words, perakim: data.perakim } }).length, 'no new cards in the dictionary');
});

test('the pages say which sefer it is, and the teacher sees how much is ready', () => {
  const read = f => fs.readFileSync('shorashim/revamp/' + f, 'utf8'), app = read('app.js'), tl = read('teacher-lists.js');
  assert.ok(!/'Perek ' \+ perekNo\(\)/.test(app)); assert.ok(tl.includes("perakim are ready so far.")); assert.match(read('teacher.html'), /id="seferTabs"/);
  assert.deepEqual(Src.seforim(data).map(s => [s.name, s.refs.length]), [['Bereishis', 50], ['Shemos', 3]]);
});
