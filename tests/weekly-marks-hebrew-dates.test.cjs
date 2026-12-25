'use strict';
// Weekly marks -> Nigri: the name AND the description use Hebrew dates, not ordinary ones (the owner, 25 Dec 2026). Only that text
// changes: the Date field, the week, the marks, the comments and anything typed by hand stay as they were. Nothing here calls Nigri.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const C = require('../shared/weekly-practice-marks-core.js');
const rows = [{ sid: 'a', id: 'a', result: { posuk: { n: 2, mark: 90 }, chidon: { n: 1, mark: 80 }, rashi: { n: 3, mark: 70 } } }], names = { a: 'Boy A' };
const bodies = (day, over) => C.nigriBodies(rows, C.weekRange(day), 'B3 ET', names, over).map(b => b.body);
const weeks = (from, n) => Array.from({ length: n }, (_, i) => C.weekRange(C.addDays(from, 7 * i)));
const SECULAR = /\d|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/;

test('the owner\'s example: name and description of all three marks, and the Date field stays an ordinary date', () => {
  const b = bodies('2026-12-20');
  assert.deepEqual(b.map(x => x.test_name), ['Posuk Practice י׳–ט״ז טבת', 'Chumash Chidon י׳–ט״ז טבת', 'Rashi Reading י׳–ט״ז טבת']);
  assert.deepEqual(b.map(x => x.description), ['Posuk Practice average for the week י׳–ט״ז טבת.', 'Chidon average for the week י׳–ט״ז טבת.', 'Rashi reading average for the week י׳–ט״ז טבת.']);
  assert.deepEqual(b.map(x => x.date), ['2026-12-25', '2026-12-25', '2026-12-25']);
  assert.deepEqual(b.map(x => [x.type, x.topic, x.students[0].mark]), [['quiz', 'Chumash Translation', 90], ['classwork', 'Chumash Comprehension', 80], ['classwork', 'Chumash-Rashi', 70]]);
});

test('a week across two months, across the ordinary year, across the Hebrew year, and in both Adars', () => {
  const w = d => C.hebrewWeek(C.weekRange(d));
  assert.equal(w('2027-01-03'), 'כ״ד טבת–א׳ שבט');
  assert.equal(w('2026-12-27'), 'י״ז–כ״ג טבת', 'Dec 27 - Jan 2 is inside one Hebrew month');
  assert.equal(w('2026-09-06'), 'כ״ד אלול–א׳ תשרי', 'Rosh Hashana 5787 is Shabbos, 12 Sep 2026');
  assert.equal(w('2027-03-07'), 'כ״ח אדר א׳–ד׳ אדר ב׳');
  assert.equal(C.markName('chidon', C.weekRange('2027-03-07')), 'Chidon כ״ח אדר א׳–ד׳ אדר ב׳');
  assert.equal(w('2026-02-22'), 'ה׳–י״א אדר', 'an ordinary year has one Adar');
});

test('15 and 16 are written ט״ו and ט״ז, and every day of a month is written correctly', () => {
  assert.deepEqual(Array.from({ length: 30 }, (_, i) => C.hebrewNumber(i + 1)), ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳', 'ט׳', 'י׳', 'י״א', 'י״ב', 'י״ג', 'י״ד', 'ט״ו', 'ט״ז', 'י״ז', 'י״ח', 'י״ט', 'כ׳',
    'כ״א', 'כ״ב', 'כ״ג', 'כ״ד', 'כ״ה', 'כ״ו', 'כ״ז', 'כ״ח', 'כ״ט', 'ל׳']);
});

test('40 years of weeks: no ordinary date, the name and its retry fit in 30 characters, and no two weeks near each other share a name', () => {
  const seen = new Map();
  weeks('2020-01-05', 52 * 40).forEach((r, i) => {
    for (const k of C.KIND_ORDER) {
      const n = C.markName(k, r), again = C.retryName(n);
      assert.doesNotMatch(n, SECULAR); assert.doesNotMatch(C.hebrewWeek(r), SECULAR);
      assert.ok(again.length <= 30 && [...again].length === again.length, again); assert.equal(again, n + ' #2', 'the retry keeps the whole name');
      assert.equal(n, n.normalize('NFC'), 'one way of writing it'); assert.doesNotMatch(n, /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/, 'no hidden direction marks');
      if (seen.has(n)) assert.ok(i - seen.get(n) > 40, 'same name again only in another year: ' + n);
      seen.set(n, i);
    }
  });
});

test('the Hebrew text survives the trip to the service exactly', () => {
  for (const b of bodies('2027-01-03')) {
    const back = JSON.parse(Buffer.from(JSON.stringify(b), 'utf8').toString('utf8'));
    assert.equal(back.test_name, b.test_name); assert.equal(back.description, b.description); assert.match(back.test_name, /כ״ד טבת–א׳ שבט$/);
  }
});

test('a name and date typed by hand are kept as typed; a retry of an older mark keeps its older name', () => {
  const [p, c] = bodies('2026-12-20', { posuk: { test_name: 'Parshas Vayechi test 12/25', date: '2026-12-24' } });
  assert.equal(p.test_name, 'Parshas Vayechi test 12/25'); assert.equal(p.date, '2026-12-24'); assert.equal(c.test_name, 'Chumash Chidon י׳–ט״ז טבת');
  const [old] = bodies('2026-12-13', { posuk: { test_name: 'Posuk Practice Dec 13-19' } });
  assert.equal(C.retryBody(old, ['Boy A']).test_name, 'Posuk Practice Dec 13-19 #2');
  const ui = fs.readFileSync(__dirname + '/../record_pesukim/weekly-nigri.js', 'utf8');
  assert.match(ui, /prior\.name \? \{ test_name: prior\.name \}/);
});

test('the week and the key a sent mark is saved under do not change', () => {
  assert.deepEqual([C.weekRange('2026-12-23').start, C.weekRange('2026-12-23').end, C.weekRange('2026-12-23').friday], ['2026-12-20', '2026-12-26', '2026-12-25']);
  const ui = fs.readFileSync(__dirname + '/../record_pesukim/weekly-nigri.js', 'utf8');
  assert.match(ui, /MARKS_ROOT \+ '\/' \+ s\.cls \+ '\/' \+ s\.range\.start \+ '\/' \+ kind/);
});

test('a browser without the Hebrew calendar still gets a dated name', () => {
  const real = Intl.DateTimeFormat;
  try { Intl.DateTimeFormat = function () { throw new Error('none'); }; assert.equal(C.markName('posuk', { start: '2026-12-20', end: '2026-12-26' }), 'Posuk Practice Dec 20-26'); }
  finally { Intl.DateTimeFormat = real; }
});
