'use strict';

// Rules for six more Multiplayer Arcade board games: Chess, Backgammon, Mancala, Battleship, Hangman, Rainbow.
// Pure logic only: no Firebase, no clock, no Math.random.
// multiplayer-games-core.cjs hands these game keys to this file; every move is checked here on the server.
// Each game also has a simple computer player (computerMove). The server only uses it when the class's
// teacher has turned the computer player on for these games.

const GAMES = Object.freeze({
  chess: { name: 'Chess', minPlayers: 2, maxPlayers: 2, computerOpponent: true },
  backgammon: { name: 'Backgammon', minPlayers: 2, maxPlayers: 2, computerOpponent: true },
  mancala: { name: 'Mancala', minPlayers: 2, maxPlayers: 2, computerOpponent: true },
  battleship: { name: 'Battleship', minPlayers: 2, maxPlayers: 2, computerOpponent: true },
  hangman: { name: 'Hangman', minPlayers: 2, maxPlayers: 6, computerOpponent: true },
  rainbow: { name: 'Rainbow', minPlayers: 2, maxPlayers: 4, computerOpponent: true },
});

function reject(message) { throw new Error(message); }
function has(gameKey) { return Object.prototype.hasOwnProperty.call(GAMES, gameKey); }
function asList(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const result = [];
  for (const key of Object.keys(value)) if (/^\d+$/.test(key)) result[Number(key)] = value[key];
  return result;
}
// Repeatable random number in [0, 1) from the room's secret seed and a counter (dice, cards).
function rand(seed, n) {
  let x = ((Number(seed) >>> 0) ^ Math.imul((Number(n) >>> 0) + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0x100000000;
}
const other = (state, playerId) => asList(state.playersOrder).find(id => id !== playerId) || '';

// ───────────────────────────── Chess ─────────────────────────────
// Board: 64 squares, index 0 = a8 (top left), 63 = h1. Pieces are 'wP', 'bK'… White is the first player.
const CHESS_START = ['bR','bN','bB','bQ','bK','bB','bN','bR', ...Array(8).fill('bP'), ...Array(32).fill(''), ...Array(8).fill('wP'), 'wR','wN','wB','wQ','wK','wB','wN','wR'];
const KNIGHT = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
const DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]], LINE = [[1,0],[-1,0],[0,1],[0,-1]];
const onBoard = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8;

