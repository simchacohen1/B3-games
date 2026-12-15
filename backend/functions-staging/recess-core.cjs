/*
 * SCHEDULED RECESS: a class's weekly times when the games and tools its teacher picked open by themselves and close again.
 * Always New York school time. Callers pass the time in: the school clock in the browser, the server's clock in the functions.
 *
 * Saved in b3Games/workspaces/<w>/classes/<c>/locks/recess, written ONLY by the studentLocks function (a class's own teacher, or
 * an admin); the class's boys and teachers can read it:
 *   { windows: { r1: { label, days: ['mon',..], start: '12:00', end: '12:45', items: ['checkers', ..], games: true } },
 *     stopped: { <item>: ms },     a teacher closed this item by hand during recess: it stays closed until this recess ends
 *     updatedAt, by, byName }
 *
 * There is no second open/closed rule: effective() turns the recess that is on right now into the two entries every page and the
 * server already understand (arcade-open-policy.js): openUntil/<item> = the end of recess, and, during the class's AUTOMATIC lock
 * hours, allowUntil/<item> (lock-allow-core.js). So recess beats the normal "closed", an earlier "closed for today" and the
 * automatic lock hours. It never beats a lock made by hand ("Lock class now", "Lock Games"), the emergency lock, a tool switched
 * off, daily minutes, or the class's meeting times (class-schedule.js): those are checked around it, as before.
 * Missing or unreadable data opens nothing.
 *
 * backend/functions/recess-core.cjs and backend/functions-staging/recess-core.cjs are copies; tests/recess-core.test.cjs keeps
 * them equal.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';
  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_SHORT = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
  var MAX_WINDOWS = 12, ITEM = /^[a-z0-9-]{1,40}$/;

  function minutesOf(value) {
    var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
  }
  function timeText(value) {
    var m = minutesOf(value); if (m < 0) return '';
    var h = Math.floor(m / 60), min = m % 60;
    return (h % 12 || 12) + ':' + (min < 10 ? '0' : '') + min + (h >= 12 ? ' pm' : ' am');
  }
  var format = null;   // made once: pages ask every second
  function nyParts(ms) {
    format = format || new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var p = {};
    format.formatToParts(new Date(ms)).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
    return { day: String(p.weekday).toLowerCase(), minutes: Number(p.hour) * 60 + Number(p.minute) };
  }
  function listOf(v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).map(function (k) { return v[k]; }) : []; }
  function windowsOf(recess) {
    var w = recess && typeof recess === 'object' && recess.windows;
    if (!w || typeof w !== 'object') return [];
    return Object.keys(w).filter(function (id) { return w[id] && typeof w[id] === 'object'; }).map(function (id) {
      return { id: id, label: String(w[id].label || ''), days: listOf(w[id].days), start: w[id].start, end: w[id].end, items: listOf(w[id].items), games: w[id].games === true };
    });
  }
  function onNow(recess, now) {
    var p = nyParts(now);
    return windowsOf(recess).filter(function (w) {
      var s = minutesOf(w.start), e = minutesOf(w.end);
      return s >= 0 && e > s && w.days.indexOf(p.day) >= 0 && p.minutes >= s && p.minutes < e;
    }).map(function (w) { w.until = now - (now % 60000) + (minutesOf(w.end) - p.minutes) * 60000; return w; });
  }
  // { item: ms recess ends for it } for everything in a recess that is on right now. all = also the items closed by hand.
  function active(recess, now, all) {
    var out = {}, stopped = (recess && recess.stopped) || {};
    onNow(recess, now).forEach(function (w) {
      w.items.forEach(function (id) {
        if (!ITEM.test(String(id)) || (!all && Number(stopped[id]) > now)) return;
        out[id] = Math.max(out[id] || 0, w.until);
      });
    });
    return out;
  }
  // Is the class locked by hand right now (not by its automatic hours)? Recess never opens anything through that.
  // Only B3 ET / WT have automatic lock hours; every other class's lock is always made by hand.
  function lockedByHand(classId, settings) {
    if (classId !== 'et' && classId !== 'wt') return true;
    var access = settings && settings.classAccess && settings.classAccess[classId];
    return !settings || !!access && access.mode === 'locked';
  }
  // The class's itemAccess with the recess that is on right now filled in. Never changes what it was given.
  function effective(itemAccess, recess, now, o) {
    var on = active(recess, now), ids = Object.keys(on);
    if (!ids.length) return itemAccess;
    var through = !lockedByHand(o && o.classId, o && o.settings), base = itemAccess && typeof itemAccess === 'object' ? itemAccess : {};
    var out = Object.assign({}, base, { openUntil: Object.assign({}, base.openUntil) });
    if (through) out.allowUntil = Object.assign({}, base.allowUntil);
    ids.forEach(function (id) {
      out.openUntil[id] = Math.max(Number(out.openUntil[id]) || 0, on[id]);
      if (through) out.allowUntil[id] = Math.max(Number(out.allowUntil[id]) || 0, on[id]);
    });
    return out;
  }
  // The home page: does recess keep this tile on screen during the automatic lock hours? The Arcade tile: when a game is in it.
  function tileOpen(recess, tile, now, o) {
    if (lockedByHand(o && o.classId, o && o.settings)) return false;
    if (tile === 'multiplayer-center') return onNow(recess, now).some(function (w) { return w.games; });
    return active(recess, now)[tile] > now;
  }
  // The next recess that starts later (up to a week ahead): { label, day, start, end, today, tomorrow } or null.
  function next(recess, now) {
    var p = nyParts(now), today = DAYS.indexOf(p.day), best = null;
    windowsOf(recess).forEach(function (w) {
      var s = minutesOf(w.start); if (s < 0 || minutesOf(w.end) <= s) return;
      w.days.forEach(function (day) {
        var d = DAYS.indexOf(day); if (d < 0) return;
        var ahead = (d - today + 7) % 7; if (ahead === 0 && s <= p.minutes) ahead = 7;
        var at = ahead * 1440 + s;
        if (!best || at < best.at) best = { at: at, label: w.label, day: day, start: w.start, end: w.end, today: ahead === 0, tomorrow: ahead === 1 };
      });
    });
    return best;
  }
  function daysText(days) {
    var idx = DAYS.filter(function (d) { return listOf(days).indexOf(d) >= 0; }).map(function (d) { return DAYS.indexOf(d); });
    if (idx.length > 2 && idx[idx.length - 1] - idx[0] === idx.length - 1) return DAY_SHORT[DAYS[idx[0]]] + '–' + DAY_SHORT[DAYS[idx[idx.length - 1]]];
    return idx.map(function (i) { return DAY_SHORT[DAYS[i]]; }).join(', ');
  }
  // Check and tidy what a teacher saves. Throws a plain sentence. policy = arcade-open-policy.js.
  function normalize(list, policy) {
    list = listOf(list);
    if (list.length > MAX_WINDOWS) throw new Error('At most ' + MAX_WINDOWS + ' recess times.');
    var out = {};
    list.forEach(function (w, i) {
      if (!w || typeof w !== 'object') throw new Error('That recess time could not be read.');
      var label = String(w.label || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Recess';
      var days = DAYS.filter(function (d) { return listOf(w.days).indexOf(d) >= 0; });
      if (!days.length) throw new Error(label + ': pick at least one day.');
      var s = minutesOf(w.start), e = minutesOf(w.end);
      if (s < 0 || e < 0) throw new Error(label + ': fill in a start and an end time.');
      if (e <= s) throw new Error(label + ': it must end after it starts.');
      var items = listOf(w.items).map(String).filter(function (id, k, a) { return a.indexOf(id) === k && ITEM.test(id) && policy.isKnown(id) && !policy.isTeacherOnly(id); });
      if (!items.length) throw new Error(label + ': pick at least one game or tool.');
      out['r' + (i + 1)] = { label: label, days: days, start: w.start, end: w.end, items: items, games: items.some(function (id) { return policy.isGame(id); }) };
    });
    return out;
  }
  // Does part of this recess fall outside the class's meeting times (when everything stays closed)? schedule = class-schedule.js data.
  function outsideMeetings(w, schedule, classSchedule) {
    if (!schedule || !classSchedule || !classSchedule.isActive(schedule)) return false;
    return listOf(w.days).some(function (day) {
      return !classSchedule.windowsOf((schedule.days || {})[day]).some(function (m) { return m.start <= minutesOf(w.start) && m.end >= minutesOf(w.end); });
    });
  }

  var api = { DAYS: DAYS, DAY_SHORT: DAY_SHORT, MAX_WINDOWS: MAX_WINDOWS, windowsOf: windowsOf, onNow: onNow, active: active, effective: effective,
    lockedByHand: lockedByHand, tileOpen: tileOpen, next: next, normalize: normalize, timeText: timeText, daysText: daysText, outsideMeetings: outsideMeetings };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3Recess = api;
})(typeof window !== 'undefined' ? window : globalThis);
