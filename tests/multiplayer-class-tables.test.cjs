'use strict';

// Drop-in class tables: one tap on "Join class game" puts a boy at his class's running table; no host, no Start button.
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

test('the first boy opens the table and the game has started, with the computer in the other seat', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-battle', {});
  assert.equal(a.created, true);
  const room = roomOf(db, a.roomCode);
  assert.equal(room.classGame, true);
  assert.equal(room.state, 'playing', 'no Start button: it starts as soon as the first boy is in');
  assert.deepEqual(humansIn(room), ['avi']);
  assert.ok(room.players[room.computerId] && room.players[room.computerId].role === 'computer');
  assert.equal(room.computerOpponent, undefined, 'a table is not a private game against the computer');
});

test('a second boy joins the round that is going, takes the computer seat and plays this round', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-battle', {});
  const botId = roomOf(db, a.roomCode).computerId;
  const b = await api.joinClassGame(db, who('benny'), 'dreidel-battle', {});
  assert.equal(b.roomCode, a.roomCode); assert.equal(b.created, false);
  const room = roomOf(db, a.roomCode);
  assert.equal(room.state, 'playing');
  assert.deepEqual(humansIn(room).sort(), ['avi', 'benny']);
  assert.equal(room.players[botId], undefined, 'the computer steps out');
  assert.ok(room.game.playersOrder.includes('benny') && !room.game.playersOrder.includes(botId));
  assert.equal(room.game.scores.benny, 0);
  assert.equal(room.game.dreidels.benny, 'classic', 'a default dreidel, no choosing needed');
  await spin(db, 'avi', 'dreidel-battle', a.roomCode, 0.8);
  const out = await spin(db, 'benny', 'dreidel-battle', a.roomCode, 0.7);
  assert.equal(out.public.dreidel.round, 2, 'the round was resolved by the two boys');
});

test('a boy can leave without ending the game for the others, and the table closes only when nobody is left', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-target', {});
  await api.joinClassGame(db, who('benny'), 'dreidel-target', {});
  await api.joinClassGame(db, who('chaim'), 'dreidel-target', {});
  await api.mutateRoom(db, who('avi'), 'dreidel-target', a.roomCode, 'leave');
  let room = roomOf(db, a.roomCode);
  assert.equal(room.state, 'playing');
  assert.deepEqual(humansIn(room).sort(), ['benny', 'chaim']);
  assert.notEqual(room.host, 'avi', 'the host seat passes on');
  await api.mutateRoom(db, who('benny'), 'dreidel-target', a.roomCode, 'leave');
  await api.mutateRoom(db, who('chaim'), 'dreidel-target', a.roomCode, 'leave');
  assert.equal(roomOf(db, a.roomCode).state, 'closed');
  const next = await api.joinClassGame(db, who('dovid'), 'dreidel-target', {});
  assert.notEqual(next.roomCode, a.roomCode); assert.equal(next.created, true, 'the next boy gets a fresh table');
});

test('a boy can choose his dreidel any time before he spins in a round', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-longest', {});
  const id = core.dreidel.DREIDEL_IDS.find(x => x !== 'classic');
  await api.mutateRoom(db, who('avi'), 'dreidel-longest', a.roomCode, 'dreidel-pick', { dreidels: [id] });
  assert.equal(roomOf(db, a.roomCode).game.dreidels.avi, id);
  await api.joinClassGame(db, who('benny'), 'dreidel-longest', {});
  await spin(db, 'avi', 'dreidel-longest', a.roomCode, 0.5);   // the round waits for benny, so avi has spun and is waiting
  await assert.rejects(api.mutateRoom(db, who('avi'), 'dreidel-longest', a.roomCode, 'dreidel-pick', { dreidels: ['classic'] }), /already spun/);
});

test('when a game ends the next one starts by itself; a boy who closed the page does not sit down again', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-letter', {});
  await api.joinClassGame(db, who('benny'), 'dreidel-letter', {});
  // avi was heard after the game ended; benny's page is closed.
  await finishNow(db, a.roomCode, { seen: { avi: Date.now() - 6500, benny: Date.now() - 600000 } });
  await api.mutateRoom(db, who('avi'), 'dreidel-letter', a.roomCode, 'next-game', undefined, null, new Set());
  const after = roomOf(db, a.roomCode);
  assert.equal(after.state, 'playing', 'the next game started by itself');
  assert.equal(after.round, 2);
  assert.deepEqual(humansIn(after), ['avi'], 'benny was not heard from, so he is not seated');
  assert.ok(after.players[after.computerId], 'avi is alone again, so the computer is back');
  assert.equal(after.game.finished, false);
});

