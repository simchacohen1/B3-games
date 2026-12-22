/*
 * THE ONE LOCK in the browser (docs/ONE-LOCK-PLAN.md, step 6). The boys' pages (game-gate.js, student-lock.js, the home page, the
 * Arcade) and the teacher bar ask the server what is open right now (oneLockStatus), so a page always shows exactly what the server
 * checks: both answers come from shared/one-lock.js on the server.
 *
 *   var w = B3OneLockClient.watch({ token: function () { return user.getIdToken(); }, items: ['lab-x'], classId: 'grade3',
 *                                   listen: function (path, cb) { ...firebase ref.on('value', cb)...; return off; },
 *                                   onChange: function (state) { ... } });
 *   state = { ready, on, emergency, open: [ids], closes: { id: ms }, next, classIds, failed }
 *   B3OneLockClient.isOpen(state, 'record-mishnayos')  -> true / false (a page's own name is mapped to its item)
 *
 * FEW CALLS (owner, 22 Dec 2026: these checks were two thirds of all function calls). A page asks when something really changed:
 *   - one shared check per page: game-gate.js and student-lock.js both call watch() and get the same answer
 *   - `listen` watches everything that can change the answer (signalPaths): the teacher's choices and the class times of each of the
 *     boy's classes, the emergency lock, the owner's switch (oneLockSwitchAt, stamped by the server) and the game groups
 *   - the clock: it asks again when the server said the next change is (state.next)
 *   - besides that only every LIVE_MS. While any signal is missing (no `listen`, refused, connection down) it asks every POLL_MS.
 * If the server cannot be reached: the last answer is kept; with none, `failed` is set and the caller keeps the page covered
 * ("Checking…") while it tries again. Nothing here opens anything by itself.
 */
