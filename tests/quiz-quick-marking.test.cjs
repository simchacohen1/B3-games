'use strict';
// Quiz Center, Quick Marking (#1710): every boy's typed answer to one question in one list. Runs the real quick-marking.js, teacher-marking.js,
// nigri-quiz-marks.js and the page's own saveAnswerMark with fake page parts and a fake database. Nothing talks to Nigri.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const WQT = require('../weekly-quiz/question-types.js');
const M = require('../weekly-quiz/live-marks.js');
const page = read('weekly-quiz/teacher.html');
const fn = (from, to) => { const a = page.indexOf(from), b = page.indexOf(to, a); assert.ok(a > 0 && b > a, from); return page.slice(a, b); };
const SAVE = fn('async function writeAudit(', 'function giveCurrentPoints()') + fn('async function saveAnswerMark(', 'async function adjustCurrentAnswer(');

class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.dataset = {}; this.attrs = {}; this._t = ''; this.value = ''; this.disabled = false; this.className = ''; this.isConnected = true;
    const has = () => this.className.split(' ').filter(Boolean), self = this;
    this.classList = { add: c => { if (!has().includes(c)) self.className = has().concat(c).join(' '); }, remove: c => { self.className = has().filter(x => x !== c).join(' '); }, contains: c => has().includes(c), toggle(c, on) { const want = on === undefined ? !has().includes(c) : on; if (want) this.add(c); else this.remove(c); } }; }
  get textContent() { return this._t + this.children.map(c => c.textContent).join(' '); } set textContent(v) { this._t = String(v); this.children.forEach(c => { c.parentNode = null; }); this.children = []; }
  append(...a) { a.forEach(x => this.insertBefore(x, null)); } appendChild(x) { this.insertBefore(x, null); return x; }
  insertBefore(x, ref) { x.remove(); const at = ref ? this.children.indexOf(ref) : this.children.length; this.children.splice(at, 0, x); x.parentNode = this; }
  remove() { if (this.parentNode) { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; } }
  setAttribute(k, v) { this.attrs[k] = v; } focus() {}
  all(t, out = []) { this.children.forEach(c => { if (t(c)) out.push(c); c.all(t, out); }); return out; }
  btn(label) { return this.all(e => e.tagName === 'BUTTON' && e.textContent === label)[0]; }
}
const QS = [{ type: 'freetext', q: 'Why?', modelAnswer: 'chesed' }, { type: 'mc', q: 'Pick', choices: ['a', 'b'], correctIndex: 0 }, { type: 'freetext', q: 'מי?', modelAnswer: '' }];
const BOYS = { a: 'Boy A', b: 'Boy B', c: 'Boy C', d: 'Boy D', e: 'Boy E' };
const wait = (text, at = 1) => ({ type: 'freetext', answer: { text }, pending: true, points: 0, correct: false, originalPoints: 0, originalCorrect: false, submittedAt: at });
const marked = (text, points, note) => ({ type: 'freetext', answer: { text }, points, correct: points >= 1, adjusted: true, adjustmentNote: note || '', submittedAt: 1 });
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise(r => setImmediate(r)); };