test('a boy who joins turn-by-turn Classic waits in line and is seated in the next game within seconds', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-classic', {});
  const j = await api.joinClassGame(db, who('benny'), 'dreidel-classic', {});
  assert.equal(j.waiting, true);
  await finishNow(db, a.roomCode, { seen: { avi: Date.now() - 6500, benny: Date.now() - 6500 } });
  await api.mutateRoom(db, who('benny'), 'dreidel-classic', a.roomCode, 'next-game', undefined, null, new Set());
  const after = roomOf(db, a.roomCode);
  assert.equal(after.state, 'playing');
  assert.deepEqual(humansIn(after).sort(), ['avi', 'benny']);
  assert.equal(after.players[after.computerId], undefined, 'two boys: no computer');
  assert.deepEqual(Object.keys(after.waiting || {}), []);
});

test('next-game is refused while the result is still on screen', async () => {
  const db = memoryDb();
  const a = await api.joinClassGame(db, who('avi'), 'dreidel-gelt', {});
  await finishNow(db, a.roomCode, { finishedAt: Date.now() });
  await assert.rejects(api.mutateRoom(db, who('avi'), 'dreidel-gelt', a.roomCode, 'next-game', undefined, null, new Set()), /in a moment/);
});

test('a full table puts the next boy in line instead of refusing him', async () => {
  const db = memoryDb();
  let code;
  for (const id of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']) code = (await api.joinClassGame(db, who(id), 'dreidel-bowling', {})).roomCode;
  const room = roomOf(db, code);
  assert.equal(humansIn(room).length, 6);
  assert.deepEqual(Object.keys(room.waiting), ['a7']);
});

test('only the Dreidel games (not the Championship) have a class table', async () => {
  const db = memoryDb();
  for (const key of ['connect-four', 'tic-tac-toe', 'checkers', 'reversi', 'memory-match', 'bingo', 'math-race', 'set', 'ludo', 'dominoes', 'go-fish', 'uno-style', core.dreidel.CHAMP_KEY]) {
    assert.equal(core.classTableGame(key), false, key);
    await assert.rejects(api.joinClassGame(db, who('avi'), key, {}), /cannot be joined/);
  }
  for (const key of core.dreidel.MODE_KEYS.filter(k => k !== core.dreidel.CHAMP_KEY)) assert.equal(core.classTableGame(key), true, key);
});

test('a table with only one boy left to play pays at the computer rate', () => {
  const solo = { classGame: true, players: { a: { role: 'student', active: true }, computer_1: { role: 'computer', active: true } } };
  const pair = { classGame: true, players: { a: { role: 'student', active: true }, b: { role: 'student', active: true } } };
  assert.equal(matchmaking.isComputerGame(solo), true);
  assert.equal(matchmaking.isComputerGame(pair), false);
  assert.equal(matchmaking.isComputerGame({ computerOpponent: true, players: {} }), true);
});

test('the teacher starts a game for the whole class: a call every boy can see, refused for games that are off', async () => {
  const db = memoryDb();
  const teacher = who('teacher_t1', 'teacher');
  const out = await api.teacherStartClassGame(db, teacher, 'dreidel-battle');
  assert.equal(db.root.multiplayerCenter.workspaces[WS].classes[CLASS].classGameCall.gameKey, 'dreidel-battle');
  assert.ok(out.call.expiresAt > Date.now());
  await assert.rejects(api.teacherStartClassGame(db, who('avi'), 'dreidel-battle'), /Only a teacher/);
  await assert.rejects(api.teacherStartClassGame(db, teacher, 'checkers'), /whole class can join/);
  await db.ref(`multiplayerCenter/workspaces/${WS}/classes/${CLASS}/disabledGames`).set({ 'dreidel-gelt': true });
  await assert.rejects(api.teacherStartClassGame(db, teacher, 'dreidel-gelt'), /turned off/);
});

test('the engine adds and drops boys only in rounds everyone plays at once', () => {
  const E = core.dreidel;
  for (const key of E.MODE_KEYS) assert.equal(E.canDropIn(key), E.MODES[key].simultaneous && key !== E.CHAMP_KEY, key);
  const state = E.createState('dreidel-target', ['a', 'computer_1'], 5, 1000, {});
  assert.equal(E.addPlayer('dreidel-target', state, 'b'), true);
  assert.equal(E.addPlayer('dreidel-target', state, 'b'), false, 'no double seat');
  assert.equal(E.dropPlayer('dreidel-target', state, 'computer_1'), true);
  assert.deepEqual(state.playersOrder, ['a', 'b']);
  const classic = E.createState('dreidel-classic', ['a', 'computer_1'], 5, 1000, {});
  assert.equal(E.addPlayer('dreidel-classic', classic, 'b'), false);
});
