'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../school-usage/core.js');

const T = ms => new Date(2026, 11, 1, 12).getTime() + ms; /* 1 Dec 2026 */
const row = (sid, tool, when, result) => ({ id: tool + sid + when, sid, tool, when, what: 'x' + when, result: result || '', classId: 'c1' });
const schools = { s1: { name: 'School One' }, s2: { name: 'School Two' } };
const classes = [
  { id: 'c1', name: '3rd Grade A', schoolId: 's1', studentIds: ['a', 'b'] },
  { id: 'c2', name: 'Kita Dalet', schoolId: 's1', studentIds: ['c'] },
  { id: 'c3', name: 'ET', schoolId: 's2', studentIds: ['d'] },
  { id: 'c4', name: 'Stray', schoolId: 'gone', studentIds: ['e'] }
];
const students = { a: { name: 'Alef' }, b: { name: 'Bet' }, c: { name: '=Gimel' }, d: { name: 'Dalet, Jr' }, e: { name: 'Hey' } };
const teachers = [{ id: 't1', name: 'Mr T', schoolId: 's1', classIds: ['c1', 'c2'] }, { id: 't2', name: 'Mr Idle', schoolId: 's2', classIds: ['c3'] }];

test('gradeOf reads the grade out of the class name', () => {
  assert.equal(U.gradeOf('3rd Grade A'), 'Grade 3');
  assert.equal(U.gradeOf('Grade 4 Boys'), 'Grade 4');
  assert.equal(U.gradeOf('Fifth grade'), 'Grade 5');
  assert.equal(U.gradeOf('Kita Gimmel'), 'Grade 3');
  assert.equal(U.gradeOf('Kindergarten'), 'Kindergarten');
  assert.equal(U.gradeOf('ET'), U.NO_GRADE);
  assert.equal(U.gradeOf(''), U.NO_GRADE);
});

