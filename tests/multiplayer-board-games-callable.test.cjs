'use strict';
// The six newer board games through the real callable, with a fictional class. No real students.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function makeDatabase(seed) {
  const root = structuredClone(seed || {});
  const parts = path => String(path || '').split('/').filter(Boolean);
  const read = path => parts(path).reduce((value, key) => value?.[key], root) ?? null;
  // Like Realtime Database: nulls, empty lists and empty objects are not stored.
  // (A list with no gaps comes back as a list, exactly as Realtime Database returns it.)
  const clean = node => {
    if (Array.isArray(node)) {
      const items = node.map(clean);
      if (!items.length) return null;
      if (items.every(item => item != null)) return items;
      node = Object.fromEntries(items.map((item, index) => [index, item]));
    }
    if (node && typeof node === 'object') {
      const entries = Object.entries(node).map(([key, value]) => [key, clean(value)]).filter(([, value]) => value != null);
      return entries.length ? Object.fromEntries(entries) : null;
    }
    return node ?? null;
  };
  const write = (path, value) => {
    const keys = parts(path); let parent = root;
    for (const key of keys.slice(0, -1)) parent = parent[key] ||= {};
    const stored = clean(structuredClone(value ?? null));
    if (stored == null) delete parent[keys.at(-1)]; else parent[keys.at(-1)] = stored;
  };
  const snapshot = value => ({ val: () => value == null ? null : structuredClone(value), exists: () => value != null });
  const ref = path => ({
    get: async () => snapshot(read(path)),
    set: async value => { write(path, value); },
    transaction: async update => {
      const current = read(path);
      const next = update(current == null ? null : structuredClone(current));
      if (next === undefined) return { committed: false, snapshot: snapshot(current) };
      write(path, next);
      return { committed: true, snapshot: snapshot(read(path)) };
    },
    update: async updates => { for (const [key, value] of Object.entries(updates)) write(key, value); },
    orderByChild() { return this; }, endAt() { return this; }, startAt() { return this; }, limitToFirst() { return this; }, limitToLast() { return this; },
  });
  return { ref, read, root };
}
function fictionalClass() {
  const members = { avi: { name: 'Avi', active: true }, benny: { name: 'Benny', active: true }, chaim: { name: 'Chaim', active: true } };
  return { b3Games: {
    workspaces: { testSchool: { classes: { grade5: { active: true, name: 'Grade 5', toolGrants: { 'multiplayer-center': true }, members, teacherIds: { teacher1: true } } },
      teachers: { teacher1: { active: true, role: 'teacher', classIds: { grade5: true }, displayName: 'Teacher One' } } } },
    students: Object.fromEntries(Object.keys(members).map(id => [id, { memberships: { testSchool_grade5: { workspaceId: 'testSchool', classId: 'grade5', active: true } } }])),
  } };
}
function load(database) {
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const originalLoad = Module._load;
  let adminMock;
  Module._load = function (request, parent, isMain) {
    if (request === 'firebase-admin') return adminMock;
    if (request === 'firebase-functions/v2/https') return { onCall: (_options, handler) => handler, HttpsError };
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    adminMock = { apps: [], initializeApp() { this.apps.push({}); }, database: () => database };
    delete require.cache[require.resolve('../backend/functions/multiplayer-games.js')];
    const action = require('../backend/functions/multiplayer-games.js').multiplayerGameAction;
    const names = { avi: 'Avi', benny: 'Benny', chaim: 'Chaim' };
    return {
      // A student tries to send a different name; the server must ignore it.
      student: (id, data) => action({ auth: { uid: 'auth_' + id, token: { b3StudentId: id, b3StudentName: names[id], b3ClassId: 'grade5' } }, data: { workspaceId: 'testSchool', classId: 'grade5', name: 'A Made Up Name', ...data } }),
      teacher: data => action({ auth: { uid: 'teacher1', token: { name: 'Teacher One' } }, data: { workspaceId: 'testSchool', classId: 'grade5', ...data } }),
    };
  } finally { Module._load = originalLoad; }
}