function world({ launches = {}, responses, completions = {}, live = '', hook = {} }) {
  const els = {}, keys = [], alerts = [], writes = [];
  const L = { R1: { classId: 'x', createdAt: 100, endedAt: 1, started: false, quizSnapshot: { title: 'Fictional', questions: QS } }, ...launches };
  const server = JSON.parse(JSON.stringify({ responses, completions, audit: {} }));   // what the database holds; the page has its own copy
  const at = p => p.split('/').slice(1), get = p => at(p).reduce((o, k) => (o || {})[k], server);
  const put = (p, v) => { const k = at(p), last = k.pop(), o = k.reduce((x, y) => (x[y] = x[y] || {}), server); if (v === null) delete o[last]; else o[last] = v; };
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const ref = p => ({ once: async () => { if (hook.read) await hook.read(p); const v = clone(get(p)); return { val: () => v, exists: () => v !== null }; },
    update: async u => { if (hook.write) await hook.write(p, u); writes.push([p, clone(u)]); const o = { ...(get(p) || {}), ...u }; Object.keys(o).forEach(k => { if (o[k] === null || o[k] === undefined) delete o[k]; }); put(p, clone(o)); },
    set: async v => put(p, clone(v)), push: () => ref(p + '/' + (Object.keys(get(p) || {}).length + 1)) });
  const byId = id => (els[id] = els[id] || new El('div'));
  const ctx = {
    console: { ...console, error() {}, warn() {} }, byId, document: { addEventListener: (t, f) => { if (t === 'keydown') keys.push(f); }, removeEventListener() {}, createElement: t => new El(t), activeElement: null, body: new El('body') },
    location: { hostname: 'sols.tools' }, alert: m => alerts.push(m), confirm: () => true, setInterval() {}, setTimeout, clearTimeout, Promise,
    WQTypes: WQT, WQMarks: M, QROOT: 'q', TS: () => 0, db: { ref }, firebase: { database: { ServerValue: { TIMESTAMP: 1 } } }, modalContext: null, roster: {},
    activeLaunchId: live, liveLaunch: live ? L[live] : null, resultsLaunchId: 'R1', allLaunches: L, allResponses: clone(responses), completions: clone(completions),
    asArray: v => v || [], launchById: id => L[id] || null, responsesByLaunch: id => ctx.allResponses[id] || {}, launchQuestions: l => (l ? l.quizSnapshot.questions : []), liveQuestions: () => (live ? L[live].quizSnapshot.questions : []),
    responseFor: (s, i, by) => (by[s] || {})[i] || null, rosterRowsForLaunch: l => Object.keys(BOYS).filter(k => !l.targetStudents || l.targetStudents[k]).map(id => ({ id, name: BOYS[id] })), classLabel: x => x,
    viewOf: q => WQT.publicQuestion(q, { reveal: true }), questionKeyText: q => q.modelAnswer || '', responseText: () => '(no answer)', cellClass: r => (M.isPending(r) ? 'pending' : WQT.status(r)), studentDisplayAttempt: id => ({ id }),
    refreshQuizLaunch: async id => { ctx.allResponses[id] = clone(server.responses[id]) || {}; ctx.completions[id] = clone(server.completions[id]) || {}; ctx.renderMarkQuestion(); },
  };
  Object.defineProperty(ctx, 'liveResponses', { get: () => (live ? ctx.allResponses[live] : {}) });
  ctx.window = ctx; ctx.B3NigriGate = { ready: new Promise(() => {}) }; ctx.B3QuizNigri = { nigriName: () => '', onList: () => true }; ctx.NigriConnect = { sendMarks: async () => { throw new Error('nothing may be sent'); } }; ctx.NigriAuth = {};
  vm.createContext(ctx); vm.runInContext(SAVE, ctx);
  for (const f of ['nigri-quiz-marks.js', 'teacher-marking.js', 'quick-marking.js']) vm.runInContext(read('weekly-quiz/' + f), ctx);
  const list = () => byId('quickMarkList'), rows = () => list().children.filter(e => e.classList.contains('qm-row'));
  return { ctx, server, alerts, writes, byId, rows, row: name => rows().find(r => !r.classList.contains('qm-group') && r.textContent.startsWith(name)), group: () => rows().find(r => r.classList.contains('qm-group')),
    names: () => rows().filter(r => !r.classList.contains('qm-group')).map(r => r.all(e => e.tagName === 'B')[0].textContent), cur: () => rows().filter(r => r.classList.contains('current')).map(r => r.all(e => e.tagName === 'B')[0].textContent)[0],
    key: (code, tagName = 'DIV', extra = {}) => { let stopped = false; keys.forEach(f => f({ key: code === 'Escape' ? code : '', code, target: { tagName }, preventDefault() { stopped = true; }, ...extra })); return stopped; },
    open: id => { ctx.openQuickMark(id || 'R1'); }, res: (l, s, i) => { const r = server.responses[l][s][i]; return [r.points, r.pending === true]; }, audits: () => Object.values(server.audit).flatMap(x => Object.values(x)).flatMap(x => Object.values(x)) };
}
const five = () => ({ R1: { a: { 0: wait('He was kind'), 2: wait('אברהם') }, b: { 0: marked('chesed', 1) }, c: { 0: wait('He was kind') }, d: { 0: wait('he was kind') } } });