test('periods: last week is the Sunday to Saturday before this week', () => {
  const now = new Date(2026, 11, 3, 10).getTime(); /* Thursday 3 Dec 2026 */
  assert.deepEqual(U.periodRange('week', now), { from: '2026-11-29', to: '2026-12-05' });
  assert.deepEqual(U.periodRange('lastweek', now), { from: '2026-11-22', to: '2026-11-28' });
  assert.deepEqual(U.periodRange('month', now), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(U.periodRange('custom', now, { from: '2026-01-01', to: '2026-01-31' }), { from: '2026-01-01', to: '2026-01-31' });
});

const rows = [
  row('a', 'posuk', T(0), 'Reading 90% · Questions 80%'),
  row('a', 'posuk', T(1000), 'Reading 70%'),
  row('a', 'quiz', T(2000)),
  row('c', 'shorashim', T(3000)),
  row('b', 'posuk', new Date(2026, 5, 1).getTime()) /* long ago: outside the period */
];
const report = U.buildReport({ schools, classes, students, teachers, rows, from: '2026-12-01', to: '2026-12-31' });

test('school, grade and class numbers: active vs total, activities, tools', () => {
  const s1 = report.schools.find(s => s.id === 's1');
  assert.equal(s1.total, 3);
  assert.equal(s1.active, 2);
  assert.equal(s1.activities, 5); /* posuk x2, chidon x1, quiz, shorashim */
  const g3 = s1.grades.find(g => g.grade === 'Grade 3');
  assert.equal(g3.total, 2);
  assert.equal(g3.active, 1);
  const c1 = g3.classes[0];
  assert.deepEqual(c1.tools.sort(), ['chidon', 'posuk', 'quiz']);
  assert.equal(c1.counts.posuk, 2);
  assert.equal(c1.counts.chidon, 1);
});

test('classes with no activity in the period are flagged', () => {
  const s2 = report.schools.find(s => s.id === 's2');
  assert.equal(s2.noActivity, true);
  assert.equal(s2.grades[0].classes[0].noActivity, true);
  assert.equal(report.totals.inactiveClasses, 2); /* ET and Stray */
});

test('a class whose school is missing is listed under "No school assigned", last', () => {
  const last = report.schools[report.schools.length - 1];
  assert.equal(last.name, 'No school assigned');
});

test('teachers: what the students in their classes did; an idle teacher is flagged', () => {
  const t1 = report.teachers.find(t => t.id === 't1'), t2 = report.teachers.find(t => t.id === 't2');
  assert.equal(t1.activities, 5);
  assert.equal(t1.active, 2);
  assert.equal(t1.noActivity, false);
  assert.equal(t2.noActivity, true);
});

test('most and least used tools, and tools nobody used', () => {
  assert.equal(report.mostUsed[0].id, 'posuk');
  assert.ok(report.unusedTools.some(t => t.id === 'rashi'));
  assert.equal(report.leastUsed[0].count, 0);
});

test('a student in two classes is counted once and listed once with both classes', () => {
  const two = U.buildReport({
    schools, students, teachers: [], from: '', to: '',
    classes: [{ id: 'c1', name: 'A', schoolId: 's1', studentIds: ['a'] }, { id: 'c2', name: 'B', schoolId: 's1', studentIds: ['a'] }],
    rows: [row('a', 'quiz', T(0)), { ...row('a', 'quiz', T(0)), classId: 'c2' }]
  });
  assert.equal(two.totals.activities, 1);
  assert.equal(two.students.length, 1);
  assert.equal(two.students[0].classes, 'A / B');
  assert.equal(two.schools[0].total, 1);
});

test('student list: last active is all-time, period count is for the period', () => {
  const b = report.students.find(s => s.sid === 'b');
  assert.equal(b.activities, 0);
  assert.equal(b.lastActive, new Date(2026, 5, 1).getTime());
});

test('report holds no student names at school, grade, class or teacher level', () => {
  const text = JSON.stringify([report.schools, report.teachers]);
  ['Alef', 'Bet', 'Gimel', 'Dalet, Jr', 'Hey'].forEach(n => assert.ok(!text.includes(n), n));
});

test('CSV: header, BOM, quoting, and formula-looking names stay text', () => {
  const csv = U.studentsCsv(report);
  assert.ok(csv.startsWith('﻿Student,School,Grade,Class,Tools used,Activities in period,Last active'));
  assert.match(csv, /"Dalet, Jr"/);
  assert.match(csv, /'=Gimel/);
  assert.equal(csv.trim().split('\r\n').length, 1 + report.students.length);
});

test('owner sidebar links the report; the page itself checks for the verified owner and only reads', () => {
  const fs = require('node:fs'), path = require('node:path');
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const S = require('../owner-sidebar.js');
  assert.ok(S.BASE_ITEMS.some(i => i.id === 'school-usage' && /school-usage\/index\.html/.test(i.href)));
  const page = read('school-usage/index.html');
  assert.match(page, /B3OwnerTeacherView\.isOwnerUser\(u\)/);
  assert.match(page, /Download Excel\/CSV/);
  assert.doesNotMatch(page, /ref\([^)]*\)\.(set|update|remove|push|transaction)\(/, 'the report never writes');
  const home = read('teacher-home.html');
  assert.equal((home.match(/school-usage\/index\.html/g) || []).length, 1, 'one link, in the principal summary only');
  assert.match(home, /principal\?'<p><b>Supervised teachers:<\/b>[^]*?school-usage\/index\.html[^]*?':""/, 'the link sits inside the principal-only summary');
  assert.match(page, /accountType==='principal'/);
  assert.match(page, /isOwner=!!\(u&&/);
});

/* ---- usage log: Class Pointer lessons, Class Activities opens, games ---- */
const ev = (tool, by, classId, ms, game) => ({ tool, by, classId, at: T(ms), game });
const usage = [
  ev('class-pointer', 't1', 'c1', 0), ev('class-pointer', 't1', 'c1', 5000), ev('class-pointer', 't1', 'c2', 6000),
  ev('class-activities', 't1', 'c1', 7000), ev('class-activities', 'a', 'c1', 8000),
  ev('game', 'a', 'c1', 9000, 'game-show'), ev('game', 'b', 'c1', 9500, 'gematria'),
  ev('game', 'zzz', 'c1', 9600, 'gematria'),            /* not a listed student: not counted */
  ev('class-pointer', 'owner', 'c1', 9700),             /* not a listed teacher: not counted */
  ev('game', 'd', 'c3', 20 * 86400000, 'game-show')     /* later in the month */
];
test('usage log events are counted as Class Pointer lessons, Class Activities opens and games', () => {
  const r = U.buildReport({ schools, classes, students, teachers, rows: [], usage });
  const total = id => r.tools.find(t => t.id === id).count;
  assert.equal(total('pointer'), 3);
  assert.equal(total('classact'), 2);
  assert.equal(total('games'), 3);
  assert.equal(r.usageSince, T(0));
  const c1 = r.schools.find(s => s.id === 's1').grades.flatMap(g => g.classes).find(c => c.id === 'c1');
  assert.equal(c1.counts.pointer, 2); assert.equal(c1.counts.classact, 2); assert.equal(c1.counts.games, 2);
  assert.equal(c1.active, 2, 'students who played a game are active');
  const t1 = r.teachers.find(t => t.id === 't1');
  assert.equal(t1.counts.pointer, 3); assert.equal(t1.counts.classact, 2, 'the student open in his class plus his own');
  const a = r.students.find(s => s.sid === 'a');
  assert.equal(a.counts.games, 1); assert.equal(a.counts.classact, 1);
  assert.ok(a.tools.includes('games'));
});
test('usage log counts respect the period and nothing breaks with no usage', () => {
  const week = U.buildReport({ schools, classes, students, teachers, rows: [], usage, from: '2026-12-01', to: '2026-12-02' });
  assert.equal(week.tools.find(t => t.id === 'games').count, 2, 'the game 20 days later is outside the period');
  const none = U.buildReport({ schools, classes, students, teachers, rows: [] });
  assert.equal(none.usageSince, 0); assert.equal(none.tools.find(t => t.id === 'pointer').count, 0);
  assert.deepEqual(U.NOT_RECORDED, []);
});
