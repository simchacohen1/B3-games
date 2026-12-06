'use strict';

// Dreidel multiplayer fixes: a 15 second turn timer (nobody waits for a boy who does not spin), up to 12 boys in Dreidel Battle, late joining in the Championship.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const core = require('../backend/functions/multiplayer-games-core.cjs');
const matchmaking = require('../backend/functions/multiplayer-matchmaking-core.cjs');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'firebase-admin') return { apps: [{}], initializeApp() {}, database() { throw new Error('Unexpected Firebase access in unit test'); } };
  if (request === 'firebase-functions/v2/https') return { onCall: (_options, handler) => handler, HttpsError: class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } } };
  return originalLoad.call(this, request, parent, isMain);
};
const api = require('../backend/functions/multiplayer-games')._test;
Module._load = originalLoad;

const WS = 'ws', CLASS = 'c1';
const roomPath = code => `b3Private/multiplayerGames/workspaces/${WS}/classes/${CLASS}/rooms/${code}`;

// A small in-memory Realtime Database: get / set / remove / transaction / multi-path update.
function memoryDb() {
  const root = {};
  const parts = path => String(path).split('/').filter(Boolean);
  const read = path => parts(path).reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), root);
  const write = (path, value) => {
    const keys = parts(path); let node = root;
    keys.slice(0, -1).forEach(key => { if (!node[key] || typeof node[key] !== 'object') node[key] = {}; node = node[key]; });
    const last = keys[keys.length - 1];
    if (value === null || value === undefined) delete node[last]; else node[last] = structuredClone(value);
  };
  const snap = value => ({ val: () => (value === undefined ? null : structuredClone(value)), exists: () => value !== undefined && value !== null });
  return {
    root,
    ref(path) {
      if (!path) return { update: async values => { Object.entries(values).forEach(([key, value]) => write(key, value)); } };
      return {
        get: async () => snap(read(path)),
        set: async value => write(path, value),
        remove: async () => write(path, null),
        update: async values => Object.entries(values).forEach(([key, value]) => write(`${path}/${key}`, value)),
        orderByChild: () => ({ endAt: () => ({ limitToFirst: () => ({ get: async () => snap(undefined) }) }) }),
        transaction: async update => {
          const current = read(path);
          const next = update(structuredClone(current === undefined ? null : current));
          if (next === undefined) return { committed: false, snapshot: snap(read(path)) };
          write(path, next);
          return { committed: true, snapshot: snap(read(path)) };
        },
      };
    },
  };
}
const who = (id, role = 'student') => ({ studentId: id, name: id.toUpperCase(), classId: CLASS, workspaceId: WS, actorRole: role, scope: `classes/${CLASS}` });
const roomOf = (db, code) => db.root.b3Private.multiplayerGames.workspaces[WS].classes[CLASS].rooms[code];
const humansIn = room => Object.entries(room.players).filter(([, p]) => p.active !== false && p.role !== 'computer').map(([id]) => id);
const spin = (db, id, key, code, power = 0.7) => api.mutateRoom(db, who(id), key, code, 'move', { type: 'spin', power, aim: 0, steady: power });
async function finishNow(db, code, patch) {
  const room = roomOf(db, code);
  Object.assign(room, { state: 'finished', finishedAt: Date.now() - 7000 }, patch || {});
  room.game.finished = true; room.game.winner = room.game.winner || humansIn(room)[0];
  await db.ref(roomPath(code)).set(room);
}


const E = core.dreidel;
const CH = E.CHAMP_KEY;
const room2 = (key, ids) => {
  const p = Object.fromEntries(ids.map((id, i) => [id, { name: id, role: id.startsWith('computer_') ? 'computer' : 'student', active: true, joinedAt: i + 1 }]));
  const state = core.createGameState(key, p, { seed: 11 });
  core.startGameState(key, state, ids);
  return { p, state };
};
const sp = (extra = {}) => ({ type: 'spin', power: 0.6, aim: 0, steady: 0.7, tapMs: 3000, steer: '', ...extra });

