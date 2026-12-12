'use strict';
// Regression for Playground Tag / Reverse Tag / Manhunt lag and missed tags (PR "smoother movement, fair tags"):
//  1. moving boys send their spot often (60 / 75 / 90 ms by room size), with speed, direction and send time;
//  2. other screens move a boy on from his last spot by how late his spots arrive (0.25 s up to 0.6 s), and ease out
//     differences more gently on a slow connection, so a slow, jittery connection still looks smooth;
//  3. the catcher's screen claims a tag on its OWN node, and the caught boy's screen checks where he really was then;
//  4. the Internet dot in the game.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const js = fs.readFileSync(path.join(__dirname, '..', 'multiplayer', 'playground.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'multiplayer', 'playground.html'), 'utf8');
function grab(name) {
  const m = new RegExp('function ' + name + '\\(').exec(js);
  assert.ok(m, name + ' exists');
  let i = js.indexOf('{', m.index), depth = 0, j = i;
  for (; j < js.length; j++) { if (js[j] === '{') depth++; else if (js[j] === '}') { depth--; if (!depth) break; } }
  return js.slice(m.index, j + 1);
}
function load(names, extra) {
  const ctx = Object.assign({ Math, Number, Infinity }, extra || {});
  vm.createContext(ctx);
  for (const n of names) vm.runInContext(grab(n), ctx);
  return ctx;
}

test('a moving boy sends his spot every 60 / 75 / 90 ms, never the old 140 ms', () => {
  const { sendGapMs } = load(['sendGapMs']);
  assert.equal(sendGapMs(2), 60); assert.equal(sendGapMs(4), 60);
  assert.equal(sendGapMs(5), 75); assert.equal(sendGapMs(8), 75);
  assert.equal(sendGapMs(9), 90); assert.equal(sendGapMs(12), 90);
  assert.doesNotMatch(js, /t - lastWrite > 140/, 'the old 140 ms send gap is back');
  assert.match(js, /vx: r2\(L\.vx\), vy: r2\(L\.vy\), st: Math\.round\(t\)/, 'spots carry speed, direction and send time');
});

test('look-ahead follows how late his spots arrive: 0.25 s on good internet, up to 0.6 s on a slow one', () => {
  const { predictAheadS } = load(['predictAheadS']);
  assert.equal(predictAheadS(0), 0.25);
  assert.equal(predictAheadS(60), 0.25);
  assert.ok(Math.abs(predictAheadS(300) - 0.45) < 1e-9);
  assert.equal(predictAheadS(450), 0.6);   // 300 ms + jitter: the "at home" connection
  assert.equal(predictAheadS(5000), 0.6);
  assert.equal(predictAheadS(undefined), 0.25);
  assert.match(grab('step'), /predictAheadS\(p\.lag\)/, 'step() uses the per-boy look-ahead, not a fixed cap');
  assert.match(js, /p\.lag = p\.lag \? p\.lag \* 0\.85 \+ late \* 0\.15 : late/, 'each boy\'s delay is measured from new spots');
});

test('easing is quick on good internet and gentler on a slow one', () => {
  const { easeRate } = load(['easeRate']);
  assert.equal(easeRate(0), 14); assert.equal(easeRate(150), 14);
  assert.ok(easeRate(275) < 14 && easeRate(275) > 7);
  assert.equal(easeRate(400), 7); assert.equal(easeRate(2000), 7);
  assert.match(grab('step'), /easeRate\(p\.lag\)/);
  assert.match(grab('step'), /> 8 \|\| Math\.abs\(ty - p\.ry\) > 8/, 'snap only when far off, so a 0.6 s look-ahead never teleports him on a turn');
});

test('the catcher claims a tag on his own node only', () => {
  const src = grab('sendClaims');
  assert.match(src, /u\['cl\/' \+ p\.id\] = \{ r: L\.round, at: Math\.round\(t\), x: r2\(L\.x\), y: r2\(L\.y\) \}/);
  assert.match(src, /put\(ident\(u\)\)/, 'claims go through put() (his own node) and carry his name');
  assert.match(src, /HANDOFF\.tag\.safeMs/, 'IT cannot claim during his safe time');
  assert.match(src, /HANDOFF\.tag\.backMs/, 'no claim on the boy who just gave IT away');
  assert.match(grab('put'), /var ref = ownRef/);
});

test('the caught boy accepts a claim only if he really was that close then (2.0, up to 2.5 when late)', () => {
  const L = { hist: [[1000, 10, 10], [1100, 11, 10], [1200, 12, 10], [1300, 13, 10]] };
  const ctx = load(['nearestAt'], { L, dist: (a, b, c, d) => Math.hypot(a - c, b - d) });
  assert.equal(ctx.nearestAt(1100, 11, 10), 0);
  assert.equal(ctx.nearestAt(1150, 14, 10), 1);          // +-250 ms window: closest he came in that time
  assert.equal(ctx.nearestAt(5000, 13, 12), 2);          // nothing in the window: the nearest moment in time
  const take = grab('takeClaim');
  assert.match(take, /Math\.min\(CLAIM_MAX, CLAIM_DIST \+ SPEED \* 0\.25 \* Math\.max\(0, age \/ 1000 - 0\.15\)\)/);
  assert.match(js, /CLAIM_DIST = 2\.0, CLAIM_MAX = 2\.5/);
  assert.match(take, /HANDOFF\.tag\.backMs/, 'back-off time still applies');
  assert.match(take, /becomeIt\(t, p\.id\)/);
  assert.match(take, /caughtBy\(p, t\)/, 'Manhunt catches use the same check');
});

test('the game shows his own Internet dot', () => {
  assert.match(html, /id="pgNet"[^>]*class="pg-chip pg-net"|class="pg-chip pg-net"[^>]*id="pgNet"/);
  const draw = grab('drawNet');
  assert.match(draw, /good: 'Internet: good', slow: 'Internet: slow', bad: 'Internet: very slow', off: 'Internet: offline'/);
  assert.match(grab('hud'), /drawNet\(t\)/);
});

test('test-only slow-connection settings need ?pgdebug=1', () => {
  assert.match(js, /var DEBUG = params\.get\('pgdebug'\) === '1';/);
  assert.match(js, /var SIM_LAG = DEBUG \?/);
  assert.match(js, /var SIM_JIT = DEBUG \?/);
  assert.match(js, /if \(DEBUG\) \{\s*window\.__pgDebug/);
});
