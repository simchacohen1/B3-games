const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../activity-history/core.js');

const who = { sid: 's1', name: 'Dovid', classId: 'c1', className: 'Class One' };
const people = { s1: { name: 'Dovid', classId: 'c1', className: 'Class One' }, s2: { name: 'Moshe', classId: 'c2', className: 'Class Two' } };

test('posuk attempts become one row per try with the report scoring', () => {
  const rows = C.posukRows(who, { '3_4': { a: { timestamp: 1000, hebrewScore: 90, translationScore: 80 }, b: { timestamp: 2000 } } });
  assert.equal(rows.length, 2);
  const a = rows.find(r => r.when === 1000);
  assert.equal(a.what, 'Perek 3:4');
  assert.equal(a.result, 'Reading 90% · Translation 80%');
  assert.equal(a.status, 'Scored');
  assert.equal(rows.find(r => r.when === 2000).status, 'Not scored yet');
});

test('chazara skips unsaved events and marks removed/rejected', () => {
  const rows = C.chazaraRows(who, {
    e1: { reviewApplied: true, perek: 1, posuk: 2, createdAt: 5, reviewNumber: 3, recorded: true, storagePath: 'x/y.webm' },
    e2: { reviewApplied: false, createdAt: 6 },
    e3: { reviewApplied: true, perek: 1, posuk: 3, createdAt: 7, teacherRejected: true }
  });
  assert.equal(rows.length, 2);
  assert.equal(rows.find(r => r.what === 'Perek 1:2').audioPath, 'x/y.webm');
  assert.equal(rows.find(r => r.what === 'Perek 1:3').status, 'Rejected');
});

test('shorashim, chayus and quiz rows', () => {
  assert.equal(C.shorashimRows(who, { cards: { k: { word: 'אמר', learnedAt: 9 }, n: {} } }).length, 1);
  const ch = C.chayusRows(who, { students: { s1: { days: { '2026-11-01': { level: 2, levelName: 'Strong', points: 3, minutes: 12 } } } } });
  assert.equal(ch[0].result, 'Level 2 · Strong · 3 points');
  const q = C.quizRows(who, { quizzes: [{ key: 'q', title: 'Quiz A', attempts: [{ status: 'completed', date: 4, correct: 8, total: 10, pct: 80 }, { status: 'not_started', date: 3 }] }] });
  assert.equal(q.length, 1);
  assert.equal(q[0].result, '8 / 10 (80%)');
});

test('reward rows: daily points, prize store, adjustments, rashi recordings only from requests', () => {
  const rows = C.rewardRows({
    dailyAwards: { s1: { c1: { '2026-11-02': { points: 3, savedAt: 100 } } } },
    pointRequests: {
      r1: { source: 'rashi-recording', rewardStudentId: 's1', classId: 'c1', status: 'approved', amount: 2, actualAmount: 2, createdAt: 50, reviewedAt: 60, reason: 'Recorded reading' },
      r2: { source: 'chazara', rewardStudentId: 's1', classId: 'c1', status: 'approved', amount: 1, createdAt: 70 }
    },
    pointAdjustments: { a1: { studentId: 's2', classId: 'c2', amount: -2, reason: 'Oops', createdAt: 80 } },
    redemptionsByStudent: { s1: { p1: { rewardId: 'w', cost: 20, requestedAt: 90, status: 'pending' } } },
    rewards: { w: { name: 'Pencil' } }
  }, people);
  const by = t => rows.filter(r => r.tool === t);
  assert.equal(by('daily')[0].result, '+3 ★');
  assert.equal(by('rashi').length, 1);
  assert.equal(by('rashi')[0].status, 'Approved');
  assert.equal(rows.filter(r => r.what === 'Recorded reading').length, 1);
  assert.equal(by('points')[0].result, '-2 ★');
  assert.equal(by('prize')[0].what, 'Pencil');
  assert.equal(by('prize')[0].status, 'Pending');
  assert.equal(rows.length, 4); /* chazara request is not duplicated here */
});