// ── 1. The turn timer ───────────────────────────────────────────────────────────────────────────────────────────
test('Dreidel Distance and every Championship round give a boy about 15 seconds to spin', () => {
  assert.equal(E.MODES['dreidel-distance'].turnMs, 15000);
  assert.equal(E.MODES[CH].turnMs, 15000);
  assert.equal(E.CHAMP_TURN_MS, 15000);
  // 15 seconds for every round; Gelt Grab (a live run of up to 20 seconds) gets the run on top, and its screen counts the 15 down to the launch.
  for (const mode of E.CHAMP_MODES) assert.equal(E.champTurnMs(mode), mode === 'dreidel-gelt' ? 15000 + 20000 : 15000, mode);
  assert.ok(E.GELT_RUN_MS >= E.geltSeconds(1, 1, E.dreidelOf('classic')) * 1000, 'the run reserve covers the longest Gelt Grab run');
  const start = E.createState(CH, ['a', 'b'], 9, 1000, {});
  assert.equal(start.roundEnds, 1000 + E.champTurnMs(start.champ.seq[0]) + 4000);
  assert.equal(E.publicView(start).roundEnds, start.roundEnds, 'every screen is told when the timer runs out, so it can show the countdown');
});

test('Championship: a boy who does not spin is spun for him when the 15 seconds are up, and the game goes on', () => {
  const ids = ['a', 'b', 'c'], state = E.createState(CH, ids, 21, Date.now(), {});
  const ctx = () => ({ ids, botIds: [], now: Date.now() });
  E.applyMove(CH, state, 'a', { ...sp(), slot: 0 }, ctx());
  E.applyMove(CH, state, 'b', { ...sp(), slot: 0 }, ctx());
  assert.throws(() => E.applyMove(CH, state, 'a', { type: 'timeout' }, ctx()), /few more seconds/, 'not before the timer is up');
  const round = state.champ.idx;
  state.roundEnds = Date.now() - 1;
  E.applyMove(CH, state, 'a', { type: 'timeout' }, ctx());
  assert.equal(state.champ.idx, round + 1, 'the round was settled without him');
  assert.equal(state.last.results.c.auto, true, 'c did not spin, so he was auto-spun');
  assert.ok(!state.last.results.a.auto && !state.last.results.b.auto);
  assert.ok(Number.isFinite(state.last.results.c.points), 'his auto-spin scored like any spin');
  assert.ok(state.roundEnds > Date.now() + 10000, 'the next round has a fresh timer');
  // And it keeps going: round after round with nobody spinning at all.
  let guard = 0;
  while (!state.finished && guard++ < 40) { state.roundEnds = Date.now() - 1; E.skipAbsent(CH, state, ids, [], Date.now()); }
  assert.equal(state.finished, true, 'a table where nobody spins still finishes');
  assert.ok(state.winner);
});

test('Championship: any screen can call the timeout when nobody spun', () => {
  const ids = ['a', 'b'], state = E.createState(CH, ids, 5, Date.now(), {});
  state.roundEnds = Date.now() - 1;
  assert.equal(E.skipAbsent(CH, state, ids, [], Date.now()), true);
  assert.equal(Object.keys(state.last.results).length, 2);
  assert.ok(state.last.results.a.auto && state.last.results.b.auto);
});

test('Distance: the same 15 second timer and auto-spin', () => {
  const key = 'dreidel-distance', { p, state } = room2(key, ['a', 'b']);
  core.applyMove(key, state, 'a', sp({ power: 0.9 }), p);
  assert.throws(() => core.applyMove(key, state, 'a', { type: 'timeout' }, p), /few more seconds/);
  state.roundEnds = Date.now() - 1;
  core.applyMove(key, state, 'a', { type: 'timeout' }, p);
  assert.equal(state.round, 2);
  assert.equal(state.last.results.b.auto, true);
  assert.ok(state.roundEnds - Date.now() <= 7500 + 15000 + 200, 'the next round also has 15 seconds (after the replay)');
});

test('the other Dreidel games keep their own timers and still skip a boy who does not spin', () => {
  for (const key of ['dreidel-battle', 'dreidel-target', 'dreidel-longest', 'dreidel-bowling', 'dreidel-gelt', 'dreidel-letter']) {
    assert.ok(E.MODES[key].turnMs >= 35000, key);
    assert.ok(!E.MODES[key].autoSpin, key);
  }
});

