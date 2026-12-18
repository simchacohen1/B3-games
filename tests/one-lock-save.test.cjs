'use strict';
// One lock: the teacher's page saves through oneLockSave (backend/functions/one-lock-save-core.cjs). Nothing obeys it yet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');
const oneLock = require('../shared/one-lock.js');

const W = 'b3Games/workspaces/b3-2026';
const MON_1020 = Date.UTC(2026, 11, 21, 15, 20);   // Monday 21 Dec 2026, 10:20 am New York
const LATER = MON_1020 + 60000;

function world() {
  const on = { active: true, name: 'A boy' };
  const data = {
    b3Games: {
      admins: { boss: { active: true }, exboss: { active: false } },
      workspaces: { 'b3-2026': {
        teachers: {
          t_am: { active: true, role: 'teacher', name: 'Rabbi Am', classIds: { am: true, old: true } },
          t_pm: { active: true, role: 'teacher', name: 'Rabbi Pm', classIds: { pm: true } },
          t_off: { active: false, role: 'teacher', classIds: { am: true } },
          t_half: { active: true, role: 'teacher', classIds: { am: true } },        // not in the class's teacherIds
        },
        classes: {
          am: { name: 'Am', active: true, teacherIds: { t_am: true, t_off: true }, members: { b1: on, b2: on, gone: { active: false } } },
          pm: { name: 'Pm', active: true, teacherIds: { t_pm: true }, members: { b3: on } },
          old: { name: 'Old', active: false, teacherIds: { t_am: true } },
        },
      } },
    },
  };
  const walk = p => p.split('/').reduce((o, k) => (o == null ? undefined : o[k]), data);
  const reads = [];
  const store = {
    data,
    reads,
    get: async p => { reads.push(p); const v = walk(p); return v === undefined ? null : JSON.parse(JSON.stringify(v)); },
    change: async (p, mutate) => {
      const keys = p.split('/'), last = keys.pop();
      const parent = keys.reduce((o, k) => (o[k] = o[k] || {}), data);
      const out = mutate(parent[last] == null ? null : JSON.parse(JSON.stringify(parent[last]))) || {};
      if (out.record !== undefined) parent[last] = out.record;
      return out;
    },
  };
  return store;
}
const teacher = uid => ({ uid, email: uid + '@example.test', email_verified: true });
const record = (s, c = 'am') => s.data.b3Games.workspaces['b3-2026'].oneLock?.[c];
const recess = { s1: { start: '10:15', end: '10:30', open: { recess: true }, items: { checkers: false } } };
const save = (s, who, body, now = MON_1020) => saveOneLock(s, teacher(who), Object.assign({ classId: 'am' }, body), now);
const code = async (p, c) => { await assert.rejects(p, e => e.code === c); };

test('a teacher saves a time slot once; it repeats every school day and the one lock reads it', async () => {
  const s = world();
  const r = await save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: recess });
  assert.deepEqual(record(s), r.record);
  assert.deepEqual(record(s).class.every.s1, { start: '10:15', end: '10:30', open: { recess: { on: true, at: MON_1020, by: 'Rabbi Am' } }, items: { checkers: { on: false, at: MON_1020, by: 'Rabbi Am' } } });
  assert.deepEqual(record(s).changed, { at: MON_1020, by: 'Rabbi Am' });
  const o = { emergency: false, classes: { am: record(s) }, studentId: 'b1' };
  for (const week of [0, 1, 2]) {        // Monday 10:20 this week and the next two: still open, nothing redone
    assert.equal(oneLock.isOpen(o, 'tic-tac-toe', MON_1020 + week * 7 * 86400000), true);
    assert.equal(oneLock.isOpen(o, 'checkers', MON_1020 + week * 7 * 86400000), false, 'the exception');
  }
  assert.equal(oneLock.isOpen(o, 'tic-tac-toe', MON_1020 + 15 * 60000), false, 'after the slot');
});

test('an unchanged choice keeps who chose it and when; a changed one is the new teacher\'s', async () => {
  const s = world();
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: recess });
  const changed = { s1: { start: '10:15', end: '10:30', open: { recess: true, learning: true }, items: { checkers: true } } };
  await saveOneLock(s, { uid: 'boss', email: 'x@example.test' }, { classId: 'am', action: 'slots', part: 'class', day: 'every', slots: changed, seen: MON_1020 }, LATER);
  const slot = record(s).class.every.s1;
  assert.deepEqual(slot.open.recess, { on: true, at: MON_1020, by: 'Rabbi Am' });
  assert.equal(slot.open.learning.at, LATER);
  assert.deepEqual(slot.items.checkers.on, true);
  assert.equal(slot.items.checkers.at, LATER);
});

