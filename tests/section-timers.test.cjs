// Timed Open all / Close all for a section of "What can the boys use?" (arcade-open-policy.js SECTION TIMERS, multiplayer/section-timers.js).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const policy = require('../arcade-open-policy.js'), ui = require('../multiplayer/section-timers.js'), status = require('../boys-panel-status.js');
const NOW = Date.parse('2026-12-15T20:00:00Z'), MIN = 60000;   // 3:00 pm in New York
const recess = policy.idsInGroup('recess'), learning = policy.idsInGroup('learning');
// Applies a flat update the way the database does (null removes).
function apply(state, writes) {
  const s = structuredClone(state);
  for (const [k, v] of Object.entries(writes)) {
    const parts = k.split('/'), last = parts.pop(); let n = s;
    for (const p of parts) n = n[p] ??= {};
    if (v === null) delete n[last]; else n[last] = v;
  }
  return s;
}
const open = (s, id, at = NOW) => policy.evaluate(s, id, at).open;
const list = (s, ids, at) => ids.map(id => open(s, id, at));
const mixed = () => ({ itemAccess: { openUntil: { bingo: NOW + 300 * MIN, tag: NOW + 5 * MIN }, closedUntil: { ludo: NOW + 300 * MIN }, defaultOn: { ludo: true, set: true } } });

for (const opening of [true, false]) test(`${opening ? 'Open' : 'Close'} all for 10 minutes covers the section only, then it is exactly as it was`, () => {
  const before = mixed(), s = apply(before, policy.sectionWrites(before, 'recess', opening, NOW + 10 * MIN, NOW));
  assert.ok(list(s, recess, NOW + 9 * MIN).every(v => v === opening));
  assert.deepEqual(list(s, learning), list(before, learning), 'other sections are not touched');
  assert.equal(open(s, 'chazara'), open(before, 'chazara'));
  assert.deepEqual(list(s, recess, NOW + 10 * MIN), list(before, recess, NOW + 10 * MIN));
  assert.ok(open(s, 'bingo', NOW + 11 * MIN)); assert.ok(open(s, 'set', NOW + 11 * MIN)); assert.ok(!open(s, 'ludo', NOW + 11 * MIN));
  const stopped = apply(s, policy.sectionStopWrites(s, 'recess'));
  assert.deepEqual(list(stopped, recess), list(before, recess), 'Stop does the same at once');
});

test('the answer says when the timer ends, so a boy\'s page looks again at that moment (also when it opens again)', () => {
  let s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.deepEqual(policy.evaluate(s, 'tag', NOW), { open: true, reason: 'section-open', until: NOW + 10 * MIN });
  s = apply(s, policy.sectionWrites(s, 'recess', false, NOW + 15 * MIN, NOW));
  assert.deepEqual(policy.evaluate(s, 'tag', NOW), { open: false, reason: 'section-closed', until: NOW + 15 * MIN });
  assert.match(fs.readFileSync('game-gate.js', 'utf8'), /if \(r\.until > 0\) arcadeTimer = setTimeout\(redecide/);
});

test('"until I close it" lasts past midnight and has no end time', () => {
  const s = apply({}, policy.sectionWrites({}, 'learning', true, policy.FOREVER, NOW));
  assert.ok(open(s, learning[0], NOW + 30 * 24 * 60 * MIN));
  assert.equal(policy.evaluate(s, learning[0], NOW).until, 0);
  assert.equal(policy.sectionTimer(s, 'learning', NOW).forever, true);
});

test('Lock Games still beats a section that is open', () => {
  const s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.equal(open({ ...s, gamesLocked: true }, 'tag'), false);
});

test('a game that moves to another section follows that section\'s timer: class move, and the school\'s categories', () => {
  let s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.ok(open(s, 'bingo')); assert.ok(!open(s, 'yiddish'));
  s = apply(s, policy.settingWrites('group', 'bingo', 'learning'));
  s = apply(s, policy.settingWrites('group', 'yiddish', 'recess'));
  assert.ok(!open(s, 'bingo'), 'left the open section'); assert.ok(open(s, 'yiddish'), 'joined the open section');
  const t = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.ok(!open({ ...t, groups: { tag: 'learning' } }, 'tag')); assert.ok(!open({ ...t, school: { groups: { tag: 'learning' } } }, 'tag'));
});

test('one tap during a section timer wins for that item, and moving the item or a new timer forgets the tap', () => {
  const tap = (s, id, writes) => apply(s, { ...writes, ...policy.pickWrites(s, id, NOW) });
  let s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  s = tap(s, 'tag', policy.closeWrites(['tag'], NOW));
  assert.ok(!open(s, 'tag')); assert.ok(open(s, 'bingo'));
  assert.ok(open(apply(s, policy.sectionWrites(s, 'recess', true, NOW + 15 * MIN, NOW)), 'tag'), 'a new Open all opens it too');
  const moved = apply(apply(s, policy.sectionWrites(s, 'learning', true, NOW + 10 * MIN, NOW)), policy.settingWrites('group', 'tag', 'learning'));
  assert.ok(open(moved, 'tag'), 'moved: follows the new section');
  let c = apply({}, policy.sectionWrites({}, 'recess', false, NOW + 10 * MIN, NOW));
  c = tap(c, 'tag', policy.openWrites(['tag'], NOW, 5));
  assert.ok(open(c, 'tag')); assert.ok(!open(c, 'bingo'));
  assert.deepEqual(policy.pickWrites({}, 'tag', NOW), {}, 'no timer: nothing extra is written');
});

test('setting an item to open every day while its section is closed for now opens it at once (the newest choice wins)', () => {
  let s = apply({}, policy.sectionWrites({}, 'tool', false, NOW + 60 * MIN, NOW));
  s = apply(s, { ...policy.settingWrites('defaultOn', 'chazara', true), ...policy.pickWrites(s, 'chazara', NOW) });
  assert.ok(open(s, 'chazara')); assert.ok(!open(s, 'halacha'));
  assert.match(fs.readFileSync('games-tools-settings.js', 'utf8'), /wantOpen \? policy\.pickWrites\(policyState\(\), id, schoolNow\(\)\)/);
});

test('student tools and lab tools are sections of their own, and daily minutes still count', () => {
  const s = apply({}, policy.sectionWrites({}, 'tool', true, NOW + 10 * MIN, NOW));
  assert.ok(open(s, 'chazara')); assert.ok(!open(s, 'lab-abcdefgh12')); assert.ok(!open(s, 'tag'));
  const l = apply({}, policy.sectionWrites({}, 'lab', true, NOW + 10 * MIN, NOW));
  assert.ok(open(l, 'lab-abcdefgh12')); assert.ok(!open(l, 'chazara'));
  const r = apply({ itemAccess: { dailyMinutes: { tag: 5 } } }, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.equal(policy.evaluateFor(r, 'tag', 'boy', 300, NOW).reason, 'time-used');
});

test('every write fits the live database rules as they are (no rules change), for any section id', () => {
  const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8')).rules.multiplayerCenter.workspaces.$workspaceId.classes.$classId.itemAccess;
  const key = /\$item\.matches\(\/(.*?)\/\)/;
  const s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + MIN, NOW));
  for (const w of [policy.sectionWrites({}, 'my-new-section', true, policy.FOREVER, NOW), policy.sectionWrites({}, 'recess', false, NOW + MIN, NOW), policy.pickWrites(s, 'lab-' + 'a'.repeat(32), NOW), ...policy.ITEMS.map(i => policy.pickWrites(s, i.id, NOW))])
    for (const [p, v] of Object.entries(w)) {
      if (p === 'gamesLocked') { assert.equal(v, false); continue; }
      const [, leaf, id] = p.split('/');
      assert.ok(['openUntil', 'closedUntil'].includes(leaf));
      assert.match(id, new RegExp(rules[leaf].$item['.validate'].match(key)[1]));
      assert.ok(v === null || (typeof v === 'number' && v >= 0));
    }
});

