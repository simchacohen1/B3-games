'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../backend/functions/multiplayer-games-core.cjs');
const boardGames = require('../backend/functions/multiplayer-board-games-core.cjs');

const players = ids => Object.fromEntries(ids.map((id, index) => [id, { name: id, role: 'student', active: true, joinedAt: index + 1 }]));
// What Realtime Database does to a saved room: nulls and empty lists/objects disappear.
const roundTrip = value => {
  const strip = node => {
    if (Array.isArray(node)) { const kept = node.map(strip); return kept.length && kept.some(item => item !== undefined) ? Object.fromEntries(kept.map((item, i) => [i, item]).filter(([, item]) => item !== undefined)) : undefined; }
    if (node && typeof node === 'object') { const entries = Object.entries(node).map(([k, v]) => [k, strip(v)]).filter(([, v]) => v !== undefined); return entries.length ? Object.fromEntries(entries) : undefined; }
    return node === null ? undefined : node;
  };
  return strip(JSON.parse(JSON.stringify(value))) || {};
};
function begin(gameKey, ids, seed = 7) {
  const room = players(ids);
  const state = core.createGameState(gameKey, room, { seed });
  core.startGameState(gameKey, state, ids);
  return { room, state };
}

test('the six board games are registered and need two players to start', () => {
  for (const key of ['chess', 'backgammon', 'mancala', 'battleship', 'hangman', 'rainbow']) {
    assert.ok(core.GAMES[key], key);
    assert.ok(core.GAMES[key].minPlayers >= 2);
    assert.throws(() => core.startGameState(key, core.createGameState(key, players(['a']), { seed: 1 }), ['a']), /another player/);
  }
});

