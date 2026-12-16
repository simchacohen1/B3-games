/*
 * The small status next to the "What can the boys use?" button ("3 open" / "All closed").
 * Shared by the teacher quick bar (every teacher page, Teacher Home, Class Pointer). The open/closed rule itself is
 * arcade-open-policy.js (the same rule the student gate and the server use); this file only counts and listens.
 */
(function (root) {
  'use strict';
  // The school's clock (school-clock.js, the server's time), never this computer's own clock.
  function schoolNow() { return root.B3SchoolClock ? root.B3SchoolClock.now() : new Date().getTime(); }
  // Teacher Labs tools are not in ITEMS (each class has its own): they are the lab-… ids the 🔒 switch wrote for this class.
  // Deleting a tool clears its entries (server), so only tools that still exist are counted.
  function labIds(policy, state) {
    if (!policy || typeof policy.isLabItem !== 'function') return [];
    var access = (state && state.itemAccess) || {}, seen = {};
    ['openUntil', 'closedUntil', 'defaultOn'].forEach(function (k) {
      var m = access[k];
      if (m && typeof m === 'object') Object.keys(m).forEach(function (id) { if (policy.isLabItem(id)) seen[id] = true; });
    });
    return Object.keys(seen);
  }
  // state: { gamesLocked, itemAccess, school } as stored for the class. Returns { open, total, text }.
  function summarize(policy, state, now) {
    var ids = ((policy && policy.ITEMS) || []).filter(function (item) { return !item.exempt; }).map(function (item) { return item.id; });
    ids = ids.concat(labIds(policy, state));
    var open = ids.filter(function (id) { return policy.evaluate(state || {}, id, now || schoolNow()).open; }).length;
    var text = open ? open + ' open' : 'All closed';
    return { open: open, total: ids.length, text: text };
  }
  // Every tool and game with its open/closed answer, for the read-only view in a teacher preview ("View as teacher").
  function describe(policy, state, now) {
    return ((policy && policy.ITEMS) || []).filter(function (item) { return !item.exempt; }).map(function (item) {
      var tool = item.group !== 'game' && !item.category;
      var section = tool ? 'tool' : policy.groupOf(item.id, (state || {}).groups || {}, ((state || {}).itemAccess || {}).group);
      return { id: item.id, name: item.name || item.id, section: section, open: !!policy.evaluate(state || {}, item.id, now || schoolNow()).open };
    });
  }
  // Listens to the class's lock state (the same three places the Multiplayer Center panel reads) and calls cb(summary).
  // Returns a function that stops listening. A failed read leaves the last status in place.
  // Nothing is reported until ALL the places have answered once (a failed read counts as answered), so a half-loaded state
  // can never flash "All closed" before the real count (no-flash rule).
  function watch(db, policy, workspace, classId, cb) {
    var state = {}, refs = [], timer = 0, any = false, waiting = /^(et|wt)$/.test(classId) ? 7 : 8;   // one per listen() below
    var classPath = 'multiplayerCenter/workspaces/' + workspace + '/classes/' + classId;
    // Scheduled recess (recess-core.js) counts as open while it is on: never in class time, so the class's times and lock are read too.
    var row = { classId: classId, settings: {} }, classRow = 'b3Games/workspaces/' + workspace + '/classes/' + classId;
    function current() {
      if (!root.B3Recess || !state.recess) return state;
      return Object.assign({}, state, { itemAccess: root.B3Recess.effective(state.itemAccess, state.recess, schoolNow(), row) });
    }
    function emit() { if (any) { var s = current(); cb(summarize(policy, s, schoolNow()), describe(policy, s, schoolNow())); } }
    function listen(path, apply) {
      var ref = db.ref(path);
      var answered = false;
      function answer() { if (!answered) { answered = true; waiting -= 1; if (waiting <= 0) any = true; } }
      var fn = ref.on('value', function (snap) { apply(snap.val()); answer(); emit(); }, function () { answer(); emit(); });
      refs.push(function () { ref.off('value', fn); });
    }
    listen(classPath + '/gamesLocked', function (v) { state.gamesLocked = v; });
    listen(classPath + '/itemAccess', function (v) { state.itemAccess = v; });
    listen('multiplayerCenter/workspaces/' + workspace + '/gameGroups', function (v) { state.groups = v || {}; });
    listen('multiplayerCenter/workspaces/' + workspace + '/schoolDefaults', function (v) { state.school = v || {}; });
    listen('b3Games/workspaces/' + workspace + '/classes/' + classId + '/locks/recess', function (v) { state.recess = v; });
    listen(classPath + '/schedule', function (v) { row.schedule = v; });
    if (/^(et|wt)$/.test(classId)) listen('b3Games/siteSettings/classAccess/' + classId, function (v) { row.settings = { classAccess: {} }; row.settings.classAccess[classId] = v; });
    else { listen(classRow + '/access', function (v) { row.access = v; }); listen(classRow + '/siteEnabled', function (v) { row.siteEnabled = v; }); }
    // A timed opening ends by itself (every 15 seconds); recess starting or ending shows at once (looked at every 2 seconds).
    var recessSig = '{}', ticks = 0;
    timer = setInterval(function () {
      var sig = root.B3Recess ? JSON.stringify(root.B3Recess.active(state.recess, schoolNow(), row)) : '{}', changed = sig !== recessSig;
      recessSig = sig; ticks += 1;
      if (changed || ticks % 8 === 0) emit();
    }, 2000);
    return function () { refs.forEach(function (stop) { stop(); }); clearInterval(timer); };
  }
  var api = { summarize: summarize, describe: describe, watch: watch, labIds: labIds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3BoysPanelStatus = api;
})(typeof window !== 'undefined' ? window : globalThis);