test('after school, days off, Friday of its own, and a day with no class', async () => {
  const s = world();
  const evening = { s1: { start: '17:00', end: '20:00', items: { homework: true } } };
  await save(s, 't_am', { action: 'slots', part: 'free', day: 'every', slots: evening });
  const lunch = { s1: { start: '12:00', end: '12:30', open: { recess: true }, early: true } };
  await save(s, 't_am', { action: 'slots', part: 'free', day: 'off', slots: lunch, seen: MON_1020 }, LATER);
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'fri', slots: 'none', seen: LATER }, LATER + 1);
  const r = record(s);
  assert.equal(r.free.every.s1.items.homework.on, true);
  assert.equal(r.free.off.s1.early, true);
  assert.equal(r.class.fri, 'none');
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'fri', slots: null, seen: LATER + 1 }, LATER + 2);
  assert.equal(record(s).class, undefined, 'Friday follows every school day again; nothing else was set');
  await code(save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: 'none', seen: LATER + 2 }, LATER + 3), 400);
  await code(save(s, 't_am', { action: 'slots', part: 'free', day: 'fri', slots: 'none', seen: LATER + 2 }, LATER + 3), 400);
  await code(save(s, 't_am', { action: 'slots', part: 'class', day: 'off', slots: recess, seen: LATER + 2 }, LATER + 3), 400);
  await code(save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: { s1: { start: '10:00', end: '11:00', early: true } }, seen: LATER + 2 }, LATER + 3), 400);
});

test('only the teachers of the class (both lists), admins and the owner; never a boy, a stranger or a switched-off account', async () => {
  const s = world(), body = { action: 'slots', part: 'class', day: 'every', slots: recess };
  for (const who of ['t_pm', 't_off', 't_half', 'exboss', 'nobody']) await code(save(world(), who, body), 403);
  await code(saveOneLock(s, { uid: 'u_b1', b3StudentId: 'b1' }, Object.assign({ classId: 'am' }, body)), 403);
  await code(saveOneLock(s, null, Object.assign({ classId: 'am' }, body)), 401);
  await code(save(s, 't_am', Object.assign({}, body, { classId: 'old' })), 404);
  await code(save(s, 'boss', Object.assign({}, body, { classId: 'nope' })), 404);
  await code(save(s, 't_am', Object.assign({}, body, { classId: '../x' })), 400);
  await save(world(), 'boss', body);
  await saveOneLock(world(), { uid: 'someone', email: 'simcha5770@gmail.com', email_verified: true }, Object.assign({ classId: 'pm' }, body));
  await code(saveOneLock(world(), { uid: 'someone', email: 'simcha5770@gmail.com', email_verified: false }, Object.assign({ classId: 'pm' }, body)), 403);
});

test('it reads only small fields, never the whole class record', async () => {
  const s = world();
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: recess });
  await save(s, 't_am', { action: 'openNow', who: 'boys', boys: ['b1'], items: ['checkers'] });
  for (const p of s.reads) assert.ok(!/\/classes\/am$/.test(p) && !/\/members$/.test(p), p);
});

test('bad times, categories and items are refused, and nothing is saved', async () => {
  const bad = [
    { s1: { start: '10:30', end: '10:15' } }, { s1: { start: '25:00', end: '26:00' } }, { s1: { start: '10:00', end: '10:00' } },
    { s1: { start: '10:00', end: '11:00' }, s2: { start: '10:30', end: '12:00' } },
    { s1: { start: '10:00', end: '11:00', open: { games: true } } }, { s1: { start: '10:00', end: '11:00', open: { recess: 'yes' } } },
    { s1: { start: '10:00', end: '11:00', items: { 'not-a-game': true } } }, { s1: { start: '10:00', end: '11:00', items: { 'class-pointer': false } } },
    { '../x': { start: '10:00', end: '11:00' } }, Object.fromEntries(Array.from({ length: 13 }, (_, i) => ['s' + i, { start: String(i + 8).padStart(2, '0') + ':00', end: String(i + 8).padStart(2, '0') + ':30' }])),
    'all', [],
  ];
  for (const slots of bad) {
    const s = world();
    await code(save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots }), 400);
    assert.equal(record(s), undefined, JSON.stringify(slots));
  }
  const s = world();
  await code(save(s, 't_am', { action: 'slots', part: 'lunch', day: 'every', slots: recess }), 400);
  await code(save(s, 't_am', { action: 'slots', part: 'class', day: 'someday', slots: recess }), 400);
  await code(save(s, 't_am', { action: 'wipe' }), 400);
  await save(s, 't_am', { action: 'slots', part: 'free', day: 'every', slots: { s1: { start: '16:00', end: '24:00', open: { tools: true } } } });
  assert.equal(record(s).free.every.s1.end, '24:00');
});