// ── Chess ──
function fen(text, ids = ['w', 'b']) {
  const [rows, side, castle, ep] = text.split(' ');
  const board = [];
  for (const char of rows.replace(/\//g, '')) {
    if (/\d/.test(char)) for (let i = 0; i < Number(char); i += 1) board.push('');
    else board.push((char === char.toUpperCase() ? 'w' : 'b') + char.toUpperCase());
  }
  const epIndex = ep === '-' ? -1 : (8 - Number(ep[1])) * 8 + 'abcdefgh'.indexOf(ep[0]);
  return { board, castle: castle === '-' ? '' : castle, ep: epIndex, halfmove: 0, playersOrder: ids, turn: side === 'w' ? ids[0] : ids[1], moves: 0, finished: false, winner: null, draw: false, lastMove: [] };
}
function perft(state, color, depth) {
  let nodes = 0;
  for (const [from, moves] of Object.entries(boardGames.chessLegal(state, color))) for (const move of moves) {
    const piece = state.board[from], promotes = piece[1] === 'P' && (move.to < 8 || move.to > 55);
    for (const promo of promotes ? ['Q', 'R', 'B', 'N'] : ['Q']) {
      if (depth === 1) { nodes += 1; continue; }
      nodes += perft({ ...state, ...boardGames.chessApply(state, Number(from), move, promo) }, color === 'w' ? 'b' : 'w', depth - 1);
    }
  }
  return nodes;
}
test('chess move generation matches the published move counts (start position and Kiwipete)', () => {
  const start = fen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
  assert.equal(perft(start, 'w', 1), 20); assert.equal(perft(start, 'w', 2), 400); assert.equal(perft(start, 'w', 3), 8902);
  const kiwipete = fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -');
  assert.equal(perft(kiwipete, 'w', 1), 48); assert.equal(perft(kiwipete, 'w', 2), 2039); assert.equal(perft(kiwipete, 'w', 3), 97862);
  const endgame = fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -');
  assert.equal(perft(endgame, 'w', 1), 14); assert.equal(perft(endgame, 'w', 2), 191); assert.equal(perft(endgame, 'w', 3), 2812);
  const promo = fen('n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - -');
  assert.equal(perft(promo, 'b', 1), 24); assert.equal(perft(promo, 'b', 2), 496);
});
const sq = name => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
test('chess: fool\'s mate ends the game, wrong-turn and illegal moves are refused', () => {
  const { room, state } = begin('chess', ['avi', 'ben']);
  const play = (id, from, to) => core.applyMove('chess', state, id, { type: 'move', from: sq(from), to: sq(to) }, room);
  assert.throws(() => play('ben', 'e7', 'e5'), /Wait for your turn/);
  assert.throws(() => play('avi', 'e2', 'e5'), /cannot move there/);
  assert.throws(() => play('avi', 'e7', 'e5'), /your own pieces/);
  play('avi', 'f2', 'f3'); play('ben', 'e7', 'e5'); play('avi', 'g2', 'g4'); play('ben', 'd8', 'h4');
  assert.equal(state.finished, true); assert.equal(state.winner, 'ben');
  assert.throws(() => play('avi', 'a2', 'a3'), /finished/);
});
test('chess: a king may not stay in check, stalemate is a draw, promotion piece is chosen', () => {
  const room = players(['w', 'b']);
  const check = fen('4k3/8/8/8/8/8/4r3/4K3 w - -');
  assert.throws(() => core.applyMove('chess', check, 'w', { type: 'move', from: sq('e1'), to: sq('e2') + 8 }, room), /cannot|Choose/);
  core.applyMove('chess', check, 'w', { type: 'move', from: sq('e1'), to: sq('e2') }, room);
  assert.equal(check.finished, true); assert.equal(check.draw, true, 'king against king is a draw');
  const stale = fen('7k/5Q2/8/8/8/8/8/K7 w - -');
  core.applyMove('chess', stale, 'w', { type: 'move', from: sq('f7'), to: sq('g6') }, room);
  assert.equal(stale.finished, true); assert.equal(stale.draw, true); assert.equal(stale.winner, null);
  const promote = fen('8/P6k/8/8/8/8/8/K7 w - -');
  assert.throws(() => core.applyMove('chess', promote, 'w', { type: 'move', from: sq('a7'), to: sq('a8'), promo: 'K' }, room), /queen, rook/);
  core.applyMove('chess', promote, 'w', { type: 'move', from: sq('a7'), to: sq('a8'), promo: 'N' }, room);
  assert.equal(promote.board[sq('a8')], 'wN');
});
test('chess: public view lists legal moves for the player to move and survives a database round trip', () => {
  const { room, state } = begin('chess', ['avi', 'ben']);
  const view = core.publicView('chess', state, { roomCode: '123456', host: 'avi', hostName: 'avi', state: 'playing', players: room });
  assert.equal(Object.values(view.legal).flat().length, 20);
  const saved = core.hydrateGameState('chess', roundTrip(state));
  assert.deepEqual(saved.board, state.board); assert.equal(saved.ep, -1);
  core.applyMove('chess', saved, 'avi', { type: 'move', from: sq('e2'), to: sq('e4') }, room);
  assert.equal(saved.turn, 'ben'); assert.equal(saved.ep, sq('e3'));
});

// ── Backgammon ──
test('backgammon: starting board, dice, and checker counts stay correct through whole random games', () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    const { room, state: first } = begin('backgammon', ['avi', 'ben'], seed);
    let state = first, guard = 0;
    while (!state.finished && guard++ < 5000) {
      state = core.hydrateGameState('backgammon', roundTrip(state));
      const view = core.publicView('backgammon', state, { roomCode: '1', host: 'avi', hostName: 'avi', state: 'playing', players: room });
      const move = state.dice.length ? { type: 'step', ...view.legal[(seed + guard) % view.legal.length] } : { type: 'roll' };
      if (state.dice.length) assert.ok(view.legal.length, 'a player with dice always has a legal move');
      core.applyMove('backgammon', state, state.turn, move, room);
      for (const p of [0, 1]) {
        const onBoard = state.points.reduce((sum, n) => sum + Math.max(0, (p ? -1 : 1) * n), 0);
        assert.equal(onBoard + state.bar[p] + state.off[p], 15);
      }
    }
    assert.equal(state.finished, true, 'game ' + seed + ' finishes');
    assert.equal(state.off[state.playersOrder.indexOf(state.winner)], 15);
  }
});
test('backgammon: bar entry comes first, blocked points are closed, both dice must be used when possible', () => {
  const room = players(['avi', 'ben']);
  const base = () => ({ ...core.createGameState('backgammon', room, { seed: 3 }), points: Array(24).fill(0), bar: [0, 0], off: [0, 0] });
  const barred = base(); barred.points[10] = 14; barred.bar[0] = 1; barred.points[20] = -2; barred.points[0] = -13; barred.dice = [4, 3];
  // the first player enters on 24 - die: die 4 → index 20 (blocked), die 3 → index 21 (open)
  assert.deepEqual(boardGames.bgLegal(barred, 0), [{ from: boardGames.BAR, die: 3, to: 21 }]);
  assert.throws(() => core.applyMove('backgammon', barred, 'avi', { type: 'step', from: 10, die: 4, to: 6 }, room), /cannot move there/);
  const hit = base(); hit.points[10] = 15; hit.points[7] = -1; hit.points[0] = -14; hit.dice = [3, 1];
  core.applyMove('backgammon', hit, 'avi', { type: 'step', from: 10, die: 3, to: 7 }, room);
  assert.equal(hit.points[7], 1); assert.equal(hit.bar[1], 1);
  // Only one die can be played here, so it must be the larger one.
  const larger = base(); larger.points[12] = 1; larger.points[2] = 14; larger.points[1] = -2; larger.points[20] = -13; larger.dice = [6, 5];
  assert.deepEqual(boardGames.bgLegal(larger, 0), [{ from: 12, die: 6, to: 6 }]);
  // The 6 is blocked at first, but playing the 5 first lets both dice be used, so that is the only move offered.
  const both = base(); both.points[12] = 1; both.points[0] = 14; both.points[6] = -2; both.points[20] = -13; both.dice = [6, 5];
  assert.deepEqual(boardGames.bgLegal(both, 0), [{ from: 12, die: 5, to: 7 }]);
  const bear = base(); bear.points[4] = 2; bear.points[1] = 13; bear.points[23] = -15; bear.dice = [6, 2];
  assert.ok(boardGames.bgLegal(bear, 0).some(step => step.from === 4 && step.die === 6 && step.to === boardGames.OFF), 'a larger die bears off the highest checker');
  assert.ok(!boardGames.bgLegal(bear, 0).some(step => step.from === 1 && step.die === 6), 'but not a lower one while a higher checker remains');
});
test('backgammon: a roll with no legal move passes the turn', () => {
  const room = players(['avi', 'ben']);
  const state = core.createGameState('backgammon', room, { seed: 5 });
  state.points = Array(24).fill(0); state.bar = [1, 0]; state.points[10] = 14;
  for (let i = 18; i <= 23; i += 1) state.points[i] = -2; state.points[0] = -3;
  core.applyMove('backgammon', state, 'avi', { type: 'roll' }, room);
  assert.equal(state.turn, 'ben'); assert.deepEqual(state.dice, []); assert.equal(state.lastRoll.blocked, true);
});

