// B5 ET Morning and B5 ET Afternoon: one Nigri class ("B5 ET"), the lists in record_pesukim/weekly-nigri-roster.js, used by both the
// Weekly marks page and the Weekly Quiz "Send marks to Nigri" button. Nothing here talks to Nigri.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const root = __dirname + '/..';
const rosterSrc = fs.readFileSync(root + '/record_pesukim/weekly-nigri-roster.js', 'utf8');
const quizSrc = fs.readFileSync(root + '/weekly-quiz/nigri-quiz-marks.js', 'utf8');
function loadRoster() { const w = {}; vm.runInNewContext(rosterSrc, { window: w }); return w.WEEKLY_NIGRI_ROSTER; }

test('B5 ET Afternoon is on the roster: same Nigri class "B5 ET" as the morning, same 16 boys, "Last First", shown with its own title', () => {
  const R = loadRoster();
  const m = R.rosters.b5_et_morning, a = R.rosters.b5_et_afternoon;
  assert.equal(a.length, 16); assert.equal(new Set(a).size, 16);
  assert.deepEqual([...a].sort(), [...m].sort());
  assert.equal(R.classSections.b5_et_morning, 'B5 ET'); assert.equal(R.classSections.b5_et_afternoon, 'B5 ET');
  assert.equal(R.classTitles.b5_et_morning, 'B5 ET Morning'); assert.equal(R.classTitles.b5_et_afternoon, 'B5 ET Afternoon');
  assert.notEqual(R.classTitles.b5_et_morning, R.classTitles.b5_et_afternoon);
  for (const sid of a) assert.match(R.names[sid], /^\S+( \S+)+$/, sid);
  // B3 untouched.
  assert.equal(R.classSections.et, 'B3 ET'); assert.equal(R.classSections.wt, 'B3 WT');
  assert.equal(R.rosters.et.length, 11); assert.equal(R.rosters.wt.length, 6);
});

test('the Weekly marks page shows the class title but still sends the Nigri class name', () => {
  const page = fs.readFileSync(root + '/record_pesukim/weekly-nigri.js', 'utf8');
  assert.match(page, /const classLabel = k => \(ROSTER \? ROSTER\.classSections\[k\] : 'Staging test class'\)/);
  assert.match(page, /const classTitle = k => \(ROSTER && ROSTER\.classTitles && ROSTER\.classTitles\[k\]\) \|\| classLabel\(k\)/);
  assert.match(page, /esc\(classTitle\(k\)\) \+ '<\/option>'/);               // the class choice list
  assert.match(page, /C\.defaultFields\(k, range, classLabel\(cls\)\)/);       // the Nigri class_section default stays "B5 ET"
});

// ---- the Weekly Quiz button, run with the real file and fake page parts ----
function runQuiz({ classId, boys, roster = loadRoster(), skill = 'mixed', host = 'sols.tools' }) {
  const alerts = [], sent = [], status = { textContent: '', className: '' };
  const answered = Object.fromEntries(boys.map(b => [b.id, true]));
  const ok = { ok: true, json: async () => ({ status: 'success', test_id: '7', results: [] }) };
  const sandbox = {
    window: {
      WEEKLY_NIGRI_ROSTER: roster, B3NigriGate: { ready: new Promise(() => {}) },
      B3QuizNigri: { nigriName: id => (id === 'berel_raichik' ? 'Raichik Berel' : '') },
      NigriConnect: { ensureConnected: async () => '', sendMarks: async body => { sent.push(body); return { response: ok }; } },
      NigriAuth: { request: async () => ({ response: null }) },
    },
    location: { hostname: host }, activeLaunchId: 'L1', liveLaunch: { classId, quizSnapshot: { title: 'Quiz', skillType: skill } },
    completions: { L1: Object.fromEntries(boys.map(b => [b.id, true])) }, liveResponses: answered,
    liveQuestions: () => [1, 2], WQMarks: { markOf: () => ({ answered: 2, pct: 50, pending: 0, total: 2 }) },
    rosterRowsForLaunch: () => boys, classLabel: id => id, QROOT: 'q', TS: () => 0,
    byId: id => (id === 'nigriMarksStatus' ? status : { disabled: false, textContent: '', title: '', hidden: false }),
    db: { ref: () => ({ child: () => ({ transaction: async fn => ({ committed: fn(null) !== undefined }), remove: async () => {} }), update: async () => {} }) },
    alert: m => alerts.push(m), confirm: () => true, setInterval: () => {}, console, Date, Number, String, Object, Promise, Array, Set, RegExp,
  };
  vm.createContext(sandbox); vm.runInContext(quizSrc, sandbox);
  return sandbox.window.sendQuizMarksToNigri().then(() => ({ alerts, sent, status: status.textContent }));
}

