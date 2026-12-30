// "Who did it?" on the teacher's Assignments page: one row per boy, one column per assignment (oldest on the left),
// one cell per boy and assignment. Nothing new is decided here: every cell comes from the page's own status rules
// (kindOf, isWaiting, isOverdue, isPastDue, excusedOf), passed in as `rules`, so the grid, an assignment's details and a
// boy's page always say the same thing. Nothing here saves anything.
(function (root) {
  'use strict';

  // Every cell kind. `short` = its word in the key above the grid. `counted: false` = left out of "Done x of y" (never shown as missing).
  var CELL = {
    done:     { icon: '✓', text: 'Done', counted: true, short: 'Done' },
    waiting:  { icon: '🕒', text: 'Handed in, waiting for your check', counted: true, short: 'Waiting for check' },
    partial:  { icon: '◐', text: 'Partly done', counted: true, short: 'Partly done' },
    returned: { icon: '↩', text: 'Sent back to fix', counted: true, short: 'Sent back' },
    missing:  { icon: '✕', text: 'Not done, past the due date', counted: true, short: 'Past due' },
    notdue:   { icon: '○', text: 'Not done yet, not due yet', counted: true, short: 'Not due yet' },
    absent:   { icon: 'A', text: 'Absent (not counted)', counted: false, short: 'Absent' },
    excused:  { icon: 'E', text: 'Excused (not counted)', counted: false, short: 'Excused' },
    none:     { icon: '–', text: 'Not given to him', counted: false, short: 'Not given' },
    unknown:  { icon: '?', text: 'Status not known', counted: false, short: 'Unknown' }
  };
  var ORDER = ['done', 'waiting', 'partial', 'returned', 'missing', 'notdue', 'absent', 'excused', 'none', 'unknown'];
  var KNOWN = { assigned: 1, in_progress: 1, submitted: 1, returned: 1, approved: 1 };

  function isPartial(a, s, rules) {
    var items = (a && a.items) || [];
    if (items.length < 2 || !rules.doneCount) return false;
    var n = rules.doneCount(items, s.itemsDone);
    return n > 0 && n < items.length;
  }

  // One cell: {kind, late}. `late` marks partly done or sent-back work that is also past the due date.
  function cellOf(a, s, rules) {
    if (!s) return { kind: 'none', late: false };
    if (typeof s !== 'object' || !KNOWN[s.status]) {
      var ex = s && typeof s === 'object' ? rules.excusedOf(s) : '';
      if (ex) return { kind: ex === 'absent' ? 'absent' : 'excused', late: false };
      return { kind: 'unknown', late: false };
    }
    var k = rules.kindOf(a, s);
    if (k === 'done') return { kind: 'done', late: false };
    if (k === 'excused') return { kind: rules.excusedOf(s) === 'absent' ? 'absent' : 'excused', late: false };
    if (k === 'handed') return { kind: 'waiting', late: false };
    var late = !!(rules.isOverdue(a, s) || rules.isPastDue(s));
    if (k === 'returned') return { kind: 'returned', late: late };
    if (isPartial(a, s, rules)) return { kind: 'partial', late: late };
    return { kind: late ? 'missing' : 'notdue', late: late };
  }

  // One count per kind (t.done is the Done count) plus `counted`, the y of Done x/y.
  function emptyTally() { var t = { counted: 0 }; ORDER.forEach(function (k) { t[k] = 0; }); return t; }
  function add(t, kind) { t[kind]++; if (CELL[kind].counted) t.counted++; return t; }

  // Columns oldest first (by the day it was given), each with its New York day for the date headings.
  function columns(assignments, givenAt) {
    return assignments.slice().sort(function (x, y) {
      var d = (givenAt(x) || 0) - (givenAt(y) || 0);
      return d || String(x.title || '').localeCompare(String(y.title || ''));
    }).map(function (a) { var g = givenAt(a) || 0; return { a: a, given: g, day: dayKey(g) }; });
  }

  var dayFmt = null, labelFmt = null;
  function fmt(opts) { try { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'America/New_York' }, opts)); } catch (e) { return null; } }
  function dayKey(ms) {
    if (!ms) return '';
    dayFmt = dayFmt || fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
    if (!dayFmt) return new Date(ms).toISOString().slice(0, 10);
    var p = {}; dayFmt.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function dayLabel(ms) {
    if (!ms) return 'No date';
    labelFmt = labelFmt || fmt({ weekday: 'short', month: 'short', day: 'numeric' });
    return labelFmt ? labelFmt.format(new Date(ms)) : dayKey(ms);
  }

  // The boys: everyone on the class list, plus any boy who only appears in an assignment. Sorted by name.
  function boys(students, assignments) {
    var by = {};
    Object.keys(students || {}).forEach(function (id) { by[id] = { id: id, name: (students[id] && students[id].name) || id }; });
    assignments.forEach(function (a) {
      Object.keys(a.students || {}).forEach(function (id) {
        if (!by[id]) by[id] = { id: id, name: (a.students[id] && a.students[id].name) || id };
      });
    });
    return Object.keys(by).map(function (id) { return by[id]; }).sort(function (x, y) {
      return String(x.name).localeCompare(String(y.name)) || (x.id < y.id ? -1 : 1);
    });
  }

  // The whole grid: rows of cells with each boy's tally, a tally per column, and the class tally.
  function build(opts) {
    var cols = columns(opts.assignments, opts.givenAt);
    var colTally = cols.map(function () { return emptyTally(); }), all = emptyTally();
    var rows = boys(opts.students, opts.assignments).map(function (b) {
      var t = emptyTally();
      var cells = cols.map(function (c, i) {
        var s = c.a.students ? c.a.students[b.id] : null, cell = cellOf(c.a, s, opts.rules);
        add(t, cell.kind); add(colTally[i], cell.kind); add(all, cell.kind);
        return cell;
      });
      return { id: b.id, name: b.name, cells: cells, tally: t };
    });
    return { columns: cols, rows: rows, colTally: colTally, total: all };
  }

  // Which columns fit: `per` at a time, starting at `start` (clamped). Default: the newest ones.
  function page(n, per, start) {
    per = Math.max(1, per | 0);
    if (n <= per) return { start: 0, end: n, per: per };
    var max = n - per;
    var s = start == null ? max : Math.min(Math.max(0, start | 0), max);
    return { start: s, end: s + per, per: per };
  }

  function totalText(t) { return t.counted ? t.done + '/' + t.counted : '—'; }

  var api = { CELL: CELL, ORDER: ORDER, cellOf: cellOf, columns: columns, boys: boys, build: build, page: page, dayKey: dayKey, dayLabel: dayLabel, totalText: totalText,
    POLICY: 'Done x/y counts only work marked Done. Absent, Excused, Not given to him and Status not known are left out of y; Not due yet still counts in y. Nothing is changed by looking.' };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.HomeworkWhoDidIt = api;
})(typeof window !== 'undefined' ? window : globalThis);
