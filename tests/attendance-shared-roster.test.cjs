'use strict';
// Attendance (sync-to-nigri/index.html) uses the shared Nigri list, not a list of its own. Only boys whose Nigri number was checked in the
// sync service are sent; anyone else is marked and left out (the service stops the whole class at a name it has no number for).
// Nothing here calls Nigri: the send is caught by a stand-in.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('sync-to-nigri/index.html'), NM = require('../sync-to-nigri/nigri-name-match.js');
const shared = () => { const w = {}; vm.runInNewContext(read('record_pesukim/weekly-nigri-roster.js'), { window: w }); return JSON.parse(JSON.stringify(w.WEEKLY_NIGRI_ROSTER)); };
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return html.slice(a, b); };

// The page's own code for the lists, the rows and the send, with stand-ins for the screen and for Nigri.
function page({ W = shared(), value = 'B3 ET', classes = [], draft = null, fields = ['davening', 'class1'] } = {}) {
  const sent = [], el = () => ({ textContent: '', className: '', disabled: false, on: {}, addEventListener(t, f) { this.on[t] = f; } });
  const box = { sent, classSelect: { value }, dateInput: { value: '2026-12-24' }, statusEl: el(), syncBtn: el(), attendanceAllowed: true, attendanceOwner: true, API_KEY: 'test-key',
    PERIOD_KEYS: ['davening', 'class1', 'class2', 'class3'], STATUS_OPTIONS: ['present', 'absent', 'excused', 'late'].map(v => ({ value: v })),
    dp: { teacherClasses: classes }, getSelectedSyncFields: () => fields, markCurrentDraftSynced() {}, updateButtons() {},
    window: { WEEKLY_NIGRI_ROSTER: W, NigriAuth: { nigriClass: n => { const m = /b3[_ ](et|wt)/i.exec(n) || /^(et|wt)$/i.exec(n); return m ? 'B3 ' + m[1].toUpperCase() : n; },
      request: async (p, o) => { sent.push({ path: p, body: JSON.parse(o.body) }); return { response: { ok: true, json: async () => ({ status: 'success', detail: ['ok'] }) } }; } } } };
  vm.createContext(box);
  vm.runInContext(cut('const NIGRI_LIST =', 'const classSelect =') + cut('function nigriRoster()', "// A teacher's own Student Rewards classes") + cut('function makeRows(', 'function getSelectedSyncFields')
    + 'let rows = [];' + cut('syncBtn.addEventListener("click"', '// --- Daily Points (Student Rewards)'), box);
  box.draft = draft; vm.runInContext('rows = makeRows(nigriRoster() || [], draft)', box);
  const j = x => JSON.parse(JSON.stringify(x));
  return { names: () => j(vm.runInContext('rows.map(r => r.name)', box)), rows: () => j(vm.runInContext('rows', box)), send: () => box.syncBtn.on.click(), sent, status: box.statusEl, box };
}
const pm = id => ({ value: 'x', classes: [{ id: 'x', b3ClassId: id, name: id }] });

test('the page has no names of its own; morning ET / WT are the shared lists, in the same order', () => {
  const W = shared(), block = cut('const ROSTERS = {', 'const classSelect =');
  for (const n of Object.values(W.names)) assert.ok(!html.includes(n), 'no typed-in name in the page');
  assert.match(block, /NIGRI_LIST\.rosters\.wt/); assert.match(block, /NIGRI_LIST\.rosters\.et/);
  assert.deepEqual(page().names(), W.rosters.et.map(i => W.names[i]));
  assert.deepEqual(page({ value: 'B3 WT' }).names(), W.rosters.wt.map(i => W.names[i]));
  assert.equal(page().names().length, 12); assert.equal(page({ value: 'B3 WT' }).names().length, 6);
});

test('the boy on both lists is in ET morning and afternoon; the afternoon-only boy is never in the morning', () => {
  const W = shared(), both = W.names.sholom_levertov, only = W.names.nissan_eber;
  assert.ok(page().names().includes(both)); assert.ok(!page().names().includes(only));
  const after = page(pm('b3_et_afternoon')).names();
  assert.ok(after.includes(both)); assert.ok(after.includes(only)); assert.equal(after.length, 13);
  assert.deepEqual(page(pm('b3_wt_afternoon')).names(), page({ value: 'B3 WT' }).names());
});