test('a teacher\'s save is refused if someone else saved after he opened the page; nothing is lost', async () => {
  const s = world();
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: recess });
  const before = JSON.stringify(record(s));
  await assert.rejects(saveOneLock(s, { uid: 'boss' }, { classId: 'am', action: 'slots', part: 'class', day: 'every', slots: {}, seen: MON_1020 - 1 }, LATER),
    e => e.code === 409 && /Rabbi Am changed this page/.test(e.message));
  await code(saveOneLock(s, { uid: 'boss' }, { classId: 'am', action: 'slots', part: 'class', day: 'every', slots: {} }, LATER), 409);
  assert.equal(JSON.stringify(record(s)), before);
  await saveOneLock(s, { uid: 'boss' }, { classId: 'am', action: 'slots', part: 'class', day: 'every', slots: {}, seen: MON_1020 }, LATER);
  assert.equal(record(s).class, undefined);
});

test('Open now for the whole class ends with the slot that is running', async () => {
  const s = world();
  await save(s, 't_am', { action: 'slots', part: 'class', day: 'every', slots: { s1: { start: '09:00', end: '10:15', open: { tools: true } }, s2: { start: '10:15', end: '10:30' } } });
  const r = await save(s, 't_am', { action: 'openNow', who: 'class', items: ['checkers', 'set'] });
  const ends = Date.UTC(2026, 11, 21, 15, 30);
  assert.equal(r.until, ends);
  assert.deepEqual(record(s).now[r.id], { who: 'class', items: { checkers: true, set: true }, at: MON_1020, until: ends, by: 'Rabbi Am' });
  const o = { emergency: false, classes: { am: record(s) }, studentId: 'b2' };
  assert.equal(oneLock.isOpen(o, 'checkers', MON_1020), true);
  assert.equal(oneLock.isOpen(o, 'checkers', ends), false, 'it ran out with the slot');
  assert.equal(record(s).changed.at, MON_1020, 'Open now does not count as changing the page');
});

test('Open now for one boy or a few boys; only boys of this class', async () => {
  const s = world();
  const r = await save(s, 't_am', { action: 'openNow', who: 'boys', boys: ['b1'], items: ['homework'] });
  assert.deepEqual(record(s).now[r.id].boys, { b1: true });
  const o = id => ({ emergency: false, classes: { am: record(s) }, studentId: id });
  assert.equal(oneLock.isOpen(o('b1'), 'homework', MON_1020), true);
  assert.equal(oneLock.isOpen(o('b2'), 'homework', MON_1020), false);
  for (const boys of [['b3'], ['gone'], ['nobody'], [], ['../x']]) await code(save(world(), 't_am', { action: 'openNow', who: 'boys', boys, items: ['homework'] }), 400);
  for (const items of [[], ['class-pointer'], ['nope'], Array(13).fill('set')]) await code(save(world(), 't_am', { action: 'openNow', who: 'class', items }), 400);
  await code(save(world(), 't_am', { action: 'openNow', who: 'everyone', items: ['set'] }), 400);
  await code(save(world(), 't_pm', { action: 'openNow', who: 'class', items: ['set'] }), 403);
});

test('End now removes one Open now; ended ones are cleared on the next save', async () => {
  const s = world();
  const a = await save(s, 't_am', { action: 'openNow', who: 'class', items: ['set'] });
  const b = await save(s, 't_am', { action: 'openNow', who: 'class', items: ['bingo'] }, MON_1020 + 1);
  await save(s, 't_am', { action: 'endNow', id: a.id }, MON_1020 + 2);
  assert.deepEqual(Object.keys(record(s).now), [b.id]);
  await save(s, 't_am', { action: 'endNow', id: 'n0' }, b.until + 1);
  assert.equal(record(s).now, undefined);
  await code(save(s, 't_am', { action: 'endNow', id: '../x' }), 400);
});

test('the live and staging copies stay the same; the server copy of the one lock is the shared file', () => {
  const read = f => fs.readFileSync(f, 'utf8').replace(/\r/g, '');
  assert.equal(read('backend/functions/one-lock-save-core.cjs'), read('backend/functions-staging/one-lock-save-core.cjs'));
  const shared = read('shared/one-lock.js').replace("require('../arcade-open-policy.js')", "require('./arcade-open-policy.cjs')");
  assert.equal(read('backend/functions/one-lock.cjs'), shared);
  assert.equal(read('backend/functions-staging/one-lock.cjs'), shared);
  const live = read('backend/functions/one-lock-save.js'), staging = read('backend/functions-staging/one-lock-save.js');
  assert.match(live, /cors:\['https:\/\/simchacohen1\.github\.io','https:\/\/sols\.tools','https:\/\/www\.sols\.tools'\]/);
  assert.match(staging, /assertNoProductionFirebaseTarget/);
  assert.match(staging, /cors:STAGING_ORIGINS/);
  assert.ok(/exports\.oneLockSave\s*=\s*require\('\.\/one-lock-save'\)\.oneLockSave;/.test(read('backend/functions/index.js')));
  assert.ok(/exports\.oneLockSave\s*=\s*require\('\.\/one-lock-save'\)\.oneLockSave;/.test(read('backend/functions-staging/index.js')));
});
