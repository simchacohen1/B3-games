/*
 * Arcade (multiplayer games) is CLOSED by default for every class, every day. This file is the ONE answer to "are the games
 * open for this class right now?" for the student gate (game-gate.js), the teacher panel (multiplayer/center.js) and the
 * server (backend/functions/arcade-open-policy.js is a copy of this file; tests/arcade-default-off.test.cjs keeps them equal).
 *
 * Class record, multiplayerCenter/workspaces/<w>/classes/<c>/ (all written by the class's teacher):
 *   gamesLocked      boolean  the older hard lock. true always closes the games (it wins over everything below).
 *   gamesOpenUntil   number   ms. The teacher opened the games until this time (a timer, or until the end of the day).
 *   gamesClosedUntil number   ms. The teacher closed the games until this time (the end of the day).
 *   gamesDefaultOn   boolean  the teacher's own choice: this class starts every day OPEN.
 * Order: hard lock -> open timer -> closed-today -> class default -> CLOSED. Every written time ends by itself, and is never
 * longer than the end of the New York day, so each new day starts from the default again.
 * Unreadable or missing data means CLOSED.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';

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

  // state: { gamesLocked, gamesOpenUntil, gamesClosedUntil, gamesDefaultOn } (any may be missing)
  function evaluate(state, now) {
    state = state || {};
    now = Number(now) || Date.now();
    if (state.gamesLocked === true) return { open: false, reason: 'locked', until: 0 };
    if (num(state.gamesOpenUntil) > now) return { open: true, reason: 'timer', until: num(state.gamesOpenUntil) };
    if (num(state.gamesClosedUntil) > now) return { open: false, reason: 'closed-today', until: num(state.gamesClosedUntil) };
    if (state.gamesDefaultOn === true) return { open: true, reason: 'default-on', until: 0 };
    return { open: false, reason: 'default-off', until: 0 };
  }

  // What the teacher's "Open games" button writes. minutes = 0 (or none) means: open until the end of the day.
  function openWrites(now, minutes) {
    now = Number(now) || Date.now();
    var day = endOfNewYorkDay(now);
    var until = minutes > 0 ? Math.min(now + Math.round(minutes) * 60000, day) : day;
    return { gamesLocked: false, gamesOpenUntil: until, gamesClosedUntil: 0 };
  }

  // What "Close games" writes: closed for the rest of the day (matters when the class default is on).
  function closeWrites(now) {
    return { gamesLocked: false, gamesOpenUntil: 0, gamesClosedUntil: endOfNewYorkDay(now) };
  }

  var api = { evaluate: evaluate, openWrites: openWrites, closeWrites: closeWrites, endOfNewYorkDay: endOfNewYorkDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3ArcadeOpen = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
