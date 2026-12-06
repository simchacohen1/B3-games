const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const bank = require('../shorashim/revamp/bank.json');
const H = require('../shorashim/revamp/hebrew-text.js');
const builder = require('../scripts/shorashim-revamp/build-bank.cjs');
const root = path.join(__dirname, '..');

const byId = new Map(bank.entries.map(e => [e.id, e]));
const torah = JSON.parse(fs.readFileSync(path.join(root, 'weekly-quiz', 'torah-pointed.json'), 'utf8'));
const realKeys = new Set();
for (const book of Object.values(torah.books)) for (const p of book) for (const t of H.tokensOf(p)) realKeys.add(H.consonants(t));

test('the committed bank.json is exactly what the build script makes (nobody edited it by hand)', () => {
  assert.equal(JSON.stringify(builder.build()).length, JSON.stringify(bank).length);
  assert.deepEqual(JSON.parse(JSON.stringify(builder.build())), bank);
});

test('every vocab, booklet and perek word of the existing tool maps to a bank entry (old progress can carry over)', () => {
  const csv = fs.readFileSync(path.join(root, 'shorashim', 'data', 'chumash-vocab-3-levels.csv'), 'utf8').trim().split(/\r?\n/).length - 1;
  const old = Object.keys(bank.oldIdMap);
  assert.equal(old.filter(k => /^chumash-vocab-l/.test(k)).length, csv);
  assert.equal(old.filter(k => /^booklet-3rd-/.test(k)).length, 180);
  const perek = JSON.parse(fs.readFileSync(path.join(root, 'shorashim', 'revamp', 'data', 'perek-18-19-export.json'), 'utf8'));
  for (const p of perek) assert.ok(bank.oldIdMap[p.id], 'perek ' + p.id);
  for (const id of Object.values(bank.oldIdMap)) assert.ok(byId.has(id));
});

test('ids are unique and permanent-looking; entries are in level order with 10 per level', () => {
  assert.equal(new Set(bank.entries.map(e => e.id)).size, bank.entries.length);
  bank.entries.forEach((e, i) => assert.equal(e.level, Math.floor(i / 10) + 1));
  assert.equal(bank.levels.length, Math.ceil(bank.entries.length / 10));
});

test('order: Vocab 1, then 2, then 3, then booklet-new, then perek-new; most frequent first inside a tier', () => {
  for (let i = 1; i < bank.entries.length; i++) {
    const a = bank.entries[i - 1], b = bank.entries[i];
    assert.ok(a.tier <= b.tier, 'tier order at ' + i);
    if (a.tier === b.tier) assert.ok(a.freq >= b.freq, 'frequency order at ' + i);
  }
});

test('homographs stay apart: same spelling, different vowels or meaning are different entries', () => {
  const he = s => bank.entries.filter(e => H.exactKey(e.he) === H.exactKey(s));
  assert.ok(he('שֵׁם').length >= 1 && he('שָׁם').length >= 1);
  assert.notEqual(he('שֵׁם')[0].id, he('שָׁם')[0].id);
});

test('every generated prefix/suffix form is a shape that really occurs in the Chumash text', () => {
  let checked = 0;
  for (const e of bank.entries) for (const f of e.forms) {
    if (f.base || f.src) continue;       // the word itself and the hand-marked or Perek forms are not generated
    checked++;
    assert.ok(realKeys.has(H.consonants(f.he)), `${e.he}: ${f.he} does not occur in the Chumash`);
    assert.ok(f.n > 0);
  }
  assert.ok(checked > 3000, 'forms checked: ' + checked);
});

test('a form never belongs to two different entries that are not homographs of the same spelling', () => {
  const owner = new Map();
  for (const e of bank.entries) for (const f of e.forms) {
    if (f.base || f.src) continue;
    const k = H.consonants(f.he);
    if (owner.has(k) && owner.get(k) !== e.stem) assert.fail(`${f.he} listed under ${owner.get(k)} and ${e.stem}`);
    owner.set(k, e.stem);
  }
});