function chessAttacked(board, square, by) {
  const x = square % 8, y = Math.floor(square / 8);
  const at = (dx, dy) => onBoard(x + dx, y + dy) ? board[(y + dy) * 8 + x + dx] : null;
  const pawnRow = by === 'w' ? 1 : -1; // a white pawn attacks upward, so it stands one row below its target
  if (at(-1, pawnRow) === by + 'P' || at(1, pawnRow) === by + 'P') return true;
  if (KNIGHT.some(([dx, dy]) => at(dx, dy) === by + 'N')) return true;
  if (DIAG.concat(LINE).some(([dx, dy]) => at(dx, dy) === by + 'K')) return true;
  const ray = (dirs, types) => dirs.some(([dx, dy]) => {
    for (let k = 1; k < 8; k += 1) {
      const piece = at(dx * k, dy * k);
      if (piece === null) return false;
      if (piece) return piece[0] === by && types.includes(piece[1]);
    }
    return false;
  });
  return ray(DIAG, 'BQ') || ray(LINE, 'RQ');
}
function chessPseudo(state, from) {
  const board = state.board, piece = board[from], color = piece[0], type = piece[1];
  const x = from % 8, y = Math.floor(from / 8), moves = [];
  const add = (nx, ny, extra) => { moves.push({ to: ny * 8 + nx, ...extra }); };
  const step = (dx, dy) => {
    const nx = x + dx, ny = y + dy;
    if (onBoard(nx, ny) && board[ny * 8 + nx][0] !== color) add(nx, ny);
  };
  const slide = dirs => dirs.forEach(([dx, dy]) => {
    for (let k = 1; k < 8; k += 1) {
      const nx = x + dx * k, ny = y + dy * k;
      if (!onBoard(nx, ny)) break;
      const target = board[ny * 8 + nx];
      if (target[0] === color) break;
      add(nx, ny);
      if (target) break;
    }
  });
  if (type === 'N') KNIGHT.forEach(([dx, dy]) => step(dx, dy));
  if (type === 'B' || type === 'Q') slide(DIAG);
  if (type === 'R' || type === 'Q') slide(LINE);
  if (type === 'K') {
    DIAG.concat(LINE).forEach(([dx, dy]) => step(dx, dy));
    const home = color === 'w' ? 60 : 4, enemy = color === 'w' ? 'b' : 'w';
    const rights = String(state.castle || '');
    if (from === home && !chessAttacked(board, home, enemy)) {
      if (rights.includes(color === 'w' ? 'K' : 'k') && !board[home + 1] && !board[home + 2] && board[home + 3] === color + 'R' &&
          !chessAttacked(board, home + 1, enemy)) moves.push({ to: home + 2, castle: 'k' });
      if (rights.includes(color === 'w' ? 'Q' : 'q') && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4] === color + 'R' &&
          !chessAttacked(board, home - 1, enemy)) moves.push({ to: home - 2, castle: 'q' });
    }
  }
  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1, startRow = color === 'w' ? 6 : 1;
    if (onBoard(x, y + dir) && !board[(y + dir) * 8 + x]) {
      add(x, y + dir);
      if (y === startRow && !board[(y + 2 * dir) * 8 + x]) add(x, y + 2 * dir, { double: true });
    }
    for (const dx of [-1, 1]) {
      const nx = x + dx, ny = y + dir;
      if (!onBoard(nx, ny)) continue;
      const target = board[ny * 8 + nx];
      if (target && target[0] !== color) add(nx, ny);
      else if (!target && Number(state.ep) === ny * 8 + nx) add(nx, ny, { enPassant: true });
    }
  }
  return moves;
}
function chessApply(state, from, move, promo) {
  const board = state.board.slice(), piece = board[from], color = piece[0];
  const captured = board[move.to];
  board[move.to] = piece; board[from] = '';
  if (move.enPassant) board[move.to + (color === 'w' ? 8 : -8)] = '';
  if (move.castle === 'k') { board[move.to - 1] = board[move.to + 1]; board[move.to + 1] = ''; }
  if (move.castle === 'q') { board[move.to + 1] = board[move.to - 2]; board[move.to - 2] = ''; }
  const lastRow = color === 'w' ? 0 : 7;
  if (piece[1] === 'P' && Math.floor(move.to / 8) === lastRow) board[move.to] = color + (promo || 'Q');
  let castle = String(state.castle || '');
  const drop = letters => { castle = castle.split('').filter(letter => !letters.includes(letter)).join(''); };
  if (piece === 'wK') drop('KQ'); if (piece === 'bK') drop('kq');
  for (const square of [from, move.to]) {
    if (square === 63) drop('K'); if (square === 56) drop('Q'); if (square === 7) drop('k'); if (square === 0) drop('q');
  }
  return {
    board, castle, ep: move.double ? (from + move.to) / 2 : -1,
    halfmove: piece[1] === 'P' || captured || move.enPassant ? 0 : (Number(state.halfmove) || 0) + 1,
  };
}
function chessLegal(state, color) {
  const result = {}, enemy = color === 'w' ? 'b' : 'w';
  for (let from = 0; from < 64; from += 1) {
    if (state.board[from][0] !== color) continue;
    const targets = chessPseudo(state, from).filter(move => {
      const next = chessApply(state, from, move);
      return !chessAttacked(next.board, next.board.indexOf(color + 'K'), enemy);
    });
    if (targets.length) result[from] = targets;
  }
  return result;
}
function chessColor(state, playerId) { return asList(state.playersOrder)[0] === playerId ? 'w' : 'b'; }
function chessInCheck(state, color) { return chessAttacked(state.board, state.board.indexOf(color + 'K'), color === 'w' ? 'b' : 'w'); }
function chessDeadPosition(board) {
  const pieces = board.filter(piece => piece && piece[1] !== 'K').map(piece => piece[1]);
  return pieces.length === 0 || pieces.length === 1 && 'BN'.includes(pieces[0]);
}
function moveChess(state, playerId, move) {
  const color = chessColor(state, playerId), from = move.from, to = move.to;
  if (move.type !== 'move' || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 63 || to < 0 || to > 63) reject('Choose a piece and a square.');
  if (state.board[from][0] !== color) reject('Move one of your own pieces.');
  const promo = move.promo == null ? 'Q' : String(move.promo);
  if (!['Q', 'R', 'B', 'N'].includes(promo)) reject('Choose a queen, rook, bishop or knight.');
  const chosen = (chessLegal(state, color)[from] || []).find(option => option.to === to);
  if (!chosen) reject('That piece cannot move there.');
  Object.assign(state, chessApply(state, from, chosen, promo));
  state.lastMove = [from, to]; state.moves += 1;
  const enemy = color === 'w' ? 'b' : 'w', enemyId = other(state, playerId);
  if (!Object.keys(chessLegal(state, enemy)).length) {
    state.finished = true;
    if (chessInCheck(state, enemy)) state.winner = playerId; else state.draw = true;
  } else if (state.halfmove >= 100 || chessDeadPosition(state.board)) { state.finished = true; state.draw = true; }
  else state.turn = enemyId;
  return state;
}