test('opens on the first question with answers left: only the boys left, the key, and how many', () => {
  const w = world({ responses: five() }); w.open();
  assert.deepEqual(w.names(), ['Boy A', 'Boy C', 'Boy D']); assert.equal(w.byId('quickMarkLeft').textContent, '4 left'); assert.equal(w.byId('quickMarkKey').textContent, 'chesed');
  assert.equal(w.byId('quickMarkInfo').textContent, '4 answers · 3 left · 1 point each · 1 boy has not answered');
  assert.deepEqual(w.byId('quickMarkPick').children.map(o => o.textContent), ['Question 1 · 3 left', 'Question 3 · 1 left'], 'typed questions only, with their own numbers');
  w.ctx.quickSetAll(true); assert.deepEqual(w.names(), ['Boy A', 'Boy B', 'Boy C', 'Boy D']);
});
test('Correct, Incorrect and points are saved in the list; the boy stays where he was, and the total is kept in step', async () => {
  const w = world({ responses: five(), completions: { R1: { a: { correct: 0, answered: 2, total: 3, pct: 0 } } } }); w.open();
  w.row('Boy A').btn('✓ Correct').onclick(); assert.match(w.row('Boy A').textContent, /Saving…/, 'never says marked before it is saved'); await settle();
  assert.match(w.row('Boy A').textContent, /✓ Correct \(marked by a teacher\)/); assert.equal(w.server.completions.R1.a.pct, 33);
  w.row('Boy C').btn('✗ Incorrect').onclick(); const d = w.row('Boy D'); d.all(e => e.tagName === 'INPUT')[0].value = '0.25'; d.btn('Give').onclick(); await settle();
  assert.deepEqual(w.names(), ['Boy A', 'Boy C', 'Boy D']); assert.deepEqual(['a', 'c', 'd'].map(s => w.res('R1', s, 0)), [[1, false], [0, false], [0.25, false]]);
  assert.equal(w.server.responses.R1.a[0].answer.text, 'He was kind', 'his answer is untouched'); assert.equal(w.audits().length, 3);
  assert.equal(w.byId('quickMarkStatus').textContent, '✓ This question is done.'); assert.equal(w.byId('quickMarkGo').textContent, 'Next: Question 3 (1 left)');
  w.ctx.quickNext(); assert.deepEqual(w.names(), ['Boy A']); assert.equal(w.byId('quickMarkQuestion').textContent, 'מי?'); assert.equal(w.byId('quickMarkKey').textContent, '(no answer key)');
});
test('points outside 0 to 1 are refused', async () => {
  const w = world({ responses: five() }); w.open(); const d = w.row('Boy D');
  for (const v of ['2', '-1', '', 'x']) { d.all(e => e.tagName === 'INPUT')[0].value = v; d.btn('Give').onclick(); } await settle();
  assert.equal(w.writes.length, 0); assert.match(w.byId('quickMarkStatus').textContent, /0 to 1/);
});
test('same answers: only letter-for-letter the same, the button says how many, and marked ones are not touched', async () => {
  const r = five(); r.R1.b[0] = marked('He was kind', 0, 'see me'); const w = world({ responses: r }); w.open(); w.ctx.quickSetAll(true); w.ctx.quickSetGroup(true);
  const g = w.group(); assert.match(g.textContent, /3 boys, same answer/); assert.match(g.textContent, /2 to mark \(1 already marked, not changed\)/); assert.match(g.textContent, /Boy A, Boy B, Boy C/);
  assert.deepEqual(w.names(), ['Boy D'], '“he was kind” is not the same letters');
  g.btn('Show boys').onclick(); assert.deepEqual(w.names(), ['Boy A', 'Boy B', 'Boy C', 'Boy D']);
  g.btn('✓ 2 Correct').onclick(); await settle();
  assert.deepEqual(['a', 'b', 'c', 'd'].map(s => w.res('R1', s, 0)), [[1, false], [0, false], [1, false], [0, true]]); assert.equal(w.server.responses.R1.b[0].adjustmentNote, 'see me'); assert.equal(w.audits().length, 2);
});
test('a group mark covers only the answers counted on the button: a boy marked elsewhere or answering meanwhile is left alone', async () => {
  const w = world({ responses: five() }); w.open(); w.ctx.quickSetGroup(true); const g = w.group();
  w.server.responses.R1.c[0] = marked('He was kind', 0.5, 'other teacher'); w.server.responses.R1.e = { 0: wait('He was kind', 9) };   // the page does not know yet
  g.btn('✓ 2 Correct').onclick(); await settle();
  assert.deepEqual(['a', 'c', 'e'].map(s => w.res('R1', s, 0)), [[1, false], [0.5, false], [0, true]]); assert.match(w.byId('quickMarkStatus').textContent, /1 answer was not marked/);
  assert.match(w.group().textContent, /1 to mark \(2 already marked, not changed\)/, 'the late answer shows as waiting');
});
test('a changed answer is never marked unseen', async () => {
  const w = world({ responses: five() }); w.open(); w.server.responses.R1.a[0] = wait('New words', 50);
  w.row('Boy A').btn('✓ Correct').onclick(); await settle();
  assert.deepEqual(w.res('R1', 'a', 0), [0, true]); assert.equal(w.writes.length, 0); assert.match(w.row('Boy A').textContent, /New words/); assert.match(w.row('Boy A').textContent, /Left to mark/);
});
test('a failed save says so on that boy, and pressing again saves it once', async () => {
  const hook = { write: async () => { throw new Error('offline'); } }, w = world({ responses: five(), hook }); w.open();
  w.row('Boy A').btn('✓ Correct').onclick(); await settle(); assert.match(w.row('Boy A').textContent, /Not saved\. Check your connection/); assert.deepEqual(w.res('R1', 'a', 0), [0, true]);
  delete hook.write; w.row('Boy A').btn('✓ Correct').onclick(); await settle(); assert.deepEqual(w.res('R1', 'a', 0), [1, false]); assert.doesNotMatch(w.row('Boy A').textContent, /Not saved/);
});
test('the mark was saved but the total was not: pressing again finishes the total without a second mark', async () => {
  const hook = { write: async p => { if (p.startsWith('q/completions')) throw new Error('offline'); } }, w = world({ responses: five(), completions: { R1: { a: { correct: 0, pct: 0 } } }, hook }); w.open();
  const press = () => w.row('Boy A').btn('✓ Correct').onclick();
  press(); await settle(); delete hook.write; const before = w.audits().length; press(); await settle();
  assert.equal(w.server.completions.R1.a.pct, 33); assert.equal(w.audits().length, before); assert.deepEqual(w.res('R1', 'a', 0), [1, false]);
});
test('two marks for one boy at once: saved one after the other, so his total counts both', async () => {
  const w = world({ responses: { R1: { a: { 0: wait('x'), 2: wait('y') } } }, completions: { R1: { a: { correct: 0, pct: 0 } } } }); w.open();
  w.row('Boy A').btn('✓ Correct').onclick(); w.ctx.quickStep(1); w.row('Boy A').btn('✓ Correct').onclick(); await settle(); assert.equal(w.server.completions.R1.a.pct, 67);
});
test('marking again is allowed, one at a time; the same mark twice writes nothing', async () => {
  const w = world({ responses: { R1: { b: { 0: marked('kind', 1, 'nice') } } } }); w.open(); assert.deepEqual(w.names(), ['Boy B'], 'nothing left: the marked answers are shown for review');
  w.row('Boy B').btn('✓ Correct').onclick(); await settle(); assert.equal(w.writes.length, 0);
  w.row('Boy B').btn('✗ Incorrect').onclick(); await settle(); assert.deepEqual(w.res('R1', 'b', 0), [0, false]); assert.equal(w.server.responses.R1.b[0].adjustmentNote, 'nice', 'his note is kept'); assert.equal(w.audits()[0].type, 'score_adjustment');
});
test('keys: C and I mark the boy and move on, arrows move, also on a Hebrew keyboard; typing in a box never marks', async () => {
  const w = world({ responses: five() }); w.open(); assert.equal(w.cur(), 'Boy A');
  for (const t of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(w.key('KeyC', t), false); assert.equal(w.key('KeyC', 'DIV', { ctrlKey: true }), false, 'Ctrl+C is copy'); w.key('KeyI', 'DIV', { repeat: true }); await settle(); assert.equal(w.writes.length, 0);
  w.key('KeyC'); assert.equal(w.cur(), 'Boy C'); w.key('KeyI'); assert.equal(w.cur(), 'Boy D'); w.key('ArrowUp'); assert.equal(w.cur(), 'Boy C'); await settle();
  assert.deepEqual(['a', 'c', 'd'].map(s => w.res('R1', s, 0)), [[1, false], [0, false], [0, true]]); w.key('KeyN'); assert.equal(w.byId('quickMarkPick').value, '1'); w.key('Escape'); assert.ok(w.byId('quickMarkModal').classList.contains('hidden'));
});
test('an answer that arrives while it is open appears as waiting; the note being typed, and the place, stay', () => {
  const w = world({ responses: five() }); w.open(); const d = w.row('Boy D'), note = d.all(e => e.tagName === 'INPUT')[1]; note.value = 'half typed'; w.key('ArrowDown');
  w.ctx.allResponses.R1.e = { 0: wait('late') }; w.ctx.renderMarkQuestion();
  assert.deepEqual(w.names(), ['Boy A', 'Boy C', 'Boy D', 'Boy E']); assert.equal(w.row('Boy D'), d); assert.equal(note.value, 'half typed'); assert.equal(w.cur(), 'Boy C'); assert.equal(w.byId('quickMarkLeft').textContent, '5 left');
});
test('make-up and retake: only the try that counts, matched by the question itself, and the same number as the Nigri button', async () => {
  const turned = { title: 'Fictional', questions: [QS[2], QS[0]] };
  const w = world({ launches: { M1: { classId: 'x', createdAt: 200, makeupOf: 'R1', targetStudents: { b: true }, quizSnapshot: turned }, T1: { classId: 'x', createdAt: 300, retakeOf: 'R1', attemptNumber: 2, targetStudents: { a: true }, quizSnapshot: { questions: QS } } },
    responses: { R1: { a: { 0: wait('old try') }, c: { 0: wait('mine') } }, M1: { b: { 0: wait('makeup three'), 1: wait('makeup one') } }, T1: { a: { 0: wait('new try') } } }, completions: { R1: { a: {} }, M1: { b: {} }, T1: { a: {} } } });
  for (const from of ['R1', 'M1', 'T1']) { w.open(from); assert.equal(w.byId('quickMarkLeft').textContent, '4 left'); assert.equal(w.ctx.nigriPendingAnswers(from).length, 4); w.ctx.closeQuickMark(); }
  w.open(); const text = w.rows().map(r => r.textContent).join('|'); assert.match(text, /Boy A Retake 2.*new try/); assert.match(text, /Boy B Make-Up.*makeup one/); assert.doesNotMatch(text, /old try|makeup three/);
  w.row('Boy B').btn('✓ Correct').onclick(); await settle(); assert.deepEqual(w.res('M1', 'b', 1), [1, false]); assert.deepEqual(w.res('M1', 'b', 0), [0, true]); assert.deepEqual(w.res('R1', 'a', 0), [0, true]);
});
test('opened from the live quiz, the live answers are used', () => {
  const w = world({ responses: five(), live: 'R1' }); w.open('R1'); assert.equal(w.names().length, 3);
});
test('the page: both buttons, the window, and no sending or automatic marking in the file', () => {
  assert.match(page, /id="quickMarkResultsBtn" onclick="openQuickMark\(resultsLaunchId\)"/); assert.match(page, /id="quickMarkMoreBtn"/); assert.match(page, /id="quickMarkModal"[^>]*role="dialog"/);
  assert.match(read('weekly-quiz/teacher-control.js'), /id="freeTextLeft"[^>]*onclick="openQuickMark\(activeLaunchId\)"/);
  assert.ok(page.indexOf('quick-marking.js') > page.indexOf('teacher-marking.js'));
  assert.doesNotMatch(read('weekly-quiz/quick-marking.js'), /sendQuizMarks|sendMarks|sameTyped|\.remove\(\)\.then|\/launches\//);
});