test('Quiz, B5 ET Afternoon: sent to Nigri class "B5 ET" under each boy\'s "Last First" name (by id, or by the same words)', async () => {
  const r = await runQuiz({ classId: 'b5_et_afternoon', boys: [
    { id: 'eliyahu_cheruff', name: 'Eliyahu Cheruff' },          // site id equals the roster id
    { id: 'abc123', name: 'Zelig Baumgarten' },                  // site id differs: matched by name
    { id: 'zzz9', name: 'Zev Rosenfeld' },                       // the B5 Zev, not the B3 WT one
  ] });
  assert.equal(r.sent.length, 1);
  assert.equal(r.sent[0].class_section, 'B5 ET');
  assert.equal(r.sent[0].topic, 'Chumash');
  assert.deepEqual([...r.sent[0].students.map(s => s.name)].sort(), ['Baumgarten Zelig', 'Cheruff Eliyahu', 'Rosenfeld Zev']);
});

test('Quiz, B5 ET Morning goes to the same Nigri class', async () => {
  const r = await runQuiz({ classId: 'b5_et_morning', boys: [{ id: 'nissi_waks', name: 'Nissi Waks' }] });
  assert.equal(r.sent[0].class_section, 'B5 ET'); assert.equal(r.sent[0].students[0].name, 'Waks Nissi');
});

test('Quiz: a boy who is not on the B5 Nigri list is not sent and is named; if nobody is listed, nothing is sent', async () => {
  const some = await runQuiz({ classId: 'b5_et_afternoon', boys: [{ id: 'nissi_waks', name: 'Nissi Waks' }, { id: 'new1', name: 'Levi Greenberg' }] });
  assert.deepEqual([...some.sent[0].students.map(s => s.name)], ['Waks Nissi']);
  const none = await runQuiz({ classId: 'b5_et_afternoon', boys: [{ id: 'new1', name: 'Levi Greenberg' }] });
  assert.equal(none.sent.length, 0);
  assert.match(none.status, /Not on the Nigri list for this class: Levi Greenberg/);
  assert.match(none.status, /ask the owner to add them/);
});

test('Quiz: B3 ET and B3 WT behave as before (fixed names, unlisted boys fall back to the roster name)', async () => {
  const r = await runQuiz({ classId: 'et', boys: [{ id: 'berel_raichik', name: 'Berel Raichik' }, { id: 'someone', name: 'Some One' }] });
  assert.equal(r.sent[0].class_section, 'B3 ET');
  assert.deepEqual([...r.sent[0].students.map(s => s.name)], ['Raichik Berel', 'Some One']);
  const w = await runQuiz({ classId: 'wt', boys: [{ id: 'berel_raichik', name: 'Berel Raichik' }] });
  assert.equal(w.sent[0].class_section, 'B3 WT');
});

test('Quiz: other classes are still stopped, and the message lists the classes that can send', async () => {
  const r = await runQuiz({ classId: 'b4_et', boys: [{ id: 'x', name: 'X Y' }] });
  assert.equal(r.sent.length, 0);
  assert.match(r.status, /B3 ET, B3 WT, B5 ET/);
});

test('Quiz on staging (roster file empty): a fictional class still sends to the stand-in; nothing B5 is active', async () => {
  const r = await runQuiz({ classId: 'TEST-X', boys: [{ id: 'x', name: 'Test Student' }], roster: null, host: 'fun-torah-tools-staging--abc.web.app' });
  assert.equal(r.sent.length, 1); assert.equal(r.sent[0].class_section, 'TEST-X'); assert.equal(r.sent[0].students[0].name, 'Test Student');
});

test('the quiz page loads the roster file before the Nigri marks script, and the staging package still blanks that file', () => {
  const page = fs.readFileSync(root + '/weekly-quiz/teacher.html', 'utf8');
  const a = page.indexOf('weekly-nigri-roster.js'), b = page.indexOf('nigri-quiz-marks.js');
  assert.ok(a > 0 && b > a);
  assert.ok(fs.readFileSync(root + '/staging/prepare-site.cjs', 'utf8').includes('record_pesukim/weekly-nigri-roster.js'));
});
