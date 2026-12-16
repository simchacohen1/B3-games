const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../school-schedule.js');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
// December: New York is UTC-5. 2026-12-14 is a Monday, 12-18 a Friday, 12-20 a Sunday.
const ny = (day, hhmm) => Date.parse(`2026-12-${day}T${hhmm}:00-05:00`);

test('the backend copies are the same file', () => {
  assert.equal(read('backend/functions/school-schedule.cjs'), read('school-schedule.js'));
  assert.equal(read('backend/functions-staging/school-schedule.cjs'), read('school-schedule.js'));
});

test('all 20 boys classes of the Master Schedule are there, in order, with no overlaps', () => {
  assert.equal(S.keys().length, 20);
  for (const key of S.keys()) for (let d = 0; d < 7; d++) {
    const list = S.blocksOn(key, d);
    for (const b of list) assert.ok(b.end > b.start, `${key} ${d}`);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].start >= list[i - 1].start, `${key} ${d} sorted`);
  }
});

test('B3 ET follows the printed schedule: games open at the 10-minute breaks and lunch, closed in class', () => {
  const g = (hhmm, day = '14') => S.decide({ key: 'b3-et', isGame: true, now: ny(day, hhmm) });
  assert.equal(g('09:00').open, false);           // Davening
  assert.equal(g('09:27').open, false);           // the 5-minute transition break is not recess
  assert.equal(g('10:15').open, true);            // Break 10:15-10:25 opens right away
  assert.equal(g('10:24').reason, 'recess');
  assert.equal(g('10:25').open, false);           // Chumash
  assert.equal(g('12:30').open, true);            // Lunch
  assert.equal(g('13:35').open, true);            // Break 1:30-1:40
  assert.equal(g('15:15').reason, 'after-school');
  assert.equal(g('08:00').reason, 'after-school'); // before the day starts
  assert.equal(g('12:30', '18').reason, 'after-school'); // Friday ends at 12:00
});

test('B5 and B8 15-minute breaks are recess; unlabeled gaps between classes are class time', () => {
  assert.equal(S.decide({ key: 'b5-et', isGame: true, now: ny('14', '10:35') }).open, true);
  assert.equal(S.decide({ key: 'b5-et', isGame: true, now: ny('14', '13:50') }).open, true);
  assert.equal(S.decide({ key: 'b5-wt', isGame: true, now: ny('18', '11:42') }).open, false); // Friday gap 11:40-11:45
  assert.equal(S.decide({ key: 'b1-et', isGame: true, now: ny('14', '09:27') }).open, false);  // a 5-minute "Break"
});

test('class time says what class and until when (the next recess)', () => {
  const v = S.decide({ key: 'b3-et', isGame: true, now: ny('14', '09:40') });
  assert.equal(v.reason, 'class');
  assert.equal(v.label, 'Chumash');
  assert.equal(v.until, ny('14', '10:15'));
});

test('the whole-site switch: tools close in class only when it is on', () => {
  const now = ny('14', '09:40');
  assert.equal(S.decide({ key: 'b3-et', isGame: false, site: false, now }).open, true);
  assert.equal(S.decide({ key: 'b3-et', isGame: false, site: true, now }).open, false);
  assert.equal(S.decide({ key: 'b3-et', isGame: false, site: true, now: ny('14', '10:20') }).open, true);
});

test('a teacher override lasts until the next recess, then the schedule takes over', () => {
  const set = ny('14', '09:40');
  const ov = S.makeOverride('b3-et', 'open', 'games', set);
  assert.equal(ov.until, ny('14', '10:15'));
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: ov, now: ny('14', '10:00') }).reason, 'teacher-open');
  // a later "until" written by hand still ends at the recess that started after it was set
  const long = Object.assign({}, ov, { until: ny('14', '23:00') });
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: long, now: ny('14', '10:30') }).open, false);
  const closed = S.makeOverride('b3-et', 'closed', 'all', ny('14', '10:16'));
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: closed, now: ny('14', '10:20') }).reason, 'teacher-closed');
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: closed, now: ny('14', '11:06') }).open, true); // next recess
});

test('a close after school lasts until the next morning recess', () => {
  const closed = S.makeOverride('b3-et', 'closed', 'games', ny('14', '16:00'));
  assert.equal(closed.until, ny('15', '10:15'));
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: closed, now: ny('14', '19:00') }).open, false);
});

test('a day with no classes is open all day, whatever a teacher set; B7 and B8 follow their Sunday schedule', () => {
  const closed = { state: 'closed', scope: 'all', at: ny('20', '09:00'), until: ny('21', '10:15') };
  assert.equal(S.decide({ key: 'b3-et', isGame: true, override: closed, now: ny('20', '10:00') }).reason, 'no-school');
  assert.equal(S.hasSchool('b8-et-1', 0), true);
  assert.equal(S.decide({ key: 'b8-et-1', isGame: true, now: ny('20', '10:00') }).open, false);
});

test('decisions use New York time, not the computer clock', () => {
  // 10:20 in New York is 15:20Z: recess for B3 ET wherever the boy is
  assert.equal(S.decide({ key: 'b3-et', isGame: true, now: Date.parse('2026-12-14T15:20:00Z') }).open, true);
  // summer: New York is UTC-4
  assert.equal(S.decide({ key: 'b3-et', isGame: true, now: Date.parse('2027-06-14T14:20:00Z') }).open, true);
});

test('an unknown class keeps the old rules (null)', () => {
  assert.equal(S.decide({ key: 'nope', now: ny('14', '10:00') }), null);
  assert.equal(S.decide({ now: ny('14', '10:00') }), null);
});
