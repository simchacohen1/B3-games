'use strict';
// Weekly Quiz teacher page redesign (mockup docs/weekly-quiz-mockup.png): three sections, a bottom action bar, a "More" panel,
// the shared class choice, and nothing removed. These checks keep a later change from silently undoing it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('weekly-quiz/teacher.html');
const live = html.slice(html.indexOf('<section id="panelLive"'), html.indexOf('<!-- make-up dialog -->'));
const between = (src, a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));

test('the Live Class page has the three numbered sections in order', () => {
  const i1 = live.indexOf('1. Setup &amp; Controls'), i2 = live.indexOf('2. Current Question'), i3 = live.indexOf('3. Live Student Responses');
  assert.ok(i1 > 0 && i2 > i1 && i3 > i2);
  assert.ok(live.indexOf('id="liveBar"') > i3, 'the action bar comes after the three sections');
});

test('the bottom action bar holds Score & review, Make-up, Show on Zoom, Send marks to Nigri and End quiz', () => {
  const bar = live.slice(live.indexOf('id="liveBar"'));
  for (const id of ['scoreReleaseBtn', 'zoomBtn', 'nigriMarksBtn']) assert.match(bar, new RegExp('id="' + id + '"'));
  assert.match(bar, /onclick="openMakeupDialog\(\)"/);
  assert.match(bar, /onclick="stopLaunch\(\)"/);
  assert.match(bar, /onclick="sendQuizMarksToNigri\(\)"/);
  // the Nigri flow's own elements stay (sign-in link slot, status line, summary tiles)
  assert.match(bar, /data-nigri-connect="link"/);
  assert.match(bar, /id="nigriMarksStatus"/);
  assert.match(bar, /id="liveSummary"/);
});

test('Settings, Move everyone and One student live in the More panel; the rest of section 1 stays outside it', () => {
  const more = between(live, '<details class="wq-more"', '</details>');
  for (const needle of ['id="liveSettings"', 'Move everyone', 'id="moveAllSelect"', 'id="nextAllBtn"', 'One student', 'id="moveOneStudent"', 'id="moveOneSelect"', 'moveOneStudent()', 'moveEveryone()', 'nextForEveryone()']) {
    assert.ok(more.includes(needle), 'More panel has ' + needle);
  }
  const setup = between(live, '1. Setup &amp; Controls', '2. Current Question').replace(more, '');
  for (const needle of ['id="runSelect"', 'id="liveQuizTitle"', 'id="liveStatus"', 'id="liveLinkBox"', 'copyStudentLink()', 'setAllOpen(true)', 'setAllOpen(false)']) {
    assert.ok(setup.includes(needle), 'section 1 has ' + needle);
  }
  assert.ok(!setup.includes('id="liveSettings"') && !setup.includes('moveEveryone()'));
});

test('the current-question controls are all still there', () => {
  const q = between(live, '2. Current Question', '3. Live Student Responses');
  for (const needle of ['prevQuestion()', 'id="openBtn"', 'id="lockBtn"', 'id="revealBtn"', 'nextQuestion()', 'id="questionStrip"', 'id="liveQtext"', 'id="liveQDetail"', 'id="liveAnswer"', 'id="liveCountdown"', 'id="liveQnum"', 'id="liveQState"']) {
    assert.ok(q.includes(needle), 'section 2 has ' + needle);
  }
});

test('the class is the shared class choice: no page-local class picker, the class is only shown', () => {
  assert.ok(!html.includes('id="liveClassSelect"'));
  assert.match(html, /id="liveClassTag"/);
  const control = read('weekly-quiz/teacher-control.js');
  assert.ok(!control.includes('changeLiveClass'));
  assert.match(control, /function fillLiveClassSelect\(\) \{ const t = byId\('liveClassTag'\); if \(t\) t\.textContent = classLabel\(liveClassId\); \}/);
  // the page itself still loads the shared class gate and opens on the class named by it
  assert.match(html, /class-confirm-gate\.js/);
  assert.match(html, /window\.B3ClassGate\.(requireInUrl|choose)/);
});