test('a boy who leaves does not hold up the Championship or Distance', () => {
  for (const key of [CH, 'dreidel-distance']) {
    const ids = ['a', 'b', 'c'], state = E.createState(key, ids, 14, Date.now(), {});
    const ctx = { ids: ['a', 'b'], botIds: [], now: Date.now() };       // c has left
    E.applyMove(key, state, 'a', key === CH ? { ...sp(), slot: 0 } : sp(), ctx);
    E.applyMove(key, state, 'b', key === CH ? { ...sp(), slot: 0 } : sp(), ctx);
    assert.equal(key === CH ? state.champ.idx : state.round - 1, 1, key + ': the round did not wait for the boy who left');
  }
  // Leaving after the others have spun: the next call settles it.
  const ids = ['a', 'b', 'c'], state = E.createState(CH, ids, 3, Date.now(), {});
  E.applyMove(CH, state, 'a', { ...sp(), slot: 0 }, { ids, botIds: [], now: Date.now() });
  E.applyMove(CH, state, 'b', { ...sp(), slot: 0 }, { ids, botIds: [], now: Date.now() });
  assert.equal(state.champ.idx, 0);
  assert.equal(E.skipAbsent(CH, state, ['a', 'b'], [], Date.now()), true);
  assert.equal(state.champ.idx, 1);
  assert.deepEqual(state.champ.alive.c, [false, false, false], 'his dreidels are out');
});

// ── 2. Dreidel Battle holds twelve ─────────────────────────────────────────────────────────────────────────────
test('Dreidel Battle holds up to 12 boys; every other Dreidel game still holds 6', () => {
  for (const key of E.MODE_KEYS) assert.equal(core.gameConfig(key).maxPlayers, key === 'dreidel-battle' ? 12 : 6, key);
  assert.equal(E.maxPlayersFor('dreidel-battle'), 12);
});

test('a Battle round with twelve boys settles and ranks every one of them', () => {
  const ids = Array.from({ length: 12 }, (_, i) => 'b' + i), key = 'dreidel-battle';
  const { p, state } = room2(key, ids);
  const ctx = { ids, botIds: [], now: Date.now() };
  ids.forEach((id, i) => E.applyMove(key, state, id, sp({ power: 0.5 + (i % 5) / 12, aim: ((i % 7) - 3) / 8 }), ctx));
  assert.equal(state.round, 2, 'all twelve spun, so the round was settled');
  const results = state.last.results;
  assert.equal(Object.keys(results).length, 12);
  assert.equal(new Set(Object.values(results).map(r => r.rank)).size, 12, 'twelve different places');
  assert.ok(Object.values(results).every(r => typeof r.frames === 'string' && r.frames.length > 0));
  assert.ok(Buffer.byteLength(JSON.stringify(core.publicView(key, state, { players: p, roomCode: '1', state: 'playing', host: 'b0' }))) < 60000, 'the room view stays small enough to send');
});

test('twelve boys sit at a Battle table and the thirteenth waits in line; other games still seat six', async () => {
  const db = memoryDb();
  let code;
  for (let i = 1; i <= 13; i += 1) code = (await api.joinClassGame(db, who('s' + i), 'dreidel-battle', {})).roomCode;
  const room = roomOf(db, code);
  assert.equal(humansIn(room).length, 12);
  assert.deepEqual(Object.keys(room.waiting), ['s13']);
  assert.equal(room.game.playersOrder.filter(id => !id.startsWith('computer_')).length, 12);
  const other = memoryDb();
  let bowl;
  for (let i = 1; i <= 7; i += 1) bowl = (await api.joinClassGame(other, who('t' + i), 'dreidel-bowling', {})).roomCode;
  assert.equal(humansIn(roomOf(other, bowl)).length, 6, 'other games are still 6');
});