// ── Mancala ──
test('mancala: extra turn, capture, and final sweep follow the standard rules', () => {
  const { room, state } = begin('mancala', ['avi', 'ben']);
  core.applyMove('mancala', state, 'avi', { type: 'sow', pit: 2 }, room);
  assert.equal(state.pits[6], 1); assert.equal(state.turn, 'avi', 'last stone in own store earns another turn');
  assert.throws(() => core.applyMove('mancala', state, 'avi', { type: 'sow', pit: 2 }, room), /stones/);
  const capture = core.createGameState('mancala', room, { seed: 1 }); core.startGameState('mancala', capture, ['avi', 'ben']);
  capture.pits = [1, 0, 3, 0, 0, 0, 0, 2, 0, 0, 0, 5, 1, 0];
  core.applyMove('mancala', capture, 'avi', { type: 'sow', pit: 0 }, room);
  assert.equal(capture.pits[6], 6, 'captures the 5 opposite stones plus the capturing stone'); assert.equal(capture.pits[11], 0); assert.equal(capture.turn, 'ben');
  const end = core.createGameState('mancala', room, { seed: 1 }); core.startGameState('mancala', end, ['avi', 'ben']);
  end.pits = [0, 0, 0, 0, 0, 1, 20, 3, 0, 0, 0, 0, 0, 24];
  core.applyMove('mancala', end, 'avi', { type: 'sow', pit: 5 }, room);
  assert.equal(end.finished, true); assert.deepEqual([end.pits[6], end.pits[13]], [21, 27]); assert.equal(end.winner, 'ben');
  assert.equal(end.pits.reduce((a, b) => a + b, 0), 48);
});
test('mancala: random games always finish with all 48 stones counted', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const { room, state: first } = begin('mancala', ['avi', 'ben'], seed);
    let state = first, guard = 0;
    while (!state.finished && guard++ < 2000) {
      state = core.hydrateGameState('mancala', roundTrip(state));
      const side = state.playersOrder.indexOf(state.turn) * 7;
      const choices = [0, 1, 2, 3, 4, 5].filter(pit => state.pits[side + pit] > 0);
      core.applyMove('mancala', state, state.turn, { type: 'sow', pit: choices[(seed * 7 + guard) % choices.length] }, room);
      assert.equal(state.pits.reduce((a, b) => a + b, 0), 48);
    }
    assert.equal(state.finished, true);
  }
});

