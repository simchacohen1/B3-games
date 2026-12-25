'use strict';
// The one lock's check from the pages (shared/one-lock-client.js). Owner, 22 Dec 2026: oneLockStatus was 179,886 of 269,206 function
// calls in one school day. A page now makes ONE shared check, hears a change at once, and otherwise asks only every 5 minutes; while
// any signal is missing it still asks every 30 seconds. These tests keep it that way.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const CODE = read('shared/one-lock-client.js');
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

// A page with its own clock, a pretend database (refuse: paths that never answer) and a pretend server.
function page({ answer = {}, refuse = [], connected = true } = {}) {
  let now = 1e12, id = 0; const timers = new Map(), calls = [], refs = new Map(), shown = [];
  const w = { answer: Object.assign({ on: true, open: ['chazara'], classIds: ['c1'] }, answer), calls, refs, delay: null };
  const Clock = class extends Date { static now() { return now; } };
  const store = {};
  const root = {
    Date: Clock, console, JSON, Promise,
    setTimeout: (fn, ms) => { timers.set(++id, { at: now + (ms || 0), fn }); return id; }, clearTimeout: i => timers.delete(i),
    sessionStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { visibilityState: 'visible', addEventListener: (_, fn) => shown.push(fn), removeEventListener: (_, fn) => { const i = shown.indexOf(fn); if (i >= 0) shown.splice(i, 1); } },
    fetch: async (_, o) => {
      calls.push({ at: now, body: JSON.parse(o.body) });
      const a = Object.assign({ now }, w.answer);
      if (w.delay) await w.delay;
      return { ok: true, json: async () => a };
    }
  };
  root.window = root;
  vm.createContext(root); vm.runInContext(CODE, root);
  w.root = root; w.api = root.B3OneLockClient;
  w.listen = (p, cb) => {
    refs.set(p, cb);
    if (!refuse.includes(p)) Promise.resolve().then(() => refs.get(p) === cb && cb({ val: () => p === '.info/connected' ? connected : null }));
    return () => refs.delete(p);
  };
  w.fire = (p, v) => { assert.ok(refs.has(p), 'the page listens to ' + p); refs.get(p)({ val: () => v }); };
  w.show = () => shown.slice().forEach(f => f());
  w.go = async ms => {
    const end = now + ms; await flush();
    for (;;) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = Math.max(now, next[1].at); timers.delete(next[0]); next[1].fn(); await flush();
    }
    now = end;
  };
  w.now = () => now;
  w.watch = (items, extra) => { const seen = []; const h = w.api.watch(Object.assign({ token: async () => 't', items, listen: w.listen, onChange: s => seen.push(s) }, extra)); return { seen, h }; };
  return w;
}
const MIN = 60000;

test('two scripts on a page share one check, and both get the answer', async () => {
  const w = page(), a = w.watch(['chazara']), b = w.watch(['chazara']);
  await w.go(1000);
  assert.equal(w.calls.length, 1);
  assert.equal(a.seen.at(-1).open[0], 'chazara'); assert.equal(b.seen.at(-1).open[0], 'chazara');
  // Both scripts may load the file: the second copy leaves the first one in charge.
  const first = w.root.B3OneLockClient; vm.runInContext(CODE, w.root); assert.equal(w.root.B3OneLockClient, first);
});

test('an hour with nothing changing is about 13 checks, not 240', async () => {
  const w = page(); w.watch(['chazara']); w.watch(['chazara']);
  await w.go(60 * MIN);
  assert.ok(w.calls.length <= 14, w.calls.length + ' checks');
  assert.ok(w.calls.length >= 11, 'it still asks now and then');
});