test('forms are not repeated inside one entry', () => {
  for (const e of bank.entries) { const keys = e.forms.map(f => H.consonants(f.he)); assert.equal(new Set(keys).size, keys.length, e.he); }
});

test('prefix/suffix forms exist for most entries (at least 2 real forms for over half)', () => {
  const n = bank.entries.filter(e => e.forms.filter(f => !f.base).length >= 2).length;
  assert.ok(n / bank.entries.length > 0.55, `${n} of ${bank.entries.length}`);
});

test('look-alike groups: same length, never the same word, one sound-class letter apart or reordered', () => {
  assert.ok(bank.groups.lookalike.length > 50);
  for (const g of bank.groups.lookalike) {
    const [a, b] = g.ids.map(i => byId.get(i));
    assert.notEqual(a.stem, b.stem);
    assert.equal(builder.lookalikeType(a.stem, b.stem), g.type);
    assert.ok(a.stem.length >= 3 && b.stem.length >= 3);
    assert.ok(a.look.includes(b.id) && b.look.includes(a.id));
  }
  const pair = (x, y) => bank.groups.lookalike.some(g => g.ids.map(i => byId.get(i).stem).sort().join() === [x, y].sort().join());
  assert.ok(pair('ירא', 'יאור'), 'ירא / יאר (river, spelled יאור)');
  assert.ok(pair('בחר', 'ברח'), 'בחר / ברח');
  assert.ok(pair('עבר', 'ערב'), 'עבר / ערב');
});

test('same-meaning groups: 2 to 6 entries, different spellings, entries point at each other', () => {
  assert.ok(bank.groups.same.length > 40);
  for (const g of bank.groups.same) {
    assert.ok(g.ids.length >= 2 && g.ids.length <= 6);
    assert.ok(new Set(g.ids.map(i => byId.get(i).stem)).size >= 2);
    for (const id of g.ids) for (const o of g.ids) if (o !== id) assert.ok(byId.get(id).same.includes(o));
  }
  const man = bank.groups.same.find(g => g.gloss === 'man');
  assert.ok(man && man.ids.map(i => byId.get(i).he).some(h => H.consonants(h) === H.consonants('אדם')) && man.ids.some(i => H.consonants(byId.get(i).he) === 'איש'));
});

test('a noun is never folded into a booklet verb root (מֶלֶךְ king and rule, מָוֶת death and die stay two entries)', () => {
  const he = s => bank.entries.filter(e => H.exactKey(e.he) === H.exactKey(s));
  const rule = bank.entries.find(e => e.en === 'rule' && e.kind === 'verb'), die = bank.entries.find(e => e.en === 'die' && e.kind === 'verb');
  assert.ok(rule && die);
  assert.ok(he('מֶלֶךְ').length === 1 && he('מֶלֶךְ')[0].id !== rule.id);
  assert.ok(he('מָוֶת').length === 1 && he('מָוֶת')[0].id !== die.id);
  assert.ok(rule.he.endsWith('ך'), 'a new booklet root is shown with its final letter');
});

test('text helpers: nikud and trop stripped, final letters folded, maqaf splits words', () => {
  assert.equal(H.consonants('וַיֹּאמֶר'), 'ויאמר');
  assert.equal(H.consonants('מֶלֶךְ'), 'מלכ');
  assert.deepEqual(H.tokensOf('עַל־פְּנֵי הַמָּיִם'), ['עַל', 'פְּנֵי', 'הַמָּיִם']);
  assert.notEqual(H.exactKey('שֵׁם'), H.exactKey('שָׁם'));
});

test('nothing in the live Shorashim tool loads the revamp files (Stage 1 is invisible to boys)', () => {
  for (const f of ['index.html', 'app.js', 'teacher.html', 'teacher.js']) {
    const t = fs.readFileSync(path.join(root, 'shorashim', f), 'utf8');
    assert.ok(!/revamp/.test(t), f + ' mentions revamp');
  }
});