// ── 3. Joining the Championship late ───────────────────────────────────────────────────────────────────────────
test('the engine seats a late boy in the Championship with three dreidels, none out yet', () => {
  const ids = ['a', 'b'], state = E.createState(CH, ids, 31, Date.now(), { picks: { a: ['comet', 'comet', 'comet'], b: ['tank', 'tank', 'tank'] } });
  const ctx = { ids, botIds: [], now: Date.now() };
  E.applyMove(CH, state, 'a', { ...sp(), slot: 0 }, ctx);
  assert.equal(E.addPlayer(CH, state, 'c', ['comet', 'tank', 'comet']), true);
  assert.equal(E.addPlayer(CH, state, 'c'), false, 'no double seat');
  assert.deepEqual(state.champ.alive.c, [true, true, true]);
  assert.deepEqual(state.picks.c, ['comet', 'tank', 'comet']);
  assert.equal(state.scores.c, 3);
  assert.ok(state.playersOrder.includes('c'));
  assert.ok(E.publicView(state).champ.alive.c, 'every screen sees his dreidels');
  const s2 = E.createState(CH, ['a', 'b'], 31, Date.now(), {});
  E.addPlayer(CH, s2, 'd', ['nonsense']);
  assert.deepEqual(s2.picks.d, new Array(3).fill(E.DEFAULT_DREIDEL), 'bad or missing picks fall back to the default dreidel');
  // He plays the round under way: the round waits for him (or the timer), and he can spin.
  const all = ['a', 'b', 'c'], c2 = { ids: all, botIds: [], now: Date.now() };
  E.applyMove(CH, state, 'b', { ...sp(), slot: 0 }, c2);
  assert.equal(state.champ.idx, 0, 'still waiting for the late boy');
  E.applyMove(CH, state, 'c', { ...sp(), slot: 1 }, c2);
  assert.equal(state.champ.idx, 1, 'all three spun, so the round settled');
  assert.equal(state.last.results.c.slot, 1);
});

test('joining a Championship that is under way seats the boy at once instead of making him wait', async () => {
  assert.equal(core.lateJoinMode(CH), 'now');
  const db = memoryDb();
  const ids = ['avi', 'benny'];
  const players = Object.fromEntries(ids.map((id, i) => [id, { name: id.toUpperCase(), role: 'student', active: true, joinedAt: i + 1 }]));
  const game = core.createGameState(CH, players, { seed: 77 });
  core.startGameState(CH, game, ids);
  const code = 'CHAMP1';
  await db.ref(roomPath(code)).set({ roomCode: code, gameKey: CH, state: 'playing', createdAt: Date.now(), startedAt: Date.now(), host: 'avi', hostName: 'AVI', players, game, round: 1 });
  await api.mutateRoom(db, who('chaim'), CH, code, 'join');
  const room = roomOf(db, code);
  assert.equal(room.state, 'playing');
  assert.equal(room.players.chaim.active, true);
  assert.equal(room.waiting, undefined, 'he is not in line: he plays this round');
  assert.ok(room.game.playersOrder.includes('chaim'));
  assert.deepEqual(room.game.champ.alive.chaim, [true, true, true]);
  assert.equal(room.game.picks.chaim.length, 3);
  const out = await api.mutateRoom(db, who('chaim'), CH, code, 'move', { type: 'spin', power: 0.6, aim: 0, steady: 0.7, slot: 0 });
  assert.ok(out.public.dreidel.submitted.includes('chaim'));
});

test('the per-game switch list still includes the games that can now be joined late', () => {
  const switches = require('../backend/functions/multiplayer-game-switches-core.cjs');
  for (const key of [CH, 'dreidel-battle', 'dreidel-distance']) assert.ok(switches.ALL_GAME_KEYS.includes(key), key);
});

// ── 4. A boy who leaves on purpose stays out ───────────────────────────────────────────────────────────────────
test('the class table screen never sits a boy down again once he pressed Leave (it used to re-join him before the page closed)', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'multiplayer', 'game.js'), 'utf8').replace(/\r/g, '');
  assert.match(src, /let [^;]*leaving = false;/, 'there is a leaving flag');
  assert.match(src, /function classTableHousekeeping\(\) \{\n\s*if \([^\n]*\|\| leaving\) return;/, 'the housekeeping that sits a boy down again stops when he is leaving');
  assert.match(src, /async function leaveRoom\(\) \{\n\s*if \(pending\) return;\n\s*leaving = true;/, 'pressing Leave sets the flag before the leave call');
});