test('filters by student, class, tool and date range; newest first', () => {
  const day = s => new Date(s + 'T12:00:00').getTime();
  const rows = C.sortNewest([
    { id: '1', sid: 's1', student: 'A', classId: 'c1', tool: 'posuk', when: day('2026-11-01'), what: 'x', result: '', status: '' },
    { id: '2', sid: 's2', student: 'B', classId: 'c2', tool: 'chazara', when: day('2026-11-05'), what: 'y', result: '', status: '' },
    { id: '3', sid: 's1', student: 'A', classId: 'c1', tool: 'chazara', when: day('2026-11-09'), what: 'z', result: '', status: '' }
  ]);
  assert.deepEqual(rows.map(r => r.id), ['3', '2', '1']);
  assert.deepEqual(C.applyFilters(rows, { student: 's1' }).map(r => r.id), ['3', '1']);
  assert.deepEqual(C.applyFilters(rows, { classId: 'c2' }).map(r => r.id), ['2']);
  assert.deepEqual(C.applyFilters(rows, { tool: 'chazara' }).map(r => r.id), ['3', '2']);
  assert.deepEqual(C.applyFilters(rows, { from: '2026-11-05', to: '2026-11-05' }).map(r => r.id), ['2']);
  assert.deepEqual(C.applyFilters(rows, { from: '2026-11-02' }).map(r => r.id), ['3', '2']);
});

test('row links open the tool page on the class and student', () => {
  assert.equal(C.rowHref({ tool: 'chazara', classId: 'c 1', sid: 's1' }), 'chazara/teacher.html?class=c%201&student=s1');
  assert.equal(C.rowHref({ tool: 'daily', classId: 'c1', sid: 's1' }), 'student-rewards/teacher.html?tab=Daily%20Points&class=c1&student=s1');
});

test('reward rows match the Student Rewards id (b3_<hash>) to the real student id', () => {
  const root = {
    students: { b3_aaa: { name: 'Dovid', b3StudentId: 's1' }, b3_bbb: { name: 'Moshe' }, b3_ccc: { name: 'Nobody' } },
    dailyAwards: { b3_aaa: { c1: { '2026-11-02': { points: 2, savedAt: 5 } } } },
    pointRequests: { r1: { source: 'rashi-recording', rewardStudentId: 'b3_zzz', practiceStudentId: 's2', classId: 'c2', status: 'pending', amount: 2, createdAt: 9 } },
    pointAdjustments: { a1: { studentId: 'b3_bbb', classId: 'c2', amount: 3, createdAt: 8 } },
    redemptionsByStudent: { b3_aaa: { p1: { cost: 5, requestedAt: 7, status: 'pending' } }, b3_ccc: { p2: { cost: 5, requestedAt: 7 } } }
  };
  const rows = C.rewardRows(root, people);
  assert.deepEqual(rows.map(r => r.tool + ':' + r.sid).sort(), ['daily:s1', 'points:s2', 'prize:s1', 'rashi:s2']);
});

test('rashi: recorded readings from the server list, and a practice row from progress', () => {
  const list = { requests: [{ id: 'q1', studentId: 's1', studentName: 'Dovid', classId: 'c1', className: 'Class One', sectionLabel: 'Zayin 1', createdAt: 5, durationMs: 4000, audioUrl: 'u' }],
    recent: [{ id: 'q2', studentId: 's1', classId: 'c1', sectionLabel: 'Bet 2', createdAt: 3, gradedAt: 4, letterReview: { total: 10, missedCount: 2 } }] };
  const rows = C.rashiListRows(list, people);
  assert.equal(rows.length, 2);
  assert.equal(rows.find(r => r.id === 'rashi:q1').status, 'Waiting for grading');
  assert.equal(rows.find(r => r.id === 'rashi:q2').result, 'Reading 80%');
  const pr = C.rashiProgressRows(who, { lastActive: 99, currentUnitIndex: 2, units: { zayin_letter: { attempts: 10, correct: 9 } } });
  assert.equal(pr.length, 1);
  assert.equal(pr[0].what, 'Practice · unit 3 of 9');
  assert.equal(C.rashiProgressRows(who, null).length, 0);
});

