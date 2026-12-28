'use strict';
// "Also apply my changes to": a teacher of several classes taught at the same time ticks them once on Teacher Home,
// and every change she makes (the class's choices, and "What can the boys use?") is saved for each ticked class too,
// one class at a time, through the same save as before. Fictional class ids only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function fresh(uid = 'teacherSynth') {
  const mem = {};
  global.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  global.firebase = { auth: () => ({ currentUser: uid ? { uid } : null }) };
  delete require.cache[require.resolve('../class-also.js')];
  return { A: require('../class-also.js'), mem };
}

test('ticks are kept per teacher account and per class she is on; the class itself and bad ids are never in the list', () => {
  const { A } = fresh();
  A.setSelected('synth-b8-et1', [{ id: 'synth-b8-et2', name: 'B8 ET 2' }, { id: 'synth-b8-wt', name: 'B8 WT' }, { id: 'synth-b8-et1', name: 'self' },
    { id: 'bad id!', name: 'x' }, { id: 'all', name: 'All' }, { id: 'synth-b8-wt', name: 'dup' }]);
  assert.deepEqual(A.selected('synth-b8-et1'), [{ id: 'synth-b8-et2', name: 'B8 ET 2' }, { id: 'synth-b8-wt', name: 'B8 WT' }]);
  assert.deepEqual(A.selected('synth-b8-et2'), [], 'each class she is on has its own ticks');
  assert.deepEqual(A.selected('synth-b8-et1', 'anotherTeacher'), [], 'another teacher on the same browser sees none');
  A.setSelected('synth-b8-et1', []);
  assert.deepEqual(A.selected('synth-b8-et1'), [], 'unticking all clears it');
});

test('applyToOthers saves for each ticked class in turn, reports what saved and what did not, and never throws', async () => {
  const { A } = fresh();
  A.setSelected('c1', [{ id: 'c2', name: 'B8 ET 2' }, { id: 'c3', name: 'B8 WT' }]);
  const order = [];
  const r = await A.applyToOthers('c1', id => { order.push(id); return id === 'c3' ? Promise.reject(new Error('not your class')) : Promise.resolve(); });
  assert.deepEqual(order, ['c2', 'c3']);
  assert.deepEqual(r.ok.map(c => c.id), ['c2']);
  assert.deepEqual(r.failed.map(c => c.id), ['c3']);
  assert.equal(A.report(r), 'Also saved for B8 ET 2. Not saved for B8 WT (not your class).');
  const none = await A.applyToOthers('c9', () => { throw new Error('should not run'); });
  assert.equal(A.report(none), '', 'nothing ticked: nothing happens, nothing is said');
  const thrown = await A.applyToOthers('c1', () => { throw new Error('boom'); });
  assert.equal(thrown.failed.length, 2, 'a write that throws counts as not saved');
});

