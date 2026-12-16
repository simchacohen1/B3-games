'use strict';
// Every closed item says "🔒 Closed" right away, without a tap, live, for the boys and on the teacher's own view.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const marks = require('../shared/closed-marks.js');
const policy = require('../arcade-open-policy.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const now = Date.now(), later = now + 3600000;
const snap = (itemAccess, more) => Object.assign({ ready: true, state: { itemAccess }, studentId: 's1', usage: {} }, more);

test('All closed: every tool, every game, the Arcade and a lab tool say "🔒 Closed"', () => {
  const s = snap(null);
  for (const id of policy.ITEMS.map(i => i.id).concat('multiplayer-center', 'lab-abcdefgh')) assert.deepEqual(marks.status(s, id, now), { open: false, text: '🔒 Closed' }, id);
});

test('one tool opened: it is open, all the others stay marked; closed again: it is marked again; a timer ends by the clock', () => {
  const s = snap({ openUntil: { chazara: later } });
  assert.equal(marks.status(s, 'chazara', now).open, true);
  assert.equal(marks.status(s, 'halacha', now).open, false);
  assert.equal(marks.status(s, 'multiplayer-center', now).open, false, 'a tool does not open the Arcade');
  assert.equal(marks.status(s, 'chazara', later + 1).open, false);
  assert.equal(marks.status(snap({ openUntil: { checkers: later } }), 'multiplayer-center', now).open, true, 'one open game opens the Arcade');
});

test('"Allow now" while the class is locked: only the allowed ones are open, whatever the normal list says', () => {
  const s = snap({ openUntil: { halacha: later } }, { allow: { locked: true, ids: ['chazara'] } });
  assert.equal(marks.status(s, 'chazara', now).open, true);
  assert.equal(marks.status(s, 'halacha', now).open, false);
  assert.equal(marks.status(s, 'multiplayer-center', now).open, false);
  assert.equal(marks.status(snap(null, { allow: { locked: true, ids: ['set'] } }), 'multiplayer-center', now).open, true);
  assert.equal(marks.status(snap({ openUntil: { halacha: later } }, { allow: { locked: false, ids: [] } }), 'halacha', now).open, true);
});

test('not known yet is never shown as closed, and a panel opening or a live lesson counts as open', () => {
  assert.equal(marks.status({ ready: false, state: {} }, 'chazara', now), null);
  assert.equal(marks.status(snap(null), 'class-dashboard', now), null, 'not an item boys open or close');
  assert.equal(marks.status(snap(null, { overrideOpen: id => id === 'halacha' }), 'halacha', now).open, true);
  assert.equal(marks.status(snap(null, { liveLesson: true }), 'class-pointer', now).open, true);
  assert.equal(marks.status(snap(null, { liveLesson: true }), 'halacha', now).open, false);
});

test('a game whose daily minutes are used up says so, only for that boy', () => {
  const s = snap({ openUntil: { checkers: later }, dailyMinutes: { checkers: 1 } }, { usage: { checkers: 90 } });
  assert.deepEqual(marks.status(s, 'checkers', now), { open: false, text: '🔒 Time used up' });
  assert.equal(marks.status(Object.assign({}, s, { studentId: '' }), 'checkers', now).open, true, 'the teacher sees the class answer');
});

test('every home tile belongs to a real item', () => {
  global.B3HomeToolRegistry || require('../shared/home-tool-registry.js');
  globalThis.B3HomeToolRegistry.groups.forEach(g => g.tiles.forEach(t => {
    const id = marks.itemFor(t.key || t.id);
    assert.ok(id === 'multiplayer-center' || policy.isKnown(id), (t.key || t.id) + ' -> ' + id);
  }));
});

test('watch: live without a reload, quiet until every answer is in, and the first report comes after it has returned', async () => {
  const on = {}, db = { ref: p => ({ on(_e, ok) { on[p.split('/').pop()] = ok; if (!p.endsWith('itemAccess')) ok({ val: () => null }); return ok; }, off() {} }) };
  let n = 0, w = null;
  w = marks.watch({ db, workspaceId: 'w', classId: 'c', studentId: 's1', onChange: x => { assert.equal(x, w); n++; } });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(n, 0); assert.equal(w.status('chazara'), null);
  on.itemAccess({ val: () => null }); assert.equal(n, 1); assert.equal(w.status('chazara').open, false);
  on.itemAccess({ val: () => ({ openUntil: { chazara: Date.now() + 60000 } }) }); assert.equal(n, 2); assert.equal(w.status('chazara').open, true);
  on.itemAccess({ val: () => ({ closedUntil: { chazara: Date.now() + 60000 } }) }); assert.equal(n, 3); assert.equal(w.status('chazara').open, false);
  w.stop();
});

test('the marks are on every page: home, Arcade, Labs, Class Activities, Teacher Home', () => {
  for (const p of ['index.html', 'multiplayer/index.html', 'labs/index.html', 'class-activities/teacher.html', 'teacher-home.html']) {
    const h = read(p);
    assert.match(h, /shared\/closed-marks\.js/, p); assert.match(h, /shared\/closed-marks\.css/, p);
    assert.ok(h.indexOf('arcade-open-policy.js') > 0 && h.indexOf('arcade-open-policy.js') < h.indexOf('closed-marks.js'), p + ' loads the rule first');
  }
  assert.match(read('index.html'), /window\.B3ClosedMarksFor=\(\)=>isGuest\(\)\?null/);
  assert.match(read('teacher-home.html'), /setClosedMarks\(cur\);setWaitingClass\(user,cur\);/);
  assert.match(read('teacher-home-ui.js'), /drawHome\(\); paintClosed\(\);.*fit\(\);/, 'marked before the page is fitted, so it never scrolls');
  assert.match(read('labs/home-tiles.js'), /b3:items-changed/);
});

test('Arcade: a closed game stays on the page but is no button for a boy; the teacher can still play it', () => {
  const c = read('multiplayer/center.js');
  assert.match(c, /shut = !!closed && !isTeacherView\(\)/);
  assert.match(c, /make\(shut \? "div" : "button", shut \? "game-shut" : "game-launch"\)/);
  assert.match(c, /if \(shut\) \{ card\.appendChild\(button\); return card; \}/, 'no click handler on a closed game');
  assert.match(c, /return GAME_CATEGORIES\[game\.key\] === category\.key; \}\)/, 'closed games are not left out');
});