(function (root) {
  'use strict';
  // Two scripts on a page may both load this file: the first copy stays, so they share one check.
  if (typeof module !== 'object' && root.B3OneLockClient) return;
  var URL_ = 'https://us-central1-b3-games.cloudfunctions.net/oneLockStatus';
  var POLL_MS = 30000, LIVE_MS = 300000, RETRY_MS = 5000, CACHE_MS = 60000, WS = 'b3-2026';
  // Page names that are not item ids: the item that decides them (the Chumash and Mishnayos tiles are one item, "Chumash and Mishnayos practice").
  var ALIAS = { 'chumash-quiz': 'posuk-practice-scroll', 'record-mishnayos': 'posuk-practice-scroll', 'record-mishnayos-quiz': 'posuk-practice-scroll' };
  function itemOf(id) { id = String(id || ''); return Object.prototype.hasOwnProperty.call(ALIAS, id) ? ALIAS[id] : id; }
  function isOpen(state, id) {
    if (!state || state.on !== true) return false;
    var item = itemOf(id);
    return item === 'class-pointer' || (state.open || []).indexOf(item) !== -1;
  }
  function closesAt(state, id) { return state && state.closes ? Number(state.closes[itemOf(id)]) || 0 : 0; }

  function cacheKey(who) { return 'b3OneLockState:' + who; }
  function readCache(who) {
    try { var c = JSON.parse(sessionStorage.getItem(cacheKey(who)) || 'null'); return c && Date.now() - c.saved < CACHE_MS ? c.state : null; } catch (e) { return null; }
  }
  function writeCache(who, state) { try { sessionStorage.setItem(cacheKey(who), JSON.stringify({ saved: Date.now(), state: state })); } catch (e) { /* private mode */ } }

  // Everything that can change the answer, as database paths a boy's page (or his teacher's) may read.
  function signalPaths(classIds) {
    var settings = 'b3Games/siteSettings/', center = 'multiplayerCenter/workspaces/' + WS + '/';
    var paths = [settings + 'siteEnabled', settings + 'oneLockSwitchAt', center + 'gameGroups'];
    (classIds || []).forEach(function (c) {
      // A saved plan stamps "changed"; the one-tap Open now / Close now / End now only change "now". Both are needed.
      paths.push('b3Games/workspaces/' + WS + '/oneLock/' + c + '/changed', 'b3Games/workspaces/' + WS + '/oneLock/' + c + '/now');
      // Class times: B3 ET and WT keep theirs in the site settings (class-day.js).
      paths.push(c === 'et' || c === 'wt' ? settings + 'classAccess/' + c + '/lockWindows' : center + 'classes/' + c + '/schedule');
    });
    return paths;
  }

  var hubs = {};   // one per class asked about ('me' = the boy himself), shared by every watch() on the page
  function hubFor(who, opts) {
    var stopped = false, timer = null, due = 0, inFlight = null, again = false, lastOk = 0, connected = false, listen = null;
    var signals = {}, subs = [], items = [], offConnected = function () {};
    var state = readCache(who) || { ready: false, on: false, open: [], closes: {}, next: 0, classIds: [] };

    function schedule(ms) { clearTimeout(timer); ms = Math.max(1000, ms); due = Date.now() + ms; timer = setTimeout(check, ms); }
    function sooner(ms) { if (Date.now() + ms < due) schedule(ms); }
    // Something changed. If an answer is on its way it may be from before the change: ask again after it.
    function ask() { again = true; if (!inFlight) schedule(300); }

    // A listener works once it has given its first value (a refused one never does).
    function live() {
      var keys = Object.keys(signals);
      return connected && keys.length > 0 && keys.every(function (p) { return signals[p].heard; });
    }
    function classesOf(st) { return !st.on ? [] : opts.classId ? [String(opts.classId)] : st.classIds || []; }
    function follow() {
      if (!listen) return;
      var want = signalPaths(classesOf(state));
      Object.keys(signals).forEach(function (p) {
        if (want.indexOf(p) !== -1) return;
        var off = signals[p].off; delete signals[p];
        try { off(); } catch (e) { /* gone already */ }
      });
      want.forEach(function (p) {
        if (signals[p]) return;
        var s = signals[p] = { heard: false, off: function () {} };
        try {
          s.off = listen(p, function () {
            if (stopped || signals[p] !== s) return;
            if (!s.heard) { s.heard = true; return; }
            ask();
          }) || s.off;
        } catch (e) { /* the POLL_MS check goes on */ }
      });
    }
    function startListening(fn) {
      if (listen || typeof fn !== 'function') return;
      listen = fn;
      try {
        offConnected = listen('.info/connected', function (snap) {
          connected = !!(snap && typeof snap.val === 'function' && snap.val() === true);
          if (!connected && !stopped) sooner(POLL_MS);
        }) || offConnected;
      } catch (e) { /* the POLL_MS check goes on */ }
      follow();
    }

    // Does this answer say something about every item this part of the page asks about? A closed item the server was not asked about
    // is no answer yet: that part waits for the next one instead of showing "closed" for a moment.
    function covers(wanted) {
      return state.ready !== true || state.on !== true || wanted.every(function (i) { return (state.asked || []).indexOf(i) !== -1 || isOpen(state, i); });
    }
    function tell(sub) {
      if (sub.stopped || !(state.ready || state.failed) || !covers(sub.items)) return;
      sub.state = state;
      try { sub.onChange && sub.onChange(state); } catch (e) { if (root.console) console.error(e); }
    }
    function check() {
      if (stopped) return Promise.resolve(state);
      if (inFlight) return inFlight;
      clearTimeout(timer); again = false;
      var asked = items.slice(), liveBefore = live();
      inFlight = Promise.resolve().then(function () { return opts.token(); }).then(function (token) {
        if (!token) throw new Error('not signed in');
        var body = { items: asked };
        if (opts.classId) body.classId = opts.classId;
        return fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body), cache: 'no-store' });
      }).then(function (res) {
        return res.json().then(function (j) { if (!res.ok) throw new Error(j && j.error || 'status ' + res.status); return j; });
      }).then(function (j) {
        if (stopped) return state;
        var shift = Date.now() - (Number(j.now) || Date.now());
        state = { ready: true, failed: false, on: j.on === true, emergency: j.emergency === true, open: j.open || [], closes: j.closes || {},
          next: Number(j.next) ? Number(j.next) + shift : 0, classIds: j.classIds || [], owner: j.owner === true, switch: j.switch || null, asked: asked };
        lastOk = Date.now();
        writeCache(who, state);
        follow();
        // The long wait only after an answer that was asked for with every signal already working: no change can fall in between.
        var wait = liveBefore && live() ? LIVE_MS : POLL_MS;
        if (state.on && state.next) wait = Math.min(wait, state.next - Date.now() + 1500);
        schedule(again ? 300 : wait);
        subs.slice().forEach(tell);
        return state;
      }).catch(function () {
        if (stopped) return state;
        if (!state.ready) { state = Object.assign({}, state, { failed: true }); subs.slice().forEach(tell); }
        schedule(RETRY_MS);
        return state;
      }).then(function (s) { inFlight = null; return s; });
      return inFlight;
    }
    // Back on this tab: ask, unless the signals kept working and the last answer is fresh.
    function onShow() {
      if (document.visibilityState === 'hidden') return;
      if (live() && Date.now() - lastOk < POLL_MS && !(state.next && state.next <= Date.now())) return;
      check();
    }
    document.addEventListener('visibilitychange', onShow);

    return {
      check: check,
      join: function (sub) {
        var fresh = sub.items.filter(function (i) { return items.indexOf(i) === -1; }), first = !subs.length;
        items = items.concat(fresh); subs.push(sub);
        startListening(sub.listen);
        if (state.ready || state.failed) setTimeout(function () { tell(sub); }, 0);
        if (first) check();
        else if (inFlight) inFlight.then(function () { if (!covers(sub.items)) check(); });
        else if (!covers(sub.items)) check();
      },
      leave: function (sub) {
        sub.stopped = true; subs = subs.filter(function (s) { return s !== sub; });
        if (subs.length) return;
        stopped = true; clearTimeout(timer); delete hubs[who];
        document.removeEventListener('visibilitychange', onShow);
        try { offConnected(); } catch (e) { /* gone already */ }
        Object.keys(signals).forEach(function (p) { try { signals[p].off(); } catch (e) { /* gone already */ } });
      }
    };
  }

  function watch(opts) {
    opts = opts || {};
    var who = String(opts.classId || 'me'), hub = hubs[who] || (hubs[who] = hubFor(who, opts));
    var sub = { items: (opts.items || []).map(itemOf), listen: opts.listen, onChange: opts.onChange, stopped: false,
      state: { ready: false, on: false, open: [], closes: {}, next: 0, classIds: [] } };
    hub.join(sub);
    return {
      refresh: function () { return hub.check(); },
      state: function () { return sub.state; },
      stop: function () { if (!sub.stopped) hub.leave(sub); }
    };
  }

  // "until 10:15 am" for a time (ms), New York.
  function untilText(ms) {
    if (!ms) return '';
    try { return 'until ' + new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).toLowerCase(); } catch (e) { return ''; }
  }

  var api = { watch: watch, isOpen: isOpen, closesAt: closesAt, itemOf: itemOf, untilText: untilText, signalPaths: signalPaths, URL: URL_ };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3OneLockClient = api;
})(typeof window !== 'undefined' ? window : globalThis);