// ── Battleship ──
test('battleship: fleets are legal, hidden from the opponent, and sinking every ship wins', () => {
  const { room, state } = begin('battleship', ['avi', 'ben'], 11);
  for (const id of ['avi', 'ben']) {
    const cells = state.fleets[id].flat();
    assert.deepEqual(state.fleets[id].map(ship => ship.length), [5, 4, 3, 3, 2]);
    assert.equal(new Set(cells).size, 17); assert.ok(cells.every(cell => cell >= 0 && cell < 100));
    for (const ship of state.fleets[id]) { const step = ship[1] - ship[0]; assert.ok(step === 1 || step === 10); if (step === 1) assert.equal(Math.floor(ship[0] / 10), Math.floor(ship[ship.length - 1] / 10)); }
  }
  const roomRow = { roomCode: '1', host: 'avi', hostName: 'avi', state: 'playing', players: room };
  assert.ok(!JSON.stringify(core.publicView('battleship', state, roomRow)).includes('fleet'));
  assert.deepEqual(core.privateView('battleship', state, 'avi').fleet, state.fleets.avi);
  const before = JSON.stringify(state.fleets.avi);
  core.applyMove('battleship', state, 'avi', { type: 'shuffle' }, room);
  assert.notEqual(JSON.stringify(state.fleets.avi), before);
  // Setting out your own ships: move one, turn one, and the rules for where a ship may go.
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'fire', index: 0 }, room), /Set out your ships/);
  state.fleets.avi = [[0, 1, 2, 3, 4], [10, 11, 12, 13], [20, 21, 22], [30, 31, 32], [40, 41]];
  core.applyMove('battleship', state, 'avi', { type: 'place', ship: 4, index: 98, across: true }, room);
  assert.deepEqual(state.fleets.avi[4], [98, 99]);
  core.applyMove('battleship', state, 'avi', { type: 'place', ship: 0, index: 55, across: false }, room);
  assert.deepEqual(state.fleets.avi[0], [55, 65, 75, 85, 95]);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 0, index: 7, across: true }, room), /would not fit/);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 0, index: 65, across: false }, room), /would not fit/);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 1, index: 20, across: true }, room), /on top of each other/);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 9, index: 0, across: true }, room), /Choose a ship/);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 1, index: 0 }, room), /Choose a ship/);
  assert.equal(new Set(state.fleets.avi.flat()).size, 17);
  assert.ok(!JSON.stringify(core.publicView('battleship', state, roomRow)).includes('"fleet'));
  core.applyMove('battleship', state, 'avi', { type: 'ready' }, room);
  assert.equal(state.phase, 'place'); assert.equal(state.turn, 'ben', 'the game now waits for the other player');
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'place', ship: 4, index: 0, across: true }, room), /You are ready/);
  assert.throws(() => core.applyMove('battleship', state, 'avi', { type: 'shuffle' }, room), /You are ready/);
  core.applyMove('battleship', state, 'ben', { type: 'ready' }, room);
  assert.equal(state.phase, 'play'); assert.equal(state.turn, 'avi');
  assert.throws(() => core.applyMove('battleship', state, 'ben', { type: 'place', ship: 4, index: 0, across: true }, room), /Wait for your turn/);
  let saved = state;
  const targets = saved.fleets.ben.flat();
  let wasted = 0;
  for (const target of targets) {
    saved = core.hydrateGameState('battleship', roundTrip(saved));
    core.applyMove('battleship', saved, 'avi', { type: 'fire', index: target }, room);
    if (saved.finished) break;
    assert.throws(() => core.applyMove('battleship', saved, 'avi', { type: 'fire', index: 0 }, room), /Wait for your turn/);
    while (saved.fleets.avi.flat().includes(wasted) || saved.shots.ben.includes(wasted)) wasted += 1;
    core.applyMove('battleship', saved, 'ben', { type: 'fire', index: wasted }, room);
  }
  assert.equal(saved.winner, 'avi');
  assert.throws(() => core.applyMove('battleship', saved, 'avi', { type: 'shuffle' }, room), /finished/);
  const view = core.publicView('battleship', saved, { ...roomRow, state: 'finished' });
  assert.equal(view.sides.ben.shipsLeft, 0); assert.equal(view.sides.ben.sunk.length, 17); assert.equal(view.sides.avi.hits.length, 0);
});