test('the choices are 10 min, 15 min, rest of today, until I close it and custom; custom needs 1 to 1440 minutes', () => {
  assert.deepEqual(ui.options(true).map(o => o[1]), ['10 min', '15 min', 'Rest of today', 'Until I close it', 'Custom…']);
  assert.equal(ui.options(false)[3][1], 'Until I open it');
  assert.equal(ui.untilFor(policy, '10', '', NOW).until, NOW + 10 * MIN);
  assert.equal(ui.untilFor(policy, 'custom', '45', NOW).until, NOW + 45 * MIN);
  assert.equal(ui.untilFor(policy, 'today', '', NOW).until, Date.parse('2026-12-16T05:00:00Z'));
  assert.equal(ui.untilFor(policy, 'keep', '', NOW).until, policy.FOREVER);
  for (const bad of ['', ' ', '0', '-3', 'abc', '1441']) assert.ok(ui.untilFor(policy, 'custom', bad, NOW).error, JSON.stringify(bad));
});

test('the time left reads clearly', () => {
  assert.equal(ui.left(9 * MIN + 42000), '9:42'); assert.equal(ui.left(200 * MIN), '3 h 20 min'); assert.equal(ui.left(120 * MIN), '2 h');
  assert.equal(ui.label({ open: true, until: NOW + 10 * MIN }, NOW), 'Open for 10:00 more');
  assert.equal(ui.label({ open: true, forever: true }, NOW), 'Open until you close it');
  assert.equal(ui.label({ open: false, forever: true }, NOW), 'Closed until you open it');
});

test('every place that decides "open now" knows the school\'s categories, and the panel\'s count follows the timer', () => {
  const gate = fs.readFileSync('game-gate.js', 'utf8'), center = fs.readFileSync('multiplayer/center.js', 'utf8');
  assert.match(gate, /\["schoolDefaults","gameGroups"\]/); assert.match(gate, /arcadeState\.groups = snap\.val\(\)/);
  assert.match(center, /state\.groups = groupMap/); assert.match(center, /itemState\.groups = snap\.val\(\)/);
  const s = apply({}, policy.sectionWrites({}, 'recess', true, NOW + 10 * MIN, NOW));
  assert.equal(status.summarize(policy, s, NOW).open, recess.length);
  assert.equal(status.describe(policy, s, NOW).find(i => i.id === 'tag').timer.open, true);
});

test('a redraw of the full page keeps the scroll place: the list gets its height before the place is put back', () => {
  const center = fs.readFileSync('multiplayer/center.js', 'utf8');
  const fit = center.indexOf('fitPanelList(); requestAnimationFrame(fitPanelList);'), back = center.indexOf('list.scrollTop = keepTop;');
  assert.ok(fit > 0 && back > fit);
});