// ─────────────────────────── Backgammon ───────────────────────────
// points[0..23]: positive numbers are the first player's checkers, negative the second player's.
// The first player moves from point 24 down to point 1 (index 23 → 0); the second player moves the other way.
const BAR = 24, OFF = 25;
function bgStartPoints() {
  const points = Array(24).fill(0);
  points[23] = 2; points[12] = 5; points[7] = 3; points[5] = 5;
  points[0] = -2; points[11] = -5; points[16] = -3; points[18] = -5;
  return points;
}
const bgCount = (state, p, index) => Math.max(0, (p === 0 ? 1 : -1) * state.points[index]);
function bgAllHome(state, p) {
  if (state.bar[p]) return false;
  for (let index = 0; index < 24; index += 1) {
    const home = p === 0 ? index <= 5 : index >= 18;
    if (!home && bgCount(state, p, index)) return false;
  }
  return true;
}
function bgSteps(state, p, die) {
  const steps = [], enemy = 1 - p;
  const open = index => bgCount(state, enemy, index) < 2;
  if (state.bar[p]) {
    const to = p === 0 ? 24 - die : die - 1;
    return open(to) ? [{ from: BAR, die, to }] : [];
  }
  const allHome = bgAllHome(state, p);
  for (let from = 0; from < 24; from += 1) {
    if (!bgCount(state, p, from)) continue;
    const to = p === 0 ? from - die : from + die;
    if (to >= 0 && to <= 23) { if (open(to)) steps.push({ from, die, to }); continue; }
    if (!allHome) continue;
    const exact = p === 0 ? to === -1 : to === 24;
    let behind = false; // a checker further from home must move first when the die is bigger than needed
    if (p === 0) { for (let index = from + 1; index <= 5; index += 1) if (bgCount(state, p, index)) behind = true; }
    else for (let index = 18; index < from; index += 1) if (bgCount(state, p, index)) behind = true;
    if (exact || !behind) steps.push({ from, die, to: OFF });
  }
  return steps;
}
function bgApply(state, p, step) {
  const next = { points: state.points.slice(), bar: state.bar.slice(), off: state.off.slice() };
  const sign = p === 0 ? 1 : -1;
  if (step.from === BAR) next.bar[p] -= 1; else next.points[step.from] -= sign;
  if (step.to === OFF) { next.off[p] += 1; return next; }
  if (next.points[step.to] === -sign) { next.points[step.to] = 0; next.bar[1 - p] += 1; }
  next.points[step.to] += sign;
  return next;
}
function bgBest(state, p, dice) {
  let best = 0;
  for (const die of new Set(dice)) {
    const rest = dice.slice(); rest.splice(rest.indexOf(die), 1);
    for (const step of bgSteps(state, p, die)) {
      best = Math.max(best, 1 + (rest.length ? bgBest(bgApply(state, p, step), p, rest) : 0));
      if (best === dice.length) return best;
    }
  }
  return best;
}
// Official rule: a player must use as many dice as possible, and the larger die when only one can be used.
function bgLegal(state, p) {
  const dice = asList(state.dice);
  if (!dice.length) return [];
  const best = bgBest(state, p, dice);
  if (!best) return [];
  let legal = [];
  for (const die of new Set(dice)) {
    const rest = dice.slice(); rest.splice(rest.indexOf(die), 1);
    for (const step of bgSteps(state, p, die)) {
      if (1 + (rest.length ? bgBest(bgApply(state, p, step), p, rest) : 0) === best) legal.push(step);
    }
  }
  if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const larger = Math.max(dice[0], dice[1]);
    if (legal.some(step => step.die === larger)) legal = legal.filter(step => step.die === larger);
  }
  return legal;
}
function moveBackgammon(state, playerId, move) {
  const p = asList(state.playersOrder).indexOf(playerId);
  if (p < 0) reject('Join this room before playing.');
  const endTurn = () => { state.dice = []; state.turn = other(state, playerId); };
  if (move.type === 'roll') {
    if (state.dice.length) reject('Move your checkers first.');
    const a = 1 + Math.floor(rand(state.seed, state.rolls * 2) * 6), b = 1 + Math.floor(rand(state.seed, state.rolls * 2 + 1) * 6);
    state.rolls += 1;
    state.dice = a === b ? [a, a, a, a] : [a, b];
    state.lastRoll = { by: playerId, dice: [a, b], blocked: false };
    state.moves += 1;
    if (!bgLegal(state, p).length) { state.lastRoll.blocked = true; endTurn(); }
    return state;
  }
  if (move.type !== 'step') reject('Roll the dice or move a checker.');
  if (!state.dice.length) reject('Roll the dice first.');
  const step = bgLegal(state, p).find(option => option.from === move.from && option.to === move.to && option.die === move.die);
  if (!step) reject('That checker cannot move there.');
  Object.assign(state, bgApply(state, p, step));
  state.dice.splice(state.dice.indexOf(step.die), 1);
  state.moves += 1;
  if (state.off[p] === 15) { state.finished = true; state.winner = playerId; state.dice = []; return state; }
  if (!state.dice.length || !bgLegal(state, p).length) endTurn();
  return state;
}

