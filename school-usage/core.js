/* School usage report (owner only): turns the Activity History rows into school / grade / class / teacher / student totals.
   READ ONLY and pure: no database, no page. It never changes how any tool saves anything.
   Used by school-usage/index.html and tests/school-usage-core.test.cjs. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../activity-history/core.js'));
  else root.SchoolUsageCore = factory(root.ActivityHistoryCore);
})(typeof self !== 'undefined' ? self : this, function (H) {
  'use strict';

  /* The tools Activity History records, plus Chidon, which is the question part of Posuk Practice
     (counted from the Posuk Practice tries that have a "Questions" score). */
  var CHIDON = { id: 'chidon', label: 'Chidon (Posuk questions)', icon: '🧠' };
  /* Counted from the usage log (usage-log.js, database node b3UsageLog), which records only who / when / which class:
     teachers starting Class Pointer lessons, Class Activities opens (teacher or student) and students opening games. */
  var USAGE_TOOLS = [
    { id: 'pointer', label: 'Class Pointer lessons', icon: '👆' },
    { id: 'classact', label: 'Class Activities opens', icon: '🧩' },
    { id: 'games', label: 'Games played', icon: '🎮' }
  ];
  var TOOLS = H.TOOLS.map(function (t) { return { id: t.id, label: t.label, icon: t.icon }; }).concat([CHIDON]).concat(USAGE_TOOLS);
  var TOOL_BY_ID = {};
  TOOLS.forEach(function (t) { TOOL_BY_ID[t.id] = t; });
  /* Things the owner may ask about that no page saves anywhere, so no report can count them honestly. */
  var NOT_RECORDED = [];
  /* Shown instead when the usage log could not be read (its database rules are not deployed yet). */
  var USAGE_NOT_AVAILABLE = ['Class Pointer lessons', 'Class Activities', 'Games'];

  var NO_SCHOOL = '_none';
  var NO_GRADE = 'Grade not set';

  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  /* Weeks run Sunday to Saturday, like Activity History. period: week | lastweek | month | custom. */
  function periodRange(period, now, custom) {
    if (period === 'custom') return { from: (custom && custom.from) || '', to: (custom && custom.to) || '' };
    if (period === 'lastweek') {
      var d = new Date(now || Date.now()); d.setDate(d.getDate() - 7);
      return H.periodRange('week', d.getTime());
    }
    return H.periodRange(period, now);
  }

  var ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
  var KITA = { alef: 1, aleph: 1, bet: 2, beis: 2, bais: 2, gimel: 3, gimmel: 3, dalet: 4, hey: 5, vav: 6, zayin: 7, chet: 8, ches: 8 };
  /* There is no grade field on a class, so the grade is read from the class name ("3rd Grade A", "Grade 4", "Kita Gimmel").
     A name that says nothing about a grade (for example "ET") is reported as "Grade not set". */
  function gradeOf(className) {
    var s = String(className || '').toLowerCase();
    /* Our class names start with B and the grade number: "B3 ET" is grade 3, "B5 ET Morning" grade 5, "B8 ET2" grade 8. */
    var b = s.match(/^\s*b\s*(\d{1,2})(?!\d)/);
    if (b && +b[1] >= 1 && +b[1] <= 12) return 'Grade ' + (+b[1]);
    var m = s.match(/(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:grade|gr\b)/) || s.match(/(?:grade|gr\.?|kita|כיתה)\s*[-:]?\s*(\d{1,2})\b/);
    if (m && +m[1] >= 1 && +m[1] <= 12) return 'Grade ' + (+m[1]);
    var w = s.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\b\s*grade/);
    if (w) return 'Grade ' + ORD[w[1]];
    var k = s.match(/\bkita\s+([a-z]+)/);
    if (k && KITA[k[1]]) return 'Grade ' + KITA[k[1]];
    if (/\bkindergarten\b|\bkinder\b/.test(s)) return 'Kindergarten';
    return NO_GRADE;
  }
  function gradeSort(g) {
    if (g === 'Kindergarten') return 0;
    var m = String(g).match(/(\d+)/);
    return m ? +m[1] : 999;
  }

  /* The tool ids one row counts toward: its own tool, and Chidon for a Posuk Practice try that has a question score. */
  function toolsOfRow(r) {
    if (r.tool === 'posuk' && /Questions\s+\d+%/.test(String(r.result || ''))) return ['posuk', 'chidon'];
    return [r.tool];
  }

  /* The same activity can show up once per class a student is in; count it once per student. */
  function uniqueRows(rows) {
    var seen = {}, out = [];
    rows.forEach(function (r) {
      var k = [r.tool, r.sid, r.when, r.what, r.result].join('|');
      if (!seen[k]) { seen[k] = 1; out.push(r); }
    });
    return out;
  }

  /* Usage log events [{tool, classId, by, at, game?, s?}] -> student rows (games and Class Activities opened by a student)
     and teacher rows (Class Pointer lessons and Class Activities opened by a teacher). Anyone who is neither a listed student
     nor a listed teacher (for example the owner looking around) is not counted. */
  function splitUsage(events, students, teachers) {
    var teacherIds = {}, studentRows = [], teacherRows = [], since = 0;
    (teachers || []).forEach(function (t) { teacherIds[t.id] = 1; });
    (events || []).forEach(function (e) {
      if (!e || !e.by || !e.classId || !(e.at > 0)) return;
      if (!since || e.at < since) since = e.at;
      var isStudent = !!(students && students[e.by]);
      if (e.tool === 'game' && isStudent) studentRows.push({ tool: 'games', sid: e.by, when: e.at, what: e.game || '', result: '', classId: e.classId });
      else if (e.tool === 'class-activities' && isStudent) studentRows.push({ tool: 'classact', sid: e.by, when: e.at, what: '', result: '', classId: e.classId });
      else if (!isStudent && teacherIds[e.by] && (e.tool === 'class-pointer' || e.tool === 'class-activities'))
        teacherRows.push({ tool: e.tool === 'class-pointer' ? 'pointer' : 'classact', sid: e.by, when: e.at, what: '', result: '', classId: e.classId });
    });
    return { studentRows: studentRows, teacherRows: teacherRows, since: since };
  }

  function emptyCounts() { var o = {}; TOOLS.forEach(function (t) { o[t.id] = 0; }); return o; }
  function addInto(into, from) { TOOLS.forEach(function (t) { into[t.id] += from[t.id] || 0; }); }
  function sum(c) { return TOOLS.reduce(function (a, t) { return a + (c[t.id] || 0); }, 0); }
  function usedTools(c) { return TOOLS.filter(function (t) { return c[t.id] > 0; }).map(function (t) { return t.id; }); }

  /* input:
       schools   {schoolId: {name}}
       classes   [{id, name, schoolId, studentIds: [sid]}]
       students  {sid: {name}}
       teachers  [{id, name, schoolId, classIds: [id]}]
       rows      Activity History rows (all time is fine, the period is applied here)
       from, to  'YYYY-MM-DD' or '' (no limit)
     Returns {schools: [...], teachers: [...], tools: [...], students: [...], totals}. Class and school levels hold numbers only. */
  function buildReport(input) {
    var schools = input.schools || {}, classes = input.classes || [], students = input.students || {};
    var split = splitUsage(input.usage, students, input.teachers);
    var rowsAll = uniqueRows((input.rows || []).concat(split.studentRows));
    var teacherEv = H.applyFilters(split.teacherRows, { from: input.from || '', to: input.to || '' });
    var evByClass = {}, evByTeacher = {};
    teacherEv.forEach(function (r) {
      var c = evByClass[r.classId] || (evByClass[r.classId] = emptyCounts()); c[r.tool]++;
      var t = evByTeacher[r.sid] || (evByTeacher[r.sid] = emptyCounts()); t[r.tool]++;
    });
    var inPeriod = H.applyFilters(rowsAll, { from: input.from || '', to: input.to || '' });

    var perStudent = {}; /* sid -> {counts, last (all time), lastInPeriod} */
    function stu(sid) { return perStudent[sid] || (perStudent[sid] = { counts: emptyCounts(), last: 0 }); }
    rowsAll.forEach(function (r) { var s = stu(r.sid); if (r.when > s.last) s.last = r.when; });
    inPeriod.forEach(function (r) { var s = stu(r.sid); toolsOfRow(r).forEach(function (t) { if (s.counts[t] !== undefined) s.counts[t]++; }); });

    var schoolMap = {};
    function schoolOf(id) {
      var key = schools[id] ? id : NO_SCHOOL;
      return schoolMap[key] || (schoolMap[key] = { id: key, name: schools[id] ? schools[id].name : 'No school assigned', gradeMap: {}, studentIds: {}, activeIds: {}, counts: emptyCounts() });
    }
    var classCounts = {};
    classes.forEach(function (c) {
      var sc = schoolOf(c.schoolId), g = gradeOf(c.name);
      var gr = sc.gradeMap[g] || (sc.gradeMap[g] = { grade: g, classes: [], studentIds: {}, activeIds: {}, counts: emptyCounts() });
      var ids = Array.from(new Set(c.studentIds || []));
      var counts = emptyCounts(), active = 0;
      ids.forEach(function (sid) {
        var s = perStudent[sid];
        sc.studentIds[sid] = 1; gr.studentIds[sid] = 1;
        if (s && sum(s.counts) > 0) { active++; sc.activeIds[sid] = 1; gr.activeIds[sid] = 1; addInto(counts, s.counts); }
      });
      if (evByClass[c.id]) addInto(counts, evByClass[c.id]);
      var cls = { id: c.id, name: c.name, total: ids.length, active: active, activities: sum(counts), counts: counts, tools: usedTools(counts), noActivity: sum(counts) === 0 };
      classCounts[c.id] = cls;
      gr.classes.push(cls);
      addInto(gr.counts, counts); addInto(sc.counts, counts);
    });

    var schoolList = Object.keys(schoolMap).map(function (k) {
      var sc = schoolMap[k];
      var grades = Object.keys(sc.gradeMap).map(function (g) {
        var gr = sc.gradeMap[g];
        gr.classes.sort(function (a, b) { return a.name.localeCompare(b.name); });
        return { grade: gr.grade, total: Object.keys(gr.studentIds).length, active: Object.keys(gr.activeIds).length, activities: sum(gr.counts), counts: gr.counts, tools: usedTools(gr.counts), classes: gr.classes, noActivity: sum(gr.counts) === 0 };
      }).sort(function (a, b) { return gradeSort(a.grade) - gradeSort(b.grade) || a.grade.localeCompare(b.grade); });
      return { id: sc.id, name: sc.name, total: Object.keys(sc.studentIds).length, active: Object.keys(sc.activeIds).length, activities: sum(sc.counts), counts: sc.counts, tools: usedTools(sc.counts), grades: grades, noActivity: sum(sc.counts) === 0 };
    }).sort(function (a, b) { return a.id === NO_SCHOOL ? 1 : b.id === NO_SCHOOL ? -1 : a.name.localeCompare(b.name); });

    var teacherList = (input.teachers || []).map(function (t) {
      var counts = emptyCounts(), ids = {}, active = {};
      (t.classIds || []).forEach(function (cid) {
        var c = classes.filter(function (x) { return x.id === cid; })[0];
        if (!c) return;
        (c.studentIds || []).forEach(function (sid) { ids[sid] = 1; });
      });
      Object.keys(ids).forEach(function (sid) { var s = perStudent[sid]; if (s && sum(s.counts) > 0) { active[sid] = 1; addInto(counts, s.counts); } });
      if (evByTeacher[t.id]) addInto(counts, evByTeacher[t.id]);
      var sc = schools[t.schoolId];
      return { id: t.id, name: t.name, school: sc ? sc.name : 'No school assigned', classes: (t.classIds || []).filter(function (cid) { return classCounts[cid]; }).map(function (cid) { return classCounts[cid].name; }),
        total: Object.keys(ids).length, active: Object.keys(active).length, activities: sum(counts), counts: counts, tools: usedTools(counts), noActivity: sum(counts) === 0 };
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });

    var totalCounts = emptyCounts();
    var everyone = {};
    classes.forEach(function (c) { (c.studentIds || []).forEach(function (sid) { everyone[sid] = 1; }); });
    Object.keys(everyone).forEach(function (sid) { if (perStudent[sid]) addInto(totalCounts, perStudent[sid].counts); });
    classes.forEach(function (c) { if (evByClass[c.id]) addInto(totalCounts, evByClass[c.id]); });
    var toolList = TOOLS.map(function (t) { return { id: t.id, label: t.label, icon: t.icon, count: totalCounts[t.id] }; });
    var ranked = toolList.slice().sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label); });
    var activeStudents = Object.keys(everyone).filter(function (sid) { return perStudent[sid] && sum(perStudent[sid].counts) > 0; }).length;

    /* Detailed list: one row per student (a student in two classes is listed once, with every class). */
    var byStudent = {};
    classes.forEach(function (c) {
      var sc = schools[c.schoolId];
      (c.studentIds || []).forEach(function (sid) {
        var e = byStudent[sid] || (byStudent[sid] = { sid: sid, name: (students[sid] && students[sid].name) || sid, classes: [], grades: [], schools: [] });
        if (e.classes.indexOf(c.name) < 0) e.classes.push(c.name);
        var g = gradeOf(c.name); if (e.grades.indexOf(g) < 0) e.grades.push(g);
        var sn = sc ? sc.name : 'No school assigned'; if (e.schools.indexOf(sn) < 0) e.schools.push(sn);
      });
    });
    var studentList = Object.keys(byStudent).map(function (sid) {
      var e = byStudent[sid], s = perStudent[sid] || { counts: emptyCounts(), last: 0 };
      return { sid: sid, name: e.name, school: e.schools.join(' / '), grade: e.grades.join(' / '), classes: e.classes.join(' / '), counts: s.counts, tools: usedTools(s.counts), activities: sum(s.counts), lastActive: s.last || 0 };
    }).sort(function (a, b) { return a.school.localeCompare(b.school) || a.classes.localeCompare(b.classes) || a.name.localeCompare(b.name); });

    return {
      from: input.from || '', to: input.to || '', usageSince: split.since, schools: schoolList, teachers: teacherList, students: studentList, tools: toolList,
      mostUsed: ranked.filter(function (t) { return t.count > 0; }).slice(0, 3),
      leastUsed: ranked.slice().reverse().slice(0, 3),
      unusedTools: toolList.filter(function (t) { return t.count === 0; }),
      totals: { students: Object.keys(everyone).length, active: activeStudents, activities: sum(totalCounts), inactiveClasses: classes.filter(function (c) { return classCounts[c.id].noActivity; }).length, classes: classes.length }
    };
  }

  /* ---- CSV (opens in Excel) ---- */
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* a name that starts like a formula must stay text in Excel */
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function fmtDate(ms) { return ms ? ymd(new Date(ms)) : ''; }
  function studentsCsv(report) {
    var head = ['Student', 'School', 'Grade', 'Class', 'Tools used', 'Activities in period', 'Last active'].concat(TOOLS.map(function (t) { return t.label; }));
    var lines = [head.map(csvCell).join(',')];
    report.students.forEach(function (s) {
      var row = [s.name, s.school, s.grade, s.classes, s.tools.map(function (id) { return TOOL_BY_ID[id].label; }).join('; '), s.activities, fmtDate(s.lastActive)]
        .concat(TOOLS.map(function (t) { return s.counts[t.id]; }));
      lines.push(row.map(csvCell).join(','));
    });
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  return { TOOLS: TOOLS, TOOL_BY_ID: TOOL_BY_ID, NOT_RECORDED: NOT_RECORDED, USAGE_NOT_AVAILABLE: USAGE_NOT_AVAILABLE, splitUsage: splitUsage, NO_GRADE: NO_GRADE, periodRange: periodRange, gradeOf: gradeOf,
    toolsOfRow: toolsOfRow, uniqueRows: uniqueRows, buildReport: buildReport, studentsCsv: studentsCsv, csvCell: csvCell };
});