test('two classmates play a whole Mancala game from the Arcade: roster names only, listed like every other game', async () => {
  const database = makeDatabase(fictionalClass());
  const { student } = load(database);
  const created = await student('avi', { action: 'create', gameKey: 'mancala' });
  const roomCode = created.roomCode;
  const listed = (await student('benny', { action: 'list-rooms' })).rooms;
  assert.deepEqual(Object.keys(listed), ['arcade-' + roomCode]);
  assert.equal(listed['arcade-' + roomCode].hostName, 'Avi'); assert.equal(listed['arcade-' + roomCode].gameName, 'Mancala');
  await assert.rejects(student('avi', { action: 'start', gameKey: 'mancala', roomCode }), /another player/);
  const joined = await student('benny', { action: 'join', gameKey: 'mancala', roomCode });
  assert.deepEqual(joined.public.players.map(player => player.name).sort(), ['Avi', 'Benny'], 'names come from the roster, not from the request');
  assert.ok(!JSON.stringify(database.root).includes('A Made Up Name'));
  let view = (await student('avi', { action: 'start', gameKey: 'mancala', roomCode })).public, guard = 0;
  while (!view.finished && guard++ < 400) {
    const turn = view.turn, side = view.playersOrder.indexOf(turn) * 7;
    const pit = [0, 1, 2, 3, 4, 5].find(index => view.pits[side + index] > 0);
    view = (await student(turn, { action: 'move', gameKey: 'mancala', roomCode, move: { type: 'sow', pit } })).public;
  }
  assert.equal(view.finished, true); assert.equal(view.pits[6] + view.pits[13], 48);
});

test('a made-up waiting-room entry for a new game is never shown to classmates', async () => {
  const database = makeDatabase(fictionalClass());
  const { student } = load(database);
  const real = await student('avi', { action: 'create', gameKey: 'chess' });
  const rooms = 'multiplayerCenter/workspaces/testSchool/classes/grade5/rooms';
  // What a student could try to write by hand: an entry with unkind text as the host name, and a doctored copy of a real one.
  await database.ref(rooms + '/arcade-999999').set({ roomCode: '999999', gameKey: 'chess', host: 'benny', hostName: 'Something Unkind', state: 'lobby', updatedAt: Date.now() });
  await database.ref(rooms + '/arcade-' + real.roomCode + '/hostName').set('Something Unkind');
  const listed = (await student('chaim', { action: 'list-rooms' })).rooms;
  assert.deepEqual(Object.keys(listed), ['arcade-' + real.roomCode]);
  assert.equal(listed['arcade-' + real.roomCode].hostName, 'Avi');
  assert.ok(!JSON.stringify(listed).includes('Unkind'));
});