test('shorashim cards show the real word and meaning, not the code', () => {
  const lookup = C.shorashimLookup(
    { shorashim: [{ id: 'custom1', front: 'שמר', english: 'guard' }] },
    [[{ id: 'chumash-vocab-l2-002', front: 'אָב', english: 'Father' }], [{ id: 'booklet-3rd-w03-2', front: 'א.מ.ר', english: 'say', bookletWeek: 3, bookletNumber: 2 }]]
  );
  const rows = C.shorashimRows(who, { cards: {
    a: { itemType: 'shorashim', itemId: 'chumash-vocab-l2-002', learnedAt: 3 },
    b: { itemType: 'shorashim', itemId: 'booklet-3rd-w03-2', learnedAt: 2 },
    c: { itemType: 'shorashim', itemId: 'custom1', learnedAt: 1 },
    d: { itemType: 'shorashim', itemId: 'booklet-3rd-w07-5', learnedAt: 0.5 }
  } }, lookup);
  const w = n => rows.find(r => r.when === n).what;
  assert.equal(w(3), 'אָב — Father (Chumash Vocab L2)');
  assert.equal(w(2), 'א.מ.ר — say (Booklet week 3 · #2)');
  assert.equal(w(1), 'שמר — guard');
  assert.equal(w(0.5), 'Booklet week 7 · #5'); /* word not found: still readable */
});

test('periods: today, yesterday, week (Sun-Sat), month', () => {
  const now = new Date('2026-11-25T10:00:00').getTime(); /* Wednesday */
  assert.deepEqual(C.periodRange('today', now), { from: '2026-11-25', to: '2026-11-25' });
  assert.deepEqual(C.periodRange('yesterday', now), { from: '2026-11-24', to: '2026-11-24' });
  assert.deepEqual(C.periodRange('week', now), { from: '2026-11-22', to: '2026-11-28' });
  assert.deepEqual(C.periodRange('month', now), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(C.periodRange('all', now), { from: '', to: '' });
});

test('tool totals, points, and the student by tool grid with weak/strong cells', () => {
  const rows = [
    { sid: 'a', tool: 'daily', points: 3 }, { sid: 'a', tool: 'daily', points: 2 }, { sid: 'a', tool: 'posuk' },
    { sid: 'b', tool: 'daily', points: 1 }, { sid: 'b', tool: 'prize', spent: 20 }
  ];
  const t = C.toolTotals(rows, ['daily', 'posuk', 'prize', 'quiz']);
  assert.deepEqual([t.daily.count, t.daily.points, t.daily.hasPoints], [3, 6, true]);
  assert.equal(t.posuk.hasPoints, false);
  assert.deepEqual([t.prize.spent, t.prize.hasSpent], [20, true]);
  assert.equal(t.quiz.count, 0);
  const g = C.toolGrid(rows, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], ['daily', 'posuk']);
  assert.deepEqual(g.rows.map(r => r.counts.daily), [2, 1, 0]);
  assert.deepEqual(g.rows.map(r => r.total), [3, 1, 0]);
  assert.equal(g.avg.daily, 1);
  assert.deepEqual([2, 1, 0].map(n => C.cellLevel(n, 1)), ['strong', 'strong', 'weak']);
  assert.equal(C.cellLevel(1, 3), 'weak');
  assert.equal(C.cellLevel(2, 3), 'mid');
  assert.equal(C.cellLevel(0, 0), 'weak');
});

test('points are carried on daily, chayus, adjustment and approved rashi rows', () => {
  const r = C.rewardRows({
    dailyAwards: { s1: { c1: { '2026-11-02': { points: 3, savedAt: 100 } } } },
    pointAdjustments: { a1: { studentId: 's1', classId: 'c1', amount: -2, createdAt: 80 } },
    redemptionsByStudent: { s1: { p1: { cost: 20, requestedAt: 90, status: 'rejected' } } }
  }, people);
  assert.equal(r.find(x => x.tool === 'daily').points, 3);
  assert.equal(r.find(x => x.tool === 'points').points, -2);
  assert.equal(r.find(x => x.tool === 'prize').spent, 0);
  const ch = C.chayusRows(who, { students: { s1: { days: { '2026-11-01': { level: 1, points: 4, minutes: 5 } } } } });
  assert.equal(ch[0].points, 4);
});

