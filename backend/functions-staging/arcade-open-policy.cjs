/*
 * EVERY student tool and EVERY arcade game is CLOSED by default, for every class, every day. This file is the ONE answer to
 * "is this item open for this class right now?" for the student gate (game-gate.js), the teacher panel (multiplayer/center.js)
 * and the server (backend/functions/arcade-open-policy.cjs is a copy of this file; tests/arcade-default-off.test.cjs keeps them
 * equal).
 *
 * Class record, multiplayerCenter/workspaces/<w>/classes/<c>/ (all written by the class's teacher):
 *   gamesLocked                     boolean  the older "Lock Games" flag. true always closes every GAME (wins over everything).
 *   itemAccess/openUntil/<item>     number   ms. The teacher opened this item until then (a timer, or until the end of the day).
 *   itemAccess/closedUntil/<item>   number   ms. The teacher closed this item until then (the end of the day).
 *   itemAccess/defaultOn/<item>     true     the teacher's own choice: this item starts every day OPEN for the class.
 *   itemAccess/preset/<item>        true     the teacher's last selection, kept as a quick preset (it opens nothing by itself).
 * Order for one item: hard lock (games only) -> open timer -> closed-today -> item default -> CLOSED.
 * Every written time ends by itself and is never longer than the end of the New York day, so each new day starts again from the
 * defaults. Unreadable or missing data means CLOSED. The item ids are the gate ids (data-game-id) and the arcade game keys.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';

  // group 'tool' = a student tool page, 'game' = an arcade game (the Games hub and its races/boards/dreidel games).
  // exempt = never closed by default: the teacher gives it to the class himself (a class activity he started).
  var ITEMS = [
    { id: 'chazara', name: 'Chazara', group: 'tool' },
    { id: 'class-gallery', name: 'Class Gallery', group: 'tool' },
    { id: 'class-pointer', name: 'Class Pointer', group: 'tool' },
    { id: 'daily-checklist', name: 'Daily Checklist', group: 'tool' },
    { id: 'halacha', name: 'Halacha', group: 'tool' },
    { id: 'mishnayos-practice', name: 'Mishnayos Practice', group: 'tool' },
    { id: 'posuk-practice-scroll', name: 'Chumash and Mishnayos practice', group: 'tool' },
    { id: 'sefer-hamitzvos', name: 'Sefer HaMitzvos', group: 'tool' },
    { id: 'student-rewards', name: 'Student Rewards', group: 'tool' },
    { id: 'class-activities', name: 'Class Activities', group: 'tool', exempt: true },
    { id: 'game-show', name: 'Game Show', group: 'game' },
    { id: 'shorashim', name: 'Shorashim', group: 'game' },
    { id: 'yiddish', name: 'Yiddish', group: 'game' },
    { id: 'gematria', name: 'Gematria', group: 'game' },
    { id: 'weekly-quiz', name: 'Quiz Center', group: 'game' },
    { id: 'rashi-letters', name: 'Rashi Letters', group: 'game' },
    { id: 'connect-four', name: 'Connect 4', group: 'game' },
    { id: 'tic-tac-toe', name: 'Tic Tac Toe', group: 'game' },
    { id: 'memory-match', name: 'Memory Match', group: 'game' },
    { id: 'checkers', name: 'Checkers', group: 'game' },
    { id: 'reversi', name: 'Othello', group: 'game' },
    { id: 'bingo', name: 'Bingo', group: 'game' },
    { id: 'math-race', name: 'Math Race', group: 'game' },
    { id: 'set', name: 'Set', group: 'game' },
    { id: 'ludo', name: 'Ludo', group: 'game' },
    { id: 'dominoes', name: 'Dominoes', group: 'game' },
    { id: 'go-fish', name: 'Go Fish', group: 'game' },
    { id: 'uno-style', name: 'Uno-style Cards', group: 'game' },
    { id: 'tag', name: 'Regular Tag', group: 'game' },
    { id: 'manhunt', name: 'Manhunt', group: 'game' },
    { id: 'dreidel-classic', name: 'Dreidel Classic', group: 'game' },
    { id: 'dreidel-battle', name: 'Dreidel Battle', group: 'game' },
    { id: 'dreidel-target', name: 'Dreidel Target', group: 'game' },
    { id: 'dreidel-longest', name: 'Longest Spin', group: 'game' },
    { id: 'dreidel-bowling', name: 'Dreidel Bowling', group: 'game' },
    { id: 'dreidel-gelt', name: 'Gelt Grab', group: 'game' },
    { id: 'dreidel-letter', name: 'Letter Hunt', group: 'game' },
    { id: 'dreidel-distance', name: 'Dreidel Distance', group: 'game' },
    { id: 'dreidel-championship', name: 'Dreidel Championship', group: 'game' }
  ];
  var BY_ID = {};
  ITEMS.forEach(function (item) { BY_ID[item.id] = item; });

  // Game categories for the "Open all Learning Games / Recess Games" buttons. This is the STARTING category of each game;
  // the owner can change any game in Admin > Activities (saved at multiplayerCenter/workspaces/<w>/gameGroups/<game>).
  var GROUPS = [{ id: 'learning', name: 'Learning Games' }, { id: 'recess', name: 'Recess Games' }];
  var SUGGESTED = {
    'game-show': 'learning', shorashim: 'learning', yiddish: 'learning', gematria: 'learning', 'weekly-quiz': 'learning',
    'rashi-letters': 'learning', 'math-race': 'learning'
  };
  function groupOf(id, overrides) {
    var own = overrides && typeof overrides === 'object' && Object.prototype.hasOwnProperty.call(overrides, id) ? overrides[id] : null;
    if (own === 'learning' || own === 'recess') return own;
    return SUGGESTED[id] === 'learning' ? 'learning' : 'recess';
  }
  function idsInGroup(group, overrides) {
    return ITEMS.filter(function (item) { return item.group === 'game' && groupOf(item.id, overrides) === group; }).map(function (item) { return item.id; });
  }

  function nyParts(ms) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var p = {};
    f.formatToParts(new Date(ms)).forEach(function (x) { if (x.type !== 'literal') p[x.type] = Number(x.value) || 0; });
    return p;
  }

  // The next midnight, New York time (23 or 25 hours long on the two clock-change days, so check it, do not just add 24 h).
  function endOfNewYorkDay(now) {
    now = Number(now) || Date.now();
    var p = nyParts(now);
    var candidate = now + (86400 - (p.hour * 3600 + p.minute * 60 + p.second)) * 1000 - (now % 1000);
    for (var i = 0; i < 3; i++) {
      var c = nyParts(candidate);
      var sinceMidnight = (c.hour * 3600 + c.minute * 60 + c.second) * 1000;
      if (sinceMidnight === 0) break;
      candidate += sinceMidnight > 43200000 ? 86400000 - sinceMidnight : -sinceMidnight;
    }
    return candidate;
  }

  function num(value) { value = Number(value); return isFinite(value) ? value : 0; }
  function own(map, id) { return map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined; }
  function known(id) { return Object.prototype.hasOwnProperty.call(BY_ID, id); }
  function isGame(id) { return known(id) && BY_ID[id].group === 'game'; }

  // state: { gamesLocked, itemAccess: { openUntil:{}, closedUntil:{}, defaultOn:{} } } (any part may be missing)
  function evaluate(state, id, now) {
    state = state || {};
    now = Number(now) || Date.now();
    id = String(id || '');
    if (!known(id)) return { open: false, reason: 'unknown', until: 0 };
    if (BY_ID[id].exempt) return { open: true, reason: 'exempt', until: 0 };
    if (state.gamesLocked === true && isGame(id)) return { open: false, reason: 'locked', until: 0 };
    var access = state.itemAccess || {};
    var openUntil = num(own(access.openUntil, id));
    if (openUntil > now) return { open: true, reason: 'timer', until: openUntil };
    var closedUntil = num(own(access.closedUntil, id));
    if (closedUntil > now) return { open: false, reason: 'closed-today', until: closedUntil };
    if (own(access.defaultOn, id) === true) return { open: true, reason: 'default-on', until: 0 };
    return { open: false, reason: 'default-off', until: 0 };
  }

  // The Games hub opens when at least one game is open (it has nothing to show otherwise).
  function anyGameOpen(state, now) {
    return ITEMS.some(function (item) { return item.group === 'game' && evaluate(state, item.id, now).open; });
  }

  function clean(ids) {
    var seen = {};
    return (Array.isArray(ids) ? ids : []).map(String).filter(function (id) {
      if (!known(id) || BY_ID[id].exempt || seen[id]) return false;
      seen[id] = true;
      return true;
    });
  }

  // What "Open selected" / "Open all" write (a flat update at the class path). minutes = 0 (or none) means: open until the
  // end of the day. Opening any game also clears the old "Lock Games" flag, because the teacher is choosing to open it.
  function openWrites(ids, now, minutes) {
    now = Number(now) || Date.now();
    var day = endOfNewYorkDay(now);
    var until = minutes > 0 ? Math.min(now + Math.round(minutes) * 60000, day) : day;
    var w = {};
    clean(ids).forEach(function (id) {
      w['itemAccess/openUntil/' + id] = until;
      w['itemAccess/closedUntil/' + id] = null;
      if (isGame(id)) w.gamesLocked = false;
    });
    return w;
  }

  // "Close all" / closing some: closed for the rest of the day (this is what beats an item that is open by default).
  function closeWrites(ids, now) {
    var day = endOfNewYorkDay(now);
    var w = {};
    clean(ids).forEach(function (id) {
      w['itemAccess/openUntil/' + id] = null;
      w['itemAccess/closedUntil/' + id] = day;
    });
    return w;
  }

  function allIds() { return ITEMS.map(function (item) { return item.id; }); }

  // "Open selected": the ticked items open (for the timer), and everything NOT ticked is closed for the day.
  function openOnlyWrites(selectedIds, now, minutes) {
    var selected = clean(selectedIds), pick = {};
    selected.forEach(function (id) { pick[id] = true; });
    var w = closeWrites(allIds().filter(function (id) { return !pick[id]; }), now);
    var opened = openWrites(selected, now, minutes);
    Object.keys(opened).forEach(function (key) { w[key] = opened[key]; });
    return w;
  }

  function defaultWrites(id, on) {
    id = String(id || '');
    var w = {};
    if (known(id) && !BY_ID[id].exempt) w['itemAccess/defaultOn/' + id] = on ? true : null;
    return w;
  }

  // The teacher's last selection, kept as a preset (the whole preset is replaced, so un-ticked items drop out).
  function presetWrites(ids) {
    var pick = {}, w = {};
    clean(ids).forEach(function (id) { pick[id] = true; });
    ITEMS.forEach(function (item) { if (!item.exempt) w['itemAccess/preset/' + item.id] = pick[item.id] ? true : null; });
    return w;
  }

  var api = {
    ITEMS: ITEMS, GROUPS: GROUPS, SUGGESTED: SUGGESTED, groupOf: groupOf, idsInGroup: idsInGroup, evaluate: evaluate, anyGameOpen: anyGameOpen, isKnown: known, isGame: isGame,
    openWrites: openWrites, closeWrites: closeWrites, openOnlyWrites: openOnlyWrites, defaultWrites: defaultWrites,
    presetWrites: presetWrites, endOfNewYorkDay: endOfNewYorkDay
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3ArcadeOpen = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
