// Six more Multiplayer Arcade board games: how each one is drawn.
// All rules are checked on the server (multiplayer-board-games-core.cjs); this file only shows the board
// and sends the square, pit or letter the student clicked. Nothing here can be typed.
(function (root) {
  'use strict';
  var GAMES = {
    chess: { name: 'Chess', icon: '♟️', minPlayers: 2, maxPlayers: 2, computerOpponent: true, hint: 'Checkmate your classmate’s king. Tap a piece to see where it can go.' },
    backgammon: { name: 'Backgammon', icon: '🎲', minPlayers: 2, maxPlayers: 2, computerOpponent: true, hint: 'Roll the dice, bring all your checkers home, then take them off the board first.' },
    mancala: { name: 'Mancala', icon: '🥣', minPlayers: 2, maxPlayers: 2, computerOpponent: true, hint: 'Pick one of your pits to spread its stones. The most stones in your store wins.' },
    battleship: { name: 'Battleship', icon: '🚢', minPlayers: 2, maxPlayers: 2, computerOpponent: true, private: true, hint: 'Set out your five ships, then take turns firing at the other sea. Sink all five to win.' },
    hangman: { name: 'Hangman', icon: '🎈', minPlayers: 2, maxPlayers: 6, computerOpponent: true, hint: 'Take turns guessing letters. A right letter scores a point and you go again. A wrong letter pops a balloon.' },
    rainbow: { name: 'Rainbow', icon: '🌈', minPlayers: 2, maxPlayers: 4, computerOpponent: true, hint: 'Draw a card and move to the next square of that color. First to the end of the rainbow wins.' }
  };
  var TOKEN_COLORS = ['#dc2626', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2'];
  var RAINBOW_COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
  var RAINBOW_NAMES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  var selected = null; // chess square or backgammon point the student tapped first

  function node(tag, className, value) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (value != null) element.textContent = value;
    return element;
  }
  function tap(tag, className, value, handler, disabled) {
    var element = node(tag, className, value);
    element.type = 'button'; element.disabled = !!disabled;
    if (handler) element.addEventListener('click', handler);
    return element;
  }
  function nameOf(room, id) {
    var player = (room.players || []).find(function (row) { return row.studentId === id; });
    return player ? player.name : 'A classmate';
  }
  function seat(room, id) { return (room.playersOrder || []).indexOf(id); }
  function myTurn(ctx) { return ctx.room.state === 'playing' && !ctx.room.finished && ctx.room.turn === ctx.me && !ctx.busy; }

  // ── Chess ──
  var GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  var PIECE_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
  function drawChess(board, ctx) {
    var room = ctx.room, mine = seat(room, ctx.me) === 1 ? 'b' : 'w', playing = seat(room, ctx.me) >= 0;
    var legal = room.legal || {}, turn = myTurn(ctx);
    if (!turn) selected = null;
    var targets = selected != null && legal[selected] ? legal[selected] : [];
    var grid = node('div', 'rg-chess');
    for (var view = 0; view < 64; view += 1) {
      (function (index) {
        var piece = (room.board || [])[index] || '', x = index % 8, y = Math.floor(index / 8);
        var classes = 'rg-square ' + ((x + y) % 2 ? 'dark' : 'light');
        if (selected === index) classes += ' selected';
        if (targets.indexOf(index) >= 0) classes += ' target';
        if ((room.lastMove || []).indexOf(index) >= 0) classes += ' last';
        if (room.check && piece === (seat(room, room.turn) === 1 ? 'b' : 'w') + 'K') classes += ' check';
        var square = tap('button', classes, piece ? GLYPH[piece[1]] : '', function () {
          if (!turn) return;
          if (targets.indexOf(index) >= 0) {
            var from = selected, moving = room.board[from];
            selected = null;
            if (moving[1] === 'P' && (y === 0 || y === 7)) { askPromotion(board, ctx, from, index); return; }
            ctx.send({ type: 'move', from: from, to: index }); return;
          }
          selected = piece && piece[0] === mine && legal[index] ? index : null;
          ctx.redraw();
        });
        if (piece) square.classList.add(piece[0] === 'w' ? 'white-piece' : 'black-piece');
        square.setAttribute('aria-label', 'abcdefgh'[x] + (8 - y) + (piece ? ' ' + (piece[0] === 'w' ? 'white ' : 'black ') + PIECE_NAMES[piece[1]] : ' empty'));
        grid.appendChild(square);
      })(mine === 'b' && playing ? 63 - view : view);
    }
    board.append(node('div', 'rg-note', room.check && !room.finished ? 'Check!' : 'White: ' + nameOf(room, (room.playersOrder || [])[0]) + ' · Black: ' + nameOf(room, (room.playersOrder || [])[1])), grid);
  }
  function askPromotion(board, ctx, from, to) {
    var bar = node('div', 'rg-choices');
    bar.appendChild(node('span', '', 'Your pawn made it across! Choose a piece: '));
    ['Q', 'R', 'B', 'N'].forEach(function (letter) {
      bar.appendChild(tap('button', 'btn', GLYPH[letter] + ' ' + PIECE_NAMES[letter], function () { ctx.send({ type: 'move', from: from, to: to, promo: letter }); }));
    });
    board.prepend(bar);
  }

  // ── Backgammon ──
  var BAR = 24, OFF = 25;
  function drawBackgammon(board, ctx) {
    var room = ctx.room, me = seat(room, ctx.me), view = me === 1 ? 1 : 0, turn = myTurn(ctx);
    var legal = turn ? (room.legal || []) : [], points = room.points || [];
    if (!turn || !legal.some(function (step) { return step.from === selected; })) selected = null;
    var targets = legal.filter(function (step) { return step.from === selected; });
    function choose(from) { selected = selected === from ? null : from; ctx.redraw(); }
    function go(to) {
      var options = targets.filter(function (step) { return step.to === to; }).sort(function (a, b) { return a.die - b.die; });
      if (!options.length) return;
      selected = null; ctx.send({ type: 'step', from: options[0].from, to: options[0].to, die: options[0].die });
    }
    function checkers(count, owner) {
      var stack = node('div', 'rg-stack');
      for (var i = 0; i < Math.min(count, 5); i += 1) stack.appendChild(node('span', 'rg-checker p' + owner));
      if (count > 5) stack.appendChild(node('span', 'rg-count', '×' + count));
      return stack;
    }
    function point(index, top) {
      var value = points[index] || 0, owner = value > 0 ? 0 : 1, count = Math.abs(value);
      var isTarget = targets.some(function (step) { return step.to === index; });
      var canPick = legal.some(function (step) { return step.from === index; });
      var classes = 'rg-point ' + (top ? 'top ' : 'bottom ') + (index % 2 ? 'odd' : 'even') + (selected === index ? ' selected' : '') + (isTarget ? ' target' : '') + (canPick ? ' pick' : '');
      var cell = tap('button', classes, '', function () { if (isTarget) go(index); else if (canPick) choose(index); }, !isTarget && !canPick);
      cell.setAttribute('aria-label', 'Point ' + (index + 1) + ', ' + (count ? count + ' checkers' : 'empty'));
      if (count) cell.appendChild(checkers(count, owner));
      return cell;
    }
    var topRow = node('div', 'rg-bg-row'), bottomRow = node('div', 'rg-bg-row');
    for (var i = 0; i < 12; i += 1) {
      topRow.appendChild(point(view === 0 ? 12 + i : 11 - i, true));
      bottomRow.appendChild(point(view === 0 ? 11 - i : 12 + i, false));
      if (i === 5) { topRow.appendChild(node('div', 'rg-bg-gap')); bottomRow.appendChild(node('div', 'rg-bg-gap')); }
    }
    var table = node('div', 'rg-bg');
    table.append(topRow, bottomRow);
    var side = node('div', 'rg-bg-side');
    [0, 1].forEach(function (p) {
      var id = (room.playersOrder || [])[p], row = node('div', 'rg-bg-player');
      row.append(node('span', 'rg-checker p' + p), node('strong', '', nameOf(room, id) + (id === ctx.me ? ' (you)' : '')),
        node('span', '', 'Waiting on the bar: ' + ((room.bar || [])[p] || 0) + ' · Home safe: ' + ((room.off || [])[p] || 0) + ' of 15'));
      side.appendChild(row);
    });
    var controls = node('div', 'rg-choices');
    if ((room.dice || []).length) controls.appendChild(node('span', 'rg-dice', 'Dice left: ' + room.dice.join('  ')));
    else if (room.lastRoll) controls.appendChild(node('span', 'rg-dice', nameOf(room, room.lastRoll.by) + ' rolled ' + room.lastRoll.dice.join(' and ') + (room.lastRoll.blocked ? ' and had no move.' : '.')));
    if (turn && !(room.dice || []).length) controls.appendChild(tap('button', 'btn', '🎲 Roll the dice', function () { ctx.send({ type: 'roll' }); }));
    if (legal.some(function (step) { return step.from === BAR; })) controls.appendChild(tap('button', 'btn' + (selected === BAR ? ' selected' : ''), 'Bring in a checker from the bar', function () { choose(BAR); }));
    if (targets.some(function (step) { return step.to === OFF; })) controls.appendChild(tap('button', 'btn', 'Take this checker home', function () { go(OFF); }));
    if (turn && (room.dice || []).length) controls.appendChild(node('span', 'rg-note', selected == null ? 'Tap one of your glowing points.' : 'Now tap where it should land.'));
    board.append(side, table, controls);
  }

  // ── Mancala ──
  var PEBBLE_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#4d7c0f'];
  // One little stone per stone in the pit, in the same spot each time the board is redrawn.
  function pebbles(count, pitNumber, most) {
    var heap = node('span', 'rg-pebbles');
    for (var i = 0; i < Math.min(count, most); i += 1) {
      var stone = node('span', 'rg-pebble'), spin = (pitNumber * 53 + i * 137) % 360, ring = i === 0 ? 0 : i < 7 ? 26 : 40;
      stone.style.background = PEBBLE_COLORS[(pitNumber * 3 + i) % PEBBLE_COLORS.length];
      stone.style.left = (50 + ring * Math.cos(spin * Math.PI / 180)).toFixed(1) + '%';
      stone.style.top = (50 + ring * Math.sin(spin * Math.PI / 180)).toFixed(1) + '%';
      heap.appendChild(stone);
    }
    return heap;
  }
  function drawMancala(board, ctx) {
    var room = ctx.room, me = seat(room, ctx.me), bottom = me === 1 ? 1 : 0, top = 1 - bottom, pits = room.pits || [], turn = myTurn(ctx);
    function pit(side, index) {
      var count = pits[side * 7 + index] || 0, mine = side === me && turn && count > 0;
      var cell = tap('button', 'rg-pit' + (mine ? ' pick' : ''), '', function () { ctx.send({ type: 'sow', pit: index }); }, !mine);
      cell.setAttribute('aria-label', 'Pit with ' + count + ' stones');
      cell.append(pebbles(count, side * 7 + index, 12), node('span', 'rg-pit-count', String(count)));
      return cell;
    }
    function store(side) {
      var box = node('div', 'rg-store');
      box.append(pebbles(pits[side * 7 + 6] || 0, side * 7 + 6, 30), node('strong', '', String(pits[side * 7 + 6] || 0)), node('span', '', nameOf(room, (room.playersOrder || [])[side])));
      return box;
    }
    var table = node('div', 'rg-mancala'), rows = node('div', 'rg-mancala-rows'), topRow = node('div', 'rg-mancala-row'), bottomRow = node('div', 'rg-mancala-row');
    for (var i = 5; i >= 0; i -= 1) topRow.appendChild(pit(top, i));
    for (var j = 0; j < 6; j += 1) bottomRow.appendChild(pit(bottom, j));
    rows.append(topRow, bottomRow);
    table.append(store(top), rows, store(bottom));
    board.append(table, node('div', 'rg-note', 'Stones move to the right along your row, into your store, then around the other side. Your row is the bottom one.'));
  }

  // ── Battleship ──
  var SHIP_NAMES = ['Carrier (5)', 'Battleship (4)', 'Cruiser (3)', 'Submarine (3)', 'Patrol boat (2)'];
  function drawBattleshipSetup(board, ctx) {
    var room = ctx.room, fleet = (ctx.priv && ctx.priv.fleet) || [], ready = (room.ready || {})[ctx.me];
    var enemyId = (room.playersOrder || []).find(function (id) { return id !== ctx.me; });
    if (ready || selected == null || !fleet[selected]) selected = ready ? null : (selected != null && fleet[selected] ? selected : null);
    var shipAt = {};
    fleet.forEach(function (ship, at) { (ship || []).forEach(function (cell) { shipAt[cell] = at; }); });
    var across = function (ship) { return ship.length < 2 || ship[1] - ship[0] === 1; };
    var wrap = node('div', 'rg-sea-wrap rg-setup');
    wrap.appendChild(node('h3', '', ready ? 'Your ships are set. Waiting for ' + nameOf(room, enemyId) + '.' : 'Set out your ships'));
    if (!ready) wrap.appendChild(node('p', 'rg-note', selected == null ? 'Tap a ship to pick it up.' : 'Now tap the square where the front of the ' + SHIP_NAMES[selected] + ' should go, or turn it.'));
    var grid = node('div', 'rg-sea');
    for (var index = 0; index < 100; index += 1) {
      (function (cellIndex) {
        var at = shipAt[cellIndex], isShip = at !== undefined;
        var cell = tap('button', 'rg-cell' + (isShip ? ' ship' : '') + (isShip && at === selected ? ' picked' : ''), '', function () {
          if (isShip && at !== selected) { selected = at; ctx.redraw(); return; }
          if (selected == null) return;
          ctx.send({ type: 'place', ship: selected, index: cellIndex, across: across(fleet[selected]) });
        }, ready || ctx.busy);
        cell.setAttribute('aria-label', 'ABCDEFGHIJ'[cellIndex % 10] + (Math.floor(cellIndex / 10) + 1) + (isShip ? ' ' + SHIP_NAMES[at] : ' water'));
        grid.appendChild(cell);
      })(index);
    }
    wrap.appendChild(grid);
    board.appendChild(wrap);
    if (ready) return;
    var controls = node('div', 'rg-choices');
    controls.append(
      tap('button', 'quiet', '↻ Turn this ship', function () { ctx.send({ type: 'place', ship: selected, index: fleet[selected][0], across: !across(fleet[selected]) }); }, selected == null || ctx.busy),
      tap('button', 'quiet', '🔀 Mix up all my ships', function () { selected = null; ctx.send({ type: 'shuffle' }); }, ctx.busy),
      tap('button', 'btn', '✓ Ready', function () { selected = null; ctx.send({ type: 'ready' }); }, ctx.busy));
    board.appendChild(controls);
  }
  function drawBattleship(board, ctx) {
    var room = ctx.room, me = seat(room, ctx.me), order = room.playersOrder || [], sides = room.sides || {};
    if (room.phase === 'place' && !room.finished) {
      if (me >= 0) drawBattleshipSetup(board, ctx);
      else board.appendChild(node('div', 'rg-note', 'The players are setting out their ships.'));
      return;
    }
    var ownId = me >= 0 ? ctx.me : order[0], enemyId = order.find(function (id) { return id !== ownId; });
    var fleet = (ctx.priv && ctx.priv.fleet || []).reduce(function (all, ship) { return all.concat(ship || []); }, []);
    var turn = myTurn(ctx);
    function sea(ownerId, title, canFire) {
      var side = sides[ownerId] || { hits: [], misses: [], sunk: [], shipsLeft: 5 }, wrap = node('div', 'rg-sea-wrap');
      wrap.appendChild(node('h3', '', title + ' · ships left: ' + side.shipsLeft));
      var grid = node('div', 'rg-sea');
      for (var index = 0; index < 100; index += 1) {
        (function (cellIndex) {
          var hit = (side.hits || []).indexOf(cellIndex) >= 0, miss = (side.misses || []).indexOf(cellIndex) >= 0, sunk = (side.sunk || []).indexOf(cellIndex) >= 0;
          var ship = ownerId === ctx.me && fleet.indexOf(cellIndex) >= 0;
          var classes = 'rg-cell' + (ship ? ' ship' : '') + (hit ? ' hit' : '') + (miss ? ' miss' : '') + (sunk ? ' sunk' : '');
          var open = canFire && !hit && !miss;
          var cell = tap('button', classes, hit ? '✹' : miss ? '•' : '', function () { ctx.send({ type: 'fire', index: cellIndex }); }, !open);
          cell.setAttribute('aria-label', 'ABCDEFGHIJ'[cellIndex % 10] + (Math.floor(cellIndex / 10) + 1) + (hit ? ' hit' : miss ? ' miss' : ''));
          grid.appendChild(cell);
        })(index);
      }
      wrap.appendChild(grid);
      return wrap;
    }
    var seas = node('div', 'rg-seas');
    seas.append(sea(enemyId, nameOf(room, enemyId) + '’s sea' + (turn ? ' — tap a square to fire' : ''), turn && me >= 0),
      sea(ownId, me >= 0 ? 'Your ships' : nameOf(room, ownId) + '’s sea', false));
    board.appendChild(seas);
  }
  // Words for the status line while ships are being set out (the usual "taking a turn" does not fit).
  function statusBattleship(ctx) {
    var room = ctx.room;
    if (room.phase !== 'place' || room.finished || room.state !== 'playing') return '';
    if (seat(room, ctx.me) < 0) return 'The players are setting out their ships.';
    return (room.ready || {})[ctx.me] ? 'Waiting for your classmate to finish setting out ships.' : 'Set out your ships, then press Ready.';
  }

  // ── Hangman (balloons) ──
  function drawHangman(board, ctx) {
    var room = ctx.room, turn = myTurn(ctx), guessed = room.guessed || [], letters = room.letters || [];
    var balloons = node('div', 'rg-balloons');
    for (var i = 0; i < (room.maxMisses || 8); i += 1) balloons.appendChild(node('span', 'rg-balloon' + (i < (room.misses || 0) ? ' popped' : ''), i < (room.misses || 0) ? '💥' : '🎈'));
    balloons.setAttribute('aria-label', (room.maxMisses - room.misses) + ' balloons left');
    var word = node('div', 'rg-word');
    letters.forEach(function (letter) { word.appendChild(node('span', 'rg-letter' + (letter ? '' : ' blank'), letter || ' ')); });
    var keys = node('div', 'rg-keys');
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function (letter) {
      var used = guessed.indexOf(letter) >= 0;
      keys.appendChild(tap('button', 'rg-key' + (used ? (letters.indexOf(letter) >= 0 ? ' right' : ' wrong') : ''), letter, function () { ctx.send({ type: 'guess', letter: letter }); }, used || !turn));
    });
    var scores = node('div', 'rg-note', (room.players || []).map(function (player) { return player.name + ': ' + ((room.scores || {})[player.studentId] || 0); }).join(' · '));
    board.append(node('div', 'rg-note', 'Category: ' + (room.category || '')), balloons, word, keys, scores);
  }

  // ── Rainbow ──
  function drawRainbow(board, ctx) {
    var room = ctx.room, track = room.track || { length: 54, colors: 6, slides: {}, slips: {} }, order = room.playersOrder || [], turn = myTurn(ctx);
    var path = node('div', 'rg-path'), width = 9;
    for (var row = 0; row * width < track.length; row += 1) {
      for (var col = 0; col < width; col += 1) {
        var index = row * width + (row % 2 ? width - 1 - col : col); // the path snakes back and forth
        if (index >= track.length) { path.appendChild(node('span', 'rg-step empty')); continue; }
        var last = index === track.length - 1;
        var step = node('span', 'rg-step' + (last ? ' finish' : ''), last ? '🌈' : track.slides[index] !== undefined ? '⏫' : track.slips[index] !== undefined ? '⏬' : '');
        if (!last) step.style.background = RAINBOW_COLORS[index % track.colors];
        order.forEach(function (id, p) {
          if ((room.positions || {})[id] !== index) return;
          var token = node('span', 'rg-token', nameOf(room, id).slice(0, 1));
          token.style.background = TOKEN_COLORS[p]; token.title = nameOf(room, id);
          step.appendChild(token);
        });
        path.appendChild(step);
      }
    }
    var info = node('div', 'rg-choices');
    order.forEach(function (id, p) {
      var chip = node('span', 'rg-legend'), dot = node('span', 'rg-token', nameOf(room, id).slice(0, 1));
      dot.style.background = TOKEN_COLORS[p];
      var place = (room.positions || {})[id];
      chip.append(dot, node('span', '', nameOf(room, id) + (place == null || place < 0 ? ' (at the start)' : ' (square ' + (place + 1) + ')')));
      info.appendChild(chip);
    });
    var card = room.lastCard, cardLine = node('div', 'rg-choices');
    if (card) {
      var swatch = node('span', 'rg-card', card.double ? '×2' : '');
      swatch.style.background = RAINBOW_COLORS[card.color];
      cardLine.append(swatch, node('span', '', nameOf(room, card.by) + ' drew ' + (card.double ? 'double ' : '') + RAINBOW_NAMES[card.color] + (card.jump > 0 ? ' and slid ahead! ⏫' : card.jump < 0 ? ' and slipped back. ⏬' : '.')));
    }
    if (turn) cardLine.appendChild(tap('button', 'btn', '🃏 Draw a card', function () { ctx.send({ type: 'draw' }); }));
    board.append(info, path, cardLine);
  }

  var DRAW = { chess: drawChess, backgammon: drawBackgammon, mancala: drawMancala, battleship: drawBattleship, hangman: drawHangman, rainbow: drawRainbow };

  root.FTT_BOARD_GAMES = {
    games: GAMES,
    has: function (key) { return Object.prototype.hasOwnProperty.call(DRAW, key); },
    draw: function (key, board, ctx) { DRAW[key](board, ctx); },
    status: function (key, ctx) { return key === 'battleship' ? statusBattleship(ctx) : ''; },
    reset: function () { selected = null; }
  };
})(window);
