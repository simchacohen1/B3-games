/* Class Activities, site owner only: the settings of a mivtza (issue #1683, docs/class-activities-mivtza.md).
 * The server sends and saves them only for the owner and checks everything again. Every act needs the rebbi's approval; that is not a setting.
 * All times are New York time, whatever this computer's clock says. The time helpers are also used by the unit tests (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClassActivitiesMivtza = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  // A moment as "2027-01-18T15:30" in New York, for a date and time box. Nothing chosen = ''.
  function toBox(ms) {
    if (!ms) return '';
    var p = {}; ny.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
  }
  // And back. '' = 0 (not decided). null = a time that does not exist, such as the hour skipped in March.
  function fromBox(text) {
    if (!text) return 0;
    var want = Date.parse(text.slice(0, 16) + 'Z');
    if (isNaN(want)) return null;
    for (var h = 4; h <= 5; h++) if (toBox(want + h * 3600000) === text.slice(0, 16)) return want + h * 3600000;
    return null;
  }
  function words(ms) { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

  /* open({ api, dialog, btn, close, activity, className(id), said(text) }) */
  function open(o) {
    var el = o.api.el, a = o.activity, wait = el('p', { 'class': 'note' }, 'Loading…');
    o.dialog('Mivtza settings', wait, [o.btn('Cancel', 'alt', o.close)]);
    o.api.call({ action: 'mivtzaGet', id: a.id }).then(function (d) {
      var m = d && d.mivtza || null;
      return m ? o.api.call({ action: 'mivtzaTotals', id: a.id }).then(function (t) { return { m: m, t: t }; }) : { m: null, t: null };
    }).then(function (r) { if (wait.isConnected) form(r.m, r.t); }, function (e) {
      if (!wait.isConnected) return;
      wait.className = 'err'; wait.textContent = e.message || 'The settings could not be loaded.';
      wait.parentNode.appendChild(o.btn('Try again', 'alt', function () { open(o); }));
    });

    function form(m, totals) {
      var box = el('div', { 'class': 'mzform' }), had = m && m.classes || {}, err = el('p', { 'class': 'err', role: 'alert' });
      function field(label, node) { var l = el('label', { 'class': 'mzf' }); l.appendChild(el('span', {}, label)); l.appendChild(node); return l; }
      function input(type, value, label, more) { var i = el('input', Object.assign({ type: type, 'aria-label': label }, more || {})); i.value = value; return i; }
      var on = el('input', { type: 'checkbox' }); on.checked = !!(m && m.on);
      var onLine = el('label', { 'class': 'mzon' }); onLine.appendChild(on); onLine.appendChild(document.createTextNode('The mivtza is on'));
      var title = input('text', m ? m.title : a.name, 'Title', { maxlength: '60' }), day = input('date', m && m.day || '', 'Day for the countdown');
      var start = input('datetime-local', toBox(m && m.startAt), 'Start'), send = input('datetime-local', toBox(m && m.submitUntil), 'Last time to send'), check = input('datetime-local', toBox(m && m.reviewUntil), 'Last time to check');
      box.appendChild(onLine);
      box.appendChild(el('p', { 'class': 'note' }, 'It opens for the classes below even while their class is locked. Every act needs the rebbi’s approval before it counts. A rebbi can pause it for his class, and your emergency lock closes it everywhere.'));
      var grid = el('div', { 'class': 'mzgrid' });
      [['Title', title], ['Day for the countdown', day], ['Start (empty: now)', start], ['Last time to send (empty: none)', send], ['Last time to check (empty: none)', check]].forEach(function (x) { grid.appendChild(field(x[0], x[1])); });
      grid.appendChild(el('p', { 'class': 'note mznote' }, 'All times are New York time.')); box.appendChild(grid);
      var rows = el('div', { 'class': 'classes mzclasses', role: 'group', 'aria-label': 'Classes' }), byId = {};
      (totals && totals.classes || []).forEach(function (c) { byId[c.id] = c.approved; });
      (a.classIds || []).slice().sort(function (x, y) { return o.className(x).localeCompare(o.className(y), 'en', { numeric: true }); }).forEach(function (id) {
        var lab = el('label', { 'data-class': id }), cb = el('input', { type: 'checkbox', value: id }), was = had[id];
        cb.checked = !!(was && was.open); lab.appendChild(cb);
        lab.appendChild(document.createTextNode(o.className(id) + (id in byId ? ' · ' + byId[id] + ' approved' : '') + (was && was.open && was.paused ? ' · paused by the rebbi' : '')));
        rows.appendChild(lab);
      });
      var sum = el('b', { role: 'status' });
      function count() { sum.textContent = 'Classes: ' + rows.querySelectorAll('input:checked').length + ' of ' + (a.classIds || []).length + ' chosen' + (totals ? ' · ' + totals.total + ' acts approved in all' : ''); }
      count(); box.addEventListener('change', function () { err.textContent = ''; count(); });
      box.appendChild(sum); box.appendChild(rows);
      box.appendChild(el('p', { 'class': 'note' }, 'To add a class to this list, use "Which classes" first.')); box.appendChild(err);

      function read() {
        var times = [[start, 'Start'], [send, 'Last time to send'], [check, 'Last time to check']].map(function (x) {
          var v = x[0].validity && x[0].validity.badInput ? null : fromBox(x[0].value);
          if (v === null) throw new Error(x[1] + ': choose a real day and time, or empty it.');
          return v;
        });
        var ids = Array.prototype.map.call(rows.querySelectorAll('input:checked'), function (i) { return i.value; });
        if (!title.value.trim()) throw new Error('Give the mivtza a title.');
        if (!ids.length) throw new Error('Choose at least one class.');
        return { action: 'mivtzaSave', id: a.id, on: on.checked, title: title.value.trim(), day: day.value, startAt: times[0], submitUntil: times[1], reviewUntil: times[2], classes: ids };
      }
      function send_(body, back) {
        o.api.call(body).then(function () { o.close(); o.said(body.on ? 'The mivtza is on.' : 'Saved. The mivtza is off.'); }, function (e) { back(); err.textContent = e.message || 'That was not saved.'; });
      }
      function show() { o.dialog('Mivtza settings', box, [o.btn('Cancel', 'alt', o.close), save]); }
      var save = o.btn('Save', '', function () {
        var body; err.textContent = '';
        try { body = read(); } catch (e) { err.textContent = e.message; return; }
        var gone = Object.keys(had).filter(function (c) { return had[c].open && body.classes.indexOf(c) < 0; });
        // One last look before boys' screens change.
        var look = el('div'), names = function (ids) { return ids.map(o.className).join(' · '); };
        if (body.on) {
          look.appendChild(el('b', {}, 'Boys in these classes can open it' + (body.startAt > Date.now() ? ' from ' + words(body.startAt) : ' now') + ' (' + body.classes.length + ')'));
          look.appendChild(el('p', { 'class': 'sharenames' }, names(body.classes)));
          look.appendChild(el('p', { 'class': 'note' }, body.submitUntil ? 'Last time to send: ' + words(body.submitUntil) + '.' : 'There is no last time to send yet.'));
          if (gone.length) { look.appendChild(el('b', {}, 'It closes for')); look.appendChild(el('p', { 'class': 'sharenames' }, names(gone))); }
        } else look.appendChild(el('p', {}, 'The mivtza is closed for every boy, also where Class Activities is open. Everything that was sent and approved is kept.'));
        var go = o.btn(body.on ? 'Turn on' : 'Save as off', '', function () { go.disabled = true; send_(body, show); });
        o.dialog(body.on ? (m && m.on ? 'Save the mivtza?' : 'Turn on the mivtza?') : 'Keep the mivtza off?', look, [o.btn('Back', 'alt', show), go]);
        if (body.on && m && m.on) go.textContent = 'Save';
      });
      show();
    }
  }
  return { open: open, toBox: toBox, fromBox: fromBox };
});
