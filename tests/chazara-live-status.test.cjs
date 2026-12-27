'use strict';
// New Chazara live mic roster (owner, 27 Dec 2026): small throttled statuses, per-tab entries, clear states, no audio.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const LS = require('../chazara-cycle/live-status.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('sending: a change waits at least 1.5 s; no change only every 8 s (heartbeat)', () => {
  assert.equal(LS.shouldSend('on1', null, 0), true);
  assert.equal(LS.shouldSend('on0', { key: 'on1', at: 1000 }, 2000), false);
  assert.equal(LS.shouldSend('on0', { key: 'on1', at: 1000 }, 2500), true);
  assert.equal(LS.shouldSend('on1', { key: 'on1', at: 1000 }, 8999), false);
  assert.equal(LS.shouldSend('on1', { key: 'on1', at: 1000 }, 9000), true);
});

test('voice is held 2.5 s after the meter last heard him, so breaths do not flicker', () => {
  const h = LS.voiceHold();
  assert.equal(h.sample(0, false), false);
  assert.equal(h.sample(100, true), true);
  assert.equal(h.sample(2500, false), true);
  assert.equal(h.sample(2700, false), false);
  h.sample(3000, true); h.reset();
  assert.equal(h.sample(3100, false), false);
});

test('states: heard / quiet / paused / not reviewing / no signal, and any fresh tab hearing him wins', () => {
  const now = 100000;
  assert.equal(LS.boyState(null, 'C', now), 'none');
  assert.equal(LS.boyState({ t1: { s: 'on', v: true, c: 'C', at: now - 1000 } }, 'C', now), 'heard');
  assert.equal(LS.boyState({ t1: { s: 'on', v: false, c: 'C', at: now - 1000 } }, 'C', now), 'quiet');
  assert.equal(LS.boyState({ t1: { s: 'paused', v: false, c: 'C', at: now - 1000 } }, 'C', now), 'paused');
  assert.equal(LS.boyState({ t1: { s: 'nomic', v: false, c: 'C', at: now - 1000 } }, 'C', now), 'paused');
  assert.equal(LS.boyState({ t1: { s: 'on', v: true, c: 'C', at: now - 20001 } }, 'C', now), 'stale');
  // two tabs: one paused, one hearing him
  assert.equal(LS.boyState({ a: { s: 'paused', v: false, c: 'C', at: now - 500 }, b: { s: 'on', v: true, c: 'C', at: now - 500 } }, 'C', now), 'heard');
  // an old stale tab does not hide a fresh quiet one
  assert.equal(LS.boyState({ a: { s: 'on', v: true, c: 'C', at: now - 60000 }, b: { s: 'on', v: false, c: 'C', at: now - 500 } }, 'C', now), 'quiet');
});

test('class isolation and junk: an entry for another class or a broken entry is ignored', () => {
  const now = 100000;
  assert.equal(LS.boyState({ t1: { s: 'on', v: true, c: 'OTHER', at: now } }, 'C', now), 'none');
  assert.equal(LS.boyState({ t1: { s: 'shouting', v: true, c: 'C', at: now } }, 'C', now), 'none');
  assert.equal(LS.boyState({ t1: 'x', t2: { s: 'on', v: 'yes', c: 'C', at: now } }, 'C', now), 'quiet');
  assert.deepEqual(LS.counts(['heard', 'heard', 'quiet', 'none', 'stale', 'paused']), { heard: 2, quiet: 1, paused: 1, none: 1, stale: 1 });
});

// A tiny fake database to check what the publisher writes.
function fakeDb() {
  const writes = [], removed = [], disc = [];
  return {
    writes, removed, disc,
    ref(p) { return { set(v) { writes.push([p, v]); return Promise.resolve(); }, remove() { removed.push(p); return Promise.resolve(); },
      onDisconnect() { return { remove() { disc.push(['arm', p]); }, cancel() { disc.push(['cancel', p]); } }; } }; }
  };
}