test('every page script still parses, and the stylesheet is linked', () => {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  assert.ok(scripts.length);
  for (const s of scripts) new vm.Script(s);
  for (const f of ['teacher-control.js', 'teacher-live.js']) new vm.Script(read('weekly-quiz/' + f));
  assert.match(html, /teacher-live-dashboard\.css\?v=/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'weekly-quiz', 'teacher-live-dashboard.css')));
});

test('the live table is redrawn on realtime answers and on a short timer (a few seconds, not a minute)', () => {
  const control = read('weekly-quiz/teacher-control.js'), liveJs = read('weekly-quiz/teacher-live.js');
  assert.match(control, /liveResponseRef\.on\('value', s => \{ liveResponses = s\.val\(\) \|\| \{\}; allResponses\[id\] = liveResponses; renderLiveGrid\(\)/);
  const m = liveJs.match(/renderLiveGrid\(\); \}, (\d+)\);/);
  assert.ok(m && Number(m[1]) <= 5000, 'timer redraw is 5 s or faster');
});

// ---- behaviour: run the real teacher-control.js with a small fake page ----
function pageWith() {
  const els = {};
  const byId = id => els[id] || (els[id] = { id, innerHTML: '', textContent: '', value: '', classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } } });
  const ctx = {
    console, Date, Math, Object, Number, String, Array, JSON, setTimeout, byId, firebase: { database: { ServerValue: { TIMESTAMP: 1 } } },
    esc: s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), asArray: v => Array.isArray(v) ? v : Object.values(v || {}),
    CLASS_SPACE: false, WQ_CLASS: 'et', roster: {}, CLASS_ROSTERS: { et: { label: 'B3 ET', students: ['a', 'b'] } }, giveRosterCache: {},
    isHiddenStudent: () => false, studentAssignmentQueue: {}, completions: {}, allLaunches: {}, allResponses: {}, activeLaunchByClass: {},
    liveClassId: 'et', activeLaunchId: 'L1', liveLaunch: null, liveResponses: {}, currentQ: 0, nigriMarkSent: () => null,
    WQTypes: { fmtPoints: n => String(n), pointsOf: r => Number(r.points) || 0 },
    WQMarks: { isPending: r => !!r.pending, markOf: (n, resp) => { let pts = 0, ans = 0; Object.values(resp || {}).forEach(r => { ans++; pts += Number(r.points) || 0; }); return { points: pts, answered: ans, pending: 0, total: n, pct: n ? Math.round(pts / n * 100) : 0 }; } },
    document: { getElementById: () => null, querySelectorAll: () => [] },
  };
  ctx.roster = { a: { name: 'Arik' }, b: { name: 'Moshe' } };
  vm.createContext(ctx);
  vm.runInContext(read('weekly-quiz/teacher-control.js'), ctx);
  vm.runInContext("liveLaunch = { classId: 'et', started: true, quizSnapshot: { title: 'T', questions: [{ q: 'one' }, { q: 'two' }] }, questionStates: { 0: { open: true }, 1: { open: false } } }; liveResponses = { a: { 0: { points: 1 }, 1: { points: 0 } }, b: {} };", ctx);
  return { ctx, els, byId };
}

