const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../shorashim/revamp/engine.js');
const M = require('../shorashim/revamp/migrate.js');
const Mastery = require('../shorashim/mastery-core.js');
const bank = require('../shorashim/revamp/bank.json');

const TODAY = '2026-12-10';
const AFTER = Mastery.LEGACY_CUTOFF + 1e9;

function oldRecord() {
  const cards = {}, practice = {};
  const learn = (key, p) => { cards['shorashim:' + key] = { learnedAt: AFTER - 5e8 }; if (p) practice['shorashim:' + key] = Object.assign({ last: AFTER }, p); };
  learn('chumash-vocab-l1-001', { match: 2, mc: 1, trace: 3, g_match: 1, g_shoot: 1 });       // mastered: 5 of 7 activities
  learn('chumash-vocab-l1-002', { match: 2, mc: 1 });                                          // partway
  learn('chumash-vocab-l1-003');                                                                // learned, untouched
  learn('chumash-vocab-l1-004', { legacy: true, match: 1 });                                    // legacy flag: mastered
  learn('teacher-own-word-xyz', { match: 9 });                                                  // not in the bank
  return { cards, practice, totalActiveSeconds: 4000, lastActive: 123 };
}

test('migration reads the old record and never changes it', () => {
  const rec = oldRecord(), snap = JSON.stringify(rec);
  M.migrateStudent(rec, bank, TODAY);
  assert.equal(JSON.stringify(rec), snap);
});

test('old mastered, partway, untouched and unmapped words land where the plan says', () => {
  const r = M.migrateStudent(oldRecord(), bank, TODAY);
  const id = k => bank.oldIdMap[k];
  assert.equal(r.report.mastered, 2);
  assert.equal(r.report.partway, 1);
  assert.equal(r.report.untouched, 1);
  assert.deepEqual(r.report.unmapped, ['teacher-own-word-xyz']);
  const m = r.words[id('chumash-vocab-l1-001')];
  assert.equal(m.s, 'learning', 'mastered words start as learning, not mastered');
  assert.deepEqual(m.rightDays, ['2026-12-09']);
  assert.equal(m.recheck, 0);
  assert.equal(m.due, TODAY, 'one quick early check');
  assert.equal(m.src, 'migrated');
  assert.equal(r.words[id('chumash-vocab-l1-002')].rightDays.length, 0);
  assert.deepEqual(Object.keys(r.words[id('chumash-vocab-l1-002')].right).sort(), ['legacy:match', 'legacy:mc']);
  assert.deepEqual(r.words[id('chumash-vocab-l1-003')].right, {});
});

test('a carried-over mastered word becomes mastered after ONE right answer today', () => {
  const r = M.migrateStudent(oldRecord(), bank, TODAY);
  const id = bank.oldIdMap['chumash-vocab-l1-001'];
  const w = E.applyAnswer(r.words[id], { activity: 'heb_to_meaning', correct: true, day: TODAY });
  assert.equal(E.statusOf(w), 'mastered');
});

test('a carried-over mastered word that is answered wrong follows the normal rules (nothing reset, 3 rechecks)', () => {
  const r = M.migrateStudent(oldRecord(), bank, TODAY);
  const id = bank.oldIdMap['chumash-vocab-l1-001'];
  const before = JSON.stringify(r.words[id].right);
  const w = E.applyAnswer(r.words[id], { activity: 'heb_to_meaning', correct: false, day: TODAY });
  assert.equal(E.statusOf(w), 'learning');
  assert.equal(w.recheck, 3);
  assert.equal(JSON.stringify(w.right), before);
});

test('a partway or untouched word is not mastered by one right answer', () => {
  const r = M.migrateStudent(oldRecord(), bank, TODAY);
  for (const k of ['chumash-vocab-l1-002', 'chumash-vocab-l1-003']) {
    const w = E.applyAnswer(r.words[bank.oldIdMap[k]], { activity: 'heb_to_meaning', correct: true, day: TODAY });
    assert.equal(E.statusOf(w), 'learning');
  }
});

test('level is placed at his most advanced mastered word; levels below are not credited', () => {
  const rec = { cards: {}, practice: {} };
  const far = bank.entries.find(e => e.level === 12 && e.old.some(o => /^chumash-vocab/.test(o)));
  const key = 'shorashim:' + far.old.find(o => /^chumash-vocab/.test(o));
  rec.cards[key] = { learnedAt: AFTER }; rec.practice[key] = { legacy: true };
  const r = M.migrateStudent(rec, bank, TODAY);
  assert.equal(r.profile.level, 12);
  assert.deepEqual(r.profile.openLevels, [12]);
  assert.deepEqual(r.profile.completed, [], 'no badges are given for levels he never passed here');
  assert.equal(Object.keys(r.words).length, 1, 'only the checked word is credited');
});

test('an empty record migrates to level 1 and no words; a boy with nothing learned stays new', () => {
  const r = M.migrateStudent({}, bank, TODAY);
  assert.equal(r.profile.level, 1);
  assert.deepEqual(r.words, {});
  const r2 = M.migrateStudent({ cards: { 'shorashim:chumash-vocab-l1-005': {} } }, bank, TODAY);
  assert.deepEqual(r2.words, {});
  assert.equal(r2.report.notLearned, 1);
});

test('the same migration run twice gives the same answer (re-runnable)', () => {
  assert.deepEqual(M.migrateStudent(oldRecord(), bank, TODAY), M.migrateStudent(oldRecord(), bank, TODAY));
});
