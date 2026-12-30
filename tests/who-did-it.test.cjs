// "Who did it?" grid on the teacher's Assignments page (assignment-center/who-did-it.js).
// The cells must come from the page's own status rules (run here straight from teacher.html), never claim
// missing for work that is not due, not given or not known, keep Absent and Excused apart, and leave
// them out of the totals. Looking at the grid must never save anything.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'assignment-center');
const html = fs.readFileSync(path.join(dir, 'teacher.html'), 'utf8').replace(/\r\n/g, '\n');
const WD = require(path.join(dir, 'who-did-it.js'));

// The page's real status rules, taken line by line from teacher.html.
function pageRules() {
  const names = ['pubOf', 'givenAt', 'excusedOf', 'isPastDue', 'sentWork', 'isWaiting', 'trackOf', 'kindOf', 'isOverdue'];
  const src = [];
  for (const v of ['STATUS_TEXT', 'EXCUSE_TEXT']) {
    const m = html.match(new RegExp('^var ' + v + '=[^\\n]*$', 'm'));
    assert.ok(m, v + ' is in teacher.html'); src.push(m[0]);
  }
  for (const n of names) {
    const m = html.match(new RegExp('^function ' + n + '\\([^\\n]*$', 'm'));
    assert.ok(m, n + '() is in teacher.html'); src.push(m[0]);
  }
  const ctx = {
    H: { handIns: (s) => ({ files: (s.files || []), messages: (s.messages || []) }) },
    HI: { doneCount: (items, done) => items.filter((i) => done && done[i.id]).length },
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(src.join('\n') + '\nthis.R={' + names.map((n) => n + ':' + n).join(',') + '};', ctx);
  const R = ctx.R;
  return { R, rules: { kindOf: R.kindOf, isOverdue: R.isOverdue, isPastDue: R.isPastDue, excusedOf: R.excusedOf, doneCount: ctx.HI.doneCount } };
}
const { R, rules } = pageRules();
const DAY = 86400000, now = Date.now();
const two = [{ id: 'i1', type: 'note' }, { id: 'i2', type: 'note' }];
function A(extra) { return Object.assign({ id: 'a', title: 'Chumash', assignedAt: now - 3 * DAY, dueAt: now + DAY, students: {} }, extra); }
const kind = (a, s) => WD.cellOf(a, s, rules);

test('Done only when the page itself says done', () => {
  assert.deepStrictEqual(kind(A(), { status: 'approved' }), { kind: 'done', late: false });
});

test('handed in and waiting for the check is its own mark, never Done', () => {
  assert.strictEqual(kind(A(), { status: 'submitted' }).kind, 'waiting');
  assert.strictEqual(kind(A({ dueAt: now - DAY }), { status: 'submitted' }).kind, 'waiting', 'handed in late is still waiting, not missing');
});

test('past due and not done is Missing; not due yet is never Missing', () => {
  assert.strictEqual(kind(A({ dueAt: now - DAY }), { status: 'assigned' }).kind, 'missing');
  assert.strictEqual(kind(A({ dueAt: now + DAY }), { status: 'assigned' }).kind, 'notdue');
  assert.strictEqual(kind(A({ dueAt: null }), { status: 'in_progress' }).kind, 'notdue', 'no due date: never missing');
  assert.strictEqual(kind(A({ dueAt: null }), { status: 'assigned', late: true }).kind, 'missing', 'the server’s own late flag counts');
});

test('partly done only when some, not all, of several parts are done; past due stays marked', () => {
  assert.deepStrictEqual(kind(A({ items: two }), { status: 'in_progress', itemsDone: { i1: 1 } }), { kind: 'partial', late: false });
  assert.deepStrictEqual(kind(A({ items: two, dueAt: now - DAY }), { status: 'in_progress', itemsDone: { i1: 1 } }), { kind: 'partial', late: true });
  assert.strictEqual(kind(A({ items: [two[0]] }), { status: 'in_progress', itemsDone: {} }).kind, 'notdue', 'one part: no partial');
});

test('sent back is its own mark', () => {
  assert.strictEqual(kind(A(), { status: 'returned' }).kind, 'returned');
  assert.deepStrictEqual(kind(A({ dueAt: now - DAY }), { status: 'returned' }), { kind: 'returned', late: true });
});

test('Absent and Excused stay apart, are never missing, and follow the page (work handed in still waits)', () => {
  assert.strictEqual(kind(A({ dueAt: now - DAY }), { status: 'assigned', excused: 'absent' }).kind, 'absent');
  assert.strictEqual(kind(A({ dueAt: now - DAY }), { status: 'assigned', excused: 'excused' }).kind, 'excused');
  assert.strictEqual(kind(A(), { status: 'submitted', excused: 'absent' }).kind, 'waiting');
  assert.strictEqual(kind(A(), { status: 'approved', excused: 'excused' }).kind, 'done');
});

test('not given to him and not known are never missing', () => {
  assert.strictEqual(kind(A({ dueAt: now - DAY }), undefined).kind, 'none');
  assert.strictEqual(kind(A({ dueAt: now - DAY }), { status: 'mystery' }).kind, 'unknown');
  assert.strictEqual(kind(A({ dueAt: now - DAY }), 'bad').kind, 'unknown');
});

test('totals: Done x/y leaves out Absent, Excused, not given and not known; not due still counts', () => {
  const a1 = A({ id: 'a1', title: 'One', assignedAt: now - 5 * DAY, dueAt: now - DAY, students: {
    s1: { name: 'Avi', status: 'approved' }, s2: { name: 'Beni', status: 'assigned' }, s3: { name: 'Chaim', status: 'assigned', excused: 'absent' } } });
  const a2 = A({ id: 'a2', title: 'Two', assignedAt: now - 2 * DAY, dueAt: now + DAY, students: {
    s1: { name: 'Avi', status: 'assigned' }, s2: { name: 'Beni', status: 'submitted' }, s3: { name: 'Chaim', status: 'weird' } } });
  const g = WD.build({ students: { s1: { name: 'Avi' }, s2: { name: 'Beni' }, s3: { name: 'Chaim' }, s4: { name: 'Dovid' } }, assignments: [a2, a1], givenAt: R.givenAt, rules });
  assert.deepStrictEqual(g.columns.map((c) => c.a.id), ['a1', 'a2'], 'oldest on the left');
  const row = (n) => g.rows.find((r) => r.name === n);
  assert.deepStrictEqual(row('Avi').cells.map((c) => c.kind), ['done', 'notdue']);
  assert.strictEqual(WD.totalText(row('Avi').tally), '1/2');
  assert.deepStrictEqual(row('Beni').cells.map((c) => c.kind), ['missing', 'waiting']);
  assert.strictEqual(WD.totalText(row('Beni').tally), '0/2');
  assert.deepStrictEqual(row('Chaim').cells.map((c) => c.kind), ['absent', 'unknown']);
  assert.strictEqual(WD.totalText(row('Chaim').tally), '—', 'nothing counted for him');
  assert.deepStrictEqual(row('Dovid').cells.map((c) => c.kind), ['none', 'none'], 'on the class list, given nothing');
  assert.strictEqual(WD.totalText(g.colTally[0]), '1/2', 'One: Avi done, Beni missing, Chaim absent left out');
  assert.strictEqual(WD.totalText(g.total), '1/4');
});

test('a boy who appears only in an assignment still gets a row; names sorted', () => {
  const a = A({ students: { x: { name: 'Zalman', status: 'approved' } } });
  const g = WD.build({ students: { s1: { name: 'Avi' } }, assignments: [a], givenAt: R.givenAt, rules });
  assert.deepStrictEqual(g.rows.map((r) => r.name), ['Avi', 'Zalman']);
});

test('date headings use New York days', () => {
  const ms = Date.UTC(2026, 11, 29, 3, 0); // 10 pm Dec 28 in New York
  assert.strictEqual(WD.dayKey(ms), '2026-12-28');
  assert.match(WD.dayLabel(ms), /Dec 28/);
});

test('only the columns that fit: newest by default, Earlier/Later stay inside the list', () => {
  assert.deepStrictEqual(WD.page(10, 4, null), { start: 6, end: 10, per: 4 });
  assert.deepStrictEqual(WD.page(10, 4, 0), { start: 0, end: 4, per: 4 });
  assert.deepStrictEqual(WD.page(10, 4, 99), { start: 6, end: 10, per: 4 });
  assert.deepStrictEqual(WD.page(3, 4, null), { start: 0, end: 3, per: 4 });
});

test('teacher.html: Who did it? opens first for a teacher who never picked; a picked view is remembered', () => {
  assert.match(html, /<div class="view-switch"[^>]*><button class="sec on" id="viewMatrix" aria-pressed="true">Who did it\?<\/button><button class="sec" id="viewAssignments" aria-pressed="false">By assignment<\/button><button class="sec" id="viewStudents"/);
  assert.match(html, /reportView:savedView\(\)/);
  assert.match(html, /\$\('viewMatrix'\)\.onclick=function\(\)\{pickView\('matrix'\)/);
  assert.match(html, /\$\('viewAssignments'\)\.onclick=function\(\)\{pickView\('assignments'\)/);
  const src = html.match(/function savedView\(\)\{.*?\}\}/)[0];
  const run = (stored, broken) => {
    const store = { getItem: (k) => { if (broken) throw new Error('blocked'); return k === 'hwReportView' ? stored : null; } };
    return vm.runInNewContext(src + ';savedView()', { localStorage: store });
  };
  assert.strictEqual(run(null), 'matrix', 'never picked: Who did it?');
  assert.strictEqual(run('assignments'), 'assignments', 'picked By assignment: kept');
  assert.strictEqual(run('students'), 'students', 'picked By boy: kept');
  assert.strictEqual(run('matrix'), 'matrix');
  assert.strictEqual(run('junk'), 'matrix', 'unknown value: Who did it?');
  assert.strictEqual(run(null, true), 'matrix', 'storage blocked: Who did it?');
});

function fnBody(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  const next = html.indexOf('\nfunction ', start + 10);
  return html.slice(start, next);
}

test('looking at the grid saves nothing: no server call in the grid, the cell opener or the panel navigation', () => {
  for (const n of ['matrixData', 'renderMatrix', 'restoreMatrixScroll', 'openMatrixCell', 'matrixNav', 'assignmentFacts']) {
    assert.doesNotMatch(fnBody(n), /\bapi\(|H\.call\(|fetch\(/, n + ' must not call the server');
  }
});

test('a cell opens that boy’s real work on that assignment (the existing panel), a name opens his page', () => {
  const r = fnBody('renderMatrix');
  assert.match(r, /openMatrixCell\(c\.a\.id,r\.id\)/);
  assert.match(r, /openStudent\(r\.id\)/);
  assert.match(fnBody('openMatrixCell'), /state\.sel=\{kind:'boy',aid:aid,sid:sid\}/);
  assert.match(fnBody('renderSide'), /boyPanel\(a,sel\.sid\)/);
  assert.match(r, /k==='none'\)\{var sp=el\('span'/, 'not given: nothing to open');
});

test('closing the details keeps the class, days and grid position', () => {
  assert.match(fnBody('matrixNav'), /state\.sel=null;renderReports\(\)/);
  assert.match(html, /if\(matrix\)restoreMatrixScroll\(\)/);
  assert.match(fnBody('renderMatrix'), /wrap\.onscroll=function\(\)\{state\.matrixScroll=/);
});

test('a boy’s page filters by the same marks as the grid', () => {
  const d = fnBody('renderStudentDetail');
  assert.match(d, /WD\.cellOf\(a,a\.students\[id\],WD_RULES\)/);
  assert.match(d, /studentStatusFilter/);
});
