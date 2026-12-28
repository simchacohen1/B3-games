'use strict';
// Class Reports, Daily points and Attendance: B3 ET said "Nothing was saved" while the days were saved (22 Dec 2026).
// B3 ET and B3 WT each have TWO Student Rewards classes: an older one with all the days, and "b3_et" with none. Fictional boys only.
const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../student-rewards/class-days.js');
const OLD = 'class-1111', NEW = 'b3_et';
const boy = (id, name) => ({ id, name, b3StudentId: 's_' + id, active: true });
const root = () => ({
  classes: { [NEW]: { id: NEW, name: 'B3 ET', active: true, b3ClassId: 'et' }, [OLD]: { id: OLD, name: 'B3 ET', active: true, b3ClassId: 'et' },
    b3_wt: { id: 'b3_wt', name: 'B3 WT', active: true, b3ClassId: 'wt' }, gone: { id: 'gone', active: false, b3ClassId: 'et' } },
  students: { avi: boy('avi', 'Fictional Avi'), ben: boy('ben', 'Fictional Ben'), dov: boy('dov', 'Fictional Dov'), left: boy('left', 'Fictional Left'), wes: boy('wes', 'Fictional Wes') },
  enrollments: { [NEW]: { avi: true, ben: true, dov: true }, [OLD]: { avi: true, ben: true, left: true }, b3_wt: { wes: true } },
  dailyAttendance: { avi: { [OLD]: { '2026-12-14': { status: 'present' }, '2026-12-21': { status: 'absent' } }, b3_wt: { '2026-12-15': { status: 'absent' } } }, ben: { [OLD]: { '2026-12-14': { status: 'absent' } } } },
  dailyAwards: { avi: { [OLD]: { '2026-12-14': { points: 8, savedAt: '2026-12-14T15:00:00Z' } } }, ben: { [OLD]: { '2026-12-14': { points: 0 } } }, wes: { b3_wt: { '2026-12-14': { points: 5 } } } }
});
const lastWeek = d => d >= '2026-12-13' && d <= '2026-12-19', onList = s => s.id !== 'left';
const of = (r, id) => r.rows.find(x => x.s.id === id);

test('the days saved in the older class are found, although the newer class has none', () => {
  const r = D.read(root(), 'et', lastWeek, onList);
  assert.deepEqual(r.ids.sort(), [NEW, OLD]);
  assert.deepEqual(of(r, 'avi').days, { '2026-12-14': { status: 'present', points: 8 } });
  assert.deepEqual(of(r, 'ben').days, { '2026-12-14': { status: 'absent', points: 0 } });
});
test('every boy of the class once, A to Z; one who left only when he has days in these dates', () => {
  assert.deepEqual(D.read(root(), 'et', lastWeek, onList).rows.map(x => x.s.id), ['avi', 'ben', 'dov']);
  const d = root(); d.dailyAwards.left = { [OLD]: { '2026-12-16': { points: 3 } } };
  assert.ok(of(D.read(d, 'et', lastWeek, onList), 'left'));
});
test('another class is never mixed in', () => {
  const r = D.read(root(), 'et', () => true, onList);
  assert.equal(of(r, 'wes'), undefined);
  assert.equal(of(r, 'avi').days['2026-12-15'], undefined, 'his day in B3 WT');
  assert.deepEqual(D.read(root(), 'b5', () => true, onList), { ids: [], rows: [] });
  assert.deepEqual(D.read(root(), '', () => true, onList), { ids: [], rows: [] });
});
test('a day saved in both classes: absent wins, and the points saved last count', () => {
  const d = root();
  d.dailyAttendance.avi[NEW] = { '2026-12-14': { status: 'absent' } };
  d.dailyAwards.avi[NEW] = { '2026-12-14': { points: 6, savedAt: '2026-12-14T18:00:00Z' } };
  assert.deepEqual(of(D.read(d, 'et', lastWeek, onList), 'avi').days['2026-12-14'], { status: 'absent', points: 6 });
});
test('a teacher whose load lists only "b3_et" still sees the days; other classes stay out', () => {
  const d = root(); d.classes = { [NEW]: d.classes[NEW] }; d.enrollments = { [NEW]: d.enrollments[NEW] };
  d.dailyAwards.avi.b3_b5_et_afternoon = { '2026-12-16': { points: 9 } };
  const r = D.read(d, 'et', lastWeek, onList);
  assert.deepEqual(of(r, 'avi').days, { '2026-12-14': { status: 'present', points: 8 } });
  d.classes = { b3_b5: { id: 'b3_b5', active: true, b3ClassId: 'b5' } }; d.enrollments = { b3_b5: { avi: true } };
  assert.deepEqual(of(D.read(d, 'b5', lastWeek, onList), 'avi').days, {}, 'only B3 ET and B3 WT have an older class');
});

