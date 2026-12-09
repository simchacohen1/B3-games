/* Page logic for class-lock-panel.html: one simple panel for the 🔒. Uses the same data and the same teacher function as
   Class Access (B3SiteSettings.updateClassMode / updateClassTimedOpen / setClassLockedGame), so students obey it at once. */
(function () {
  'use strict';
  var api = window.B3SiteSettings, core = window.B3ClassLockPanel;
  var $ = function (id) { return document.getElementById(id); };
  var classId = (new URLSearchParams(location.search).get('class') || '').trim();
  var settings = null, busy = false, msgTimer = 0;
  if ($('fullLink')) $('fullLink').href = 'admin.html?tab=access&class=' + encodeURIComponent(classId);

  function say(text, bad) {
    $('msg').textContent = text; $('msg').style.color = bad ? '#b91c1c' : '#166534';
    clearTimeout(msgTimer); msgTimer = setTimeout(function () { $('msg').textContent = ''; }, 6000);
  }
  function render() {
    if (!settings) return;
    var s = core.summarize(settings, classId, Date.now());
    var box = $('state');
    box.className = 'state ' + (s.open ? 'open' : 'locked');
    box.textContent = '';
    box.appendChild(document.createTextNode(s.headline));
    if (s.detail) { var d = document.createElement('small'); d.textContent = s.detail; box.appendChild(d); }
    $('sched').textContent = s.todayWindows.length ? 'Scheduled locks today: ' + s.todayWindows.join(' · ') : 'No scheduled locks today.';
    $('keepOpen').classList.toggle('hidden', s.state === 'open');
    $('followSchedule').classList.toggle('hidden', s.mode === 'auto' && !s.hasTimedOpen);
    $('lockNow').classList.toggle('hidden', s.state === 'locked-manual');
    var list = $('items'), openMap = {};
    s.openItems.forEach(function (x) { openMap[x.id] = x; });
    list.textContent = '';
    core.ITEMS.forEach(function (it) {
      var on = openMap[it.id];
      var row = document.createElement('div'); row.className = 'item' + (on ? ' on' : ''); row.setAttribute('data-item', it.id);
      var label = document.createElement('span');
      label.appendChild(document.createTextNode(it.icon + ' ' + it.title));
      if (on) { var sm = document.createElement('small'); sm.textContent = on.until ? 'Open until ' + core.clock(on.until) : 'Open'; label.appendChild(sm); }
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = on ? 'alt' : '';
      btn.textContent = on ? 'Close' : 'Open';
      btn.setAttribute('data-act', 'item'); btn.setAttribute('data-id', it.id); btn.setAttribute('data-keep', on ? '0' : '1');
      row.appendChild(label); row.appendChild(btn); list.appendChild(row);
    });
  }
  function run(promise, okText) {
    if (busy) return; busy = true;
    document.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    promise.then(function () { say(okText); }, function (e) { say((e && e.message) || 'That did not save. Please try again.', true); })
      .then(function () { busy = false; document.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); return api.readOnce(); })
      .then(function (s) { settings = s; render(); }, render);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-act]'); if (!b || busy) return;
    var act = b.getAttribute('data-act');
    if (act === 'unlock') { var m = Number(b.getAttribute('data-min')); run(api.updateClassTimedOpen(classId, m), 'Unlocked for ' + m + ' minutes.'); }
    else if (act === 'mode') {
      var mode = b.getAttribute('data-mode');
      run(api.updateClassMode(classId, mode), mode === 'open' ? 'Kept open.' : mode === 'locked' ? 'Locked now.' : 'Back to the schedule.');
    } else if (act === 'item') {
      var keep = b.getAttribute('data-keep') === '1';
      run(api.setClassLockedGame(classId, b.getAttribute('data-id'), keep), keep ? 'Opened for the class.' : 'Closed again.');
    }
  });

  function start(user, authorized) {
    $('signin').classList.toggle('hidden', !!user);
    var ok = !!user && authorized === true;
    $('app').classList.toggle('hidden', !ok);
    if (!ok) return;
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(classId) || ['et', 'wt'].indexOf(classId) < 0) {
      $('app').textContent = 'This panel handles B3 ET and B3 WT. For other classes, use Class Access in the main menu.'; return;
    }
    if (start.unsub) return;
    start.unsub = api.subscribe(function (s) { settings = s; render(); });
    setInterval(render, 20000); // the "open until" line and the schedule move on by themselves
  }
  $('signinBtn').onclick = function () { api.signInWithGoogle().catch(function (e) { say((e && e.message) || 'Sign-in failed.', true); }); };
  api.onAuthStateChanged(function (user, authorized) { start(user, authorized); });
  try { window.parent.postMessage({ type: 'b3-class-lock-panel-ready', classId: classId }, location.origin); } catch (e) {}
})();