test('Daily Points and Teacher Points rows keep the email of the teacher who gave them (School usage report counts each teacher)', () => {
  const ppl = { s1: { name: 'Dovid', classId: 'c1', className: 'Class One', classNames: {} } };
  const rows = C.rewardRows({
    dailyAwards: { s1: { c1: { '2026-11-02': { points: 3, savedAt: 100, teacherEmail: 'rabbi.a@x.org' } } } },
    pointAdjustments: { a1: { studentId: 's1', classId: 'c1', amount: 2, reason: 'Good', createdAt: 80, teacherEmail: 'rabbi.b@x.org' }, a2: { studentId: 's1', classId: 'c1', amount: 1, createdAt: 81 } }
  }, ppl);
  assert.equal(rows.find(r => r.tool === 'daily').teacherEmail, 'rabbi.a@x.org');
  assert.deepEqual(rows.filter(r => r.tool === 'points').map(r => r.teacherEmail).sort(), ['rabbi.b@x.org', undefined].sort());
});

/* ---- One saved record = one row (made-up boys only) ---- */
const names = { c1: 'Class One', c2: 'Class Two' };
const inClass = (sid, id) => ({ sid, name: 'Boy ' + sid, classId: id, className: names[id] });
/* What the page does: read every class, then keep each saved record once. */
const load = (memberships, build, known) => C.oneRowPerRecord(memberships.flatMap(([sid, id]) => build(inClass(sid, id))), known || names);
const BOTH = [['s1', 'c1'], ['s1', 'c2']];

test('one saved try, chazara, Chayus day or practice of a boy in two classes is one row, with its points once', () => {
  const chayus = { students: { s1: { days: { '2026-11-01': { level: 2, levelName: 'Strong', points: 3, minutes: 12 } } } } };
  const rows = load(BOTH, w => [
    ...C.posukRows(w, { '3_4': { a: { timestamp: 1000, hebrewScore: 90 } } }),
    ...C.chazaraRows(w, { e1: { reviewApplied: true, perek: 1, posuk: 2, createdAt: 5 } }),
    ...C.chayusRows(w, chayus), ...C.rashiProgressRows(w, { lastActive: 9 })
  ]);
  assert.deepEqual(rows.map(r => r.tool).sort(), ['chayus', 'chazara', 'posuk', 'rashi']);
  const t = C.toolTotals(rows, ['chayus', 'posuk']);
  assert.deepEqual([t.chayus.count, t.chayus.points, t.posuk.count], [1, 3, 1]);
  const g = C.toolGrid(rows, [{ id: 's1', name: 'Boy' }], ['posuk', 'chazara', 'chayus', 'rashi']);
  assert.equal(g.rows[0].total, 4);
});

test('different tries stay different: same posuk, same time, same score, another posuk with the same try id, another boy', () => {
  const same = { timestamp: 1000, hebrewScore: 90 };
  const rows = load([...BOTH, ['s2', 'c1']], w => C.posukRows(w, { '3_4': { a: same, b: same }, '3_5': { a: same } }));
  assert.equal(rows.length, 6);
  assert.equal(rows.filter(r => r.sid === 's1').length, 3);
});

test('the class filter still lists the work in each of his classes, and the dates still narrow it', () => {
  const at = s => new Date(s + 'T12:00:00').getTime();
  const rows = load([...BOTH, ['s2', 'c2']], w => C.posukRows(w, { '3_4': { a: { timestamp: at('2026-11-05') }, b: { timestamp: at('2026-11-09') } } }));
  const n = f => C.applyFilters(rows, f).length;
  assert.deepEqual([n({}), n({ classId: 'c1' }), n({ classId: 'c2' }), n({ classId: 'c3' })], [4, 2, 4, 0]);
  assert.equal(n({ classId: 'c1', from: '2026-11-09', to: '2026-11-09' }), 1);
  assert.equal(n({ classId: 'c2', student: 's1', tool: 'posuk', to: '2026-11-05' }), 1);
});

