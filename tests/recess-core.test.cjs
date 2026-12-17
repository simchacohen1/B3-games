'use strict';
// Recess: all games open by themselves at a recess time and in the breaks between class times, and close again (recess-core.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const recess = require('../recess-core.js');
const policy = require('../arcade-open-policy.js');
const day = require('../class-day.js');
const { manageLocks, withRecess } = require('../backend/functions/student-locks-core.cjs');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
// 14 Dec 2026 is a Monday; winter time is 5 hours behind UTC.
const ny = (day, hh, mm = 0) => Date.UTC(2026, 11, day, hh + 5, mm);
const MON = 14, THU = 17, FRI = 18, SUN = 20;
const LUNCH = { breaks: {
  b1: { label: 'Lunch', days: ['mon', 'tue', 'wed', 'thu'], start: '12:00', end: '12:45', closed: ['bingo'], items: ['chazara'] },
  b2: { label: 'Friday', days: ['fri'], start: '10:30', end: '11:00', closed: ['checkers'] } } };
// Only these of what is open, to keep the lists short (every other game is open too).
const only = (map, ...ids) => Object.fromEntries(Object.entries(map).filter(([id]) => ids.includes(id)));
const GAMES = policy.ITEMS.filter(i => i.group === 'game').map(i => i.id);
const open = (id, now, r = LUNCH, access = {}, o = { classId: 'X1' }, extra = {}) => policy.evaluate({ ...extra, itemAccess: recess.effective(access, r, now, o) }, id, now).open;