test('computer player: off for the new games until the teacher turns it on; Tic Tac Toe and Connect 4 stay as they were', async () => {
  const database = makeDatabase(fictionalClass());
  const { student, teacher } = load(database);
  assert.deepEqual((await student('avi', { action: 'computer-setting' })).computer, { classic: true, boardGames: false, hangmanLevel: 1 });
  for (const gameKey of ['chess', 'backgammon', 'mancala', 'battleship', 'hangman', 'rainbow']) {
    await assert.rejects(student('avi', { action: 'create', gameKey, computerOpponent: true }), /has not turned on the computer player/);
  }
  assert.equal((await student('avi', { action: 'create', gameKey: 'tic-tac-toe', computerOpponent: true })).public.players.length, 2);
  await assert.rejects(student('avi', { action: 'set-computer-setting', computer: { boardGames: true } }), /Only this class’s teacher/);
  await assert.rejects(teacher({ action: 'set-computer-setting', computer: { boardGames: 'yes' } }), /on or off/);
  await assert.rejects(teacher({ action: 'set-computer-setting', computer: {} }), /on or off/);
  assert.deepEqual((await teacher({ action: 'set-computer-setting', computer: { boardGames: true } })).computer, { classic: true, boardGames: true, hangmanLevel: 1 });
  assert.deepEqual((await teacher({ action: 'set-computer-setting', computer: { classic: false } })).computer, { classic: false, boardGames: true, hangmanLevel: 1 });
  await assert.rejects(student('avi', { action: 'create', gameKey: 'connect-four', computerOpponent: true }), /has not turned on the computer player/);
  await assert.rejects(student('avi', { action: 'create', gameKey: 'checkers', computerOpponent: true }), /does not have a computer player/);

  // With the switch on, a student plays each new game against the computer to the end.
  const hands = 'b3Private/multiplayerGames/workspaces/testSchool/classes/grade5/rooms';
  for (const gameKey of ['chess', 'backgammon', 'mancala', 'battleship', 'hangman', 'rainbow']) {
    const room = await student('benny', { action: 'create', gameKey, computerOpponent: true });
    const roomCode = room.roomCode;
    assert.deepEqual(room.public.players.map(player => player.name), ['Benny', 'Computer']);
    assert.equal(room.public.state, 'playing');
    assert.deepEqual(Object.keys(database.read(`${hands}/${roomCode}/hands`) || {}).filter(id => id.startsWith('computer_')), [], 'the computer\'s hidden pieces are not published');
    if (gameKey === 'battleship') assert.equal(database.read(`${hands}/${roomCode}/hands/benny`).fleet.flat().length, 17, 'the student can see their own ships from the first moment');
    let view = room.public, guard = 0;
    while (!view.finished && guard++ < 1500) {
      assert.equal(view.turn, 'benny', gameKey + ': after every request it is the student\'s turn again');
      let move;
      if (gameKey === 'chess') { const from = Object.keys(view.legal)[guard % Object.keys(view.legal).length]; move = { type: 'move', from: Number(from), to: view.legal[from][0] }; }
      if (gameKey === 'backgammon') move = view.dice ? { type: 'step', ...view.legal[guard % view.legal.length] } : { type: 'roll' };
      if (gameKey === 'backgammon' && !(view.dice || []).length) move = { type: 'roll' };
      if (gameKey === 'mancala') move = { type: 'sow', pit: [0, 1, 2, 3, 4, 5].find(pit => view.pits[pit] > 0) };
      if (gameKey === 'battleship') move = view.phase === 'place' ? { type: 'ready' } : { type: 'fire', index: guard - 2 };
      if (gameKey === 'hangman') move = { type: 'guess', letter: 'ZQXJKVBPYGFWMUCLDRHSNIOATE'.split('').find(letter => !(view.guessed || []).includes(letter)) };
      if (gameKey === 'rainbow') move = { type: 'draw' };
      view = (await student('benny', { action: 'move', gameKey, roomCode, move })).public;
    }
    assert.equal(view.finished, true, gameKey + ' against the computer ends');
  }
  await teacher({ action: 'set-computer-setting', computer: { boardGames: false } });
  await assert.rejects(student('avi', { action: 'create', gameKey: 'chess', computerOpponent: true }), /has not turned on the computer player/);
});

test('hangman word level: level 1 until the teacher chooses, then new games in that class use the chosen list', async () => {
  const database = makeDatabase(fictionalClass());
  const { student, teacher } = load(database);
  const words = require('../backend/functions/multiplayer-board-games-core.cjs').HANGMAN_WORDS;
  const wordOf = code => database.read(`b3Private/multiplayerGames/workspaces/testSchool/classes/grade5/rooms/${code}/game`);
  for (let i = 0; i < 6; i += 1) {
    const game = wordOf((await student('avi', { action: 'create', gameKey: 'hangman' })).roomCode);
    assert.equal(game.level, 1); assert.ok(words[1][game.category].includes(game.word));
  }
  await assert.rejects(student('avi', { action: 'set-computer-setting', computer: { hangmanLevel: 2 } }), /Only this class’s teacher/);
  await assert.rejects(teacher({ action: 'set-computer-setting', computer: { hangmanLevel: 3 } }), /level 1 or 2/);
  assert.deepEqual((await teacher({ action: 'set-computer-setting', computer: { hangmanLevel: 2 } })).computer, { classic: true, boardGames: false, hangmanLevel: 2 });
  for (let i = 0; i < 6; i += 1) {
    const created = await student('benny', { action: 'create', gameKey: 'hangman' });
    const game = wordOf(created.roomCode);
    assert.equal(game.level, 2); assert.ok(words[2][game.category].includes(game.word));
    assert.equal(created.public.level, 2); assert.ok(!JSON.stringify(created.public).includes(game.word));
  }
});
