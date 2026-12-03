'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../school-usage/core.js');
const P = require('../school-usage/progress.js');

const NOW = new Date(2026, 11, 3, 12).getTime();           /* Thursday 3 Dec 2026 */
const WEEK = 7 * 86400000;
const at = weeksAgo => NOW - weeksAgo * WEEK;
const q = (sid, pct, when) => ({ id: 'q' + sid + when, sid, tool: 'quiz', when, what: 'Quiz', result: '8 / 10 (' + pct + '%)', status: 'Completed' });
const pk = (sid, res, when) => ({ id: 'p' + sid + when + res, sid, tool: 'posuk', when, what: 'P', result: res, status: 'Scored' });

test('grade is read from B + number at the start of the class name', () => {
  assert.equal(U.gradeOf('B3 ET'), 'Grade 3');
  assert.equal(U.gradeOf('B5 ET Morning'), 'Grade 5');
  assert.equal(U.gradeOf('B8 ET2'), 'Grade 8');
  assert.equal(U.gradeOf('b10 WT'), 'Grade 10');
  assert.equal(U.gradeOf('Bar Mitzvah'), U.NO_GRADE);
  assert.equal(U.gradeOf('ET'), U.NO_GRADE);
});

test('scores are taken from the Activity History rows', () => {
  assert.deepEqual(P.scoresOfRow(q('a', 80, 1)), [{ tool: 'quiz', value: 80 }]);
  assert.deepEqual(P.scoresOfRow(pk('a', 'Reading 90% · Translation 70% · Questions 60%', 1)), [{ tool: 'posuk', value: 80 }, { tool: 'chidon', value: 60 }]);
  assert.deepEqual(P.scoresOfRow({ tool: 'rashi', status: 'Graded', result: 'Reading 75% · 12 sec' }), [{ tool: 'rashi', value: 75 }]);
  assert.deepEqual(P.scoresOfRow({ tool: 'rashi', status: 'Latest practice', result: '80% over 20 answers (all time)' }), []);
  assert.deepEqual(P.scoresOfRow({ tool: 'shorashim', status: 'Learned', result: 'Card learned' }), [{ tool: 'shorashim', value: 1 }]);
  assert.deepEqual(P.scoresOfRow({ tool: 'quiz', status: 'In progress', result: '3 of 10 answered' }), []);
});

test('trend: improving, flat, dropping, too little data', () => {
  assert.equal(P.trendOf([60, 62, 70, 80, null, 85], 'score'), 'improving');
  assert.equal(P.trendOf([80, 80, 82, 81], 'score'), 'flat');
  assert.equal(P.trendOf([90, 88, 70, 60], 'score'), 'dropping');
  assert.equal(P.trendOf([null, null, 80, null], 'score'), 'notenough');
});

function fixture() {
  const sids = ['a', 'b', 'c', 'd'], rows = [];
  /* a: improving quiz scores over weeks, strong. b: low scores. c: good but silent for a month. d: never did anything. */
  [[5, 60], [4, 65], [3, 70], [2, 85], [1, 90], [0, 95]].forEach(([w, s]) => rows.push(q('a', s, at(w))));
  [[5, 40], [3, 45], [1, 50]].forEach(([w, s]) => rows.push(q('b', s, at(w))));
  rows.push(q('c', 90, at(5)), q('c', 92, at(4)));
  return {
    schools: { s1: { name: 'School One' } },
    classes: [
      { id: 'c1', name: 'B3 ET', schoolId: 's1', studentIds: sids },
      { id: 'c2', name: 'B3 ET2', schoolId: 's1', studentIds: ['x'] },
      { id: 'c3', name: 'B5 ET', schoolId: 's1', studentIds: ['y'] }
    ],
    students: { a: { name: 'Alef' }, b: { name: 'Bet' }, c: { name: 'Gimel' }, d: { name: 'Dalet' }, x: { name: 'X' }, y: { name: 'Y' } },
    rows, now: NOW
  };
}

test('class averages, trend and the "too little data" mark', () => {
  const p = P.build(fixture());
  const c1 = p.classes.find(c => c.id === 'c1');
  assert.equal(c1.tooLittle, false);
  assert.equal(c1.tools.quiz.n, 11);
  assert.equal(c1.tools.quiz.enough, true);
  assert.equal(c1.tools.chidon.trend, 'notenough');
  assert.equal(c1.tools.chidon.enough, false);
  assert.ok(c1.tools.quiz.avg > 60 && c1.tools.quiz.avg < 80);
  assert.equal(p.classes.find(c => c.id === 'c2').tooLittle, true);
  assert.equal(p.classes.find(c => c.id === 'c3').tooLittle, true);
});

test('classes of the same grade sit together; grades are ordered', () => {
  const p = P.build(fixture());
  assert.deepEqual(p.grades.map(g => g.grade), ['Grade 3', 'Grade 5']);
  assert.deepEqual(p.grades[0].classes.map(c => c.name), ['B3 ET', 'B3 ET2']);
});

test('students: averages, strengths, weak spots and who is falling behind', () => {
  const c1 = P.build(fixture()).classes.find(c => c.id === 'c1');
  const by = id => c1.students.find(s => s.sid === id);
  assert.equal(by('a').behind, false);
  assert.deepEqual(by('a').strengths, ['quiz'].filter(() => by('a').tools.quiz.avg >= 85));
  assert.equal(by('b').behind, true);
  assert.ok(by('b').reasons.includes('Low scores'));
  assert.deepEqual(by('b').weak, ['quiz']);
  assert.equal(by('c').behind, true);
  assert.match(by('c').reasons.join(), /No activity for \d+ days/);
  assert.deepEqual(by('d').reasons, ['No activity at all']);
  assert.equal(c1.behind, 3);
  assert.ok(c1.students[0].behind, 'students falling behind are listed first');
});

test('window is six weeks: older results are ignored for averages but still count as last active', () => {
  const f = fixture();
  f.rows.push(q('d', 10, at(10)));
  const d = P.build(f).classes[0].students.find(s => s.sid === 'd');
  assert.equal(d.tools.quiz.n, 0);
  assert.equal(d.overall, null);
  assert.match(d.reasons.join(), /No activity for/);
});

test('CSV downloads: students and classes', () => {
  const p = P.build(fixture());
  const s = P.studentsCsv(p), c = P.classesCsv(p);
  assert.ok(s.startsWith('﻿School,Grade,Class,Student'));
  assert.equal(s.trim().split('\r\n').length, 1 + 6);
  assert.match(s, /No activity at all/);
  assert.ok(c.startsWith('﻿School,Grade,Class,Students'));
  assert.match(c, /No - too little data/);
  assert.match(c, /Improving|Flat|Dropping/);
});