test('opens at the start, closes by itself at the end, all games but the ones kept closed, only on its days', () => {
  assert.equal(open('checkers', ny(MON, 11, 59)), false);
  assert.equal(open('checkers', ny(MON, 12, 0)), true);
  assert.equal(open('chazara', ny(THU, 12, 44)), true);
  assert.equal(open('checkers', ny(MON, 12, 45)), false);
  assert.equal(open('bingo', ny(MON, 12, 10)), false, 'kept closed at lunch');
  assert.equal(open('tag', ny(MON, 12, 10)), true, 'nobody set anything for it'); assert.equal(open('halacha', ny(MON, 12, 10)), false, 'a tool only when it was picked');
  assert.equal(open('checkers', ny(FRI, 10, 45)), false, 'Friday is different');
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
// The class's own class times, as the Class times page saves them: closed 9:00-12:00 and 12:30-2:00, open in between.
const TIMES = { enabled: true, days: { mon: { a: { start: '09:00', end: '12:00' }, b: { start: '12:30', end: '14:00' } } } };
test('the class times win: nothing opens in class, and recess ends when the next class starts', () => {
  const row = { classId: 'X1', schedule: TIMES }, r = { breaks: { b1: { label: 'Lunch', days: ['mon'], start: '11:50', end: '12:45', items: ['checkers'] } } };
  assert.equal(open('checkers', ny(MON, 11, 55), r, {}, row), false, 'still in class');
  assert.equal(open('checkers', ny(MON, 12, 5), r, {}, row), true);
  assert.equal(recess.active(r, ny(MON, 12, 5), row).checkers, ny(MON, 12, 30), 'never past the next class start');
  assert.equal(open('checkers', ny(MON, 12, 35), r, {}, row), false, 'class started');
  assert.equal(recess.stopMarks(r, ny(MON, 12, 5), row).checkers, ny(MON, 12, 45), 'a stop lasts to the break\'s own end');
  const stopped = { ...r, stopped: { checkers: ny(MON, 12, 45) } };
  assert.equal(open('checkers', ny(MON, 12, 40), stopped, {}, { classId: 'X1', schedule: {} }), false, 'removing the class times mid-break does not open it again');
});
test('Locked beats recess, Open keeps it, and B3 is left alone', () => {
  const now = ny(MON, 12, 10), on = row => Object.keys(only(recess.active(LUNCH, now, row), 'checkers', 'chazara')).length;
  assert.equal(on({ classId: 'X1', access: { mode: 'locked' } }), 0);
  assert.equal(on({ classId: 'X1', access: { mode: 'open' } }), 2);
  assert.equal(on({ classId: 'X1', settings: { siteEnabled: false } }), 0, 'emergency lock');
  assert.equal(on({ classId: 'et' }), 0, 'B3 ET keeps its own settings');
  assert.equal(recess.active({ breaks: { b1: { days: ['mon'], start: '10:00', end: '10:30', items: ['checkers'] } } }, ny(MON, 10, 5), { classId: 'et' }).checkers, undefined, 'ET is in class at 10:05');
  assert.equal(on({ classId: 'et', settings: { classAccess: { et: { mode: 'locked' } } } }), 0);
  assert.equal(on({ classId: 'et', settings: { classAccess: { et: { mode: 'open' } } } }), 0);
  assert.equal(on(null), 0, 'a class we know nothing about opens nothing');
  // Opened for the afternoon while a class time runs: the picks are for breaks only.
  assert.equal(Object.keys(recess.active(LUNCH, now, { classId: 'X1', access: { mode: 'open', modeUntil: ny(MON, 13) }, schedule: { enabled: true, days: { mon: { a: { start: '12:00', end: '12:30' } } } } })).length, 0);
});
test('in class recess opens nothing, learning tools too, also when the caller asks about a learning tool', () => {
  const r = { breaks: { b1: { label: 'Lunch', days: ['mon'], start: '11:50', end: '12:45', items: ['checkers', 'chazara'] } } };
  for (const extra of [{}, { game: false }, { game: true }, { access: { wholeSite: true } }]) {
    const row = { classId: 'X1', schedule: TIMES, ...extra };
    assert.deepEqual(recess.active(r, ny(MON, 11, 55), row), {});
    assert.deepEqual(only(recess.active(r, ny(MON, 12, 10), row), 'checkers', 'chazara'), { checkers: ny(MON, 12, 30), chazara: ny(MON, 12, 30) });
  }
});
test('a free evening: everything is open except what the teacher closed, and a recess then still opens what was picked', () => {
  const row = { classId: 'X1', schedule: TIMES }, now = ny(MON, 20), closed = { closedUntil: { checkers: ny(15, 0), bingo: ny(15, 0) } };
  const r = { breaks: { b1: { label: 'Evening', days: ['mon'], start: '19:30', end: '20:30', closed: ['bingo'] } } };
  const free = day.status(row, now).free, see = (id, at) => policy.evaluate({ free, itemAccess: recess.effective(closed, r, at, row) }, id, at).open;
  assert.equal(free, true);
  assert.equal(see('chazara', now), true); assert.equal(see('bingo', now), false);
  assert.equal(see('checkers', now), true); assert.equal(see('checkers', ny(MON, 20, 31)), false);
});
test('a class that did not choose Keep to schedule: its saved class times do nothing, recess goes by its own times; Locked still wins', () => {
  const r = { breaks: { b1: { label: 'Lunch', days: ['mon'], start: '11:50', end: '12:45', items: ['checkers'] } } }, saved = { classId: 'X1', schedule: { ...TIMES, enabled: false } };
  assert.deepEqual(only(recess.active(r, ny(MON, 11, 55), saved), 'checkers'), { checkers: ny(MON, 12, 45) });
  assert.deepEqual(recess.active(r, ny(MON, 11, 55), { ...saved, access: { mode: 'locked' } }), {});
  assert.deepEqual(recess.active(r, ny(MON, 12, 50), saved), {});
  assert.equal(recess.keepsTimes(saved), false); assert.equal(recess.keepsTimes({ classId: 'X1', schedule: TIMES }), true); assert.equal(recess.keepsTimes({ classId: 'et' }), true); assert.equal(recess.keepsTimes(null), false);
  assert.match(read('recess-editor.js'), /keepsTimes\(o\.row\(\)\) \? '\. It stays closed[^:]*: '\. It opens anyway, until you choose Keep to schedule/, 'the form says which of the two it is');
});
test('REGRESSION: recess never brings back what the owner switched off for the whole school (My Island ON / OFF)', async () => {
  const r = { breaks: { b1: { label: 'Lunch', days: ['mon'], start: '12:00', end: '12:45', items: ['my-island'] }, b2: { label: 'Island', days: ['mon'], start: '12:00', end: '12:45', closed: GAMES, items: ['my-island'] } } };
  const now = ny(MON, 12, 10), row = flag => ({ classId: 'X1', settings: { games: { 'my-island': flag } } });
  const two = map => Object.keys(only(map, 'my-island', 'checkers')).sort();
  assert.deepEqual(two(recess.active(r, now, row(false))), ['checkers']);
  assert.deepEqual(two(recess.active({}, now, { classId: 'X1', schedule: TIMES, settings: { games: { checkers: false } } })), [], 'a game he switched off for the school stays closed too, and My Island is never open by itself');
  assert.deepEqual(recess.onNow(r, now, row(false)).map(w => w.label), ['Lunch'], 'a recess with only My Island is not shown as on');
  assert.deepEqual(two(recess.active(r, now, row(true))), ['checkers', 'my-island']);
  assert.deepEqual(r.breaks.b1.items, ['my-island'], 'the saved picks are kept for when it is on again');
  const store = { get: async p => (p.endsWith('/locks/recess') ? r : null) };
  assert.deepEqual(two((await withRecess(store, 'X1', {}, { row: row(false), now })).openUntil), ['checkers'], 'the server too');
  assert.match(read('game-gate.js'), /siteEnabled: settings && settings\.siteEnabled, games: settings && settings\.games \}/);
  assert.match(read('multiplayer/center.js'), /settings: Object\.assign\(\{\}, classLock\.site, \{ games: schoolTools \}\)/, 'the lock panel, for every class');
  const editor = read('recess-editor.js'); assert.match(editor, /off\[i\.id\] !== false/); assert.match(editor, /'my-island': false/);
});
test('REGRESSION: every page and the server use recess AND the free evening together', () => {
  assert.match(read('game-gate.js'), /function listNow\(\) \{ return Object\.assign\(\{\}, openState\(\), \{ free:/);
  assert.match(read('multiplayer/center.js'), /evaluateFor\(Object\.assign\(\{\}, openItemState\(\), \{ free:/);
  for (const dir of ['backend/functions', 'backend/functions-staging']) for (const f of ['my-island.js', 'multiplayer-games.js']) {
    const js = read(dir + '/' + f); assert.match(js, /withRecess\(store,/); assert.match(js, /const state = \{ gamesLocked: flag, itemAccess,[^\n]*free:/);
  }
  assert.match(read('class-schedule.html'), /body\.recess #masterRow/);
});
test('the form: the breaks between classes, and a plain warning for a break in class time', () => {
  assert.deepEqual(recess.gaps(TIMES.days, ['mon']), [{ start: '12:00', end: '12:30' }]);
  assert.deepEqual(recess.gaps(TIMES.days, ['mon', 'tue']), [], 'only breaks that every chosen day has');
  assert.deepEqual(recess.inClass({ days: ['mon', 'tue'], start: '11:30', end: '12:30' }, TIMES.days), ['mon']);
  assert.deepEqual(recess.inClass({ days: ['mon'], start: '12:00', end: '12:30' }, TIMES.days), []);
});
const ids = map => Object.keys(map).sort(), ALL = GAMES.slice().sort(), KEEPS = { classId: 'X1', schedule: TIMES };
test('NO SETUP: in the breaks between class times all games open by themselves, and close when class starts', async () => {
  assert.deepEqual(ids(recess.active(null, ny(MON, 12, 10), KEEPS)), ALL, 'nothing saved');
  assert.equal(recess.active(null, ny(MON, 12, 10), KEEPS).checkers, ny(MON, 12, 30), 'until the next class time');
  for (const [h, m, what] of [[8, 30, 'before school'], [11, 55, 'in class'], [12, 30, 'class started'], [14, 0, 'after the last class']]) assert.deepEqual(recess.active(null, ny(MON, h, m), KEEPS), {}, what);
  assert.deepEqual(recess.active(null, ny(MON, 12, 10), { classId: 'X1', schedule: { ...TIMES, enabled: false } }), {}, 'a class that did not choose Keep to schedule');
  assert.deepEqual(recess.active(null, ny(MON, 12, 10), { ...KEEPS, access: { mode: 'locked' } }), {}, 'Locked wins');
  assert.equal(open('checkers', ny(MON, 12, 10), null, {}, KEEPS, { gamesLocked: true }), false, 'Lock Games wins');
  const get = v => ({ get: async () => v });
  assert.deepEqual(ids((await withRecess(get(null), 'X1', null, { row: KEEPS, now: ny(MON, 12, 10) })).openUntil), ALL, 'the server too');
});
test('REGRESSION: a change made while the form is saving is not called "Saved"', () => {
  const js = read('recess-editor.js');
  assert.match(js, /function touched\(\) \{ dirty = true; edits \+= 1;/); assert.match(js, /var sent = edits; busy = true;/);
  assert.match(js, /if \(edits === sent\) \{ dirty = false; message = 'Saved\.'; \}/);
});
test('a break under 10 minutes is no recess; 10 minutes is', () => {
  const row = next => ({ classId: 'X1', schedule: { enabled: true, days: { mon: { a: { start: '09:00', end: '10:00' }, b: { start: next, end: '11:00' } } } } });
  assert.deepEqual(recess.active(null, ny(MON, 10, 2), row('10:09')), {}); assert.deepEqual(recess.gaps(row('10:09').schedule.days, ['mon']), []);
  assert.deepEqual(ids(recess.active(null, ny(MON, 10, 2), row('10:10'))), ALL);
});
test('REGRESSION: B3 ET and B3 WT work exactly as before, every minute of the week, whatever is saved for recess', async () => {
  const saved = [null, {}, LUNCH, { between: { items: ['chazara'] }, breaks: { b1: { days: day.DAYS, start: '00:00', end: '23:59', items: ['chazara'] } } }];
  const access = { openUntil: { checkers: ny(MON, 23) }, closedUntil: { bingo: ny(MON, 23) } };
  for (const classId of ['et', 'wt']) for (const r of saved) for (let m = 0; m < 7 * 1440; m++) {
    if (recess.effective(access, r, ny(MON, 0, m), { classId }) !== access) assert.fail(`${classId}, minute ${m}: recess changed something`);
  }
  const store = { get: async () => LUNCH }, now = ny(MON, 12, 10);
  for (const classId of ['et', 'wt']) {
    assert.equal(await withRecess(store, classId, access, { row: {}, now }), access, 'the server too');
    assert.deepEqual(recess.stopMarks(LUNCH, now, { classId }), {});
  }
  const db = fakeDb(); db.data['b3Games/workspaces/b3-2026/classes/et'] = { active: true, teacherIds: { boss: true } };
  await assert.rejects(manageLocks(db, { uid: 'boss' }, { classId: 'et', action: 'saveRecess', breaks: WIN }, {}, now), e => e.code === 400 && /B3 ET/.test(e.message));
  assert.match(read('multiplayer/center.js'), /recessCore && recessCore\.applies\(cid\)\) foot\.appendChild/);
  assert.match(read('recess-editor.js'), /if \(!o\.core\.applies\(id\)\)/);
});
test('a game the teacher keeps closed stays closed in the breaks, a tool he picked opens, and a recess time of his own has its own choices', () => {
  const r = { between: { closed: ['checkers'], items: ['chazara'] }, breaks: { b1: { label: 'Short', days: ['mon'], start: '12:00', end: '12:15', closed: ['bingo'] } } };
  assert.deepEqual(ids(recess.active({ between: r.between }, ny(MON, 12, 10), KEEPS)), ALL.filter(id => id !== 'checkers').concat('chazara').sort());
  assert.deepEqual(ids(recess.active(r, ny(MON, 12, 10), KEEPS)), ALL.filter(id => id !== 'bingo'), 'during his own recess time');
  assert.deepEqual(ids(recess.active(r, ny(MON, 12, 20), KEEPS)), ALL.filter(id => id !== 'checkers').concat('chazara').sort(), 'after it, the rest of the break');
  assert.equal(recess.stopMarks(r, ny(MON, 12, 10), KEEPS).tag, ny(MON, 12, 30), 'stopped by hand: closed for the whole break, not only his own part');
  assert.deepEqual(recess.active({ between: { closed: GAMES } }, ny(MON, 12, 10), KEEPS), {}, 'all games kept closed');
  assert.equal(recess.onNow({ between: { closed: GAMES } }, ny(MON, 12, 10), KEEPS).length, 0);
});
test('REGRESSION: recess that could not be read opens nothing, so a game kept closed never opens by a failed read', async () => {
  assert.deepEqual(recess.active(undefined, ny(MON, 12, 10), KEEPS), {});
  assert.equal(await withRecess({ get: async () => { throw new Error('down'); } }, 'X1', null, { row: KEEPS, now: ny(MON, 12, 10) }), null);
  const gate = read('game-gate.js');
  assert.match(gate, /lastRecess = \{ classId: "", value: undefined \}/); assert.match(gate, /arcadeState\.recess === undefined\) return arcadeState;/);
  assert.match(read('boys-panel-status.js'), /state\.recess === undefined\) return state;/);
  assert.match(read('multiplayer/center.js'), /itemState\.recess !== undefined && row/);
});
test('the next recess counts the breaks between classes, and saving another thing keeps their choices', async () => {
  assert.deepEqual([recess.next(null, ny(MON, 9, 30), TIMES.days).start, recess.next(null, ny(MON, 9, 30), TIMES.days).today], ['12:00', true]);
  assert.equal(recess.next({ between: { closed: GAMES } }, ny(MON, 9, 30), TIMES.days), null, 'nothing opens then');
  const db = fakeDb({ recess: { between: { closed: ['checkers'] }, updatedAt: 50 } });
  await as(db, 'mine', { action: 'saveRecess', breaks: WIN, basedOn: 50 });
  assert.deepEqual(Object.values(db.writes[0])[0].between, { closed: ['checkers'], items: [] });
  await as(db, 'mine', { action: 'saveRecess', breaks: [], between: { closed: ['tag', 'chazara'], items: ['halacha', 'tag'] }, basedOn: 50 });
  assert.deepEqual(Object.values(db.writes[1])[0].between, { closed: ['tag'], items: ['halacha'] });
});
test('missing or broken data opens nothing', () => {
  for (const bad of [null, 'x', 5, {}, { breaks: 'x' }, { breaks: { b1: null } }, { breaks: { b1: { days: ['mon'], start: 'x', end: '12:45', items: ['checkers'] } } }, { breaks: { b1: { days: ['mon'], start: '13:00', end: '12:00', items: ['checkers'] } } }])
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
  assert.deepEqual(recess.normalize([{ ...ok, closed: ['bingo', 'bingo', 'chazara', 'nope'] }], policy).b1, { label: 'Lunch', days: ['mon'], start: '12:00', end: '12:45', closed: ['bingo'], items: ['lab-abcdef12'] }, 'closed = games, items = tools; no unknown or teacher-only pages');
  assert.equal(recess.normalize([{ ...ok, items: [] }], policy).b1.items.length, 0, 'nothing has to be picked');
  for (const [change, says] of [[{ days: [] }, /day/], [{ start: '' }, /start/], [{ end: '11:00' }, /end after/], [{ closed: GAMES, items: [] }, /at least one game or tool/]])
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
const WIN = [{ label: 'Lunch', days: ['mon'], start: '12:00', end: '12:45', closed: ['bingo'], items: ['chazara'] }];
test('every teacher saves recess for his own class, never for another class', async () => {
  const db = fakeDb();
  assert.equal((await as(db, 'mine', { action: 'saveRecess', breaks: WIN })).ok, true);
  const saved = db.writes[0]['b3Games/workspaces/b3-2026/classes/X1/locks/recess'];
  assert.deepEqual([saved.breaks.b1.closed, saved.breaks.b1.items, saved.between, saved.by], [['bingo'], ['chazara'], { closed: [], items: [] }, 'mine']);
  for (const action of ['saveRecess', 'recessStop', 'recessResume']) await assert.rejects(as(db, 'other', { action, breaks: WIN }), e => e.code === 403);
  assert.equal(db.writes.length, 1);
  assert.equal((await as(fakeDb(), 'boss', { action: 'saveRecess', breaks: WIN })).ok, true);
});
test('a save based on an old copy is refused, a bad one too, and an empty one clears the times', async () => {
  const db = fakeDb({ recess: { ...LUNCH, updatedAt: 50 } });
  await assert.rejects(as(db, 'mine', { action: 'saveRecess', breaks: WIN, basedOn: 40 }), e => e.code === 409);
  await assert.rejects(as(db, 'mine', { action: 'saveRecess', breaks: [{ ...WIN[0], days: [] }], basedOn: 50 }), e => e.code === 400);
  await as(db, 'mine', { action: 'saveRecess', breaks: [], basedOn: 50 });
  assert.equal(Object.values(db.writes[0])[0].breaks, undefined);
});
test('stop and open again: only what is in the recess that is on now', async () => {
  const db = fakeDb({ recess: LUNCH }), at = 'b3Games/workspaces/b3-2026/classes/X1/locks/recess/stopped/';
  await as(db, 'mine', { action: 'recessStop', items: ['checkers', 'bingo'] });
  assert.deepEqual(db.writes[0], { [at + 'checkers']: ny(MON, 12, 45) });
  await as(db, 'mine', { action: 'recessStop' });
  assert.deepEqual(Object.keys(db.writes[1]).sort(), GAMES.filter(id => id !== 'bingo').concat('chazara').map(id => at + id).sort());
  await as(db, 'mine', { action: 'recessResume' });
  assert.ok(Object.values(db.writes[2]).length >= 2 && Object.values(db.writes[2]).every(v => v === null));
  await as(db, 'mine', { action: 'recessStop' }, ny(MON, 14));
  assert.equal(db.writes.length, 3, 'nothing is on at 2 pm');
});
test('REGRESSION: "Open recess again" is never lost, also when a class time starts at that moment', async () => {
  const at = 'b3Games/workspaces/b3-2026/classes/X1/locks/recess/stopped/', db = fakeDb({ recess: { ...LUNCH, stopped: { checkers: ny(MON, 12, 45), chazara: ny(MON, 12, 45) } } });
  db.data['multiplayerCenter/workspaces/b3-2026/classes/X1/schedule'] = { enabled: true, days: { mon: { a: { start: '12:05', end: '12:30' } } } };
  await as(db, 'mine', { action: 'recessResume' });
  assert.deepEqual(db.writes, [{ [at + 'checkers']: null, [at + 'chazara']: null }]);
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
    assert.equal(games.match(/await withRecess\(/g).length, 2, 'the Arcade lock and one game');
    assert.match(read(d + '/my-island.js'), /await withRecess\(/);
    assert.match(read(d + '/teacher-labs-core.cjs'), /recessCore\.effective\(/);
  }
  const gate = read('game-gate.js');
  assert.match(gate, /B3Recess\.effective\(arcadeState\.itemAccess, arcadeState\.recess, schoolNow\(\)/);
  assert.doesNotMatch(gate, /evaluateFor\(arcadeState,|anyGameOpen\(arcadeState,/, 'no check may skip recess');
  assert.match(read('boys-panel-status.js'), /B3Recess\.effective\(state\.itemAccess, state\.recess, schoolNow\(\), state\.lock\)/);
  assert.doesNotMatch(read('recess-core.js'), /Date\.now\(\)|new Date\(\)/, 'the time is always passed in');
  const panel = read('multiplayer/center.js');
  assert.match(panel, /stopRecess\(ids\)\.then\(function \(\) \{ send\(writes\); \}, function \(\) \{\}\);/, 'closing must also stop recess for that item');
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
    const recess = { breaks: { b1: { id: 'b1', name: 'Lunch', days: ['tue'], start: '12:00', end: '12:01', items: ['chayus-meter'] } } };
    const db = { ref: (path) => ({ on: (_e, ok) => ok({ val: () => (/\/locks\/recess$/.test(path) ? recess : null) }), off() {} }) };
    const seen = [];
    const stop = require('../boys-panel-status.js').watch(db, require('../arcade-open-policy.js'), 'w', 'c', (s) => seen.push(s.open));
    const before = seen.at(-1);
    t.mock.timers.tick(5000); assert.equal(seen.at(-1), before + GAMES.length + 1, 'recess just started: every game and the one tool');
    t.mock.timers.tick(60000); assert.equal(seen.at(-1), before, 'recess just ended');
    stop();
  } finally { if (had) globalThis.B3Recess = had; else delete globalThis.B3Recess; }
});
test('recess is set on the ONE schedule screen, and Report a bug keeps off the bottom bars', () => {
  const js = read('multiplayer/center.js');
  assert.match(js, /class-schedule\.html\?class=" \+ encodeURIComponent\(cid\) .*&tab=recess/);
  assert.doesNotMatch(js, /B3RecessEditor|saveRecess/, 'no second place to set it');
  assert.match(read('class-schedule.html'), /id="partRecess"[\s\S]*id="recessBox"[\s\S]*/);
  assert.match(js, /foot\.className = "bp-foot"; foot\.setAttribute\("data-bug-avoid"/);
  assert.match(read('recess-editor.js'), /foot\.setAttribute\('data-bug-avoid'/);
  assert.match(read('report-bug.js'), /hasAttribute\('data-bug-avoid'\)/);
});
