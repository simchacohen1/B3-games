/* The Halacha teacher report: which boys are listed and what is known about each one's scrapbook. Reads only; no page, no database.
   A scrapbook is saved for the boy, not for a class: a boy in two classes has ONE scrapbook, and it never says in which class it was made. */
(function (root) {
  'use strict';
  var SECTION_IDS = ['a', 'b', 'c', 'd', 'e', 'f', 's2a', 's2b', 's2c', 's2d', 's3a', 's3b', 's3c', 's3d', 's3e', 's4a', 's4b', 's4c', 's4d', 's4e', 's4f', 's6a', 's6b', 's6c', 's6d', 's6e', 's6f', 's6g', 's6h', 's6i', 's6j', 's6k'];
  function doneCount(state) { return SECTION_IDS.filter(function (id) { return state && state[id + '_done']; }).length; }
  /* read = { ok: true, value: what is saved } or { ok: false } (the read failed).
     kind: 'done' = at least one section completed; 'zero' = saved work, no section completed; 'none' = read, and nothing is saved;
     'unknown' = could not be read, which is never the same as nothing saved. */
  function workOf(read) {
    if (!read || read.ok !== true) return { kind: 'unknown', done: 0, savedAt: 0 };
    var row = read.value && typeof read.value === 'object' ? read.value : {}, state = row.state, at = Number(row.updatedAt) || 0;
    if (!state || typeof state !== 'object' || !Object.keys(state).length) return { kind: 'none', done: 0, savedAt: 0 };
    var done = doneCount(state);
    return { kind: done ? 'done' : 'zero', done: done, savedAt: at };
  }
  function workText(w) {
    if (w.kind === 'unknown') return 'Could not be read';
    if (w.kind === 'none') return 'No saved work';
    return (w.kind === 'zero' ? 'Saved work · ' : '') + w.done + ' of ' + SECTION_IDS.length + ' sections completed';
  }
  /* classes = [{ id, name, members }]. classId '' = every class in the list. Each boy once, A to Z, with the classes he is in. */
  function roster(classes, classId) {
    var by = {};
    (classes || []).forEach(function (c) {
      if (classId && c.id !== classId) return;
      Object.keys(c.members || {}).forEach(function (id) {
        var m = c.members[id];
        if (m && m.active === false) return;
        var b = by[id] || (by[id] = { id: id, name: '', classIds: [], classNames: [] });
        if (!b.name && m && m.name) b.name = String(m.name);
        b.classIds.push(c.id);
        b.classNames.push(c.name);
      });
    });
    return Object.keys(by).map(function (id) { by[id].name = by[id].name || id; return by[id]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  // One line for the boys on the screen; the numbers always add up to the boys listed.
  function summary(works) {
    var n = { done: 0, zero: 0, none: 0, unknown: 0 };
    works.forEach(function (w) { n[w.kind]++; });
    var out = [works.length + (works.length === 1 ? ' boy' : ' boys')];
    if (n.done) out.push(n.done + ' completed at least one section');
    if (n.zero) out.push(n.zero + ' saved work, none completed');
    if (n.none) out.push(n.none + ' no saved work');
    if (n.unknown) out.push(n.unknown + ' could not be read (not known; refresh to try again)');
    return out.join(' · ');
  }
  var api = { SECTION_IDS: SECTION_IDS, doneCount: doneCount, workOf: workOf, workText: workText, roster: roster, summary: summary };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.B3HalachaReport = api;
})(typeof self !== 'undefined' ? self : this);
