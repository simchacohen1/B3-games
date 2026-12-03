/* School usage report, Progress tab (owner and principals): average scores per tool, week-by-week trend, strengths,
   weak spots, and students falling behind. READ ONLY and pure. Builds on SchoolUsageCore (grade, rows, CSV helpers). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.SchoolUsageProgress = factory(root.SchoolUsageCore);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var TOOLS = [
    { id: 'quiz', label: 'Weekly Quiz', icon: '📝', kind: 'score' },
    { id: 'posuk', label: 'Posuk Practice', icon: '📜', kind: 'score' },
    { id: 'chidon', label: 'Chidon', icon: '🧠', kind: 'score' },
    { id: 'rashi', label: 'Rashi Letters', icon: 'אב', kind: 'score' },
    { id: 'shorashim', label: 'Shorashim cards mastered', icon: '🌳', kind: 'count' }
  ];
  var TOOL = {};
  TOOLS.forEach(function (t) { TOOL[t.id] = t; });
  var WEEKS = 6, DAY = 86400000;
  var MIN_TOOL_ITEMS = 4;      /* fewer scores than this for one tool in a class: that tool is not judged */
  var MIN_CLASS_STUDENTS = 3;  /* fewer students with any data than this: the class is not judged */
  var MIN_CLASS_ITEMS = 10;    /* fewer scored items in the whole class than this: the class is not judged */
  var LOW_SCORE = 60, STRONG = 85, WEAK = 65, TREND_STEP = 5, QUIET_DAYS = 14;

  function pctIn(str, word) {
    var m = String(str || '').match(new RegExp(word + '\\s+(\\d+)%'));
    return m ? +m[1] : null;
  }
  /* The scores one Activity History row carries: [{tool, value}] (the count tool carries 1 per card). */
  function scoresOfRow(r) {
    var out = [], res = String(r.result || '');
    if (r.tool === 'quiz' && r.status === 'Completed') {
      var q = res.match(/\((\d+)%\)/);
      if (q) out.push({ tool: 'quiz', value: +q[1] });
    } else if (r.tool === 'posuk') {
      var rd = pctIn(res, 'Reading'), tr = pctIn(res, 'Translation'), cp = pctIn(res, 'Questions');
      var parts = [rd, tr].filter(function (x) { return x !== null; });
      if (parts.length) out.push({ tool: 'posuk', value: parts.reduce(function (a, b) { return a + b; }, 0) / parts.length });
      if (cp !== null) out.push({ tool: 'chidon', value: cp });
    } else if (r.tool === 'rashi' && r.status !== 'Latest practice') {
      var rr = pctIn(res, 'Reading');
      if (rr !== null) out.push({ tool: 'rashi', value: rr });
    } else if (r.tool === 'shorashim' && r.status === 'Learned') out.push({ tool: 'shorashim', value: 1 });
    return out;
  }
  function weekStart(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d.getTime(); }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function r1(v) { return v === null ? null : Math.round(v * 10) / 10; }

  /* values: one number per week (oldest first) or null for a week with nothing. Earlier half against later half. */
  function trendOf(values, kind) {
    var have = values.filter(function (v) { return v !== null; });
    if (have.length < 2) return 'notenough';
    var h = Math.floor(have.length / 2), a = mean(have.slice(0, h)), b = mean(have.slice(have.length - h));
    if (kind === 'count') return b >= a * 1.2 && b - a >= 0.2 ? 'improving' : b <= a * 0.8 && a - b >= 0.2 ? 'dropping' : 'flat';
    return b - a >= TREND_STEP ? 'improving' : a - b >= TREND_STEP ? 'dropping' : 'flat';
  }

  /* input: {schools:{id:{name}}, classes:[{id,name,schoolId,studentIds}], students:{sid:{name}}, rows, now} */
  function build(input) {
    var now = input.now || Date.now(), schools = input.schools || {}, students = input.students || {};
    var rows = U.uniqueRows(input.rows || []);
    var thisWeek = weekStart(now), first = thisWeek - (WEEKS - 1) * 7 * DAY;
    var bySid = {};
    rows.forEach(function (r) {
      var s = bySid[r.sid] || (bySid[r.sid] = { last: 0, tools: {} });
      if (r.when > s.last) s.last = r.when;
      if (!r.when || r.when < first || r.when >= thisWeek + 7 * DAY) return;
      var wk = Math.round((weekStart(r.when) - first) / (7 * DAY));
      scoresOfRow(r).forEach(function (x) {
        var t = s.tools[x.tool] || (s.tools[x.tool] = { vals: [], weeks: [] });
        t.vals.push(x.value); t.weeks.push(wk);
      });
    });

    var classList = (input.classes || []).map(function (c) {
      var ids = Array.from(new Set(c.studentIds || []));
      var tools = {}, totalItems = 0, withData = {};
      TOOLS.forEach(function (p) {
        var vals = [], perWeek = [], w;
        for (w = 0; w < WEEKS; w++) perWeek.push({ sum: 0, n: 0 });
        ids.forEach(function (sid) {
          var t = bySid[sid] && bySid[sid].tools[p.id];
          if (!t) return;
          withData[sid] = 1;
          t.vals.forEach(function (v, i) { vals.push(v); perWeek[t.weeks[i]].sum += v; perWeek[t.weeks[i]].n++; });
        });
        var count = p.kind === 'count', enough = vals.length >= MIN_TOOL_ITEMS;
        var weekly = perWeek.map(function (x) { return count ? (ids.length ? x.n / ids.length : null) : (x.n ? x.sum / x.n : null); });
        if (!count) totalItems += vals.length;
        tools[p.id] = {
          n: vals.length, enough: enough,
          avg: count ? (ids.length ? r1(vals.length / ids.length) : null) : r1(mean(vals)), /* count tool: cards per student in the window */
          weekly: weekly.map(r1), trend: enough ? trendOf(weekly, p.kind) : 'notenough'
        };
      });
      var tooLittle = Object.keys(withData).length < MIN_CLASS_STUDENTS || totalItems < MIN_CLASS_ITEMS;

      var list = ids.map(function (sid) {
        var per = {}, avgs = [], items = 0;
        TOOLS.forEach(function (p) {
          var t = (bySid[sid] && bySid[sid].tools[p.id]) || { vals: [] };
          var x = { n: t.vals.length, avg: p.kind === 'count' ? t.vals.length : r1(mean(t.vals)) };
          per[p.id] = x;
          if (p.kind === 'score' && x.n) { avgs.push({ tool: p.id, avg: x.avg, n: x.n }); items += x.n; }
        });
        var overall = avgs.length ? r1(mean(avgs.map(function (x) { return x.avg; }))) : null;
        var judged = avgs.filter(function (x) { return x.n >= 2; });
        var last = (bySid[sid] && bySid[sid].last) || 0;
        var reasons = [];
        if (overall !== null && items >= 3 && overall < LOW_SCORE) reasons.push('Low scores');
        if (!last) reasons.push('No activity at all');
        else if (now - last >= QUIET_DAYS * DAY) reasons.push('No activity for ' + Math.floor((now - last) / DAY) + ' days');
        return {
          sid: sid, name: (students[sid] && students[sid].name) || sid, tools: per, overall: overall, items: items,
          strengths: judged.filter(function (x) { return x.avg >= STRONG; }).map(function (x) { return x.tool; }),
          weak: judged.filter(function (x) { return x.avg < WEAK; }).map(function (x) { return x.tool; }),
          lastActive: last, behind: reasons.length > 0, reasons: reasons
        };
      }).sort(function (a, b) { return (b.behind - a.behind) || a.name.localeCompare(b.name); });

      return {
        id: c.id, name: c.name, schoolId: c.schoolId, school: schools[c.schoolId] ? schools[c.schoolId].name : 'No school assigned', grade: U.gradeOf(c.name),
        total: ids.length, withData: Object.keys(withData).length, tooLittle: tooLittle, tools: tools, students: list,
        behind: list.filter(function (s) { return s.behind; }).length
      };
    });

    var map = {};
    classList.forEach(function (c) { var k = c.school + '||' + c.grade; (map[k] || (map[k] = { school: c.school, grade: c.grade, classes: [] })).classes.push(c); });
    var gradeNo = function (g) { var m = String(g).match(/(\d+)/); return g === 'Kindergarten' ? 0 : m ? +m[1] : 999; };
    var grades = Object.keys(map).map(function (k) { var g = map[k]; g.classes.sort(function (a, b) { return a.name.localeCompare(b.name); }); return g; })
      .sort(function (a, b) { return a.school.localeCompare(b.school) || gradeNo(a.grade) - gradeNo(b.grade) || a.grade.localeCompare(b.grade); });
    return { weeks: WEEKS, from: first, tools: TOOLS, grades: grades, classes: classList };
  }

  var TREND_TEXT = { improving: 'Improving', flat: 'Flat', dropping: 'Dropping', notenough: 'Too little data' };
  var label = function (id) { return TOOL[id] ? TOOL[id].label : id; };
  function day(ms) { return ms ? new Date(ms).toISOString().slice(0, 10) : ''; }
  function csv(head, rows) {
    return '﻿' + [head].concat(rows).map(function (r) { return r.map(U.csvCell).join(','); }).join('\r\n') + '\r\n';
  }
  function studentsCsv(p) {
    var head = ['School', 'Grade', 'Class', 'Student'].concat(p.tools.map(function (t) { return t.label + (t.kind === 'score' ? ' (avg %)' : ' (count)'); }),
      ['Overall average %', 'Strengths', 'Weak spots', 'Last active', 'Falling behind', 'Why']);
    var rows = [];
    p.classes.forEach(function (c) {
      c.students.forEach(function (s) {
        rows.push([c.school, c.grade, c.name, s.name].concat(p.tools.map(function (t) { return s.tools[t.id].n ? s.tools[t.id].avg : ''; }),
          [s.overall === null ? '' : s.overall, s.strengths.map(label).join('; '), s.weak.map(label).join('; '), day(s.lastActive), s.behind ? 'Yes' : 'No', s.reasons.join('; ')]));
      });
    });
    return csv(head, rows);
  }
  function classesCsv(p) {
    var head = ['School', 'Grade', 'Class', 'Students', 'Students with data', 'Enough data to judge', 'Students falling behind'];
    p.tools.forEach(function (t) { head.push(t.label + (t.kind === 'score' ? ' avg %' : ' per student'), t.label + ' trend'); });
    var rows = p.classes.map(function (c) {
      var row = [c.school, c.grade, c.name, c.total, c.withData, c.tooLittle ? 'No - too little data' : 'Yes', c.behind];
      p.tools.forEach(function (t) { var x = c.tools[t.id]; row.push(x.n ? x.avg : '', TREND_TEXT[x.trend]); });
      return row;
    });
    return csv(head, rows);
  }

  return { TOOLS: TOOLS, WEEKS: WEEKS, TREND_TEXT: TREND_TEXT, scoresOfRow: scoresOfRow, trendOf: trendOf, build: build, studentsCsv: studentsCsv, classesCsv: classesCsv,
    RULES: { minToolItems: MIN_TOOL_ITEMS, minClassStudents: MIN_CLASS_STUDENTS, minClassItems: MIN_CLASS_ITEMS, lowScore: LOW_SCORE, quietDays: QUIET_DAYS } };
});
