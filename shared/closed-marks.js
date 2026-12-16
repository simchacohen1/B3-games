/*
 * "🔒 Closed" marks: every closed item says so right away, before anybody taps it.
 * The open/closed answer is arcade-open-policy.js, the same rule the page gate (game-gate.js) and the server use. This file only
 * follows the class live and paints the answer; it opens and closes nothing.
 *   • B3ClosedMarks.status(snapshot, id, now)  the pure answer for one item: { open, text } or null when it is not known yet.
 *   • B3ClosedMarks.watch({ db, workspaceId, classId, studentId, onChange })  follows one class live (no reload).
 *   • The student home page says who is looking (window.B3ClosedMarksFor, set in index.html) and its tiles are marked here.
 * Not known yet (still loading, or a read failed) is never shown as "Closed": the page gate still decides when he opens it.
 */
(function (root) {
  'use strict';
  var CLOSED = '🔒 Closed', USED = '🔒 Time used up';
  // Tiles whose id is not the id of the item behind them.
  var TILE_ITEM = {
    'chayus-meter': 'davening', gallery: 'class-gallery', tag: 'class-gallery', 'daily-points': 'student-rewards',
    'chumash-quiz': 'posuk-practice-scroll', 'record-mishnayos': 'posuk-practice-scroll', 'record-mishnayos-quiz': 'posuk-practice-scroll'
  };
  function itemFor(tile) { tile = String(tile || ''); return Object.prototype.hasOwnProperty.call(TILE_ITEM, tile) ? TILE_ITEM[tile] : tile; }
  function labItem(toolId) { return 'lab-' + String(toolId || '').replace(/^lb_/, ''); }
  function policy() {
    if (root.B3ArcadeOpen) return root.B3ArcadeOpen;
    if (typeof require === 'function') { try { return require('../arcade-open-policy.js'); } catch (e) { /* not in node */ } }
    return null;
  }
  // snapshot: { ready, state: { gamesLocked, itemAccess, school }, studentId, usage: { game: seconds },
  //   allow: { locked, ids }  ("Allow now" while the class is locked), overrideOpen(id), liveLesson: true while his class has a lesson }
  function status(snap, id, now) {
    var P = policy();
    if (!P || !snap || !snap.ready) return null;
    now = Number(now) || Date.now();
    var hub = id === 'multiplayer-center', r;
    if (!hub && !P.isKnown(id)) return null;
    if (!hub && P.isTeacherOnly(id)) return { open: false, text: CLOSED };
    if (snap.overrideOpen && snap.overrideOpen(id)) return { open: true, text: '' };
    if (id === 'class-pointer' && snap.liveLesson) return { open: true, text: '' };
    if (snap.allow && snap.allow.locked) {
      var ids = snap.allow.ids || [], let_ = hub ? ids.some(P.isGame) : ids.indexOf(id) > -1;
      return { open: let_, text: let_ ? '' : CLOSED };
    }
    if (hub) r = { open: P.anyGameOpen(snap.state || {}, now) };
    else if (snap.studentId) r = P.evaluateFor(snap.state || {}, id, snap.studentId, (snap.usage || {})[id] || 0, now);
    else r = P.evaluate(snap.state || {}, id, now);
    return { open: r.open === true, text: r.open ? '' : r.reason === 'time-used' ? USED : CLOSED };
  }

  // The school's clock (school-clock.js), never this computer's own: pages that do not have it yet get it here.
  if (root.document && root.document.currentScript && !root.B3SchoolClock) {
    var clockTag = root.document.createElement('script');
    clockTag.src = new URL('../school-clock.js?v=20261215-1', root.document.currentScript.src).href;
    root.document.head.appendChild(clockTag);
  }
  function clock() { return root.B3SchoolClock && root.B3SchoolClock.now ? root.B3SchoolClock.now() : Date.now(); }
  // Scheduled recess (recess-core.js, when this site has it) opens games like the teacher's own "Open".
  function withRecess(state, classId, now) {
    var recess = root.B3StudentLock && root.B3StudentLock.recess ? root.B3StudentLock.recess(classId) : null;
    if (!recess || !root.B3Recess || !root.B3Recess.effective) return state;
    return Object.assign({}, state, { itemAccess: root.B3Recess.effective(state.itemAccess, recess, now, { classId: classId }) });
  }

  function watch(o) {
    var P = policy(), state = {}, usage = {}, good = {}, stops = [], timers = [], stopped = false, usageDay = '', usageStop = null, last = '', begun = false;
    var base = 'multiplayerCenter/workspaces/' + o.workspaceId, cls = base + '/classes/' + o.classId;
    function ready() { return !!(good.gamesLocked && good.itemAccess && good.school); }
    function emit() {
      if (stopped || !begun || !ready()) return;
      var now = clock(), sig = JSON.stringify([state, usage, P.ITEMS.map(function (i) { return api.status(i.id, now).open; })]);
      if (sig === last) return;
      last = sig;
      if (o.onChange) o.onChange(api);
    }
    // A failed read is "not known" (no marks), and it is tried again: a listener that was refused does not come back by itself.
    function listen(path, apply, key) {
      var ref = o.db.ref(path), off = null, gone = false;
      (function start() {
        if (stopped || gone) return;
        var fn = ref.on('value', function (s) { apply(s.val()); if (key) good[key] = true; emit(); },
          function () { if (key) good[key] = false; timers.push(setTimeout(start, 3000)); });
        off = function () { ref.off('value', fn); };
      })();
      return function () { gone = true; if (off) off(); };
    }
    function followUsage() {
      if (!o.studentId) return;
      var day = P.dayKey(clock());
      if (day === usageDay) return;
      usageDay = day; usage = {};
      if (usageStop) usageStop();
      usageStop = listen(cls + '/gameTime/' + day + '/' + o.studentId, function (v) { usage = v || {}; });
    }
    var api = {
      classId: o.classId, ready: ready,
      status: function (id, now) {
        now = now || clock();
        var lock = root.B3StudentLock;
        return status({
          ready: ready(), state: withRecess(state, o.classId, now), studentId: o.studentId, usage: usage,
          allow: o.studentId ? root.B3LockAllow : null, liveLesson: !!(o.studentId && root.ClassPointerLiveClass),
          overrideOpen: o.studentId && lock && lock.overrideOpen ? function (x) { return lock.overrideOpen(x); } : null
        }, id, now);
      },
      stop: function () { stopped = true; stops.forEach(function (f) { f(); }); if (usageStop) usageStop(); timers.forEach(clearTimeout); clearInterval(tick); }
    };
    stops.push(listen(cls + '/gamesLocked', function (v) { state.gamesLocked = v; }, 'gamesLocked'));
    stops.push(listen(cls + '/itemAccess', function (v) { state.itemAccess = v; }, 'itemAccess'));
    stops.push(listen(base + '/schoolDefaults', function (v) { state.school = v || {}; }, 'school'));
    followUsage();
    // Firebase can answer before this function has returned: the first report waits until the caller has the watcher in hand.
    timers.push(setTimeout(function () { begun = true; emit(); }, 0));
    var tick = setInterval(function () { followUsage(); emit(); }, 1000); // a timed opening ends by itself, by the clock
    return api;
  }

  // Puts the mark on one tile, or takes it off. text '' = open. Only our own class and badge are touched.
  function paint(el, text, hint) {
    var badge = el.querySelector(':scope > .b3-closed-badge');
    if (!text) { if (badge) badge.remove(); if (el.classList.contains('b3-closed')) { el.classList.remove('b3-closed'); el.removeAttribute('title'); } return; }
    if (!badge) { badge = el.ownerDocument.createElement('span'); badge.className = 'b3-closed-badge'; el.appendChild(badge); }
    if (badge.textContent !== text) badge.textContent = text;
    if (!el.classList.contains('b3-closed')) el.classList.add('b3-closed');
    if (el.title !== hint) el.title = hint;
  }

  // ---- The student home page ----
  function home(doc) {
    var live = null, key = '', teacher = false;
    function marks() {
      var area = doc.getElementById('gamesArea');
      if (!area) return;
      var hint = teacher ? 'Closed for the boys. You can still open it.' : 'Your teacher has closed this for now.';
      function one(el, id) {
        var s = live && live.status(id), text = s && !s.open ? s.text : '';
        // Switched off for the class (the older switch), or locked in the Locks panel: closed too, with the same mark.
        if (!text && live && (el.classList.contains('activity-closed') || el.hasAttribute('data-teacher-locked'))) text = CLOSED;
        paint(el, text, hint);
      }
      area.querySelectorAll('.game-card').forEach(function (el) {
        var lab = el.getAttribute('data-lab-tool');
        one(el, lab ? labItem(lab) : itemFor(el.getAttribute('data-tile-key') || el.getAttribute('data-game-id')));
      });
      var hw = doc.getElementById('homeworkStudentLink'), files = doc.getElementById('studentSavedFilesLink');
      if (hw) one(hw, 'homework');
      if (files) one(files, 'class-pointer');
    }
    function follow() {
      var who = root.B3ClosedMarksFor ? root.B3ClosedMarksFor() : null, next = who && who.classId ? who.classId + '|' + (who.studentId || '') + '|' + !!who.teacher : '';
      if (next !== key) {
        key = next; teacher = !!(who && who.teacher);
        if (live) live.stop();
        live = next ? watch({ db: who.db, workspaceId: who.workspaceId, classId: who.classId, studentId: teacher ? '' : who.studentId,
          onChange: function () { marks(); root.dispatchEvent(new Event('b3:items-changed')); } }) : null;
      }
      marks();
    }
    // A closed tile does nothing for a boy except a small shake: it already says "Closed". A teacher can open everything.
    doc.addEventListener('click', function (e) {
      var el = e.target.closest && e.target.closest('.b3-closed');
      if (!el || teacher) return;
      marks(); // opened a moment ago? Then this tap opens it.
      if (!el.classList.contains('b3-closed') || el.classList.contains('activity-closed') || el.hasAttribute('data-teacher-locked')) return; // those two answer for themselves
      e.preventDefault(); e.stopPropagation();
      el.classList.remove('b3-closed-shake'); void el.offsetWidth; el.classList.add('b3-closed-shake');
    }, true);
    var area = doc.getElementById('gamesArea');
    new MutationObserver(follow).observe(area, { attributes: true, attributeFilter: ['class'] });
    // A padlock or an older "closed" put on or taken off one tile, and "Allow now": the mark follows at once, not a second later.
    new MutationObserver(marks).observe(area, { subtree: true, attributes: true, attributeFilter: ['data-teacher-locked'] });
    root.addEventListener('b3lock:allow', function () { setTimeout(marks, 0); });
    setInterval(follow, 1000);
    follow();
  }

  var out = { status: status, itemFor: itemFor, labItem: labItem, watch: watch, paint: paint, CLOSED: CLOSED };
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
  root.B3ClosedMarks = out;
  if (root.document && root.document.getElementById('islandMap')) home(root.document);
})(typeof window !== 'undefined' ? window : globalThis);
