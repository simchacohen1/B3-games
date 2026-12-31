/* The mivtza page (issue #1683): the one activity the server names for this boy's class, in the same locked frame as view.html.
 * It is closed at once when the server says so (hidden, paused, taken off, emergency lock). A lost connection only covers it. */
(function () {
  'use strict';
  var core = window.B3TeacherAddons, api = window.ClassActivitiesApi, CHECK_MS = 4000, MAX_LOST = 5;
  var $ = function (id) { return document.getElementById(id); };
  var frame = null, id = '', parts = [], progress = null, use = null, lost = 0, timer = null, closed = false;
  function say(text, again) { $('msgText').textContent = text; $('again').hidden = !again; $('msg').hidden = !text; }
  $('again').addEventListener('click', function () { location.reload(); });
  function cover(on) {
    if (!frame || frame.hasAttribute('inert') === on) return;
    if (on) frame.setAttribute('inert', ''); else frame.removeAttribute('inert');
    say(on ? 'Connection lost. Trying to reconnect…' : '', on);
  }
  function close() {
    if (closed) return; closed = true;
    clearTimeout(timer);
    parts.splice(0).forEach(function (p) { p.detach(); });
    if (frame) frame.remove();
    say('The mivtza is closed right now.');
  }
  function check() {
    if (closed || !frame) return;
    clearTimeout(timer);
    api.call({ action: 'check', id: id }).then(function (d) { lost = 0; if (d && d.open === false) close(); else cover(false); }, function (e) {
      if (e && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) { close(); return; }
      if (++lost >= MAX_LOST) cover(true);
    }).then(function () { if (!closed) { clearTimeout(timer); timer = setTimeout(check, CHECK_MS); } });
  }
  function boy() {
    return api.waitForUser().then(function (u) { return u ? u.getIdTokenResult() : null; }).then(function (t) { var c = t && t.claims || {}; return c.b3StudentRole === 'student' && c.b3ClassId && c.b3StudentId ? c : null; });
  }
  window.B3BeforeLeave = function () { return Promise.all([progress && progress.flush(), use && use.flush()]); };

  boy().then(function (c) {
    if (!c) { say('Please sign in on the home page first.'); return null; }
    return api.call({ action: 'mivtza' }).then(function (d) {
      var m = d && d.mivtza;
      if (!m || !core.validId(m.id)) { say('The mivtza is closed right now.'); return null; }
      id = m.id;
      return api.call({ action: 'open', id: id }).then(function (data) {
        // The address must be the add-ons address, this activity, with the short pass; never anything else.
        var u = new URL(data.url);
        if (core.ALLOWED_HOSTS.indexOf(u.origin) < 0 || u.pathname !== '/a/' + id + '/' || !/^[0-9a-z]{9}[A-Za-z0-9_-]{20,64}$/.test(u.searchParams.get('t') || '') || u.hash) throw new Error('The mivtza could not be opened.');
        $('title').textContent = m.title; $('icon').textContent = m.icon || ''; document.title = m.title + ' · SOLS';
        frame = document.createElement('iframe');
        frame.setAttribute('sandbox', core.SANDBOX); // first: no same-origin, no top navigation, no popups
        frame.setAttribute('referrerpolicy', 'no-referrer'); frame.setAttribute('allow', ''); frame.setAttribute('title', m.title);
        frame.addEventListener('load', function () { say(''); }, { once: true });
        frame.src = u.href; $('stage').appendChild(frame);
        var saved = firebase.database().ref('classActivityProgress/' + (window.B3_WORKSPACE_ID || 'b3-2026') + '/' + c.b3ClassId + '/' + id + '/' + c.b3StudentId);
        progress = window.ClassActivitiesProgress.attach({ frame: frame, win: window, readOnly: false, warn: function (t) { console.warn(t); },
          load: function () { return saved.once('value').then(function (s) { var v = s && s.val(); return v && typeof v.state === 'string' ? v.state : null; }); },
          save: function (json, size) { return saved.set({ state: json, size: size, at: firebase.database.ServerValue.TIMESTAMP }); } });
        use = window.ClassActivitiesUse.attach({ frame: frame, win: window, send: function (x) { return api.call({ action: 'use', id: id, secs: x.secs, done: x.done === true }, true); } });
        parts = [progress, use, window.ClassActivitiesApproval.attach({ frame: frame, win: window, preview: false, call: function (b) { b.id = id; return api.call(b); } })];
        timer = setTimeout(check, CHECK_MS);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
        window.addEventListener('focus', check);
        window.addEventListener('pageshow', function (e) { if (e.persisted) check(); });
      });
    });
  }).catch(function (e) { say(e.message || 'The mivtza could not be opened.', !(e.status >= 400 && e.status < 500)); });
})();
