/* The school schedule bar at the top of the 🔒 "What can the boys use?" panel (multiplayer/center.js puts it above the items).
   One line says what the schedule does right now for this class ("Recess until 10:25 am: games are open" / "Class time
   (Chumash) until 10:15 am: games are closed"), with:
     - "Follows: [B3 ET ▾]"   which class of the Master Schedule this class follows (or "Not on the school schedule")
     - "Whole site follows the schedule" (one tap): in class time every tool closes too, not only the games
     - "Open games until recess" / "Close until recess" (and "Back to the schedule" while one is on)
   A change lasts until the next recess starts; then the schedule takes over again by itself (school-schedule.js).
   Saves only multiplayerCenter/workspaces/<w>/classes/<c>/schedule/{school,site,override}; the database rules check the shape. */
(function (root) {
  'use strict';
  function schoolNow() { return root.B3SchoolClock ? root.B3SchoolClock.now() : new Date().getTime(); }
  // The teacher sees times in their own time zone; the schedule itself is New York time.
  function at(ms) { try { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  // ET and WT are B3's own classes: suggest their Master Schedule class when nothing is chosen yet.
  var SUGGEST = { et: 'b3-et', wt: 'b3-wt' };

  // The words for the bar, from the saved schedule record. Exported for the tests.
  function describe(S, record, now) {
    record = record && typeof record === 'object' ? record : {};
    if (!S || !S.known(record.school)) return { on: false, line: 'This class is not on the school schedule.', sub: 'Choose its class below to open games at recess and close them in class by themselves.' };
    var ph = S.phase(record.school, now), ov = S.activeOverride(record.school, record.override, now);
    var site = record.site === true, line, sub = '';
    if (ph.phase === 'free') line = 'No school today: everything is open.';
    else if (ph.phase === 'recess') line = ph.label + ' until ' + at(ph.until) + ': games are open.';
    else if (ph.phase === 'off') line = 'School is out: everything is open.';
    else line = 'Class time' + (ph.label && ph.label !== 'Class time' ? ' (' + ph.label + ')' : '') + ' until ' + at(ph.until) + ': ' + (site ? 'everything is closed.' : 'games are closed.');
    if (ov && ph.phase !== 'free') sub = 'You ' + (ov.state === 'open' ? 'opened ' : 'closed ') + (ov.scope === 'all' ? 'everything' : 'the games') + ' until ' + at(ov.until) + '. Then the schedule takes over.';
    else if (ph.phase !== 'free') { var next = S.nextRecessStart(record.school, now); sub = next ? 'Next recess: ' + new Date(next).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '.' : ''; }
    return { on: true, phase: ph.phase, line: line, sub: sub, override: ov, site: site };
  }

  function create(db, wid, classId) {
    var S = root.B3SchoolSchedule;
    if (!S || !db || !/^[A-Za-z0-9_-]{1,100}$/.test(String(classId || '')) || !/^[A-Za-z0-9_-]{1,100}$/.test(String(wid || ''))) return null;
    var ref = db.ref('multiplayerCenter/workspaces/' + wid + '/classes/' + classId + '/schedule');
    var record = null, busy = false;
    var wrap = document.createElement('div');
    wrap.id = 'schoolScheduleBar';
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:4px 16px 0;padding:10px 14px;border-radius:16px;border:2px solid #93c5fd;background:#eff6ff';
    var text = document.createElement('div'); text.style.cssText = 'flex:1 1 300px;min-width:0';
    var line = document.createElement('strong'); line.id = 'schoolScheduleState'; line.setAttribute('role', 'status'); line.setAttribute('aria-live', 'polite');
    line.style.cssText = 'display:block;font-size:19px;line-height:1.2';
    var sub = document.createElement('span'); sub.id = 'schoolScheduleSub'; sub.style.cssText = 'display:block;font-weight:700;font-size:14px;color:#334155';
    var msg = document.createElement('span'); msg.setAttribute('role', 'status'); msg.style.cssText = 'display:block;font-size:13px;color:#475569';
    text.append(line, sub, msg);
    var controls = document.createElement('span'); controls.style.cssText = 'display:inline-flex;flex-wrap:wrap;gap:8px;align-items:center';
    var pick = document.createElement('select'); pick.id = 'schoolSchedulePick'; pick.setAttribute('aria-label', 'Which class of the school schedule this class follows');
    pick.style.cssText = 'font-size:15px;font-weight:700;padding:6px 8px;border-radius:10px;border:1px solid #94a3b8';
    [['', 'Not on the school schedule']].concat(S.keys().map(function (k) { return [k, S.name(k)]; })).forEach(function (o) {
      var opt = document.createElement('option'); opt.value = o[0]; opt.textContent = o[0] ? 'Follows ' + o[1] : o[1]; pick.appendChild(opt);
    });
    var siteLabel = document.createElement('label'); siteLabel.style.cssText = 'display:inline-flex;gap:6px;align-items:center;font-weight:800;font-size:15px';
    var site = document.createElement('input'); site.type = 'checkbox'; site.id = 'schoolScheduleSite';
    siteLabel.append(site, document.createTextNode('Whole site follows the schedule'));
    function pill(id, bg, label, fn) {
      var b = document.createElement('button'); b.id = id; b.type = 'button'; b.textContent = label;
      b.style.cssText = 'border:0;border-radius:14px;font-size:16px;font-weight:800;padding:8px 14px;color:#fff;cursor:pointer;background:' + bg;
      b.addEventListener('click', fn); return b;
    }
    var openBtn = pill('schoolScheduleOpen', '#16a34a', 'Open games until recess', function () { setOverride('open', 'games'); });
    var closeBtn = pill('schoolScheduleClose', '#dc2626', 'Close until recess', function () { setOverride('closed', site.checked ? 'all' : 'games'); });
    var backBtn = pill('schoolScheduleBack', '#1d4ed8', 'Back to the schedule', function () { save(ref.child('override').remove(), 'Back on the schedule.'); });
    controls.append(pick, siteLabel, openBtn, closeBtn, backBtn);
    wrap.append(text, controls);

    function save(promise, ok) {
      busy = true; render(); msg.textContent = 'Saving…'; msg.style.color = '#475569';
      promise.then(function () { busy = false; msg.textContent = ok; msg.style.color = '#166534'; render(); },
        function (e) { busy = false; msg.textContent = /permission/i.test(String(e && (e.code || e.message))) ? 'Your account cannot change this class yet.' : 'That did not save. Please try again.'; msg.style.color = '#b91c1c'; render(); });
    }
    function setOverride(state, scope) {
      var key = record && record.school;
      if (!S.known(key)) return;
      var value; try { value = S.makeOverride(key, state, scope, schoolNow()); } catch (e) { msg.textContent = e.message; return; }
      save(ref.child('override').set(value), state === 'open' ? 'Open until ' + at(value.until) + '.' : 'Closed until ' + at(value.until) + '.');
    }
    pick.addEventListener('change', function () {
      var v = pick.value;
      save(v ? ref.child('school').set(v) : ref.update({ school: null, site: null, override: null }), v ? 'This class now follows ' + S.name(v) + '.' : 'This class is off the school schedule.');
    });
    site.addEventListener('change', function () { save(ref.child('site').set(site.checked), site.checked ? 'The whole site follows the schedule.' : 'Only the games follow the schedule.'); });

    function render() {
      var r = record || {}, d = describe(S, r, schoolNow());
      line.textContent = d.line; sub.textContent = d.sub;
      pick.value = S.known(r.school) ? r.school : '';
      if (!pick.value && SUGGEST[classId] && pick.options[0]) pick.options[0].textContent = 'Not on the school schedule (choose ' + S.name(SUGGEST[classId]) + ')';
      site.checked = r.site === true;
      var free = d.phase === 'free', cls = d.phase === 'class';
      siteLabel.hidden = !d.on;
      openBtn.hidden = !d.on || free || !cls || !!d.override;
      closeBtn.hidden = !d.on || free || !!d.override;
      closeBtn.textContent = d.phase === 'off' ? 'Close until next recess' : 'Close until recess';
      backBtn.hidden = !d.override || free;
      [pick, site, openBtn, closeBtn, backBtn].forEach(function (b) { b.disabled = busy; });
      // While the class follows the schedule the old whole-class lock banner is hidden: the schedule decides, not that lock.
      var oldBar = document.getElementById('classLockBar'); if (oldBar) oldBar.style.display = d.on ? 'none' : 'flex';
      wrap.style.background = !d.on ? '#f8fafc' : d.phase === 'class' ? '#fef2f2' : '#f0fdf4';
      wrap.style.borderColor = !d.on ? '#cbd5e1' : d.phase === 'class' ? '#fca5a5' : '#86efac';
    }
    ref.on('value', function (snap) { record = snap.val(); render(); }, function () { line.textContent = 'The school schedule could not be read for this class.'; });
    var timer = setInterval(render, 20000);
    render();
    wrap.destroy = function () { clearInterval(timer); ref.off(); };
    // Is this class on the school schedule? (center.js then hides the old lock banner: the schedule decides instead.)
    wrap.followsSchedule = function () { return !!(record && S.known(record.school)); };
    return wrap;
  }

  var api = { create: create, describe: describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3SchoolScheduleBar = api;
})(typeof window !== 'undefined' ? window : globalThis);