test('the laptop layouts are on the pages, and the fixed corner buttons stay with the top of the page', () => {
  assert.match(read('index.html'), /home-fit\.css/); assert.match(read('multiplayer/index.html'), /center-fit\.css/);
  assert.match(read('home-fit.css'), /:is\(\.admin-button,\.home-class-bar,\.approval-button\)\{position:absolute\}/, 'else they cover a tile when the page is scrolled on a small window');
});

test('a closed tool never says "come and practice"', () => {
  assert.match(read('shared/closed-marks.css'), /\.game-card\.b3-closed>\.student-nudge\{display:none!important\}/);
});

test('Class Activities (teacher): the folder column leaves the bottom corner to the Report a bug button', () => {
  assert.match(read('class-activities/teacher.html'), /@media\(min-width:901px\)\{\.side\{margin-bottom:30px\}\}/);
});

test('the marks go by the school clock, not the computer\'s own', () => {
  assert.match(read('shared/closed-marks.js'), /school-clock\.js\?v=/);
  assert.match(read('multiplayer/center.js'), /evaluateFor\(itemState, game\.key, sessionId, itemUsage\[game\.key\] \|\| 0, schoolNow\(\)\)\.reason === "time-used"/);
});

test('the compact home layout never shows a tile the page has hidden', () => {
  const css = read('home-fit.css'), show = css.indexOf('.game-group .student-card-shell>.game-card{display:grid!important');
  const hide = css.indexOf('.game-group .student-card-shell>.game-card:is(.hidden,.tile-locked-out){display:none!important}');
  assert.ok(show > 0 && hide > show, 'hidden and locked-out tiles are hidden again after the grid rule');
});

test('"Allow now" on the home page: the mark goes at once, and a tap is checked again before it is blocked', () => {
  const js = read('shared/closed-marks.js');
  assert.match(js, /attributeFilter: \['data-teacher-locked'\]/); assert.match(js, /addEventListener\('b3lock:allow'/);
  assert.match(js, /marks\(\); \/\/ opened a moment ago/);
});