test('every kind of change is asked about within about a second', async () => {
  const W = 'b3Games/workspaces/b3-2026/oneLock/', C = 'multiplayerCenter/workspaces/b3-2026/';
  const w = page({ answer: { classIds: ['c1', 'et'] } }); w.watch(['chazara']);
  await w.go(2 * MIN);
  for (const p of [W + 'c1/changed', W + 'c1/now', W + 'et/now', W + 'et/changed', C + 'classes/c1/schedule', 'b3Games/siteSettings/classAccess/et/lockWindows',
    'b3Games/siteSettings/siteEnabled', 'b3Games/siteSettings/oneLockSwitchAt', C + 'gameGroups']) {
    const n = w.calls.length; w.fire(p, 1); await w.go(1100);
    assert.equal(w.calls.length, n + 1, p);
  }
});

// Found while building this: Open now / End now never stamp "changed", so a page that listened only to that mark missed them.
test('every save a teacher can make changes something the pages listen to', async () => {
  const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');
  const W = 'b3-2026', at = Date.UTC(2026, 11, 14, 14, 30), who = { uid: 'r', email: 'r@example.test', email_verified: true };
  const db = { b3Games: { workspaces: { [W]: { teachers: { r: { active: true, name: 'Rabbi A', classIds: { c1: true } } }, classes: { c1: { name: 'C1', active: true, teacherIds: { r: true }, members: { avi: { name: 'Avi', active: true } } } } } } },
    multiplayerCenter: { workspaces: { [W]: { classes: { c1: { schedule: { days: { mon: { a: { start: '09:00', end: '10:00' } } } } } } } } } };
  const get = p => p.split('/').reduce((v, k) => v?.[k], db) ?? null;
  const store = { get: async p => get(p), change: async (p, m) => {
    const keys = p.split('/'), last = keys.pop(), parent = keys.reduce((v, k) => (v[k] = v[k] || {}), db), out = m(parent[last] == null ? null : JSON.parse(JSON.stringify(parent[last])));
    if (out && out.record !== undefined) parent[last] = out.record; return out; } };
  const heard = () => JSON.stringify(page().api.signalPaths(['c1']).map(get));
  let id = '', before = heard();
  for (const body of [{ action: 'openNow', who: 'class', items: ['chazara'] }, { action: 'openNow', who: 'class', items: ['chazara'], on: false }, { action: 'endNow' },
    { action: 'slots', part: 'class', day: 'every', slots: { p1: { open: { tools: true } } } }]) {
    const r = await saveOneLock(store, who, Object.assign({ classId: 'c1', id }, body), at, { ownerEmail: 'o@example.test' }); id = r.id || id;
    assert.notEqual(heard(), before, JSON.stringify(body)); before = heard();
  }
});

test('a change while an answer is on its way is asked about again, not lost for 5 minutes', async () => {
  const w = page(); w.watch(['chazara']); await w.go(2 * MIN);
  let done; w.delay = new Promise(r => { done = r; });
  w.fire('b3Games/siteSettings/siteEnabled', 1); await w.go(1100);
  const n = w.calls.length;
  w.fire('b3Games/workspaces/b3-2026/oneLock/c1/changed', 2);
  w.delay = null; done(); await w.go(1100);
  assert.equal(w.calls.length, n + 1);
});

test('a signal that does not work (refused, or the connection is down) keeps the 30-second check', async () => {
  for (const o of [{ refuse: ['multiplayerCenter/workspaces/b3-2026/classes/c1/schedule'] }, { refuse: ['.info/connected'] }, { connected: false }]) {
    const w = page(o); w.watch(['chazara']); await w.go(10 * MIN);
    assert.ok(w.calls.length >= 20, JSON.stringify(o) + ' ' + w.calls.length);
  }
  const none = page(); none.watch(['chazara'], { listen: undefined }); await none.go(10 * MIN); assert.ok(none.calls.length >= 20);
  // The connection drops later: back to 30 seconds at once.
  const w = page(); w.watch(['chazara']); await w.go(2 * MIN); const n = w.calls.length;
  w.fire('.info/connected', false); await w.go(31000); assert.equal(w.calls.length, n + 1);
});

test('it still asks when the clock opens or closes something', async () => {
  const w = page(); w.answer.next = w.now() + 3 * MIN; w.watch(['chazara']);
  await w.go(3 * MIN - 100); const n = w.calls.length;
  w.answer.next = 0; await w.go(2000); assert.equal(w.calls.length, n + 1);
});

