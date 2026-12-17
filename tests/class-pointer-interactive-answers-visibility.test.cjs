'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const js = fs.readFileSync(path.join(__dirname, '../class-pointer-prototype/interactive-mode.js'), 'utf8');
const from = js.indexOf('  function showAnswers(on)'), to = js.indexOf('  // ---------- Something else is put on show:');
assert.ok(from >= 0 && to > from);

function runner() {
  let changed;
  const reads = [], output = [], timers = new Map();
  let id = 0;
  const box = { hidden: false, addEventListener(event, callback) { assert.equal(event,'visibilitychange'); changed = callback; } };
  const c = vm.createContext({
    document: box, state: { file: 'activity' }, own: { answersTimer: 0 },
    answers: { hidden: true }, answersBtn: { setAttribute() {} },
    answersList: { replaceChildren(...nodes) { output.splice(0, output.length, ...nodes); }, append(node) { output.push(node); } },
    h(tag, cls, value) { return value; }, Core: { answersByBoy: () => [] },
    call({ action, file }) { return new Promise((resolve, reject) => reads.push({ action, file, resolve, reject })); },
    setInterval(cb, ms) { assert.equal(ms, 10000); timers.set(++id, cb); return id; },
    clearInterval(k) { timers.delete(k); },
  });
  vm.runInContext(js.slice(from, to), c);
  return { c, reads, output, timers, tick: () => [...timers.values()].forEach(fn => fn()), visibility(hidden) { box.hidden = hidden; changed(); } };
}
const settled = () => new Promise(resolve => setImmediate(resolve));

test('an open Answers panel polls when visible only and refreshes immediately on return', async () => {
  const r = runner();
  r.c.showAnswers(true);
  assert.deepEqual(r.reads.map(x => x.action), ['iaWork']);
  r.reads[0].resolve({ work: [] }); await settled();
  r.visibility(true); r.tick(); r.tick();
  assert.equal(r.reads.length, 1, 'no background requests');
  r.visibility(false);
  assert.equal(r.reads.length, 2, 'refresh does not wait for next scheduled tick');
  r.tick(); assert.equal(r.reads.length, 2, 'no concurrent refresh for the same panel');
  r.reads[1].resolve({ work: [] }); await settled();
  r.tick(); assert.equal(r.reads.length, 3, 'normal visible cadence still works');
  r.c.showAnswers(false);
  r.visibility(true); r.visibility(false); r.tick();
  assert.equal(r.reads.length, 3, 'closed drawer stays idle');
  assert.equal(r.timers.size, 0);
});
test('an old refresh cannot overwrite a reopened drawer for the same file', async () => {
  const r = runner();
  r.c.showAnswers(true);
  r.c.showAnswers(false);
  r.c.showAnswers(true);
  assert.equal(r.reads.length, 2);
  r.reads[1].resolve({ work: [] }); await settled();
  assert.deepEqual(r.output, ['No answers saved yet.']);
  r.reads[0].reject(new Error('old request')); await settled();
  assert.deepEqual(r.output, ['No answers saved yet.']);
});
