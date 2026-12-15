'use strict';
// Scheduled recess: weekly times when a class's picked games and tools open by themselves and close again (recess-core.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const recess = require('../recess-core.js');
const policy = require('../arcade-open-policy.js');
const allow = require('../lock-allow-core.js');
const { manageLocks, withRecess } = require('../backend/functions/student-locks-core.cjs');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
// 14 Dec 2026 is a Monday; winter time is 5 hours behind UTC.
const ny = (day, hh, mm = 0) => Date.UTC(2026, 11, day, hh + 5, mm);
const MON = 14, THU = 17, FRI = 18, SUN = 20;
const LUNCH = { windows: {
  r1: { label: 'Lunch', days: ['mon', 'tue', 'wed', 'thu'], start: '12:00', end: '12:45', items: ['checkers', 'chazara'], games: true },
  r2: { label: 'Friday', days: ['fri'], start: '10:30', end: '11:00', items: ['bingo'], games: true } } };
const open = (id, now, r = LUNCH, access = {}, o = { classId: 'X1' }, extra = {}) => policy.evaluate({ ...extra, itemAccess: recess.effective(access, r, now, o) }, id, now).open;

test('opens at the start, closes by itself at the end, only the picked things, only on its days', () => {
  assert.equal(open('checkers', ny(MON, 11, 59)), false);
  assert.equal(open('checkers', ny(MON, 12, 0)), true);
  assert.equal(open('chazara', ny(THU, 12, 44)), true);
  assert.equal(open('checkers', ny(MON, 12, 45)), false);
  assert.equal(open('bingo', ny(MON, 12, 10)), false, 'not picked for lunch');
  assert.equal(open('checkers', ny(FRI, 12, 10)), false, 'Friday is different');
  assert.equal(open('bingo', ny(FRI, 10, 45)), true);
  assert.equal(open('checkers', ny(SUN, 12, 10)), false);
});
test('the times are New York times in summer too', () => {
  assert.equal(open('checkers', Date.UTC(2026, 5, 15, 16, 5)), true, '12:05 pm in June');
  assert.equal(open('checkers', Date.UTC(2026, 5, 15, 17, 5)), false, '1:05 pm in June');
});
test('it ends exactly when recess ends, and a longer opening by the teacher is kept', () => {
  const now = ny(MON, 12, 10), e = recess.effective({}, LUNCH, now, { classId: 'X1' });
  assert.equal(e.openUntil.checkers, ny(MON, 12, 45));
  const longer = { openUntil: { checkers: ny(MON, 15) } };
  assert.equal(recess.effective(longer, LUNCH, now, { classId: 'X1' }).openUntil.checkers, ny(MON, 15));
  assert.deepEqual(longer, { openUntil: { checkers: ny(MON, 15) } }, 'what was given is never changed');
});
test('"Open selected" in the morning closes the rest for the day: recess still opens', () => {
  const morning = { closedUntil: { checkers: ny(15, 0) }, defaultOn: { checkers: false } };
  assert.equal(open('checkers', ny(MON, 12, 10), LUNCH, morning), true);
  assert.equal(open('checkers', ny(MON, 12, 50), LUNCH, morning), false);
});
test('closed by hand during recess stays closed until it ends, then opens at the next one; Lock Games wins', () => {
  const stopped = { ...LUNCH, stopped: { checkers: ny(MON, 12, 45) } };
  assert.equal(open('checkers', ny(MON, 12, 10), stopped), false);
  assert.equal(open('chazara', ny(MON, 12, 10), stopped), true);
  assert.equal(open('checkers', ny(15, 12, 10), stopped), true);
  assert.equal(open('checkers', ny(MON, 12, 10), LUNCH, {}, { classId: 'X1' }, { gamesLocked: true }), false);
});
test('daily minutes still count during recess', () => {
  const now = ny(MON, 12, 10), state = { itemAccess: recess.effective({ dailyMinutes: { checkers: 5 } }, LUNCH, now, { classId: 'X1' }) };
  assert.equal(policy.evaluateFor(state, 'checkers', 's1', 300, now).reason, 'time-used');
});
test('the automatic lock hours let recess through; a lock made by hand does not', () => {
  const now = ny(MON, 12, 10), ids = (classId, settings) => allow.allowedIds(recess.effective({}, LUNCH, now, { classId, settings }), now).sort();
  assert.deepEqual(ids('wt', { classAccess: { wt: { mode: 'auto' } } }), ['chazara', 'checkers']);
  assert.deepEqual(ids('wt', { classAccess: { wt: { mode: 'locked' } } }), []);
  assert.deepEqual(ids('wt', undefined), [], 'not known yet: not let through');
  assert.deepEqual(ids('X1', {}), [], 'every other class is only ever locked by hand');
  const at = { classId: 'wt', settings: { classAccess: { wt: { mode: 'auto' } } } };
  assert.equal(recess.tileOpen(LUNCH, 'multiplayer-center', now, at), true);
  assert.equal(recess.tileOpen(LUNCH, 'chazara', now, at), true);
  assert.equal(recess.tileOpen(LUNCH, 'halacha', now, at), false);
  assert.equal(recess.tileOpen(LUNCH, 'chazara', now, { classId: 'wt', settings: { classAccess: { wt: { mode: 'locked' } } } }), false);
});
test('missing or broken data opens nothing', () => {
  for (const bad of [null, 'x', 5, {}, { windows: 'x' }, { windows: { r1: null } }, { windows: { r1: { days: ['mon'], start: 'x', end: '12:45', items: ['checkers'] } } }, { windows: { r1: { days: ['mon'], start: '13:00', end: '12:00', items: ['checkers'] } } }])
    assert.equal(open('checkers', ny(MON, 12, 10), bad), false);
});
test('next recess, and words', () => {
  assert.deepEqual([recess.next(LUNCH, ny(MON, 12, 10)).day, recess.next(LUNCH, ny(MON, 12, 10)).tomorrow], ['tue', true]);
  assert.equal(recess.next(LUNCH, ny(THU, 13)).start, '10:30');
  assert.equal(recess.next({}, ny(MON, 9)), null);
  assert.equal(recess.daysText(['thu', 'mon', 'wed', 'tue']), 'Mon–Thu');
  assert.equal(recess.timeText('12:05'), '12:05 pm');
});
test('what is saved is checked', () => {
  const ok = { label: 'Lunch', days: ['mon'], start: '12:00', end: '12:45', items: ['checkers', 'checkers', 'work-timer', 'nope', 'lab-abcdef12'] };
  assert.deepEqual(recess.normalize([ok], policy).r1.items, ['checkers', 'lab-abcdef12'], 'no unknown or teacher-only pages');
  for (const [change, says] of [[{ days: [] }, /day/], [{ start: '' }, /start/], [{ end: '11:00' }, /end after/], [{ items: ['work-timer'] }, /game or tool/]])
    assert.throws(() => recess.normalize([{ ...ok, ...change }], policy), says);
  assert.throws(() => recess.normalize(Array(13).fill(ok), policy), /At most/);
});