// ───────────────────────────── Mancala ─────────────────────────────
// pits[0..5] first player's pits, [6] their store, [7..12] second player's pits, [13] their store.
function moveMancala(state, playerId, move) {
  const p = asList(state.playersOrder).indexOf(playerId);
  if (move.type !== 'sow' || !Number.isInteger(move.pit) || move.pit < 0 || move.pit > 5) reject('Choose one of your pits.');
  const pits = state.pits, base = p * 7, store = base + 6, enemyStore = p === 0 ? 13 : 6;
  let index = base + move.pit, seeds = pits[index];
  if (!seeds) reject('Choose a pit that has stones in it.');
  pits[index] = 0;
  while (seeds > 0) {
    index = (index + 1) % 14;
    if (index === enemyStore) continue;
    pits[index] += 1; seeds -= 1;
  }
  const ownSide = index >= base && index < base + 6;
  if (ownSide && pits[index] === 1 && pits[12 - index] > 0) {
    pits[store] += pits[12 - index] + 1; pits[12 - index] = 0; pits[index] = 0;
  }
  state.moves += 1;
  const sideEmpty = side => pits.slice(side * 7, side * 7 + 6).every(count => count === 0);
  if (sideEmpty(0) || sideEmpty(1)) {
    for (const side of [0, 1]) for (let i = side * 7; i < side * 7 + 6; i += 1) { pits[side * 7 + 6] += pits[i]; pits[i] = 0; }
    state.finished = true;
    if (pits[6] === pits[13]) state.draw = true; else state.winner = state.playersOrder[pits[6] > pits[13] ? 0 : 1];
  } else if (index !== store) state.turn = other(state, playerId);
  state.scores = { [state.playersOrder[0]]: pits[6], [state.playersOrder[1]]: pits[13] };
  return state;
}

// ──────────────────────────── Battleship ────────────────────────────
const SHIP_SIZES = Object.freeze([5, 4, 3, 3, 2]);
function placeFleet(seed, salt) {
  const taken = new Set(), fleet = [];
  let n = salt * 1000;
  for (const size of SHIP_SIZES) {
    for (;;) {
      const across = rand(seed, n++) < 0.5;
      const x = Math.floor(rand(seed, n++) * (across ? 11 - size : 10)), y = Math.floor(rand(seed, n++) * (across ? 10 : 11 - size));
      const cells = Array.from({ length: size }, (_, k) => across ? y * 10 + x + k : (y + k) * 10 + x);
      if (cells.some(cell => taken.has(cell))) continue;
      cells.forEach(cell => taken.add(cell)); fleet.push(cells); break;
    }
  }
  return fleet;
}
function shipCells(size, index, across) {
  const x = index % 10, y = Math.floor(index / 10);
  if (across ? x + size > 10 : y + size > 10) return null;
  return Array.from({ length: size }, (_, k) => across ? index + k : index + k * 10);
}
// Before any shot, each player sets out their own ships (or keeps the starting layout) and presses Ready.
// While ships are being placed, "turn" names a player the game is still waiting for.
function placeBattleship(state, playerId, move) {
  const enemyId = other(state, playerId);
  if (state.ready[playerId]) reject('You are ready. Waiting for the other player.');
  if (move.type === 'shuffle') {
    state.shuffles = (Number(state.shuffles) || 0) + 1;
    state.fleets[playerId] = placeFleet(state.seed, 10 + state.shuffles);
  } else if (move.type === 'place') {
    const fleet = state.fleets[playerId];
    if (!Number.isInteger(move.ship) || move.ship < 0 || move.ship >= fleet.length || !Number.isInteger(move.index) || move.index < 0 || move.index > 99 || typeof move.across !== 'boolean') reject('Choose a ship and a square.');
    const cells = shipCells(fleet[move.ship].length, move.index, move.across);
    if (!cells) reject('That ship would not fit on the board there.');
    const taken = new Set(fleet.filter((_, at) => at !== move.ship).flat());
    if (cells.some(cell => taken.has(cell))) reject('Ships cannot sit on top of each other.');
    fleet[move.ship] = cells;
  } else if (move.type === 'ready') {
    state.ready[playerId] = true; state.moves += 1;
    if (state.ready[enemyId]) { state.phase = 'play'; state.turn = state.playersOrder[0]; }
    else state.turn = enemyId;
  } else reject('Set out your ships, then press Ready.');
  return state;
}
function moveBattleship(state, playerId, move) {
  const enemyId = other(state, playerId);
  if (state.phase !== 'play') return placeBattleship(state, playerId, move);
  if (state.turn !== playerId) reject('Wait for your turn.');
  if (move.type !== 'fire' || !Number.isInteger(move.index) || move.index < 0 || move.index > 99) reject('Choose a square to fire at.');
  const shots = state.shots[playerId] ||= [];
  if (shots.includes(move.index)) reject('You already fired at that square.');
  shots.push(move.index); state.moves += 1;
  const enemyCells = state.fleets[enemyId].flat();
  if (enemyCells.every(cell => shots.includes(cell))) { state.finished = true; state.winner = playerId; }
  else state.turn = enemyId;
  return state;
}
function battleshipSide(state, ownerId) {
  const incoming = asList(state.shots?.[other(state, ownerId)]), fleet = asList(state.fleets?.[ownerId]).map(asList);
  const cells = new Set(fleet.flat());
  const sunk = fleet.filter(ship => ship.every(cell => incoming.includes(cell)));
  return { hits: incoming.filter(cell => cells.has(cell)), misses: incoming.filter(cell => !cells.has(cell)), sunk: sunk.flat(), shipsLeft: fleet.length - sunk.length };
}

