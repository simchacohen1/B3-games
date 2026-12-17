/*
 * SCHEDULED RECESS: part of a class's ONE schedule (class-day.js). At a break, the extra games and tools the teacher picked open by
 * themselves, and close again at the end. Always New York school time. Callers pass the time in: the school clock in the browser,
 * the server's clock in the functions.
 *
 * Saved in b3Games/workspaces/<w>/classes/<c>/locks/recess, written ONLY by the studentLocks function (a class's own teacher, or
 * an admin); the class's boys and teachers can read it:
 *   { breaks: { b1: { label, days: ['mon',..], start: '12:00', end: '12:45', items: ['checkers', ..] } },
 *     stopped: { <item>: ms },     a teacher closed this item by hand at a break: it stays closed until that break's own end
 *     updatedAt, by, byName }
 *
 * The class times always win. A break is on only when now is between its start and end, the class is open (class-day.js status()),
 * and no class time is running; it never lasts past the start of the next class time. Every caller therefore passes the class's row:
 *   { classId, settings (b3Games/siteSettings), schedule, access, siteEnabled }   = what class-day.js needs.
 * Class times count only for a class that keeps to them (class-day.js follows()); for any other class a break goes by its own times.
 * Nor anything the owner switched off for the whole school (siteSettings.games), so every caller passes settings.games too.
 * effective() turns what is on into openUntil/<item>, which every page and the server already understand (arcade-open-policy.js).
 * It beats the normal "closed" and an earlier "closed for today". It never beats a locked class, "Lock Games", the emergency lock, a
 * tool switched off or daily minutes: those are checked around it, as before. Missing or unreadable data opens nothing.
 *
 * backend/functions/recess-core.cjs and backend/functions-staging/recess-core.cjs are copies; tests/recess-core.test.cjs keeps
 * them equal.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';
  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_SHORT = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
  var MAX_BREAKS = 12, ITEM = /^[a-z0-9-]{1,40}$/;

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
  function textOf(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
  function listOf(v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).map(function (k) { return v[k]; }) : []; }
  // class-day.js: already on the page, or (server and tests) the copy next to this file.
  function dayRules() {
    if (root.B3ClassDay) return root.B3ClassDay;
    if (typeof module !== 'object' || typeof require !== 'function') return null;
    try { return require('./class-day.cjs'); } catch (e) { try { return require('./class-day.js'); } catch (e2) { return null; } }
  }
  function breaksOf(recess) {
    var w = recess && typeof recess === 'object' && recess.breaks;
    if (!w || typeof w !== 'object') return [];
    return Object.keys(w).filter(function (id) { return w[id] && typeof w[id] === 'object'; }).map(function (id) {
      return { id: id, label: String(w[id].label || ''), days: listOf(w[id].days), start: w[id].start, end: w[id].end, items: listOf(w[id].items) };
    });
  }
  // Switched off for the whole school by the owner (siteSettings.games.<id> = false, for example My Island): recess never opens it.
  function schoolOff(row, id) { var g = row && row.settings && row.settings.games; return !!g && g[id] === false; }
  // The breaks that are on right now: ends = the break's own end (ms), until = when it really closes (never past the next class start).
  function onNow(recess, now, row) {
    var day = dayRules(), p = nyParts(now);
    var list = breaksOf(recess).filter(function (w) {
      var s = minutesOf(w.start), e = minutesOf(w.end);
      return s >= 0 && e > s && w.days.indexOf(p.day) >= 0 && p.minutes >= s && p.minutes < e;
    });
    if (!list.length || !day || !row || !row.classId) return [];
    var times = day.timesOf(row.classId, row);
    if (!day.status(row, now).open || day.running(times, now)) return [];
    list.forEach(function (w) { w.items = w.items.filter(function (id) { return !schoolOff(row, id); }); });
    return list.filter(function (w) { return w.items.length; }).map(function (w) { w.ends = now - (now % 60000) + (minutesOf(w.end) - p.minutes) * 60000; w.until = day.cap(w.ends, times, now); return w; });
  }
  // { item: ms it closes } for everything that is open by recess right now. all = also the items closed by hand.
  function active(recess, now, row, all) {
    var out = {}, stopped = (recess && recess.stopped) || {};
    onNow(recess, now, row).forEach(function (w) {
      w.items.forEach(function (id) {
        if (!ITEM.test(String(id)) || (!all && Number(stopped[id]) > now)) return;
        out[id] = Math.max(out[id] || 0, w.until);
      });
    });
    return out;
  }
  // Stopping by hand: { item: the break's OWN end }, so changing the class times during a break never opens it again.
  function stopMarks(recess, now, row, items) {
    var out = {};
    onNow(recess, now, row).forEach(function (w) {
      w.items.forEach(function (id) { if (ITEM.test(String(id)) && (!items || items.indexOf(id) >= 0)) out[id] = Math.max(out[id] || 0, w.ends); });
    });
    return out;
  }
  // The class's itemAccess with what recess opens right now filled in. Never changes what it was given.
  function effective(itemAccess, recess, now, row) {
    var on = active(recess, now, row), ids = Object.keys(on);
    if (!ids.length) return itemAccess;
    var base = itemAccess && typeof itemAccess === 'object' ? itemAccess : {}, out = Object.assign({}, base, { openUntil: Object.assign({}, base.openUntil) });
    ids.forEach(function (id) { out.openUntil[id] = Math.max(Number(out.openUntil[id]) || 0, on[id]); });
    return out;
  }
  // The next recess that starts later (up to a week ahead): { label, day, start, end, today, tomorrow } or null.
  function next(recess, now) {
    var p = nyParts(now), today = DAYS.indexOf(p.day), best = null;
    breaksOf(recess).forEach(function (w) {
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
    if (list.length > MAX_BREAKS) throw new Error('At most ' + MAX_BREAKS + ' recess times.');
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
      out['b' + (i + 1)] = { label: label, days: days, start: w.start, end: w.end, items: items };
    });
    return out;
  }
  // The breaks between two class times that every one of these days has: [{ start, end }], to pick with one tap.
  function gaps(times, days) {
    var day = dayRules(), found = null;
    if (!day) return [];
    listOf(days).forEach(function (d) {
      var list = day.dayTimes(times, d), mine = [];
      for (var i = 0; i + 1 < list.length; i++) if (list[i].end > list[i].start && list[i + 1].start > list[i].end) mine.push(textOf(list[i].end) + '-' + textOf(list[i + 1].start));
      found = found ? found.filter(function (g) { return mine.indexOf(g) >= 0; }) : mine;
    });
    return (found || []).map(function (g) { return { start: g.slice(0, 5), end: g.slice(6) }; });
  }
  // Does the class keep to its class times? B3 always; any other class once "Keep to schedule" was chosen. Without it saved class times
  // do nothing (owner, 16 Dec 2026), so recess goes by its own times only.
  function keepsTimes(row) { var day = dayRules(); return !!(day && row && day.follows(row.classId, row.schedule)); }
  // The days on which part of this break is during a class time (closed then, when the class keeps to its times).
  function inClass(w, times) {
    var day = dayRules(), s = minutesOf(w.start), e = minutesOf(w.end);
    if (!day || s < 0 || e <= s) return [];
    return listOf(w.days).filter(function (d) { return day.dayTimes(times, d).some(function (c) { return c.start < e && (c.end > s || c.end <= c.start); }); });
  }

  var api = { DAYS: DAYS, DAY_SHORT: DAY_SHORT, MAX_BREAKS: MAX_BREAKS, breaksOf: breaksOf, onNow: onNow, active: active, stopMarks: stopMarks, effective: effective,
    next: next, normalize: normalize, timeText: timeText, daysText: daysText, gaps: gaps, inClass: inClass, keepsTimes: keepsTimes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3Recess = api;
})(typeof window !== 'undefined' ? window : globalThis);
