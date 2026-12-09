'use strict';
// Open/Closed switch + tick box on every tool and game tile a teacher sees (Multiplayer Center cards, Teacher Home tiles), one sticky selection bar.
// Browser checks: e2e-staging/teacher-item-switches.spec.ts.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const read = p => fs.readFileSync(p, 'utf8');
const mod = read('teacher-item-switches.js'), center = read('multiplayer/center.js'), home = read('teacher-home.html'), reg = read('shared/home-tool-registry.js');
const policy = require('../arcade-open-policy.js');

test('the shared module uses only the shared policy writes (same as the top bar and the panel) and is teacher-only', () => {
  for (const fn of ['policy.openWrites', 'policy.closeWrites', 'policy.evaluate']) assert.ok(mod.includes(fn), fn);
  assert.doesNotMatch(mod, /student/i, 'nothing student-side');
  assert.match(mod, /itsSelectionBar/);
});
test('it knows both Teacher Home layouts: the current Learning Island tiles / Teacher Tools cards and the redesign tiles', () => {
  assert.match(mod, /\.game-card\[data-game-id\]/);
  assert.match(mod, /\.teacher-tool-card\[data-tool-id\]/);
  assert.match(mod, /\.th-tile\[data-tool\]/, 'redesign (PR #1274) tiles');
});
test('Teacher Home loads the policy and the module, tags each class card with its class and mounts only for the real teacher view', () => {
  assert.match(home, /arcade-open-policy\.js/);
  assert.match(home, /teacher-item-switches\.js/);
  assert.match(home, /class="class-card" data-class="/);
  assert.match(home, /!previewActive&&window\.B3TeacherItemSwitches/);
  assert.match(reg, /teacher-tool-card'\+\(t\.cls\|\|""\)\+'" data-tool-id=/);
});
test('boys never load the module', () => {
  for (const f of ['index.html', 'game-gate.js', 'multiplayer/index.html']) assert.doesNotMatch(read(f), /teacher-item-switches/, f);
});
test('Multiplayer Center: teacher-only card row (tick box + switch), sticky bar with Open selected / Close selected / timer / Clear', () => {
  assert.match(center, /isTeacherView\(\) && window\.B3TeacherCards/);
  for (const id of ['cardSelectionBar', 'cardOpenSelectedBtn', 'cardCloseSelectedBtn', 'cardClearBtn', 'cardTimer']) assert.ok(center.includes(id), id);
  assert.match(center, /role", "switch"/);
  assert.match(read('multiplayer/center.css'), /\.card-selection-bar\{position:sticky;bottom:8px/);
});
test('the card writes are the policy writes: open for the timer, close for the day, same as the top bar', () => {
  const now = Date.UTC(2026, 11, 9, 15, 0, 0);
  const open = policy.openWrites(['tag'], now, 10), closed = policy.closeWrites(['tag'], now);
  assert.equal(open['itemAccess/openUntil/tag'], now + 600000);
  assert.equal(open['itemAccess/closedUntil/tag'], null);
  assert.equal(closed['itemAccess/openUntil/tag'], null);
  assert.ok(closed['itemAccess/closedUntil/tag'] > now);
  const s = { itemAccess: { openUntil: { tag: now + 600000 } } };
  assert.equal(policy.evaluate(s, 'tag', now).open, true);
});
test('every Learning Island tile id that is an item gets a switch; always-open ones do not', () => {
  const sandbox = { window: { B3ArcadeOpen: policy }, document: { getElementById() {}, head: {}, body: {} } };
  vm.runInNewContext(mod, sandbox);
  const known = sandbox.window.B3TeacherItemSwitches._known;
  assert.equal(known('halacha'), true); assert.equal(known('tag'), true);
  assert.equal(known('not-a-tool'), false); assert.equal(known(''), false);
});

test('teacher page shell: Settings side panel with four tabs, linked classes as search + chips, daily times and game options', () => {
  for (const id of ['mcSettingsBtn', 'mcSettings', 'mcSettingsClose', 'mcTab-', 'mcPane-', 'mcTimesSave', 'linkedClassSearch', 'linkedClassChips']) assert.ok(center.includes(id), id);
  for (const label of ['Game points', 'Linked classes', 'Daily times', 'Game options']) assert.ok(center.includes('"' + label + '"'), label);
  assert.match(center, /settingWrites\("dailyMinutes"/);
  assert.match(center, /settingWrites\("defaultOn", game\.key, box\.checked \? true : null\)/);
  assert.match(center, /document\.body\.classList\.add\("mc-teacher"\)/);
});
test('boys keep the old page: the teacher look is only under body.mc-teacher, set only for a teacher', () => {
  const css = read('multiplayer/center.css'), teacherPart = css.slice(css.indexOf('Teacher view (body.mc-teacher)'));
  const rules = teacherPart.split(/\r?\n/).filter(l => /^[.@a-z]/.test(l) && !l.startsWith('@media'));
  for (const rule of rules) assert.match(rule, /^(\.mc-|\.game \.card-admin|\.card-|\.game\.card-|body\.mc-teacher|\.mc-teacher|\.boys-panel-embed)/, rule.slice(0, 60));
  assert.equal((center.match(/classList\.add\("mc-teacher"\)/g) || []).length, 1);
});