// ───────────────────────────── Hangman ─────────────────────────────
// The secret word always comes from these lists. Students never type a word, so nothing unkind can be written.
// Words from Torah and Chabad life, in the usual Chabad English spellings, one fixed spelling per word.
// Level 1 is for grades 2-4, level 2 for grades 5-8. The class's teacher chooses the level. No Names of Hashem.
const HANGMAN_WORDS = Object.freeze({
  1: Object.freeze({
    'Yomim Tovim': ['PESACH', 'SUKKOS', 'PURIM', 'CHANUKAH', 'SHAVUOS', 'MATZAH', 'SUKKAH', 'LULAV', 'ESROG', 'SHOFAR'],
    'Shabbos and the home': ['SHABBOS', 'CHALLAH', 'KIDDUSH', 'HAVDALAH', 'MENORAH', 'DREIDEL', 'GRAGGER', 'MEZUZAH', 'KOSHER', 'SEDER'],
    'Mitzvos and davening': ['MITZVAH', 'TORAH', 'TEFILLIN', 'TZITZIS', 'TZEDAKAH', 'SIDDUR', 'CHUMASH', 'BRACHA', 'SHEMA', 'YARMULKE'],
    'People in the Torah': ['AVRAHAM', 'YITZCHAK', 'YAAKOV', 'SARAH', 'RIVKAH', 'RACHEL', 'LEAH', 'MOSHE', 'AHARON', 'MIRIAM'],
    Chabad: ['REBBE', 'CHASSID', 'SHLIACH', 'NIGGUN', 'MOSHIACH', 'LUBAVITCH', 'TANYA', 'CHITAS', 'TEHILLIM', 'PUSHKA'],
  }),
  2: Object.freeze({
    'Chumash and the Mishkan': ['BEREISHIS', 'SHEMOS', 'VAYIKRA', 'BAMIDBAR', 'DEVARIM', 'MISHKAN', 'MIZBEACH', 'KORBAN', 'KOHEN', 'PARSHA'],
    Learning: ['MISHNAH', 'GEMARA', 'RASHI', 'TOSAFOS', 'RAMBAM', 'HALACHA', 'MASECHTA', 'CHAVRUSA', 'YESHIVA', 'MACHLOKES'],
    'Chassidus and Chabad': ['CHASSIDUS', 'FARBRENGEN', 'MAAMAR', 'SICHA', 'SHLICHUS', 'MIVTZOIM', 'HISKASHRUS', 'BITTUL', 'GEULAH', 'NESHAMA'],
    'Middos and avodah': ['TESHUVAH', 'TEFILLAH', 'EMUNAH', 'BITACHON', 'SIMCHA', 'KAVANAH', 'MIDDOS', 'CHESSED', 'EMES', 'ANAVAH'],
    Months: ['TISHREI', 'CHESHVAN', 'KISLEV', 'TEVES', 'SHEVAT', 'ADAR', 'NISSAN', 'IYAR', 'SIVAN', 'TAMMUZ'],
    'Nevi\'im and Kesuvim': ['YEHOSHUA', 'SHMUEL', 'ELIYAHU', 'DEVORAH', 'SHIMSHON', 'YONAH', 'DANIEL', 'DOVID', 'SHLOMO', 'YIRMIYAHU'],
  }),
});
const hangmanLevel = value => Number(value) === 2 ? 2 : 1;
const HANGMAN_MISSES = 8;
function pickHangmanWord(seed, level) {
  const lists = HANGMAN_WORDS[hangmanLevel(level)], categories = Object.keys(lists);
  const category = categories[Math.floor(rand(seed, 1) * categories.length)], words = lists[category];
  return { level: hangmanLevel(level), category, word: words[Math.floor(rand(seed, 2) * words.length)] };
}
function moveHangman(state, playerId, move, ids) {
  if (state.turn !== playerId) reject('Wait for your turn.');
  const letter = String(move.letter || '').toUpperCase();
  if (move.type !== 'guess' || !/^[A-Z]$/.test(letter)) reject('Choose one letter.');
  if (state.guessed.includes(letter)) reject('That letter was already guessed.');
  state.guessed.push(letter); state.moves += 1;
  const found = state.word.split('').filter(char => char === letter).length;
  if (found) state.scores[playerId] = (state.scores[playerId] || 0) + found;
  else { state.misses += 1; const at = ids.indexOf(playerId); state.turn = ids[(at + 1) % ids.length]; }
  const solved = state.word.split('').every(char => state.guessed.includes(char));
  if (solved || state.misses >= HANGMAN_MISSES) {
    state.finished = true;
    const top = Math.max(0, ...ids.map(id => state.scores[id] || 0));
    const leaders = ids.filter(id => (state.scores[id] || 0) === top);
    if (solved && leaders.length === 1) state.winner = leaders[0]; else state.draw = true;
  }
  return state;
}

