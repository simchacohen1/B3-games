/*
 * ONE timetable per class, and ONE choice for each class (owner, 15 Dec 2026). Every page and the server ask this file whether a class is
 * open or closed right now.
 *
 * The timetable = the class's own class times, New York time:
 *   B3 ET and B3 WT   b3Games/siteSettings/classAccess/<et|wt>/lockWindows   { mon:[{start,end}, ...] }   (the timetable they always had)
 *   every other class multiplayerCenter/.../classes/<c>/schedule/days        { mon:{ a:{start,end}, ... } } (the Class times page)
 * During a class time the class is closed; in the breaks, before and after school it is open. "Open" means the boys can use what
 * their teacher has switched on for them (every tool keeps its own switch), never more than that.
 *
 * The choice, saved as { mode, modeUntil } beside the class's lock (classAccess/<et|wt>, or classes/<c>/access):
 *   'auto'    Keep to schedule
 *   'locked'  closed whatever the timetable says, until the next class time starts (modeUntil), then 'auto' again
 *   'open'    open whatever the timetable says, until the next class time starts (modeUntil), then 'auto' again
 * A class with no class times has no next class time: the choice stays until it is changed.
 *
 * "Everything closes again when a class time starts" needs no timer job: whoever opens something (one tool, Allow now, a timed unlock, a
 * star) saves an end time that is never later than the start of the next class time (cap()).
 *
 * backend/functions/class-day.cjs is a copy of this file; tests/class-day.test.cjs keeps them equal.
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York', MINUTE = 60000;
  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var NAMES = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
  var CHOICES = [
    { id: 'auto', name: 'Keep to schedule', icon: '🕒', line: 'Closed during class time, open in the breaks. Everything closes again when a class starts.' },
    { id: 'locked', name: 'Locked', icon: '🔒', line: 'Closed, whatever the schedule says, until the next class time starts.' },
    { id: 'open', name: 'Open', icon: '🔓', line: 'Open, whatever the schedule says, until the next class time starts.' }
  ];
  function isB3(id) { return id === 'et' || id === 'wt'; }

  // ---------- the timetable ----------
  function rows(list) { return list.map(function (r) { return { start: r[0], end: r[1] }; }); }
  function week(regular, friday) { return { sun: [], mon: rows(regular), tue: rows(regular), wed: rows(regular), thu: rows(regular), fri: rows(friday), sat: [] }; }
  // Master Schedule 5787: the same times the owner's own schedule editor shows (a test compares them).
  var B3_TIMES = {
    et: week([['08:45', '10:17'], ['10:25', '11:07'], ['11:15', '12:00'], ['12:45', '13:30'], ['13:40', '14:25'], ['14:35', '15:15']], [['08:45', '10:17'], ['10:25', '11:07'], ['11:15', '12:00']]),
    wt: week([['12:20', '13:52'], ['14:00', '14:47'], ['14:55', '15:35'], ['16:15', '17:00'], ['17:10', '17:55'], ['18:05', '18:45']], [['11:00', '12:30'], ['12:40', '13:25'], ['13:35', '14:15']])
  };
  // Older standard days. A saved day that is still exactly one of these was never changed by hand, so it gets today's times.
  var OLD_B3_DAYS = {
    et: ['08:45-12:00 12:45-15:15', '08:45-10:17 10:25-11:07 11:15-12:00 12:45-13:32 13:40-14:27 14:35-15:15'],
    wt: ['12:20-15:35 16:15-18:45', '12:20-13:50 14:00-14:45 14:55-15:35 16:15-17:00 17:10-17:55 18:05-18:45']
  };
  function b3Day(id, day, saved) {
    if (saved === 'none') return [];                              // a day whose times were all removed
    if (!Array.isArray(saved)) return B3_TIMES[id][day];          // never saved: the standard day
    var text = saved.map(function (w) { return w && w.start + '-' + w.end; }).join(' ');
    return day !== 'fri' && OLD_B3_DAYS[id].indexOf(text) >= 0 ? B3_TIMES[id][day] : saved;
  }
  function toMinutes(value) {
    var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value == null ? '' : value).trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
  }
  // One day's class times as [{start, end}] in minutes, in order. Takes both saved shapes. start = end is a whole day; an end before
  // the start runs past midnight (B3's own editor allows both).
  function dayTimes(days, day) {
    var v = days && typeof days === 'object' ? days[day] : null;
    var list = Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).map(function (k) { return v[k]; }) : [];
    return list.map(function (w) { return { start: toMinutes(w && w.start), end: toMinutes(w && w.end) }; })
      .filter(function (w) { return w.start >= 0 && w.end >= 0; })
      .sort(function (a, b) { return a.start - b.start; });
  }
  function hasTimes(days) { return DAYS.some(function (d) { return dayTimes(days, d).length > 0; }); }
  // The timetable of a class. o = { settings (b3Games/siteSettings), schedule (multiplayerCenter .../schedule) }.
  function timesOf(classId, o) {
    o = o || {};
    if (isB3(classId)) {
      var a = o.settings && o.settings.classAccess && o.settings.classAccess[classId], w = a && a.lockWindows;
      if (!w || typeof w !== 'object') return B3_TIMES[classId];
      var out = {};
      DAYS.forEach(function (d) { out[d] = b3Day(classId, d, w[d]); });
      return out;
    }
    return o.schedule && typeof o.schedule === 'object' && o.schedule.days && typeof o.schedule.days === 'object' ? o.schedule.days : {};
  }

  // ---------- the clock (always New York) ----------
  var format = null;
  function parts(ms) {
    var f = format || (format = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })), p = {};
    f.formatToParts(new Date(ms)).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
    return { dow: DAYS.indexOf(String(p.weekday).toLowerCase()), minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  // The moment that is `offset` days after today at `minutes` past midnight, also across the two clock-change days.
  function momentOf(now, p, offset, minutes) {
    var ms = now - (now % MINUTE) + (offset * 1440 + minutes - p.minutes) * MINUTE, got = parts(ms);
    var off = ((minutes - got.minutes) % 1440 + 1440) % 1440;
    if (off > 720) off -= 1440;
    return ms + off * MINUTE;
  }
  // The class time running right now: { start, until } in ms, or null.
  function running(days, now) {
    var p = parts(now), best = null;
    [0, -1].forEach(function (offset) {
      dayTimes(days, DAYS[(p.dow + offset + 7) % 7]).forEach(function (w) {
        var allDay = w.start === w.end;
        var start = momentOf(now, p, offset, allDay ? 0 : w.start), end = momentOf(now, p, w.end > w.start ? offset : offset + 1, allDay ? 0 : w.end);
        if (now >= start && now < end && (!best || end > best.until)) best = { start: start, until: end };
      });
    });
    return best;
  }
  // When the next class time starts (ms, always after now), or 0 when the class has no class times.
  function nextStart(days, now) {
    var p = parts(now);
    for (var offset = 0; offset <= 7; offset++) {
      var list = dayTimes(days, DAYS[(p.dow + offset) % 7]);
      for (var i = 0; i < list.length; i++) {
        var at = momentOf(now, p, offset, list[i].start === list[i].end ? 0 : list[i].start);
        if (at > now) return at;
      }
    }
    return 0;
  }
  // An end time, never later than the start of the next class time. 0 (no end) becomes that start.
  function cap(until, days, now) {
    var next = nextStart(days, now);
    until = Number(until) || 0;
    return next && (!until || until > next) ? next : until;
  }

  // ---------- the choice ----------
  // What counts right now: 'auto' | 'locked' | 'open'. access = { mode, modeUntil }, siteEnabled = the class's older lock flag.
  function choiceOf(classId, access, siteEnabled, days, now) {
    access = access || {};
    var until = Number(access.modeUntil) || 0;
    if (until && until <= now) return 'auto';
    if (access.mode === 'locked') return 'locked';
    if (!isB3(classId) && siteEnabled === false && access.mode !== 'auto') return 'locked';
    // Before there was a choice, "open" was simply how every class outside B3 was saved. Once such a class has class times it keeps to them.
    if (access.mode === 'open') return until || isB3(classId) || !hasTimes(days) ? 'open' : 'auto';
    return 'auto';
  }
  // o = { classId, access, siteEnabled, settings, schedule }. settings.siteEnabled === false is the owner's emergency lock.
  // -> { open, choice, reason, until, times, next }
  //    reason: 'emergency' | 'timed' (a timed unlock) | 'locked' | 'open' | 'class' (a class time is running) | 'break' | 'no-times'
  //    until: when this ends by itself (ms), 0 = it does not
  function status(o, now) {
    o = o || {}; now = Number(now) || Date.now();
    var id = o.classId, settings = o.settings || {};
    var access = (isB3(id) ? settings.classAccess && settings.classAccess[id] : o.access) || {};
    var days = timesOf(id, o), choice = choiceOf(id, access, o.siteEnabled, days, now), run = running(days, now);
    var out = { open: true, choice: choice, reason: 'no-times', until: 0, times: hasTimes(days), next: nextStart(days, now) };
    function be(open, reason, until) { out.open = open; out.reason = reason; out.until = until || 0; return out; }
    if (settings.siteEnabled === false) return be(false, 'emergency');
    if (Number(access.openUntil) > now) return be(true, 'timed', Number(access.openUntil));
    if (choice === 'locked') return be(false, 'locked', Number(access.modeUntil));
    if (choice === 'open') return be(true, 'open', Number(access.modeUntil));
    if (run) return be(false, 'class', run.until);
    return out.times ? be(true, 'break', out.next) : out;
  }
  function isOpen(o, now) { return status(o, now).open; }

  // ---------- words ----------
  function clock(ms, now) {
    var t = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ms)).toLowerCase().replace(/\s/g, ' ');
    if (!now) return t;
    var day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
    var name = NAMES[DAYS[parts(ms).dow]];
    // The same weekday, but not today: a class that meets once a week.
    return day.format(new Date(ms)) === day.format(new Date(now)) ? t : (parts(ms).dow === parts(now).dow ? 'next ' : '') + name + ' ' + t;
  }
  // One plain line for the teacher: what is the class doing now, and until when.
  function words(st, now) {
    var till = st.until ? ' until ' + clock(st.until, now) : '';
    if (st.reason === 'emergency') return 'The whole school is locked by the owner.';
    if (st.reason === 'timed') return 'Open' + till + ' (a timed unlock).';
    if (st.reason === 'locked') return 'Closed' + till + '.';
    if (st.reason === 'open') return 'Open' + till + '.';
    if (st.reason === 'class') return 'Closed now: class time' + till + '.';
    if (st.reason === 'break') return 'Open now' + till + ', when class starts.';
    return 'Open. This class has no class times yet.';
  }

  var api = { DAYS: DAYS, CHOICES: CHOICES, B3_TIMES: B3_TIMES, isB3: isB3, dayTimes: dayTimes, hasTimes: hasTimes, timesOf: timesOf, running: running,
    nextStart: nextStart, cap: cap, choiceOf: choiceOf, status: status, isOpen: isOpen, clock: clock, words: words };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3ClassDay = api;
})(typeof window !== 'undefined' ? window : globalThis);