test('the class is named only when known: saved with the work, or his one class; never guessed, never a class the viewer may not see', () => {
  const ev = saved => ({ e1: { reviewApplied: true, perek: 1, posuk: 2, createdAt: 5, ...(saved ? { workspaceClassId: saved } : {}) } });
  const one = (m, saved, known) => { const r = load(m, w => C.chazaraRows(w, ev(saved)), known); assert.equal(r.length, 1); return r[0]; };
  assert.equal(one(BOTH, 'c2').className, 'Class Two');
  assert.equal(one([...BOTH].reverse(), 'c2').className, 'Class Two', 'the order the classes load in does not matter');
  const none = one(BOTH, '');
  assert.equal(none.className, C.CLASS_NOT_KNOWN);
  assert.match(none.classNote, /not known here.*Class One, Class Two/);
  assert.equal(one([['s1', 'c1']], '').className, 'Class One');
  const hidden = one([['s1', 'c1']], 'secret-class', { c1: 'Class One' });
  assert.equal(hidden.className, C.CLASS_NOT_KNOWN);
  assert.doesNotMatch(hidden.className + hidden.classNote, /secret/);
});

test('work that belongs to one class stays separate for each class', () => {
  const quiz = { quizzes: [{ key: 'q', title: 'Quiz A', attempts: [{ launchId: 'L1', status: 'completed', date: 4, correct: 8, total: 10, pct: 80 }] }] };
  const cards = { cards: { k: { word: 'אמר', learnedAt: 9 } } };
  assert.equal(load(BOTH, w => C.quizRows(w, quiz, { L1: { classId: w.classId } })).length, 2);
  assert.equal(load(BOTH, w => C.shorashimRows(w, cards)).length, 2);
  /* B3 ET and B3 WT keep these in one place, so there it is one record. */
  assert.equal(load(BOTH, w => C.quizRows(w, quiz, { L1: {} })).length, 1);
  assert.equal(load(BOTH, w => C.shorashimRows(w, cards, null, true)).length, 1);
  const awards = C.rewardRows({ dailyAwards: { s1: { c1: { '2026-11-02': { points: 3, savedAt: 1 } }, c2: { '2026-11-02': { points: 3, savedAt: 1 } } } } }, { s1: { name: 'Boy', classId: 'c1', className: 'Class One' } });
  assert.equal(C.oneRowPerRecord(awards, names).length, 2);
});

test('the saved records are not changed, and the ids other reports use stay the same', () => {
  const saved = { '3_4': { a: { timestamp: 1000, hebrewScore: 90 } } }, before = JSON.stringify(saved);
  const raw = C.posukRows(inClass('s1', 'c1'), saved), copy = JSON.stringify(raw);
  C.oneRowPerRecord(raw, names);
  assert.equal(JSON.stringify(saved), before);
  assert.equal(JSON.stringify(raw), copy);
  assert.equal(raw[0].id, 'posuk:c1:s1:3_4/a');
});

test('work that could not be read is not known: only that boy, tool and class, and it does not pull the average down', () => {
  const un = C.unreadCheck([{ tool: 'posuk', sid: 'b', classId: 'c1' }]);
  assert.deepEqual([un('posuk', 'b', ''), un('posuk', 'b', 'c1'), un('posuk', '', 'c1')], [true, true, true]);
  assert.deepEqual([un('posuk', 'a', ''), un('chazara', 'b', ''), un('posuk', 'b', 'c2')], [false, false, false]);
  const studs = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], rows = [{ sid: 'a', tool: 'posuk' }, { sid: 'a', tool: 'posuk' }];
  assert.equal(C.toolGrid(rows, studs, ['posuk'], (t, s) => un(t, s, '')).avg.posuk, 2);
  assert.equal(C.toolGrid(rows, studs, ['posuk']).avg.posuk, 1);
});

test('the page keeps each saved record once, and a failed read is told apart from an empty one', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../activity-history/index.html'), 'utf8');
  assert.match(html, /H\.oneRowPerRecord\(allRows/);
  assert.match(html, /if\(v===undefined\)miss\(tool,\[id\]\)/);
  assert.match(html, /This is not known, not zero/);
  assert.doesNotMatch(html, /Everything students did in every tool/);
});