// ───────────────────────────── Rainbow ─────────────────────────────
// A path of colored squares. Draw a card and move to the next square of that color. First to the end wins.
const RAINBOW = Object.freeze({ length: 54, colors: 6, slides: Object.freeze({ 9: 16, 28: 36 }), slips: Object.freeze({ 22: 18, 45: 40 }) });
function moveRainbow(state, playerId, move, ids) {
  if (state.turn !== playerId) reject('Wait for your turn.');
  if (move.type !== 'draw') reject('Draw a card to move.');
  const color = Math.floor(rand(state.seed, state.draws * 2) * RAINBOW.colors), double = rand(state.seed, state.draws * 2 + 1) < 1 / 6;
  state.draws += 1; state.moves += 1;
  let position = state.positions[playerId] ?? -1;
  const last = RAINBOW.length - 1;
  for (let hop = 0; hop < (double ? 2 : 1) && position < last; hop += 1) {
    let next = position + 1;
    while (next < last && next % RAINBOW.colors !== color) next += 1;
    position = next;
  }
  const jump = RAINBOW.slides[position] ?? RAINBOW.slips[position];
  state.lastCard = { by: playerId, color, double, jump: jump === undefined ? 0 : jump > position ? 1 : -1 };
  if (jump !== undefined) position = jump;
  state.positions[playerId] = position;
  if (position >= last) { state.finished = true; state.winner = playerId; }
  else { const at = ids.indexOf(playerId); state.turn = ids[(at + 1) % ids.length]; }
  return state;
}

// ───────────────────────── Computer player ─────────────────────────
// Simple, fair opponents. They only ever see what a player in that seat would see, and they pick from
// the same legal moves a student has. "pick" makes the choice repeatable from the room's seed.
const CHESS_VALUE = Object.freeze({ P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 });
function pick(state, list, salt = 0) { return list[Math.floor(rand(state.seed, 7919 * (state.moves + 1) + salt) * list.length)]; }
function computerChess(state, computerId) {
  const color = chessColor(state, computerId), enemy = color === 'w' ? 'b' : 'w';
  let best = [], bestScore = -Infinity;
  for (const [fromKey, moves] of Object.entries(chessLegal(state, color))) for (const option of moves) {
    const from = Number(fromKey), piece = state.board[from];
    const next = { ...state, ...chessApply(state, from, option, 'Q') };
    let score = CHESS_VALUE[(state.board[option.to] || ' K')[1]] || 0;
    if (option.enPassant) score += 1;
    if (piece[1] === 'P' && (option.to < 8 || option.to > 55)) score += 8;
    if (chessAttacked(next.board, option.to, enemy)) score -= CHESS_VALUE[next.board[option.to][1]] * 0.9;
    const replies = Object.keys(chessLegal(next, enemy)).length;
    if (!replies) score += chessInCheck(next, enemy) ? 1000 : -5; // checkmate wins; avoid stalemate
    else if (chessInCheck(next, enemy)) score += 0.3;
    if (score > bestScore + 1e-9) { best = [{ from, to: option.to }]; bestScore = score; }
    else if (Math.abs(score - bestScore) <= 1e-9) best.push({ from, to: option.to });
  }
  if (!best.length) return null;
  const choice = pick(state, best);
  return { type: 'move', from: choice.from, to: choice.to, promo: 'Q' };
}
function computerBackgammon(state, computerId) {
  const p = asList(state.playersOrder).indexOf(computerId);
  if (!state.dice.length) return { type: 'roll' };
  const legal = bgLegal(state, p);
  if (!legal.length) return null;
  const score = step => {
    if (step.to === OFF) return 3;
    const after = bgApply(state, p, step), own = bgCount(after, p, step.to);
    return (bgCount(state, 1 - p, step.to) === 1 ? 4 : 0) + (own >= 2 ? 2 : -1);
  };
  const top = Math.max(...legal.map(score));
  const choice = pick(state, legal.filter(step => score(step) === top));
  return { type: 'step', from: choice.from, to: choice.to, die: choice.die };
}
function computerMancala(state, computerId) {
  const p = asList(state.playersOrder).indexOf(computerId), base = p * 7;
  const options = [0, 1, 2, 3, 4, 5].filter(pit => state.pits[base + pit] > 0);
  if (!options.length) return null;
  const score = pit => {
    const copy = { ...state, pits: state.pits.slice(), playersOrder: state.playersOrder.slice(), scores: {} };
    moveMancala(copy, computerId, { type: 'sow', pit });
    return (copy.pits[base + 6] - state.pits[base + 6]) + (copy.turn === computerId && !copy.finished ? 1.5 : 0);
  };
  const top = Math.max(...options.map(score));
  return { type: 'sow', pit: pick(state, options.filter(pit => score(pit) === top)) };
}
function computerBattleship(state, computerId) {
  if (state.phase !== 'play') return state.ready[computerId] ? null : { type: 'ready' }; // it keeps the layout it was dealt
  const enemyId = other(state, computerId), shots = asList(state.shots?.[computerId]);
  const view = battleshipSide(state, enemyId); // exactly what the opponent's public board shows: hits, misses, sunk ships
  const open = index => index >= 0 && index < 100 && !shots.includes(index);
  const near = [];
  for (const hit of view.hits.filter(cell => !view.sunk.includes(cell))) {
    const x = hit % 10;
    for (const [dx, step] of [[-1, -1], [1, 1], [0, -10], [0, 10]]) {
      if (x + dx < 0 || x + dx > 9) continue;
      if (open(hit + step)) near.push(hit + step);
    }
  }
  const all = Array.from({ length: 100 }, (_, index) => index).filter(open);
  const checker = all.filter(index => (index % 10 + Math.floor(index / 10)) % 2 === 0);
  const pool = near.length ? near : checker.length ? checker : all;
  return pool.length ? { type: 'fire', index: pick(state, pool) } : null;
}
function computerHangman(state) {
  const letter = 'ETAOINSRHLDCUMPGBFYWKVXJQZ'.split('').find(char => !state.guessed.includes(char)); // never looks at the word
  return letter ? { type: 'guess', letter } : null;
}
function computerMove(gameKey, state, computerId) {
  if (!state || state.finished) return null;
  if (gameKey === 'battleship') return state.turn === computerId ? computerBattleship(state, computerId) : null;
  if (state.turn !== computerId) return null;
  if (gameKey === 'chess') return computerChess(state, computerId);
  if (gameKey === 'backgammon') return computerBackgammon(state, computerId);
  if (gameKey === 'mancala') return computerMancala(state, computerId);
  if (gameKey === 'hangman') return computerHangman(state);
  if (gameKey === 'rainbow') return { type: 'draw' };
  return null;
}

