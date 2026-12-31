'use strict';
// The home panel's days and its question to the server, and the totals in the message to the activity (issue #1683).
const test = require('node:test'), assert = require('node:assert/strict');
const { create, countdown, daysTo } = require('../shared/mivtza-home.js'), Bridge = require('../class-activities/approval.js');
const at = s => Date.parse(s), D = '2027-01-18', tick = () => new Promise(r => setImmediate(r));

test('the days follow New York, change at midnight there, and never go below zero', () => {
  assert.equal(countdown(D, at('2026-12-30T20:00:00Z')), '19 days to go');
  assert.equal(countdown(D, at('2027-01-17T04:59:00Z')), '2 days to go'); assert.equal(countdown(D, at('2027-01-17T05:01:00Z')), '1 day to go');
  assert.equal(countdown(D, at('2027-01-18T05:00:00Z')), 'Today!'); assert.equal(countdown(D, at('2027-01-19T04:59:00Z')), 'Today!');
  assert.equal(countdown(D, at('2027-01-19T05:00:00Z')), ''); assert.equal(countdown('', 0), ''); assert.equal(countdown('soon', 0), '');
  assert.equal(daysTo('2027-03-15', at('2027-03-13T17:00:00Z')), 2, 'over the clock change');
});

// The smallest stand-in for the page.
function box() {
  const node = tag => ({ tag, className: '', textContent: '', hidden: false, kids: [], appendChild(n) { this.kids.push(n); return n; } }), b = node('div'), cls = new Set(['hidden']);
  b.classList = { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) }; b.shown = () => !cls.has('hidden');
  Object.defineProperty(b, 'textContent', { get: () => '', set() { b.kids = []; } });
  b.ownerDocument = { visibilityState: 'visible', createElement: node }; return b;
}
function home(answer) {
  const s = { t: at('2027-01-10T17:00:00Z'), asked: 0, answer, box: box() };
  s.p = create({ box: s.box, now: () => s.t, href: 'm.html', setTimer() {}, ask: () => { s.asked++; return Promise.resolve().then(() => { if (s.answer instanceof Error) throw s.answer; return s.answer; }); } });
  return s;
}
test('it shows only what the server says, asks once in five minutes, and goes away at once without the sign', async () => {
  const s = home({ mivtza: { day: D } });
  assert.equal(s.asked, 0); s.p.update('b4et/s4'); assert.equal(s.box.shown(), false); await tick();
  assert.equal(s.box.shown(), true); assert.deepEqual(s.box.kids.map(k => k.textContent), ['Yud Shevat • י׳ שבט', '8 days to go', 'Open Mivtza']); assert.equal(s.box.kids[2].href, 'm.html');
  for (let i = 0; i < 20; i++) s.p.update('b4et/s4'); assert.equal(s.asked, 1);
  s.t += 5 * 60000; s.answer = { mivtza: null }; s.p.update('b4et/s4'); await tick(); assert.equal(s.asked, 2); assert.equal(s.box.shown(), false);
  s.answer = { mivtza: { day: D } }; s.p.update('b5/s4'); await tick(); assert.equal(s.box.shown(), true); s.p.update(''); assert.equal(s.box.shown(), false);
});
test('a late answer for the class he left is not used; a failed question is asked again, and what he saw stays', async () => {
  const s = home({ mivtza: { day: D } });
  s.p.update('b4et/s4'); s.p.update(''); await tick(); assert.equal(s.box.shown(), false);
  s.p.update('b4et/s4'); await tick(); s.answer = new Error('offline'); s.t += 5 * 60000; s.p.update('b4et/s4'); await tick();
  assert.equal(s.box.shown(), true); const n = s.asked; s.p.update('b4et/s4'); assert.equal(s.asked, n); s.t += 30000; s.p.update('b4et/s4'); assert.equal(s.asked, n + 1);
});

test('the activity gets the totals of a mivtza, and no such field in any other activity', async () => {
  const posts = [], on = {}, frame = { contentWindow: { postMessage: m => posts.push(m) } }, doc = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  let data = { entries: [], counts: {} };
  Bridge.attach({ frame, win: { document: doc, addEventListener: (k, f) => { on[k] = f; }, removeEventListener() {} }, call: async () => data, setTimer: () => 0, clearTimer() {} });
  const ready = async () => { on.message({ source: frame.contentWindow, data: { type: 'sols-approval-ready' } }); await tick(); await tick(); return posts.at(-1); };
  assert.equal('mivtza' in await ready(), false);
  data = { ...data, mivtza: { mine: 2, classTotal: 9 } }; assert.deepEqual((await ready()).mivtza, { mine: 2, classTotal: 9 });
  assert.equal(Bridge.problemOf({ status: 403, reason: 'closed', message: 'over' }).code, 'closed');
});