test('Teacher Home: the three choices, Close until recess and the whole-site switch go to the ticked classes after the class itself', () => {
  const c = read('class-choice.js');
  assert.match(c, /write\(id\)\.then\(function \(\) \{\s*return Also \? Also\.applyToOthers\(id, write\)/);
  assert.match(c, /D\.words\(st, at\) \+ \(at < alsoUntil && alsoText \? ' ' \+ alsoText : ''\)/, 'the result shows under the choices');
  const h = read('teacher-home.html');
  assert.ok(h.indexOf('class-also.js?v=') > 0 && h.indexOf('class-also.js?v=') < h.indexOf('class-choice.js?v='), 'loaded before class-choice.js');
  assert.match(h, /<div id="thAlsoApply" class="th-also" hidden><\/div>/);
  assert.match(h, /B3ClassAlso\.mountPicker\(q\('thAlsoApply'\),\{mainId:/);
  assert.match(h, /classes:\(\)=>Array\.from\(q\('homeClassPick'\)\.options\)\.filter\(o=>o\.value&&o\.value!=='all'\)/, 'only her own classes, from the class box');
});

test('What can the boys use?: each change is also written to each ticked class, as its own update', () => {
  const c = read('multiplayer/center.js');
  assert.match(c, /db\.ref\(\)\.update\(paths\)\.then\(function \(\) \{ if \(done\) done\(\); alsoSend\(values\); \}\)/);
  assert.match(c, /otherPath = "multiplayerCenter\/workspaces\/" \+ wid \+ "\/classes\/" \+ otherId/);
  assert.match(c, /return db\.ref\(\)\.update\(other\);/);
  assert.match(c, /"Changes here also go to: " \+ n/);
  const i = read('multiplayer/index.html');
  assert.ok(i.indexOf('class-also.js?v=') > 0 && i.indexOf('class-also.js?v=') < i.indexOf('center.js?v='), 'loaded before center.js');
});

// While the new lock is on, Teacher Home's choices do nothing for the boys: the ticks move to "What's open, when".
test('What\'s open, when: a whole-class open or close goes to each ticked class; some boys and Schedules do not', () => {
  const js = read('one-lock-editor.js'), html = read('one-lock.html');
  assert.ok(html.indexOf('class-also.js?v=') > 0 && html.indexOf('class-also.js?v=') < html.indexOf('one-lock-editor.js?v='), 'loaded before the page');
  assert.match(html, /<div id="also" hidden><\/div>/);
  assert.match(js, /return post\(body\)\.then\(function \(j\) \{[\s\S]{0,140}return Also\.applyToOthers\(main, others\)/, 'its own class first, then the others');
  assert.match(js, /true, nowWho === 'boys' \? null : function \(id\) \{/, 'some boys: this class only');
  assert.equal((js.match(/classId: id \}\)/g) || []).length, 1, 'only Open and Close send to another class, never End now or the weekly schedule');
  assert.match(js, /function canTick\(\) \{ return !!Also && classes\.length > 1 && classes\.length < 10; \}/, 'not for the owner, who sees every class');
  assert.match(js, /return on \|\| one \|\| asked \? go\(\) : breakEnds\(id\)/, 'one item closes without a question, like on the page itself');
  assert.match(js, /if \(end\) throw new Error\('it is break there until '/, 'a class in its own break is not closed without being asked');
  assert.match(read('teacher-home.html'), /off:\(\)=>\{const n=q\('thOpenNow'\);return !!n&&!n\.hidden;\}/, 'no ticks on Teacher Home while they would do nothing');
});

test('the server checks each ticked class, and each one ends at its own time', async () => {
  const { A } = fresh('t1');
  const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');
  const NOW = Date.UTC(2026, 11, 14, 15, 20);   // Monday 10:20 in New York
  const cls = (name, mine) => ({ name, active: true, teacherIds: mine ? { t1: true } : {} });
  const day = end => ({ schedule: { days: { mon: [{ start: '10:00', end }] } } });
  const data = {
    b3Games: { workspaces: { 'b3-2026': { teachers: { t1: { active: true, name: 'Rabbi Synth', classIds: { c1: true, c2: true } } },
      classes: { c1: cls('B8 ET 1', true), c2: cls('B8 ET 2', true), c3: cls('B8 WT', false) } } } },
    multiplayerCenter: { workspaces: { 'b3-2026': { classes: { c1: day('10:45'), c2: day('11:00'), c3: day('11:00') } } } },
  };
  const at = p => p.split('/').reduce((o, k) => (o == null ? o : o[k]), data);
  const store = {
    get: async p => { const v = at(p); return v == null ? null : JSON.parse(JSON.stringify(v)); },
    change: async (p, mutate) => {
      const r = mutate(at(p) == null ? null : JSON.parse(JSON.stringify(at(p)))) || {};
      if (r.record !== undefined) { const ks = p.split('/'), last = ks.pop(); ks.reduce((o, k) => (o[k] = o[k] || {}), data)[last] = r.record; }
      return r;
    },
  };
  const write = id => saveOneLock(store, { uid: 't1' }, { classId: id, action: 'openNow', who: 'class', items: ['checkers'], on: true }, NOW, { ownerEmail: 'owner@example.test' });
  A.setSelected('c1', [{ id: 'c2', name: 'B8 ET 2' }, { id: 'c3', name: 'B8 WT' }]);
  const main = await write('c1'), r = await A.applyToOthers('c1', write);
  assert.equal(main.until, Date.UTC(2026, 11, 14, 15, 45));
  assert.equal(r.ok[0].value.until, Date.UTC(2026, 11, 14, 16, 0), 'the end of its own class time');
  assert.equal(A.report(r, () => ' (until 11:00 AM)'), 'Also saved for B8 ET 2 (until 11:00 AM). Not saved for B8 WT (You are not a teacher of this class.).');
  assert.equal(at('b3Games/workspaces/b3-2026/oneLock/c3'), undefined, 'a class that is not his is untouched');
});