// ─────────────────────── Shared entry points ───────────────────────
function createGameState(gameKey, ids, options = {}) {
  const base = { playersOrder: ids.slice(), turn: ids[0] || '', winner: null, draw: false, finished: false, moves: 0, seed: (Number(options.seed) >>> 0) || 1 };
  if (gameKey === 'chess') return { ...base, board: CHESS_START.slice(), castle: 'KQkq', ep: -1, halfmove: 0, lastMove: [] };
  if (gameKey === 'backgammon') return { ...base, points: bgStartPoints(), bar: [0, 0], off: [0, 0], dice: [], rolls: 0, lastRoll: null };
  if (gameKey === 'mancala') return { ...base, pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], scores: {} };
  if (gameKey === 'battleship') return { ...base, fleets: {}, shots: {}, shuffles: 0, phase: 'place', ready: {} };
  if (gameKey === 'hangman') return { ...base, ...pickHangmanWord(base.seed, options.hangmanLevel), guessed: [], misses: 0, scores: {} };
  if (gameKey === 'rainbow') return { ...base, positions: {}, draws: 0, lastCard: null };
  throw new Error('Unknown multiplayer game.');
}
function hydrateGameState(gameKey, state) {
  state.playersOrder = asList(state.playersOrder);
  if (gameKey === 'chess') {
    const board = asList(state.board);
    state.board = Array.from({ length: 64 }, (_, index) => board[index] || '');
    state.castle = typeof state.castle === 'string' ? state.castle : ''; state.ep = Number.isInteger(state.ep) ? state.ep : -1;
    state.halfmove = Number(state.halfmove) || 0; state.lastMove = asList(state.lastMove);
  }
  if (gameKey === 'backgammon') {
    const points = asList(state.points), bar = asList(state.bar), off = asList(state.off);
    state.points = Array.from({ length: 24 }, (_, index) => Number(points[index]) || 0);
    state.bar = [Number(bar[0]) || 0, Number(bar[1]) || 0]; state.off = [Number(off[0]) || 0, Number(off[1]) || 0];
    state.dice = asList(state.dice); state.rolls = Number(state.rolls) || 0; state.lastRoll ??= null;
    if (state.lastRoll) state.lastRoll.dice = asList(state.lastRoll.dice);
  }
  if (gameKey === 'mancala') { const pits = asList(state.pits); state.pits = Array.from({ length: 14 }, (_, index) => Number(pits[index]) || 0); state.scores ||= {}; }
  if (gameKey === 'battleship') {
    state.fleets ||= {}; state.shots ||= {}; state.shuffles = Number(state.shuffles) || 0; state.phase = state.phase === 'play' ? 'play' : 'place'; state.ready ||= {};
    for (const id of Object.keys(state.fleets)) state.fleets[id] = asList(state.fleets[id]).map(asList);
    for (const id of state.playersOrder) state.shots[id] = asList(state.shots[id]);
  }
  if (gameKey === 'hangman') { state.guessed = asList(state.guessed); state.misses = Number(state.misses) || 0; state.scores ||= {}; }
  if (gameKey === 'rainbow') { state.positions ||= {}; state.draws = Number(state.draws) || 0; state.lastCard ??= null; }
  return state;
}
function startGameState(gameKey, state, ids) {
  state.playersOrder = ids.slice(); state.turn = ids[0];
  if (gameKey === 'battleship') { state.fleets = { [ids[0]]: placeFleet(state.seed, 1), [ids[1]]: placeFleet(state.seed, 2) }; state.shots = { [ids[0]]: [], [ids[1]]: [] }; state.phase = 'place'; state.ready = {}; }
  if (gameKey === 'hangman') state.scores = Object.fromEntries(ids.map(id => [id, 0]));
  if (gameKey === 'rainbow') state.positions = Object.fromEntries(ids.map(id => [id, -1]));
  if (gameKey === 'mancala') state.scores = Object.fromEntries(ids.map(id => [id, 0]));
  return state;
}
function applyMove(gameKey, state, playerId, move, ids) {
  if (gameKey === 'battleship') return moveBattleship(state, playerId, move);
  if (state.turn !== playerId) reject('Wait for your turn.');
  if (gameKey === 'chess') return moveChess(state, playerId, move);
  if (gameKey === 'backgammon') return moveBackgammon(state, playerId, move);
  if (gameKey === 'mancala') return moveMancala(state, playerId, move);
  if (gameKey === 'hangman') return moveHangman(state, playerId, move, ids);
  if (gameKey === 'rainbow') return moveRainbow(state, playerId, move, ids);
  reject('This multiplayer game is not available yet.');
}
// Called when the turn is handed on because a player left.
function afterSkip(gameKey, state) { if (gameKey === 'backgammon') state.dice = []; }