test('the table shows Student, the current question\'s Answer, Score and Move/retake (This question view)', () => {
  const { ctx, byId } = pageWith();
  vm.runInContext('renderLiveGrid(true)', ctx);
  const t = byId('liveGrid').innerHTML;
  assert.match(t, /<th>Student<\/th><th class="qhead qcurrent"[^>]*>Answer <span class="small">Q1<\/span><\/th><th>Score<\/th><th>Move \/ retake<\/th>/);
  assert.equal((t.match(/<td class="cell /g) || []).length, 2, 'one answer box per student');
  assert.match(t, /class="cell correct"/);
  assert.match(t, /class="live-mark"/);
  assert.match(t, /Retake<\/button>/);
  assert.match(byId('liveSummary').innerHTML, /Total students<\/div><b>2<\/b>[\s\S]*Finished[\s\S]*Answers submitted<\/div><b>2<\/b>[\s\S]*Marks sent<\/div><b>0<\/b>/);
});

test('moving to another question changes the Answer column; All questions shows every question', () => {
  const { ctx, byId } = pageWith();
  vm.runInContext('goQuestion = goQuestion; currentQ = 1; renderLiveGrid(true)', ctx);
  assert.match(byId('liveGrid').innerHTML, /Answer <span class="small">Q2<\/span>/);
  assert.match(byId('liveGrid').innerHTML, /class="cell incorrect locked"/);
  vm.runInContext("setLiveGridView('all')", ctx);
  const t = byId('liveGrid').innerHTML;
  assert.match(t, />Q1<\/th>[\s\S]*>Q2<\/th>/);
  assert.equal((t.match(/<td class="cell /g) || []).length, 4);
});

test('Auto-refresh off freezes the table, Refresh now and turning it back on update it', () => {
  const { ctx, byId } = pageWith();
  vm.runInContext('renderLiveGrid()', ctx);
  const before = byId('liveGrid').innerHTML;
  vm.runInContext("setLiveAutoRefresh(false); liveResponses = { a: { 0: { points: 0 } }, b: { 0: { points: 1 } } }; renderLiveGrid();", ctx);
  assert.equal(byId('liveGrid').innerHTML, before, 'frozen');
  assert.ok(!byId('liveRefreshNow').classList.contains('hidden'));
  vm.runInContext('renderLiveGrid(true)', ctx);
  assert.notEqual(byId('liveGrid').innerHTML, before, 'refreshed on demand');
  vm.runInContext('setLiveAutoRefresh(true)', ctx);
  assert.ok(byId('liveRefreshNow').classList.contains('hidden'));
});

test('Nigri marks sent are counted in the bar and the row keeps its sent chip', () => {
  const { ctx, byId } = pageWith();
  vm.runInContext("nigriMarkSent = id => id === 'a' ? { mark: 100 } : null; renderLiveGrid(true)", ctx);
  assert.match(byId('liveSummary').innerHTML, /Marks sent<\/div><b>1<\/b>/);
  assert.match(byId('liveGrid').innerHTML, /nigri-sent/);
});

test('End quiz reads the class id before it awaits (the live launch goes null mid-way, which used to throw and leave the class pointer behind)', () => {
  const src = read('weekly-quiz/teacher-control.js');
  const body = src.slice(src.indexOf('async function stopLaunch'), src.indexOf('async function copyStudentLink'));
  assert.match(body, /endClassId = liveLaunch\.classId/);
  assert.ok(!/activeLaunchByClass\[liveLaunch\.classId\]/.test(body), 'must not read liveLaunch after an await');
});

test('compact setup: link and Open/Lock all share one line; the bar stays at the bottom; the table scrolls inside its own box', () => {
  const css = read('weekly-quiz/teacher-live-dashboard.css');
  const line = between(live, 'class="wq-linkline"', 'class="wq-more"');
  assert.match(line, /id="liveLinkBox"/);
  assert.match(line, /setAllOpen\(true\)/);
  assert.match(line, /setAllOpen\(false\)/);
  assert.match(css, /\.wq-bar\{[^}]*position:sticky;bottom:0/);
  assert.match(css, /\.wq-responses \.grid-wrap\{[^}]*max-height:[^}]*overflow:auto/);
  assert.match(live, /id="liveBar"[^>]*data-overlap-ok=/);
});

test('fit-the-window layout: slim Setup row with More, sections side by side filling the window, only the table scrolls, Google sign-in hidden when signed in', () => {
  const css = read('weekly-quiz/teacher-live-dashboard.css');
  const row = between(live, 'class="wq-setrow"', '</section>');
  ['runSelect', 'liveLinkBox', 'setAllOpen(true)', 'setAllOpen(false)', 'id="liveMore"'].forEach(x => assert.ok(row.includes(x), 'Setup row has ' + x));
  assert.match(css, /@media\(min-width:1101px\)\{[\s\S]*\.wq-live\{height:calc\(100vh - var\(--wq-top/);
  assert.match(css, /grid-template-rows:auto minmax\(0,1fr\) auto/);
  assert.match(css, /\.wq-more-body\{position:absolute/);
  assert.match(read('weekly-quiz/teacher-live.js'), /--wq-top/);
  assert.match(html, /paidSignInButton\.style\.display = \(user && authorized\)/);
  assert.match(live, /class="wq-qbody"/);
});
