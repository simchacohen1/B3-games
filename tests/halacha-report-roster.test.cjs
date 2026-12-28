'use strict';
// The Halacha teacher report lists every boy of the chosen class and never calls work that could not be read "no work".
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const H = require('../halacha/report-core.js'), html = read('halacha/teacher.html');
const saved = (state, updatedAt) => ({ ok: true, value: { version: 1, updatedAt, state } });
const CLASSES = [
  { id: 'one', name: 'Fictional One', members: { avi: { name: 'Avi' }, ben: { name: 'Ben', active: true }, dov: { name: 'Dov' }, gone: { name: 'Gone', active: false }, nameless: true } },
  { id: 'two', name: 'Fictional Two', members: { avi: { name: 'Avi' }, eli: { name: 'Eli' } } }
];

test('four different answers: completed, saved with none completed, nothing saved, could not be read', () => {
  const works = [saved({ a_done: true, s2a_done: true, a_got: 1 }, 5), saved({ a_theme: 'x' }, 6), { ok: true, value: null }, { ok: false }].map(H.workOf);
  assert.deepEqual(works.map(w => w.kind), ['done', 'zero', 'none', 'unknown']);
  assert.deepEqual(works.map(w => w.savedAt), [5, 6, 0, 0]);
  assert.equal(H.workText(works[0]), '2 of 32 sections completed');
  assert.equal(H.workText(works[1]), 'Saved work · 0 of 32 sections completed');
  assert.equal(H.workText(works[2]), 'No saved work');
  assert.equal(H.workText(works[3]), 'Could not be read');
  assert.equal(H.workOf(undefined).kind, 'unknown');
  assert.equal(H.workOf(saved({}, 7)).kind, 'none', 'an empty scrapbook has nothing to open');
  assert.equal(H.summary(works), '4 boys · 1 completed at least one section · 1 saved work, none completed · 1 no saved work · 1 could not be read (not known; refresh to try again)');
});
test('only real lesson sections are counted as completed', () => {
  assert.equal(H.doneCount({ zz_done: true, a_done: false, b_done: true }), 1);
  assert.equal(new Set(H.SECTION_IDS).size, 32);
});
test('a class lists exactly its own active boys; all classes lists a shared boy once and names both classes', () => {
  const ids = c => H.roster(CLASSES, c).map(b => b.id);
  assert.deepEqual(ids('one'), ['avi', 'ben', 'dov', 'nameless']);
  assert.deepEqual(ids('two'), ['avi', 'eli']);
  assert.deepEqual(ids(''), ['avi', 'ben', 'dov', 'eli', 'nameless']);
  assert.deepEqual(H.roster(CLASSES, '')[0].classNames, ['Fictional One', 'Fictional Two']);
  assert.deepEqual(H.roster(CLASSES, 'two')[0].classNames, ['Fictional Two']);
  assert.deepEqual(H.roster(CLASSES, '')[0].classIds, ['one', 'two']);
  assert.deepEqual(ids('not-mine'), []);
});
test('the page: inside Class Reports only the chosen class is read, and the old hiding is gone', () => {
  assert.match(html, /if\(R\)\{const names=R\.filters\(\)\.roster/);
  assert.match(html, /if\(!R\)\{\s*renderSimanAccess\(access\);\s*classes=await readClasses/);
  assert.doesNotMatch(html, /started\/completed|filter\(s=>s\.halacha/);
  assert.doesNotMatch(read('shared/report-view.js'), /halacha: \{ box|classOnly/);
  assert.doesNotMatch(read('class-reports/core.js'), /only boys who saved work/);
});
test('the page keeps the class in the address and writes only the Siman access it always wrote', () => {
  assert.match(html, /searchParams\.set\("class",id\|\|"all"\)/);
  assert.deepEqual(html.match(/\.(?:set|update|push|remove|transaction)\([^)]*\)/g).filter(x => !/^\.(set\("class"|push\(id)/.test(x)), ['.set(b.dataset.siman)']);
  assert.match(html, /"&class="\+encodeURIComponent\(cls\)/, 'the scrapbook opens without asking for a class');
  assert.match(html, /\/halachaAccess\/maxSiman"\)\.set\(b\.dataset\.siman\)/);
});
