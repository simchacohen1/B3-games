/*
 * RECESS: part of a class's ONE schedule (class-day.js). At recess ALL GAMES open by themselves and close again at the end, with no
 * setup; a teacher may keep single games closed and may let tools open too (owner and Rabbi Litvin, 17 Dec 2026). Always New York
 * school time. Callers pass the time in: the school clock in the browser, the server's clock in the functions.
 * Recess is:
 *   1. every break between two class times of a day, of 10 minutes or more, for a class on "Keep to schedule". Nothing has to be saved.
 *   2. a recess time a teacher added. While it is on, its own choices count and not those of the break it lies in.
 *
 * NOT for B3 ET and B3 WT: they keep their own settings for when games open, and nothing here ever changes them (owner, 17 Dec 2026).
 *
 * Saved in b3Games/workspaces/<w>/classes/<c>/locks/recess, written ONLY by the studentLocks function (a class's own teacher, or
 * an admin); the class's boys and teachers can read it:
 *   { between: { closed: ['checkers', ..], items: ['chazara', ..] },      the breaks between class times
 *     breaks: { b1: { label, days: ['mon',..], start: '12:00', end: '12:45', closed: [..], items: [..] } },
 *                                  closed = games that stay closed; items = tools that open too. Missing = all games, no tools.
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
 * tool switched off or daily minutes: those are checked around it, as before. Nothing saved (null) = all games; not read yet or
 * unreadable (undefined) opens nothing, so a game a teacher keeps closed never opens by a failed read. My Island is a tool here.
 *
 * backend/functions/recess-core.cjs and backend/functions-staging/recess-core.cjs are copies; tests/recess-core.test.cjs keeps
 * them equal.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';
  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_SHORT = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
  var MAX_BREAKS = 12, SHORTEST = 10,   // minutes: a shorter break between two class times is no recess
     ITEM = /^[a-z0-9-]{1,40}$/;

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
  // The list of games and tools (arcade-open-policy.js): the same way.
  function policyRules() {
    if (root.B3ArcadeOpen) return root.B3ArcadeOpen;
    if (typeof module !== 'object' || typeof require !== 'function') return null;
    try { return require('./arcade-open-policy.cjs'); } catch (e) { try { return require('./arcade-open-policy.js'); } catch (e2) { return null; } }
  }
  function games() { var p = policyRules(); return p ? p.ITEMS.filter(function (i) { return i.group === 'game' || !!i.category; }).map(function (i) { return i.id; }) : []; }
  function isGame(id) { return games().indexOf(id) >= 0; }
  // What one recess opens: every game it does not keep closed, and the tools it names.
  function opens(w) {
    var all = games(), closed = listOf(w && w.closed), tools = listOf(w && w.items).filter(function (id, i, a) { return all.indexOf(id) < 0 && a.indexOf(id) === i; });
    return all.filter(function (id) { return closed.indexOf(id) < 0; }).concat(tools);
  }
  function betweenOf(recess) { var b = recess && typeof recess === 'object' && recess.between || {}; return { closed: listOf(b.closed), items: listOf(b.items) }; }
  // Every class but B3 ET and B3 WT.
  function applies(classId) { var day = dayRules(); return !!day && !!classId && !day.isB3(classId); }
  function breaksOf(recess) {
    var w = recess && typeof recess === 'object' && recess.breaks;
    if (!w || typeof w !== 'object') return [];
    return Object.keys(w).filter(function (id) { return w[id] && typeof w[id] === 'object'; }).map(function (id) {
      return { id: id, label: String(w[id].label || ''), days: listOf(w[id].days), start: w[id].start, end: w[id].end, closed: listOf(w[id].closed), items: listOf(w[id].items) };
    });
  }
  // Switched off for the whole school by the owner (siteSettings.games.<id> = false, for example My Island): recess never opens it.
  function schoolOff(row, id) { var g = row && row.settings && row.settings.games; return !!g && g[id] === false; }
  // The break between two class times that day that now is in: { start, end } as text, or null.
  function gapAt(times, p) {
    return gaps(times, [p.day]).filter(function (g) { return p.minutes >= minutesOf(g.start) && p.minutes < minutesOf(g.end); })[0] || null;
  }
  // The recess that is on right now: items = what it opens, until = when it really closes (never past the next class start), ends = how
  // long a stop by hand holds (the break's own end; to the end of the break between classes it lies in).
  function onNow(recess, now, row) {
    var day = dayRules(), p = nyParts(now);
    if (recess === undefined || !row || !applies(row.classId)) return [];
    var times = day.timesOf(row.classId, row), gap = gapAt(times, p), between = betweenOf(recess);
    var list = breaksOf(recess).filter(function (w) {
      var s = minutesOf(w.start), e = minutesOf(w.end);
      return s >= 0 && e > s && w.days.indexOf(p.day) >= 0 && p.minutes >= s && p.minutes < e;
    });
    if (!list.length && gap) list = [{ id: 'between', label: 'Break', days: [p.day], start: gap.start, end: gap.end, closed: between.closed, items: between.items }];
    if (!list.length) return [];
    if (!day.status(row, now).open || day.running(times, now)) return [];
    list.forEach(function (w) { w.items = opens(w).filter(function (id) { return !schoolOff(row, id); }); });
    return list.filter(function (w) { return w.items.length; }).map(function (w) { var end = now - (now % 60000) + (minutesOf(w.end) - p.minutes) * 60000; w.until = day.cap(end, times, now);
      w.ends = gap ? Math.max(end, now - (now % 60000) + (minutesOf(gap.end) - p.minutes) * 60000) : end; return w; });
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
  // Stopping by hand: { item: w.ends }, so changing the class times during a break never opens it again.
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
  // times = the class times the class keeps to: the breaks between them count too.
  function next(recess, now, times) {
    var p = nyParts(now), today = DAYS.indexOf(p.day), best = null, list = breaksOf(recess);
    if (recess !== undefined && times && opens(betweenOf(recess)).length) DAYS.forEach(function (d) { gaps(times, [d]).forEach(function (g) { list.push({ label: 'Break', days: [d], start: g.start, end: g.end }); }); });
    list.forEach(function (w) {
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
      var what = normalizeBetween(w, policy);
      if (!opens(what).length) throw new Error(label + ': leave at least one game or tool open.');
      out['b' + (i + 1)] = { label: label, days: days, start: w.start, end: w.end, closed: what.closed, items: what.items };
    });
    return out;
  }
  // closed = known games only, items = known tools only. Everything closed is allowed: then the breaks between classes open nothing.
  function normalizeBetween(w, policy) {
    function clean(v, game) { return listOf(v).map(String).filter(function (id, k, a) { return a.indexOf(id) === k && ITEM.test(id) && policy.isKnown(id) && !policy.isTeacherOnly(id) && isGame(id) === game; }); }
    w = w && typeof w === 'object' ? w : {};
    return { closed: clean(w.closed, true), items: clean(w.items, false) };
  }
  // The breaks (10 minutes or more) between two class times that every one of these days has: [{ start, end }], to pick with one tap.
  function gaps(times, days) {
    var day = dayRules(), found = null;
    if (!day) return [];
    listOf(days).forEach(function (d) {
      var list = day.dayTimes(times, d), mine = [];
      for (var i = 0; i + 1 < list.length; i++) if (list[i].end > list[i].start && list[i + 1].start - list[i].end >= SHORTEST) mine.push(textOf(list[i].end) + '-' + textOf(list[i + 1].start));
      found = found ? found.filter(function (g) { return mine.indexOf(g) >= 0; }) : mine;
    });
    return (found || []).map(function (g) { return { start: g.slice(0, 5), end: g.slice(6) }; });
  }
  // Does the class keep to its class times? A class outside B3 does once "Keep to schedule" was chosen. Without it saved class times
  // do nothing (owner, 16 Dec 2026), so recess goes by its own times only.
  function keepsTimes(row) { var day = dayRules(); return !!(day && row && day.follows(row.classId, row.schedule)); }
  // The days on which part of this break is during a class time (closed then, when the class keeps to its times).
  function inClass(w, times) {
    var day = dayRules(), s = minutesOf(w.start), e = minutesOf(w.end);
    if (!day || s < 0 || e <= s) return [];
    return listOf(w.days).filter(function (d) { return day.dayTimes(times, d).some(function (c) { return c.start < e && (c.end > s || c.end <= c.start); }); });
  }

  var api = { DAYS: DAYS, DAY_SHORT: DAY_SHORT, MAX_BREAKS: MAX_BREAKS, applies: applies, isGame: isGame, opens: opens, betweenOf: betweenOf, breaksOf: breaksOf, onNow: onNow, active: active, stopMarks: stopMarks, effective: effective,
    next: next, normalize: normalize, normalizeBetween: normalizeBetween, timeText: timeText, daysText: daysText, gaps: gaps, inClass: inClass, keepsTimes: keepsTimes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3Recess = api;
})(typeof window !== 'undefined' ? window : globalThis);