// ── Hangman ──
test('hangman: two word lists from Torah and Chabad life; one fixed English spelling per word; no repeats', () => {
  assert.deepEqual(Object.keys(boardGames.HANGMAN_WORDS), ['1', '2']);
  for (const [level, count] of [[1, 50], [2, 60]]) {
    const words = Object.values(boardGames.HANGMAN_WORDS[level]).flat();
    assert.equal(words.length, count);
    assert.ok(words.every(word => /^[A-Z]{4,10}$/.test(word)), 'single words in capital English letters');
    assert.equal(new Set(words).size, words.length);
    assert.ok(Object.values(boardGames.HANGMAN_WORDS[level]).every(list => list.length === 10));
  }
  const firstLevel = new Set(Object.values(boardGames.HANGMAN_WORDS[1]).flat());
  assert.ok(Object.values(boardGames.HANGMAN_WORDS[2]).flat().every(word => !firstLevel.has(word)), 'the two levels share no words');
});
test('hangman: the word comes from the class level and stays hidden until the game ends', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const level = seed % 2 ? 1 : 2, room = players(['avi', 'ben', 'chaim']);
    const state = core.createGameState('hangman', room, { seed, hangmanLevel: level });
    core.startGameState('hangman', state, ['avi', 'ben', 'chaim']);
    assert.equal(state.level, level);
    assert.ok(boardGames.HANGMAN_WORDS[level][state.category].includes(state.word));
    const roomRow = { roomCode: '1', host: 'avi', hostName: 'avi', state: 'playing', players: room };
    assert.ok(!JSON.stringify(core.publicView('hangman', state, roomRow)).includes(state.word));
    assert.throws(() => core.applyMove('hangman', state, state.turn, { type: 'guess', letter: 'hello' }, room), /one letter/);
    let saved = state;
    for (const letter of 'ETAOINSHRDLCUMWFGYPBVKJXQZ') {
      if (saved.finished) break;
      saved = core.hydrateGameState('hangman', roundTrip(saved));
      const turn = saved.turn, good = saved.word.includes(letter);
      core.applyMove('hangman', saved, turn, { type: 'guess', letter: letter.toLowerCase() }, room);
      if (!saved.finished) assert.equal(saved.turn === turn, good, 'a right letter keeps the turn, a wrong one passes it');
    }
    assert.equal(saved.finished, true);
    assert.ok(saved.misses <= boardGames.HANGMAN_MISSES);
    assert.equal(core.publicView('hangman', saved, roomRow).letters.join(''), saved.word);
  }
  const fallback = core.createGameState('hangman', players(['a', 'b']), { seed: 5 });
  assert.equal(fallback.level, 1, 'a class with no level chosen gets level 1');
  assert.equal(core.createGameState('hangman', players(['a', 'b']), { seed: 5, hangmanLevel: 7 }).level, 1);
});