test('back on the tab: a fresh answer is kept, an old one is asked again', async () => {
  const w = page(); w.watch(['chazara']); await w.go(31000); const n = w.calls.length;
  w.show(); await w.go(500); assert.equal(w.calls.length, n);
  await w.go(MIN); w.show(); await w.go(500); assert.equal(w.calls.length, n + 1);
});

test('a page part whose own item was not asked about waits for its answer; it is never told "closed" by mistake', async () => {
  const w = page(); w.watch([]); await w.go(1000);
  w.answer.open = ['chazara', 'lab-x'];
  const lab = w.watch(['lab-x']); await w.go(1000);
  assert.deepEqual([...w.calls.at(-1).body.items], ['lab-x']);
  assert.ok(lab.seen.length && lab.seen.every(s => w.api.isOpen(s, 'lab-x')));
});

test('the teacher bar listens for its class, and a stopped watch is quiet', async () => {
  const w = page({ answer: { classIds: undefined } }), t = w.watch([], { classId: 'c1' }); await w.go(MIN);
  assert.ok(w.refs.has('b3Games/workspaces/b3-2026/oneLock/c1/changed'));
  assert.equal(w.calls[0].body.classId, 'c1');
  t.h.stop(); const n = w.calls.length; assert.equal(w.refs.size, 0); await w.go(20 * MIN); assert.equal(w.calls.length, n);
  assert.match(read('teacher-global-controls.js'), /B3OneLockClient\.watch\(\{ classId: id,[\s\S]{0,400}listen: function \(path, cb\)/);
});

test('the browser remembers the permission for an hour, for our addresses only (live and staging)', () => {
  const { permission } = require('../backend/functions/one-lock-status-core.cjs');
  const ask = (method, origin) => { const h = {}; let code = 0; const res = { set: (k, v) => { h[k] = v; }, status: c => { code = c; return res; }, send: () => {} };
    return { done: permission({ method, headers: { origin } }, res, ['https://sols.tools', /^https:\/\/x--[a-z]+\.web\.app$/]), h, code: () => code }; };
  const ok = ask('OPTIONS', 'https://sols.tools');
  assert.equal(ok.done, true); assert.equal(ok.code(), 204);
  assert.equal(ok.h['Access-Control-Max-Age'], '3600'); assert.equal(ok.h['Access-Control-Allow-Origin'], 'https://sols.tools');
  assert.match(ok.h['Access-Control-Allow-Headers'], /Authorization/);
  assert.equal(ask('OPTIONS', 'https://x--abc.web.app').h['Access-Control-Allow-Origin'], 'https://x--abc.web.app');
  assert.equal(ask('OPTIONS', 'https://evil.example').h['Access-Control-Allow-Origin'], undefined);
  const post = ask('POST', 'https://sols.tools'); assert.equal(post.done, false); assert.equal(post.h['Access-Control-Allow-Origin'], 'https://sols.tools');
  for (const f of ['functions', 'functions-staging']) assert.match(read(`backend/${f}/one-lock-save.js`), /oneLockStatus=onRequest\(\{region:'us-central1',maxInstances:20\},async\(req,res\)=>\{\s*if\(permission\(req,res,(STAGING_)?ORIGINS\)\)return;/);
});

test('the owner\'s switch leaves a mark every page can hear; a failed mark never undoes the switch', async () => {
  const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');
  const who = { uid: 'o', email: 'owner@example.test', email_verified: true }, saved = {};
  const store = fail => ({ get: async () => null, change: async (p, m) => { if (fail && /SwitchAt/.test(p)) throw new Error('no'); saved[p] = m(null).record; } });
  await saveOneLock(store(false), who, { action: 'switch', on: false }, 777, { ownerEmail: 'owner@example.test' });
  assert.equal(saved['b3Games/siteSettings/oneLockSwitchAt'], 777);
  assert.deepEqual(await saveOneLock(store(true), who, { action: 'switch', on: true }, 778, { ownerEmail: 'owner@example.test' }), { ok: true, on: true });
});