function fakeDb(locks) {
  const base = 'b3Games/workspaces/b3-2026/';
  const data = { [base + 'teachers/mine']: { active: true, displayName: 'Mr. Cohen', classIds: { X1: true } }, [base + 'teachers/other']: { active: true, classIds: { Y1: true } },
    'b3Games/admins/boss': { active: true }, [base + 'classes/X1']: { active: true, teacherIds: { mine: true } }, [base + 'classes/X1/locks']: locks || {} };
  return { data, writes: [], async get(p) { if (p.endsWith('/locks/recess')) return data[p.slice(0, -7)]?.recess || null; return data[p] ?? null; }, async update(u) { this.writes.push(u); } };
}
const as = (db, uid, body, now = ny(MON, 12, 10)) => manageLocks(db, { uid }, { classId: 'X1', ...body }, {}, now);
const WIN = [{ label: 'Lunch', days: ['mon'], start: '12:00', end: '12:45', items: ['checkers'] }];
test('every teacher saves recess for his own class, never for another class', async () => {
  const db = fakeDb();
  assert.equal((await as(db, 'mine', { action: 'saveRecess', windows: WIN })).ok, true);
  const saved = db.writes[0]['b3Games/workspaces/b3-2026/classes/X1/locks/recess'];
  assert.deepEqual([saved.windows.r1.items, saved.by, saved.windows.r1.games], [['checkers'], 'mine', true]);
  for (const action of ['saveRecess', 'recessStop', 'recessResume']) await assert.rejects(as(db, 'other', { action, windows: WIN }), e => e.code === 403);
  assert.equal(db.writes.length, 1);
  assert.equal((await as(fakeDb(), 'boss', { action: 'saveRecess', windows: WIN })).ok, true);
});
test('a save based on an old copy is refused, a bad one too, and an empty one clears the times', async () => {
  const db = fakeDb({ recess: { ...LUNCH, updatedAt: 50 } });
  await assert.rejects(as(db, 'mine', { action: 'saveRecess', windows: WIN, basedOn: 40 }), e => e.code === 409);
  await assert.rejects(as(db, 'mine', { action: 'saveRecess', windows: [{ ...WIN[0], days: [] }], basedOn: 50 }), e => e.code === 400);
  await as(db, 'mine', { action: 'saveRecess', windows: [], basedOn: 50 });
  assert.equal(Object.values(db.writes[0])[0].windows, undefined);
});
test('stop and open again: only what is in the recess that is on now', async () => {
  const db = fakeDb({ recess: LUNCH }), at = 'b3Games/workspaces/b3-2026/classes/X1/locks/recess/stopped/';
  await as(db, 'mine', { action: 'recessStop', items: ['checkers', 'bingo'] });
  assert.deepEqual(db.writes[0], { [at + 'checkers']: ny(MON, 12, 45) });
  await as(db, 'mine', { action: 'recessStop' });
  assert.deepEqual(Object.keys(db.writes[1]), [at + 'checkers', at + 'chazara']);
  await as(db, 'mine', { action: 'recessResume' });
  assert.deepEqual(Object.values(db.writes[2]), [null, null]);
  await as(db, 'mine', { action: 'recessStop' }, ny(MON, 14));
  assert.equal(db.writes.length, 3, 'nothing is on at 2 pm');
});
test('the server opens the same things, and a failed read opens nothing', async () => {
  const now = ny(MON, 12, 10);
  assert.equal((await withRecess(fakeDb({ recess: LUNCH }), 'X1', null, { now })).openUntil.checkers, ny(MON, 12, 45));
  assert.equal(await withRecess({ get: async () => { throw new Error('down'); } }, 'X1', null, { now }), null);
});
test('the copies are equal, and every check uses recess with the school clock', () => {
  for (const d of ['backend/functions', 'backend/functions-staging']) {
    assert.equal(read(d + '/recess-core.cjs'), read('recess-core.js'));
    const games = read(d + '/multiplayer-games.js');
    assert.equal(games.match(/await withRecess\(/g).length, 3, 'the Arcade lock, one game, and the lock bypass');
    for (const f of ['my-island.js', 'class-activities-core.cjs']) assert.match(read(d + '/' + f), /await withRecess\(/);
    assert.match(read(d + '/teacher-labs-core.cjs'), /recessCore\.effective\(/);
  }
  const gate = read('game-gate.js');
  assert.match(gate, /B3Recess\.effective\(arcadeState\.itemAccess, arcadeState\.recess, schoolNow\(\)/);
  assert.doesNotMatch(gate, /evaluateFor\(arcadeState,|anyGameOpen\(arcadeState,/, 'no check may skip recess');
  assert.match(read('index.html'), /scheduledOpenNow\(game\.id\)\|\|recessOpenNow\(game\.id\)/);
  assert.doesNotMatch(read('recess-core.js'), /Date\.now\(\)|new Date\(\)/, 'the time is always passed in');
  const panel = read('multiplayer/center.js');
  assert.doesNotMatch(panel, /send\(policy\.closeWrites\((?!ids, schoolNow\(\)\)\); }, function)/, 'closing must also stop recess for that item');
});
test('REGRESSION: a stuck or failed recess script never holds up a boy\'s page', () => {
  const gate = read('game-gate.js');
  assert.match(gate, /if\(!window\.B3Recess\)loadOneScript\(/);
  assert.doesNotMatch(gate, /await loadOneScript\(new URL\("recess-core/);
});
test('REGRESSION: "Game to play" (invite a friend) is filled again whenever what is open changes', () => {
  const js = read('multiplayer/center.js');
  assert.match(js, /catalogReady = true; drawCategoryHome\(\); fillOnlineGames\(\);/);
  assert.match(js, /lastOpenKeys = keys; drawCategoryHome\(\); fillOnlineGames\(\);/);
});
test('REGRESSION: the "N open" badge follows recess within 2 seconds when it starts and ends', (t) => {
  const at = Date.parse('2026-12-15T17:00:00Z');   // Tuesday noon in New York
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: at - 3000 });
  const had = globalThis.B3Recess; globalThis.B3Recess = require('../recess-core.js');
  try {
    const recess = { windows: { r1: { id: 'r1', name: 'Lunch', days: ['tue'], start: '12:00', end: '12:01', items: ['connect-four', 'chayus-meter'] } } };
    const db = { ref: (path) => ({ on: (_e, ok) => ok({ val: () => (/\/locks\/recess$/.test(path) ? recess : null) }), off() {} }) };
    const seen = [];
    const stop = require('../boys-panel-status.js').watch(db, require('../arcade-open-policy.js'), 'w', 'c', (s) => seen.push(s.open));
    const before = seen.at(-1);
    t.mock.timers.tick(5000); assert.equal(seen.at(-1), before + 2, 'recess just started');
    t.mock.timers.tick(60000); assert.equal(seen.at(-1), before, 'recess just ended');
    stop();
  } finally { if (had) globalThis.B3Recess = had; else delete globalThis.B3Recess; }
});
test('REGRESSION: on the full page the Recess times screen fills the window, and Report a bug keeps off the bottom bars', () => {
  const js = read('multiplayer/center.js');
  assert.match(js, /if \(pageMode\) \{ var screen = recessEditor; fitPanelList = /);
  assert.match(js, /foot\.className = "bp-foot"; foot\.setAttribute\("data-bug-avoid"/);
  assert.match(read('recess-editor.js'), /foot\.setAttribute\('data-bug-avoid'/);
  assert.match(read('report-bug.js'), /hasAttribute\('data-bug-avoid'\)/);
});