// ── Rainbow ──
test('rainbow: every game ends with one winner on the last square and nobody moves out of turn', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const ids = ['avi', 'ben', 'chaim', 'dovid'].slice(0, 2 + seed % 3);
    const { room, state: first } = begin('rainbow', ids, seed);
    let state = first, guard = 0;
    while (!state.finished && guard++ < 1000) {
      state = core.hydrateGameState('rainbow', roundTrip(state));
      const turn = state.turn, waiting = ids.find(id => id !== turn), before = state.positions[turn] ?? -1;
      assert.throws(() => core.applyMove('rainbow', state, waiting, { type: 'draw' }, room), /Wait for your turn/);
      core.applyMove('rainbow', state, turn, { type: 'draw' }, room);
      const now = state.positions[turn];
      assert.ok(now >= 0 && now < boardGames.RAINBOW.length);
      if (!state.lastCard.jump) { assert.ok(now > before); if (now < boardGames.RAINBOW.length - 1) assert.equal(now % boardGames.RAINBOW.colors, state.lastCard.color); }
    }
    assert.equal(state.finished, true);
    assert.equal(state.positions[state.winner], boardGames.RAINBOW.length - 1);
  }
});

// ── Computer player ──
test('computer player: only legal moves, never out of turn, and every game against it reaches an end', () => {
  for (const key of Object.keys(boardGames.GAMES)) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const room = players(['avi', 'computer_1']); room.computer_1.role = 'computer';
      let state = core.createGameState(key, room, { seed });
      core.startGameState(key, state, ['avi', 'computer_1']);
      let guard = 0;
      while (!state.finished && guard++ < 4000) {
        state = core.hydrateGameState(key, roundTrip(state));
        assert.equal(core.computerMove(key, state, state.turn === 'avi' ? 'computer_1' : 'avi'), null, 'no move when it is not its turn');
        const move = core.computerMove(key, state, state.turn);
        assert.ok(move, key + ' always has a move on its turn');
        core.applyMove(key, state, state.turn, move, room); // applyMove throws on anything illegal
      }
      assert.equal(state.finished, true, key + ' game ' + seed + ' ends');
    }
  }
});
test('computer player: takes a checkmate, takes a free queen, and plays Hangman without seeing the word', () => {
  const mate = fen('6k1/5ppp/8/8/8/8/8/R3K3 w - -');
  assert.deepEqual(core.computerMove('chess', mate, 'w'), { type: 'move', from: sq('a1'), to: sq('a8'), promo: 'Q' });
  const queen = fen('4k3/8/8/3q4/4P3/8/8/4K3 w - -');
  assert.deepEqual(core.computerMove('chess', queen, 'w'), { type: 'move', from: sq('e4'), to: sq('d5'), promo: 'Q' });
  const a = core.createGameState('hangman', players(['avi', 'cpu']), { seed: 3 }), b = core.createGameState('hangman', players(['avi', 'cpu']), { seed: 4 });
  core.startGameState('hangman', a, ['cpu', 'avi']); core.startGameState('hangman', b, ['cpu', 'avi']);
  assert.notEqual(a.word, b.word);
  assert.deepEqual(core.computerMove('hangman', a, 'cpu'), core.computerMove('hangman', b, 'cpu'), 'the first guess does not depend on the hidden word');
  const ships = core.createGameState('battleship', players(['avi', 'cpu']), { seed: 9 }); core.startGameState('battleship', ships, ['cpu', 'avi']);
  const other = structuredClone(ships); other.fleets.avi = boardGames.placeFleet(99, 5);
  assert.deepEqual(core.computerMove('battleship', ships, 'cpu'), core.computerMove('battleship', other, 'cpu'), 'the first shot does not depend on where the ships are');
});

// ── The browser file must describe the same games as the server ──
test('browser game list matches the server, and the game page has no place to type', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../multiplayer/board-games.js'), 'utf8'), { window, document: {} });
  assert.deepEqual(Object.keys(window.FTT_BOARD_GAMES.games).sort(), Object.keys(boardGames.GAMES).sort());
  for (const [key, game] of Object.entries(window.FTT_BOARD_GAMES.games)) {
    assert.equal(game.minPlayers, boardGames.GAMES[key].minPlayers); assert.equal(game.maxPlayers, boardGames.GAMES[key].maxPlayers);
    assert.equal(game.computerOpponent, true); assert.equal(window.FTT_BOARD_GAMES.has(key), true);
  }
  for (const file of ['../multiplayer/board-games.js', '../multiplayer/game.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, file), 'utf8'), /<input|<textarea|contenteditable|createElement\('input'\)|createElement\('textarea'\)/i, file);
  }
});