test('morning: every boy is sent under his exact Nigri name, once, to B3 ET / B3 WT', async () => {
  for (const [value, id] of [['B3 ET', 'et'], ['B3 WT', 'wt']]) {
    const W = shared(), p = page({ value }); await p.send();
    assert.equal(p.sent.length, 1); assert.equal(p.sent[0].path, '/sync-points'); assert.equal(p.sent[0].body.class_section, value);
    assert.deepEqual(p.sent[0].body.students.map(s => s.name), W.rosters[id].map(i => W.names[i]));
    assert.deepEqual(Object.keys(p.sent[0].body.students[0].attendance), ['davening', 'class1'], 'only the ticked periods');
    assert.doesNotMatch(p.status.textContent, /Not sent/);
  }
});

test('a boy with no confirmed number is left out and named on the screen; the rest of the class still goes', async () => {
  const W = shared(), p = page(pm('b3_et_afternoon')); await p.send();
  assert.equal(p.sent[0].body.class_section, 'B3 ET'); assert.equal(p.sent[0].body.students.length, 12);
  assert.ok(!JSON.stringify(p.sent).includes(W.names.nissan_eber));
  assert.match(p.status.textContent, new RegExp('Not sent \\(no confirmed Nigri number\\): ' + W.names.nissan_eber));
  assert.match(html, /NIGRI_READY\.has\(r\.name\) \? "" : `<small class="warn no-nigri-number">/);
});

test('adding a boy to a list does not make his number confirmed, and a class with none confirmed sends nothing', async () => {
  const W = { rosters: { et: ['a', 'b'], wt: ['b'] }, names: { a: 'One Test', b: 'Two Test' }, attendanceReady: ['a'] };
  const p = page({ W }); await p.send();
  assert.deepEqual(p.sent[0].body.students.map(s => s.name), ['One Test']); assert.match(p.status.textContent, /Two Test/);
  const none = page({ W, value: 'B3 WT' }); await none.send();
  assert.equal(none.sent.length, 0); assert.match(none.status.textContent, /Nothing was sent/);
  const missing = page({ W: null }); await missing.send();
  assert.equal(missing.sent.length, 0); assert.match(missing.status.textContent, /did not load/);
});

test('the confirmed list is exactly the 18 morning boys checked in the service; the afternoon-only boy is not on it', () => {
  const W = shared();
  assert.deepEqual(W.attendanceReady.slice().sort(), [...W.rosters.et, ...W.rosters.wt].sort());
  assert.equal(new Set(W.attendanceReady).size, 18); assert.ok(!W.attendanceReady.includes('nissan_eber'));
  const names = W.attendanceReady.map(i => W.names[i]); assert.equal(new Set(names).size, 18); assert.ok(names.every(Boolean));
});

test('a saved draft from before keeps every boy it had; the boy new to the list starts as Present', () => {
  const W = shared(), first = W.names[W.rosters.et[0]], added = W.names.sholom_levertov;
  const draft = { savedAt: 5, students: { [first]: { attendance: { davening: 'late', class1: 'absent', class2: 'excused', class3: 'present' }, lateMinutes: { davening: '7' }, ratings: { Davening: 'Fair' }, changedAt: 5 } } };
  const rows = page({ draft }).rows(), a = rows.find(r => r.name === first), b = rows.find(r => r.name === added);
  assert.deepEqual(a.att, { davening: 'late', class1: 'absent', class2: 'excused', class3: 'present' }); assert.equal(a.late.davening, '7'); assert.deepEqual(a.draftRating, { Davening: 'Fair' });
  assert.deepEqual(Object.values(b.att), ['present', 'present', 'present', 'present']);
});

test('names on the list match the right Student Rewards boy, never a different boy with the same last name', () => {
  const W = shared(), added = W.names.sholom_levertov;
  const [ok] = NM.resolve([added], [{ id: 's1', name: 'Sholom Levertov' }, { id: 's2', name: 'Levi Levertov' }], {});
  assert.equal(ok.studentId, 's1');
  const [other] = NM.resolve([added], [{ id: 's2', name: 'Levi Levertov' }], {});
  assert.notEqual(other.studentId, 's2');
});

test('staging gets fictional names for both the class list and the confirmed list', () => {
  const src = read('staging/prepare-site.cjs');
  assert.match(html, /const ROSTERS\s*=\s*\{[\s\S]*?\n\};/); assert.match(html, /const NIGRI_READY\s*=\s*new Set\([^\n]*\);/);
  assert.match(src, /const NIGRI_READY=new Set\(\["Test Student A1"/);
});