test('publisher: one entry per tab, only s/v/c/at, throttled, removed on stop, onDisconnect armed once', () => {
  let t = 0; const db = fakeDb();
  const p = LS.publisher(db, 'posukPractice/chazara/students/B1/live', 'C', { now: () => t, tab: 'tabA', win: null });
  p.start('on');
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0][0], 'posukPractice/chazara/students/B1/live/tabA');
  assert.deepEqual(Object.keys(db.writes[0][1]).sort(), ['at', 'c', 's', 'v']);
  for (let i = 0; i < 50; i++) { t += 20; p.update('on', i % 2 === 0); }   // 50 changes in 1 s: none sent yet
  assert.equal(db.writes.length, 1);
  t = 1600; p.update('on', true);
  assert.equal(db.writes.length, 2);
  assert.equal(db.writes[1][1].v, true);
  p.update('paused', true);                                                  // paused never says "heard"
  t = 3200; p.update('paused', true);
  assert.equal(db.writes[2][1].s, 'paused'); assert.equal(db.writes[2][1].v, false);
  assert.equal(db.disc.filter(d => d[0] === 'arm').length, 1);
  p.stop();
  assert.deepEqual(db.removed, ['posukPractice/chazara/students/B1/live/tabA']);
  t = 9000; p.update('on', true);
  assert.equal(db.writes.length, 3, 'nothing after stop');
});

test('two tabs write different keys, so one tab closing never removes the other', () => {
  const db = fakeDb();
  const a = LS.publisher(db, 'L', 'C', { tab: 'a', win: null }), b = LS.publisher(db, 'L', 'C', { tab: 'b', win: null });
  a.start('on'); b.start('on'); a.stop();
  assert.deepEqual(db.removed, ['L/a']);
  assert.deepEqual(db.writes.map(w => w[0]), ['L/a', 'L/b']);
  b.stop();
});

test('boy page: publishes only in a running session, never in teacher preview; no audio leaves; notice is shown', () => {
  const app = read('chazara-cycle/app.js'), html = read('chazara-cycle/index.html'), lsSrc = read('chazara-cycle/live-status.js');
  assert.match(app, /if \(!LS \|\| state\.preview \|\| !state\.sid \|\| !state\.db\) return;/);
  assert.match(app, /liveStatus\('start'\)/); assert.match(app, /liveStatus\('stop'\)/);
  assert.match(app, /liveStatus\(why === 'nomic' \? 'nomic' : 'paused'\)/);
  assert.match(html, /Your teacher can see whether the mic hears you right now\. No sound is sent\./);
  assert.match(html, /live-status\.js\?v=20261227-roster2/);
  assert.doesNotMatch(lsSrc, /getFloat|MediaRecorder|new Blob|\.samples|rmsFrom/);
  assert.doesNotMatch(lsSrc.replace(/\/\*[\s\S]*?\*\//, ''), /daveningLive/);
  // the status never touches points or progress
  const fn = app.slice(app.indexOf('function liveStatus('), app.indexOf('function counted('));
  assert.doesNotMatch(fn, /creditPasuk|report\(|server\(|cycle/);
});

test('teacher page: Live now roster reads only the boys of the open class, with counts and a Show everyone switch', () => {
  const t = read('chazara-cycle/teacher.html');
  assert.match(t, /id="roster"/); assert.match(t, /id="rosterAll"/);
  assert.match(t, /roster\.watch\(c\.id,rows\)/);
  assert.match(t, /"posukPractice\/chazara\/students\/"\+b\.id\+"\/live"/);
  assert.match(t, /function stop\(\)\{refs\.forEach\(r=>r\.off\(\)\)/);
  assert.match(t, /says nothing about how well he reads/);
});

test('reconnect: after the connection comes back, the drop-removal is armed again and the status is sent at once', () => {
  const writes = [], disc = []; let connCb = null;
  const db = { ref(p) {
    if (p === '.info/connected') return { on(ev, cb) { connCb = cb; }, off() { connCb = null; } };
    return { set(v) { writes.push(v); return Promise.resolve(); }, remove() { return Promise.resolve(); }, onDisconnect() { return { remove() { disc.push('arm'); }, cancel() {} }; } };
  } };
  let t = 0;
  const p = LS.publisher(db, 'L', 'C', { tab: 'a', win: null, now: () => t });
  p.start('on');
  assert.equal(disc.length, 1); assert.equal(writes.length, 1);
  connCb({ val: () => false });                 // dropped
  t = 500; connCb({ val: () => true });         // back: arm again and send now, without waiting for the heartbeat
  assert.equal(disc.length, 2); assert.equal(writes.length, 2);
  p.stop();
  assert.equal(connCb, null, 'listener removed on stop');
});

test('Live now bar: counts spaced apart, chips start at the left in the order heard, quiet, paused, no signal', () => {
  const t = read('chazara-cycle/teacher.html');
  assert.match(t, /#rosterCounts\{display:inline-flex;flex-wrap:wrap;gap:4px 14px\}/);
  assert.match(t, /#rosterChips\{direction:ltr;flex-direction:row;justify-content:flex-start\}/);
});
