'use strict';
// The flame board on the teacher's Davening page: only the boys whose Chayus Meter is on, each flame at the level saved for today.
// Fictional ids and names only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../davening-sync/flame-board.js');
const S = require('../davening-sync/sync.js');
const M = require('../chayus-meter/core.js');
const H = require('../chayus-meter/history.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const NOW = 1000000, DAY = '2026-12-23';
const on = (v, at = NOW - 1000, s = 'on') => ({ s, v, st: 0.5, at });
const input = extra => Object.assign({ roster: { a: 'Zev Sample', b: 'Avi Demo', c: 'Moshe Test', d: 'Dov Example' }, day: DAY, now: NOW, describe: S.describeLive, levelInfo: M.levelInfo, history: null, live: {} }, extra);

test('only boys whose meter is on or paused are shown, by name and never by level', () => {
  const rows = F.rows(input({
    live: { a: on(true), b: on(false), c: on(false, NOW - S.STALE_LIVE_MS - 1), d: on(false, NOW - 1000, 'paused') },
    history: { students: { a: { days: { [DAY]: { countedSeconds: 1800 } } }, b: { days: { [DAY]: { countedSeconds: 61 } } }, c: { days: { [DAY]: { countedSeconds: 900 } } } } }
  }));
  assert.deepEqual(rows.map(r => r.name), ['Avi Demo', 'Dov Example', 'Zev Sample'], 'c stopped reporting, so he is off');
  assert.deepEqual(rows.map(r => r.kind), ['quiet', 'paused', 'voice']);
  assert.deepEqual(rows.map(r => r.level), [1, 0, 10]);
  assert.equal(rows[2].climbed, 10, 'the top level is the top step, never above it');
});

test('a flame stands between two steps by how close the next level is', () => {
  const [r] = F.rows(input({ live: { a: on(true) }, history: { students: { a: { days: { [DAY]: { countedSeconds: 240 } } } } } }));
  assert.equal(r.level, 2); assert.equal(r.levelName, 'Kindling');
  assert.equal(r.climbed, 2.5, '4 minutes is half way from level 2 (3 min) to level 3 (5 min)');
});

test('levels that were not read are "not known", never level 0; yesterday does not count', () => {
  assert.equal(F.rows(input({ live: { a: on(true) } }))[0].known, false);
  const [r] = F.rows(input({ live: { a: on(true) }, history: { students: { a: { days: { '2026-12-22': { countedSeconds: 1800 } } } } } }));
  assert.equal(r.known, true); assert.equal(r.level, 0);
});

test('rows are even and hold every boy', () => {
  for (const big of [true, false]) for (let n = 1; n <= 40; n++) {
    const { lines, cols } = F.layout(n, big);
    assert.ok(lines * cols >= n && (lines - 1) * cols < n, `${n}: ${lines} x ${cols}`);
    assert.ok(cols <= (big ? 12 : 9));
  }
  assert.deepEqual(F.layout(10, false), { lines: 2, cols: 5 }, 'not nine and then one alone');
});

test('both Davening pages load it before the sync, only a teacher gets it, and it goes at the top', () => {
  for (const kind of ['et', 'wt']) {
    const html = read(`davening_student_app_${kind}/index.html`);
    const at = f => html.indexOf(f);
    assert.ok(at('chayus-meter/history.js?v=') > 0 && at('chayus-meter/history.js?v=') < at('davening-sync/sync.js?v='));
    assert.ok(at('davening-sync/flame-board.js?v=') > 0 && at('davening-sync/flame-board.js?v=') < at('davening-sync/sync.js?v='));
    assert.ok(html.includes('id="liveGrid"'), 'the list with the microphone notes stays');
  }
  const sync = read('davening-sync/sync.js');
  assert.ok(sync.indexOf('DaveningFlames.mount(') > sync.indexOf('async function startTeacher('), 'made in the teacher part only');
  assert.match(read('davening-sync/flame-board.js'), /o\.host\.prepend\(board\)/);
});

test('it only reads: no database path and no write of its own, and names are set as text', () => {
  const src = read('davening-sync/flame-board.js');
  assert.doesNotMatch(src, /\.set\(|\.update\(\{|\.ref\(|fetch\(/);
  assert.match(src, /k\.name\.textContent = r\.name/);
  assert.match(H.fetchHistory.toString(), /chayus-class-history/);
});