function publicExtras(gameKey, state) {
  const order = asList(state.playersOrder), view = { playersOrder: order.slice() };
  if (gameKey === 'chess') {
    const color = order[0] === state.turn ? 'w' : 'b';
    view.board = state.board.slice(); view.lastMove = asList(state.lastMove).slice();
    view.check = !state.finished && state.board.includes(color + 'K') && chessInCheck(state, color);
    view.legal = state.finished ? {} : Object.fromEntries(Object.entries(chessLegal(state, color)).map(([from, moves]) => [from, moves.map(move => move.to)]));
  } else if (gameKey === 'backgammon') {
    view.points = state.points.slice(); view.bar = state.bar.slice(); view.off = state.off.slice();
    view.dice = state.dice.slice(); view.lastRoll = state.lastRoll ? { ...state.lastRoll, dice: asList(state.lastRoll.dice).slice() } : null;
    view.legal = state.finished ? [] : bgLegal(state, order.indexOf(state.turn));
  } else if (gameKey === 'mancala') {
    view.pits = state.pits.slice(); view.scores = { ...state.scores };
  } else if (gameKey === 'battleship') {
    view.sides = Object.fromEntries(order.map(id => [id, battleshipSide(state, id)]));
    view.phase = state.phase; view.ready = { ...state.ready };
  } else if (gameKey === 'hangman') {
    const word = String(state.word || '');
    view.category = state.category; view.level = hangmanLevel(state.level); view.guessed = state.guessed.slice(); view.misses = state.misses; view.maxMisses = HANGMAN_MISSES;
    view.letters = word.split('').map(char => state.finished || state.guessed.includes(char) ? char : '');
    view.scores = { ...state.scores };
  } else if (gameKey === 'rainbow') {
    view.positions = { ...state.positions }; view.lastCard = state.lastCard ? { ...state.lastCard } : null; view.track = RAINBOW;
  }
  return view;
}
function privateView(gameKey, state, studentId) {
  if (gameKey === 'battleship' && state.fleets?.[studentId]) return { fleet: asList(state.fleets[studentId]).map(ship => asList(ship).slice()) };
  return {};
}

module.exports = { GAMES, has, computerMove, createGameState, hydrateGameState, startGameState, applyMove, afterSkip, publicExtras, privateView,
  rand, shipCells, chessLegal, chessApply, chessAttacked, bgLegal, bgSteps, placeFleet, HANGMAN_WORDS, HANGMAN_MISSES, RAINBOW, SHIP_SIZES, BAR, OFF };