/* ---- Only what was saved: points are not attendance (28 Dec 2026) ---- */
const X = 'b3_x', DAY = '2026-12-14';
const one = (att, aw, more) => ({ classes: { [X]: { id: X, active: true, b3ClassId: 'x' } }, enrollments: { [X]: { avi: true } }, students: { avi: boy('avi', 'Fictional Avi') },
  dailyAttendance: { avi: { [X]: att === undefined ? {} : { [DAY]: att } } }, dailyAwards: { avi: { [X]: aw === undefined ? {} : { [DAY]: aw } } }, ...more });
const gridDay = d => D.read(d, 'x', () => true).rows[0].days[DAY] || {};
const CASES = [
  ['points only', undefined, { points: 3 }, '', 3],
  ['present', { status: 'present' }, { points: 3 }, 'present', 3],
  ['absent', { status: 'absent' }, { points: 0 }, 'absent', 0],
  ['zero points saved', { status: 'present' }, { points: 0 }, 'present', 0],
  ['attendance only: no points recorded', { status: 'present' }, undefined, 'present', undefined],
  ['an attendance row with no status', { savedAt: 'x' }, { points: 3 }, '', 3],
  ['a points row with no points', { status: 'absent' }, { savedAt: 'x' }, 'absent', undefined]
];
for (const [name, att, aw, status, points] of CASES) test('as saved, in the grid and in the history: ' + name, () => {
  const d = one(att, aw), before = JSON.stringify(d), g = gridDay(d), h = D.savedDays(d, 'avi', X);
  assert.equal(g.status || '', status); assert.equal(g.points, points);
  assert.deepEqual(h, [{ date: DAY, status, points }], 'the history and the CSV say the same as the grid');
  assert.equal(JSON.stringify(d), before, 'nothing saved is changed');
});
test('the words: not recorded is never present, absent or 0', () => {
  assert.deepEqual([D.statusText(''), D.statusText('present'), D.statusText('absent')], ['not recorded', 'present', 'absent']);
  assert.deepEqual([D.pointsText(undefined, ' ★'), D.pointsText(0, ' ★'), D.pointsText(3)], ['not recorded', '0 ★', '3']);
});
test('two linked classes: absent wins over present, present over not recorded, whatever the order', () => {
  const both = (a, b) => { const d = root(); d.dailyAttendance.avi = { [OLD]: { [DAY]: a }, [NEW]: { [DAY]: b } }; return of(D.read(d, 'et', lastWeek, onList), 'avi').days[DAY].status; };
  const P = { status: 'present' }, A = { status: 'absent' }, U = { savedAt: 'x' };
  assert.deepEqual([both(P, A), both(A, P), both(U, A), both(A, U), both(U, P), both(P, U)], ['absent', 'absent', 'absent', 'absent', 'present', 'present']);
  assert.equal(both(U, U), undefined);
});
test('the grid itself: not recorded is a dash, saved zero is 0, and totals count only what was recorded', () => {
  const js = require('node:fs').readFileSync(require('node:path').join(__dirname, '../student-rewards/teacher.js'), 'utf8');
  const src = js.slice(js.indexOf('function reportGrid(){'), js.indexOf('if(window.B3Report)window.B3Report.onChange'));
  const draw = (tool, root) => {
    const R = { tool, filters: () => ({ classId: 'x', roster: {}, problems: false }), inDay: () => true, inClass: () => true, sameName: () => true, keep: () => true, shortDay: d => d, text: () => '', emptyText: () => 'none' };
    return new Function('window', 'state', 'esc', src + ';return reportGrid()')({ B3Report: R, B3RewardsClassDays: D }, { root }, String);
  };
  const body = (tool, att, aw) => draw(tool, one(att, aw)).split('<tbody>')[1];
  assert.match(body('attendance', undefined, { points: 3 }), /<b>—<\/b>.*title="Attendance not recorded">—</);
  assert.doesNotMatch(body('attendance', undefined, { points: 3 }), /✓|Absent</);
  assert.match(body('attendance', { status: 'present' }, undefined), /<b>0<\/b>.*✓/);
  assert.match(body('attendance', { status: 'absent' }, undefined), /<b>1<\/b>.*Absent/);
  assert.match(body('points', undefined, { points: 3 }), /<b>3 ★<\/b>.*3 ★/);
  assert.match(body('points', { status: 'present' }, { points: 0 }), /<b>0 ★<\/b>.*>0</);
  assert.match(body('points', { status: 'present' }, undefined), /<b>—<\/b>.*title="Points not recorded">—</);
});
