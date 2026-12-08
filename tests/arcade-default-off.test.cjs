const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const policy = require('../arcade-open-policy.js');

const NOON = Date.parse('2026-12-08T17:00:00Z'); // 12:00 New York, a Tuesday
const MIN = 60000;
const nyTime = ms => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);

test('games are closed by default: no record, an empty record, junk', () => {
  for (const state of [undefined, null, {}, { gamesLocked: false }, { gamesOpenUntil: 'x' }, { gamesDefaultOn: 'yes' }]) {
    const r = policy.evaluate(state, NOON);
    assert.equal(r.open, false);
    assert.equal(r.reason, 'default-off');
  }
});

test('a timer opens the games and ends by itself', () => {
  const state = { gamesOpenUntil: NOON + 10 * MIN };
  assert.equal(policy.evaluate(state, NOON).open, true);
  assert.equal(policy.evaluate(state, NOON + 10 * MIN - 1).open, true);
  assert.equal(policy.evaluate(state, NOON + 10 * MIN).open, false);
});

test('the old hard lock still wins over a timer and over the class default (both sides kept)', () => {
  assert.equal(policy.evaluate({ gamesLocked: true, gamesOpenUntil: NOON + MIN }, NOON).open, false);
  assert.equal(policy.evaluate({ gamesLocked: true, gamesDefaultOn: true }, NOON).reason, 'locked');
});

test('class default on: open, until the teacher closes for the day', () => {
  assert.equal(policy.evaluate({ gamesDefaultOn: true }, NOON).open, true);
  const closed = { gamesDefaultOn: true, ...policy.closeWrites(NOON) };
  assert.equal(policy.evaluate(closed, NOON).open, false);
  assert.equal(policy.evaluate(closed, NOON).reason, 'closed-today');
  // next morning the default is back
  assert.equal(policy.evaluate(closed, closed.gamesClosedUntil + 1).open, true);
});

test('Open writes: 10 / 20 / 30 minutes, clears the old lock, never past the end of the day', () => {
  for (const m of [10, 20, 30]) {
    const w = policy.openWrites(NOON, m);
    assert.deepEqual(w, { gamesLocked: false, gamesOpenUntil: NOON + m * MIN, gamesClosedUntil: 0 });
  }
  const late = Date.parse('2026-12-09T04:50:00Z'); // 11:50 pm New York
  assert.equal(policy.openWrites(late, 30).gamesOpenUntil, policy.endOfNewYorkDay(late));
});

test('Open with no timer lasts to midnight New York, so every new day starts closed again', () => {
  const w = policy.openWrites(NOON, 0);
  assert.equal(nyTime(w.gamesOpenUntil), '12/09/2026, 00:00');
  assert.equal(policy.evaluate(w, w.gamesOpenUntil - 1).open, true);
  assert.equal(policy.evaluate(w, w.gamesOpenUntil).open, false);
});

test('the end of the day is right on the clock-change days (23 and 25 hour days)', () => {
  const spring = Date.parse('2026-03-08T15:00:00Z'); // 11 am New York, clocks went forward at 2 am
  assert.equal(nyTime(policy.endOfNewYorkDay(spring)), '03/09/2026, 00:00');
  const fall = Date.parse('2026-11-01T15:00:00Z'); // 10 am New York, clocks went back at 2 am
  assert.equal(nyTime(policy.endOfNewYorkDay(fall)), '11/02/2026, 00:00');
});

test('Close writes clear the timer and the old lock', () => {
  const w = policy.closeWrites(NOON);
  assert.equal(w.gamesOpenUntil, 0);
  assert.equal(w.gamesLocked, false);
  assert.equal(nyTime(w.gamesClosedUntil), '12/09/2026, 00:00');
});

test('student gate: closed unless open, friendly message, still behind the other locks (static)', () => {
  const gate = fs.readFileSync(require.resolve('../game-gate.js'), 'utf8');
  assert.match(gate, /gameId==="multiplayer-center"&&!arcadeIsOpen\(\)&&!teacherOverrideOpen\(\)/);
  assert.match(gate, /Games are closed right now/);
  assert.match(gate, /Your teacher can open them/);
  // unreadable data is closed
  assert.match(gate, /arcadeState=\{unreadable:true\}/);
  // the default-off check comes before the class lock / site lock branches and those are still present
  const decide = gate.slice(gate.indexOf('function decide('));
  assert.ok(decide.indexOf('arcadeIsOpen()') < decide.indexOf('Your class is locked'));
  assert.ok(decide.indexOf('Fun Torah Tools is closed') > 0);
  // the timer re-checks by itself, and the live streams cover the four fields
  assert.match(gate, /arcadeTimer = setTimeout/);
  for (const leaf of ['gamesLocked', 'gamesOpenUntil', 'gamesClosedUntil', 'gamesDefaultOn']) assert.ok(gate.includes('"' + leaf + '"'), leaf);
});

test('teacher panel: Open, 10/20/30, Close and the class default; the page loads the shared rule first', () => {
  const center = fs.readFileSync(require.resolve('../multiplayer/center.js'), 'utf8');
  for (const id of ['gameOpenBtn', 'gameOpen10Btn'.replace('10', '" + minutes + "'), 'gameCloseBtn', 'gameDefaultOnBox']) assert.ok(center.includes(id.split('"')[0]), id);
  assert.match(center, /\[10, 20, 30\]/);
  assert.match(center, /policy\.openWrites/);
  assert.match(center, /policy\.closeWrites/);
  assert.match(center, /gamesDefaultOn/);
  const html = fs.readFileSync(require.resolve('../multiplayer/index.html'), 'utf8');
  assert.ok(html.indexOf('arcade-open-policy.js') > 0 && html.indexOf('arcade-open-policy.js') < html.indexOf('center.js'));
});

test('the older Locks-panel unlock and the Multiplayer Center lock paths are still wired (both sides kept)', () => {
  const race = fs.readFileSync(require.resolve('../b3-race.js'), 'utf8');
  assert.match(race, /B3GameGate\.isLocked\(\)/);
  assert.match(race, /gamesLocked/);
  const gate = fs.readFileSync(require.resolve('../game-gate.js'), 'utf8');
  assert.match(gate, /b3lock:override/);
});
