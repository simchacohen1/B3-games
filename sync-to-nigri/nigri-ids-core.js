/* Nigri IDs self-setup: matching a teacher's own Nigri classes and boys to ours (pure code, no page, no network).
   Input is what the sync service read from HIS OWN Nigri login (see NigriSync /nigri-directory):
     { courses:[{className, classGrade, coursID}], grades:[{classGrade, boys:[{childID, name}]}], classCount, boyCount }
   It holds only Class_Name, Class_Grade, coursID, childID and the boy's name: nothing else is ever sent here.
   Used by sync-to-nigri/nigri-ids-setup.js and tests/nigri-ids-core.test.cjs. Fake data only in tests. */
(function (root, factory) {
  const api = factory(root.NigriNameMatch || (typeof require === 'function' ? require('./nigri-name-match.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NigriIdsCore = api;
})(typeof self !== 'undefined' ? self : this, function (NM) {
  'use strict';
  const SURE = 0.8;   // a boy is matched on his own only when the names fit at least this well and nobody else fits as well

  // Our class "B3 ET Morning" fits Nigri grade "B3 ET": every word of the grade is in our class name. The class that fits with
  // the fewest extra words wins (so "B3 ET" beats "B3 ET Extra"). Returns the site class or null.
  function matchClass(grade, siteClasses) {
    const g = NM.tokens(grade);
    if (!g.length) return null;
    let best = null;
    (siteClasses || []).forEach(c => {
      const t = NM.tokens(c.name || c.id);
      if (!g.every(w => t.includes(w))) return;
      const extra = t.length - g.length;
      if (!best || extra < best.extra) best = { c, extra };
    });
    return best ? best.c : null;
  }

  function pickStudent(name, students, taken) {
    const scored = (students || []).filter(s => !taken.has(s.id)).map(s => ({ s, sc: NM.score(name, s.name) })).sort((a, b) => b.sc - a.sc);
    if (!scored.length || scored[0].sc < SURE) return null;
    if (scored[1] && scored[1].sc >= scored[0].sc - 0.02) return null;   // two boys fit equally well: do not guess
    return scored[0].s;
  }

  // directory + our classes ([{id, name, students:[{id,name}]}]) -> everything the screen shows and the save sends.
  function matchDirectory(directory, siteClasses) {
    const d = directory || {};
    const classes = [], boys = [], unmatchedBoys = [], unmatchedClasses = [];
    (d.grades || []).forEach(g => {
      const site = matchClass(g.classGrade, siteClasses);
      const courses = (d.courses || []).filter(c => c.classGrade === g.classGrade);
      if (!site) { unmatchedClasses.push(g.classGrade); }
      const taken = new Set();
      let matched = 0;
      (g.boys || []).forEach(b => {
        const row = { childID: String(b.childID), name: String(b.name || ''), classGrade: g.classGrade };
        const s = site && row.name ? pickStudent(row.name, site.students, taken) : null;
        if (s) { taken.add(s.id); row.siteClass = site.id; row.siteStudentId = s.id; matched++; boys.push(row); }
        else { boys.push(row); unmatchedBoys.push(Object.assign({}, row, { siteClass: site ? site.id : '' })); }
      });
      classes.push({ classGrade: g.classGrade, courses, siteClassId: site ? site.id : '', siteClassName: site ? site.name : '', boysFound: (g.boys || []).length, boysMatched: matched });
    });
    return { classes, boys, unmatchedBoys, unmatchedClasses, courses: (d.courses || []).slice() };
  }

  // The teacher fixes one unmatched boy: pick one of our students of that class (or '' = not one of our boys).
  function assign(result, childID, siteStudentId) {
    const boy = result.boys.find(b => b.childID === String(childID));
    if (!boy) return result;
    const site = result.classes.find(c => c.classGrade === boy.classGrade);
    if (siteStudentId && site && site.siteClassId) {
      result.boys.forEach(b => { if (b !== boy && b.siteStudentId === siteStudentId && b.classGrade === boy.classGrade) { delete b.siteStudentId; delete b.siteClass; } });
      boy.siteClass = site.siteClassId; boy.siteStudentId = String(siteStudentId);
    } else { delete boy.siteStudentId; delete boy.siteClass; }
    refresh(result);
    return result;
  }

  function refresh(result) {
    result.unmatchedBoys = result.boys.filter(b => !b.siteStudentId).map(b => Object.assign({}, b, { siteClass: (result.classes.find(c => c.classGrade === b.classGrade) || {}).siteClassId || '' }));
    result.classes.forEach(c => { c.boysMatched = result.boys.filter(b => b.classGrade === c.classGrade && b.siteStudentId).length; });
  }

  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // "Found 11 classes, 142 boys" (+ how many matched), as the teacher reads it.
  function summaryText(result) {
    const classes = result.classes.length, boys = result.boys.length;
    return 'Found ' + plural(classes, 'class', 'classes') + ', ' + plural(boys, 'boy', 'boys');
  }
  function detailText(result) {
    const matched = result.boys.filter(b => b.siteStudentId).length;
    return matched + ' of ' + boys(result) + ' matched to our students' + (result.unmatchedBoys.length ? '; ' + plural(result.unmatchedBoys.length, 'boy needs', 'boys need') + ' your help below.' : '.');
  }
  const boys = r => r.boys.length;

  // What the save sends: whitelisted fields only (the service drops anything else too).
  function savePayload(result) {
    return {
      courses: result.courses.map(c => ({ className: c.className, classGrade: c.classGrade, coursID: c.coursID })),
      boys: result.boys.map(b => { const o = { childID: b.childID, name: b.name, classGrade: b.classGrade }; if (b.siteStudentId) { o.siteClass = b.siteClass; o.siteStudentId = b.siteStudentId; } return o; })
    };
  }

  return { SURE, matchClass, matchDirectory, assign, summaryText, detailText, savePayload };
});
