const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../school-schedule.js');
const Bar = require('../school-schedule-bar.js');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const ny = (day, hhmm) => Date.parse(`2026-12-${day}T${hhmm}:00-05:00`);

test('the shared open/closed check follows the school schedule when the class has one', () => {
  for (const file of ['../arcade-open-policy.js', '../backend/functions/arcade-open-policy.cjs']) {
    delete require.cache[require.resolve(file)];
    const P = require(file);
    const game = P.ITEMS.find(i => i.group === 'game' && !i.teacherOnly).id;
    // Every game closed by the old rules (hard lock) does not matter: the schedule decides.
    const state = { gamesLocked: true, itemAccess: {}, schedule: { school: 'b3-et' } };
    assert.equal(P.evaluate(state, game, ny('14', '10:20')).open, true, file + ' recess');
    assert.equal(P.evaluate(state, game, ny('14', '09:40')).open, false, file + ' class');
    // No school schedule = the old rules, unchanged.
    assert.equal(P.evaluate({ gamesLocked: true, itemAccess: {} }, game, ny('14', '10:20')).open, false, file + ' old rules');
  }
});

test('the copies of the shared check are still equal', () => {
  assert.equal(read('backend/functions/arcade-open-policy.cjs'), read('backend/functions-staging/arcade-open-policy.cjs'));
});

test('the boys gate loads the schedule and decides it before the old controls', () => {
  const g = read('game-gate.js');
  assert.match(g, /school-schedule\.js\?v=/);
  const school = g.indexOf('var ss=schoolVerdict();'), meeting = g.indexOf('var sched=scheduleVerdict();');
  assert.ok(school > 0 && school < meeting, 'school schedule before meeting times');
  assert.ok(g.indexOf('lessonOpensPointer()){') < school, 'a live lesson still opens Class Pointer first');
  assert.match(g, /siteEnabled===false\)\{showClosed\("Fun Torah Tools is closed"/);
});

test('the server checks the schedule when a boy opens a game or the Arcade', () => {
  for (const f of ['backend/functions/multiplayer-games.js', 'backend/functions-staging/multiplayer-games.js']) {
    const s = read(f);
    assert.match(s, /require\('\.\/school-schedule\.cjs'\)/);
    assert.equal((s.match(/schoolSchedule\.decide\(/g) || []).length, 2, f);
  }
});

test('the database rules accept only the new fields in their right shape', () => {
  for (const f of ['firebase-rules.json', 'firebase-rules.hardened.json']) {
    const s = read(f);
    assert.match(s, /"school": \{ "\.validate": "newData\.isString\(\) && newData\.val\(\)\.matches\(\/\^b\[1-8\]-\(et\|wt\)\(-\[12\]\)\?\$\/\)" \}/);
    assert.match(s, /"site": \{ "\.validate": "newData\.isBoolean\(\)" \}/);
    assert.match(s, /"override": \{/);
  }
  const re = /^b[1-8]-(et|wt)(-[12])?$/;
  for (const k of S.keys()) assert.ok(re.test(k), k);
});

test('the teacher bar says what is happening now', () => {
  const off = Bar.describe(S, null, ny('14', '10:20'));
  assert.equal(off.on, false);
  const rec = Bar.describe(S, { school: 'b3-et' }, ny('14', '10:20'));
  assert.equal(rec.phase, 'recess');
  assert.match(rec.line, /^Break until .*games are open/);
  const cls = Bar.describe(S, { school: 'b3-et', site: true }, ny('14', '09:40'));
  assert.match(cls.line, /Class time \(Chumash\).*everything is closed/);
  const ov = S.makeOverride('b3-et', 'open', 'games', ny('14', '09:40'));
  assert.match(Bar.describe(S, { school: 'b3-et', override: ov }, ny('14', '09:50')).sub, /You opened the games until .*schedule takes over/);
  assert.match(Bar.describe(S, { school: 'b3-et' }, ny('20', '10:00')).line, /No school today/);
});

test('the panel page loads the bar and the schedule', () => {
  const html = read('multiplayer/index.html');
  assert.match(html, /school-schedule\.js\?v=/);
  assert.match(html, /school-schedule-bar\.js\?v=/);
  assert.match(read('multiplayer/center.js'), /B3SchoolScheduleBar\.create\(db, wid, cid\)/);
});
