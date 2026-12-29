'use strict';
// "Allow boys to play with friends" (issue 1637): the race-room rule, run against the real Realtime Database emulator. Runs in CI with B3_RUN_RTDB_EMULATOR_TESTS=1; skipped otherwise.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const enabled = process.env.B3_RUN_RTDB_EMULATOR_TESTS === '1';

(enabled ? test : test.skip)('a class that is off: no hosting, no joining, only leaving; every other class, game and teacher as before', async t => {
  const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing'), { get, ref, set, update, remove } = require('firebase/database');
  const env = await initializeTestEnvironment({ projectId: 'demo-b3-shorashim-friends', database: { host: '127.0.0.1', port: Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT || 19100), rules: fs.readFileSync('firebase-rules.json', 'utf8') } });
  const C = 'multiplayerCenter/workspaces/b3-2026/', G = 'b3Games/workspaces/b3-2026/', rooms = (scope, game = 'shorashim') => `${C}${scope}/games/${game}/rooms/`, sw = c => `${C}classes/${c}/itemAccess/defaultOn/shorashim-friends`;
  const cls = (teacher, boys) => ({ active: true, teacherIds: { [teacher]: true }, toolGrants: { 'multiplayer-center': true }, members: Object.fromEntries(boys.map(b => [b, { active: true }])) });
  const boy = (id, c) => env.authenticatedContext('u_' + id, { b3StudentId: id, b3ClassId: c, b3StudentRole: 'student' }).database(), teacher = id => env.authenticatedContext(id, {}).database();
  const room = (host, more = {}) => ({ host, state: 'lobby', createdAt: 1, players: { [host]: { name: host, score: 0, q: 0 } }, ...more });
  const seed = fn => env.withSecurityRulesDisabled(c => fn(c.database()));
  try {
    await env.clearDatabase();
    await seed(async db => {
      await set(ref(db, G + 'teachers/t_a'), { active: true, role: 'teacher', classIds: { alpha: true } }); await set(ref(db, G + 'teachers/t_b'), { active: true, role: 'teacher', classIds: { beta: true } });
      await set(ref(db, G + 'classes/alpha'), cls('t_a', ['a1', 'a2'])); await set(ref(db, G + 'classes/beta'), cls('t_b', ['b1', 'b2', 'a1']));
      await set(ref(db, C + 'lobbyLinks/L1'), { classes: { alpha: true, beta: true }, teachers: { t_a: true, t_b: true } });
    });
    const a1 = boy('a1', 'alpha'), a2 = boy('a2', 'alpha'), b1 = boy('b1', 'beta'), b2 = boy('b2', 'beta'), A = rooms('classes/alpha'), B = rooms('classes/beta'), L = rooms('lobbies/L1'), me = { name: 'x', score: 0, q: 0, left: false };
    await t.test('only the class\'s teacher sets the switch; the boys read it', async () => {
      await assertFails(set(ref(a1, sw('alpha')), true)); await assertFails(set(ref(teacher('t_b'), sw('alpha')), false)); await assertFails(set(ref(teacher('t_a'), sw('alpha')), 'off'));
      assert.equal((await assertSucceeds(get(ref(a1, sw('alpha'))))).exists(), false);
    });
    await t.test('nothing saved, or on: everything as before', async () => {
      for (const on of [null, true]) {
        await seed(db => set(ref(db, sw('alpha')), on));
        await assertSucceeds(set(ref(a1, A + '1111'), room('a1'))); await assertSucceeds(set(ref(a2, A + '1111/players/a2'), me)); await assertSucceeds(update(ref(a1, A + '1111'), { state: 'playing' }));
        await assertSucceeds(update(ref(a2, A + '1111/players/a2'), { score: 1, q: 1 })); await assertSucceeds(remove(ref(a1, A + '1111')));
      }
    });
    await t.test('off: a boy cannot host, join, answer or start, also from an old page; he can still leave', async () => {
      await seed(async db => { await set(ref(db, A + '2222'), room('a1', { players: { a1: me, a2: me }, state: 'playing' })); await set(ref(db, A + '3333'), room('a1')); });
      await assertSucceeds(set(ref(teacher('t_a'), sw('alpha')), false)); assert.equal((await get(ref(a2, sw('alpha')))).val(), false);
      await assertFails(set(ref(a2, A + '4444'), room('a2'))); await assertFails(set(ref(a2, A + '3333/players/a2'), me)); await assertFails(update(ref(a1, A + '3333'), { state: 'playing' })); await assertFails(update(ref(a2, A + '2222/players/a2'), { score: 5, q: 5 }));
      await assertSucceeds(update(ref(a2, A + '2222/players/a2'), { left: true })); await assertFails(update(ref(a2, A + '2222/players/a2'), { left: false })); await assertSucceeds(remove(ref(a1, A + '3333')));
    });
    await t.test('off changes nothing for another class, another game or the teacher', async () => {
      await assertSucceeds(set(ref(b1, B + '1111'), room('b1'))); await assertSucceeds(set(ref(b2, B + '1111/players/b2'), me)); await assertSucceeds(set(ref(boy('a1', 'beta'), B + '1111/players/a1'), me));   // a boy of two classes: the class he is signed in to counts
      for (const g of ['gematria', 'yiddish']) { await assertSucceeds(set(ref(a1, rooms('classes/alpha', g) + '1111'), room('a1'))); await assertSucceeds(set(ref(a2, rooms('classes/alpha', g) + '1111/players/a2'), me)); }
      await assertSucceeds(set(ref(teacher('t_a'), A + '5555'), room('teacher_t_a')));
    });
    await t.test('linked classes: each boy follows his own class', async () => {
      await assertSucceeds(set(ref(b1, L + '1111'), room('b1'))); await assertSucceeds(set(ref(b2, L + '1111/players/b2'), me)); await assertFails(set(ref(a2, L + '1111/players/a2'), me)); await assertFails(set(ref(a2, L + '2222'), room('a2')));
      await assertSucceeds(set(ref(teacher('t_a'), sw('alpha')), true)); await assertSucceeds(set(ref(a2, L + '1111/players/a2'), me)); await assertSucceeds(set(ref(a2, A + '6666'), room('a2')));
    });
  } finally { await env.cleanup(); }
});
