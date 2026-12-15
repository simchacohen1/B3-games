/*
 * "Recess times" inside the 🔒 "What can the boys use?" panel (multiplayer/center.js): a teacher sets the weekly times when the
 * games and tools he picks open by themselves for his class, and close again. New York school time. The rules are in
 * recess-core.js; saving goes through the studentLocks function, which checks that he teaches this class.
 */
(function (root) {
  'use strict';
  var WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var CSS = '.rc{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;color:#0f172a}'
    + '.rc-head{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid #dbe4f0}.rc-head strong{font-size:20px}.rc-head span{color:#475569;font-size:14px;flex:1;min-width:0}'
    + '.rc button{font:inherit;font-weight:700;cursor:pointer;border-radius:10px;border:1px solid #94a3b8;background:#fff;color:#0f172a;padding:6px 12px}.rc button:disabled{opacity:.5;cursor:default}'
    + '.rc button:focus-visible,.rc input:focus-visible{outline:3px solid #1d4ed8;outline-offset:1px}'
    + '.rc .rc-main{background:#15803d;border-color:#15803d;color:#fff}.rc .rc-danger{color:#b91c1c;border-color:#fca5a5}'
    + '.rc-body{display:grid;grid-template-columns:230px minmax(0,1fr);flex:1 1 auto;min-height:0}'
    + '.rc-list{overflow:auto;padding:10px;background:#f1f5fb;border-right:1px solid #dbe4f0;display:flex;flex-direction:column;gap:8px}'
    + '.rc .rc-card{text-align:left;padding:8px 10px;border-color:#d4deec;font-weight:400;font-size:14px;line-height:1.35}.rc .rc-card b{display:block;font-size:16px}.rc .rc-card[aria-pressed=true]{border-color:#15803d;box-shadow:0 0 0 2px #86efac}.rc-card .rc-on{color:#15803d;font-weight:700}'
    + '.rc-form{display:flex;flex-direction:column;gap:8px;min-height:0;padding:10px 16px}.rc-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.rc-row label{font-weight:700;font-size:14px;display:inline-flex;align-items:center;gap:6px}'
    + '.rc input[type=text],.rc input[type=time]{font:inherit;font-size:16px;padding:5px 8px;border:1px solid #94a3b8;border-radius:8px;background:#fff;color:#0f172a}.rc input[type=text]{width:150px}'
    + '.rc .rc-day{padding:5px 10px;min-width:50px}.rc .rc-day[aria-pressed=true]{background:#15803d;border-color:#15803d;color:#fff}'
    + '.rc-items{flex:1 1 120px;min-height:90px;overflow:auto;border:1px solid #dbe4f0;border-radius:10px;padding:8px 10px}.rc-items h4{margin:4px 0;font-size:15px;display:flex;align-items:center;gap:10px}.rc-items h4 button{font-size:13px;padding:2px 10px}'
    + '.rc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:2px 10px;margin-bottom:8px}.rc-grid label{display:flex;align-items:center;gap:7px;font-size:14px;padding:3px 0}.rc-grid input{width:17px;height:17px;flex:none}'
    + '.rc-warn{background:#fffbeb;border:1px solid #fcd34d;color:#78350f;border-radius:8px;padding:5px 10px;font-size:14px}.rc-warn[hidden]{display:none}'
    + '.rc-foot{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 16px;border-top:1px solid #dbe4f0}.rc-status{flex:1;min-width:160px;font-size:14px;font-weight:700;color:#166534}.rc-status.bad{color:#b91c1c}'
    + '.rc-empty{color:#475569;font-size:15px;margin:auto;max-width:360px;text-align:center}'
    + '@media(max-width:700px){.rc{overflow:auto}.rc-body{display:block;flex:none}.rc-list{border-right:0}.rc-items{max-height:50vh}}';
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  // o: { core, className, sections:[{name, items:[{id,name}]}], now(), recess(), warn(window) -> text, save(windows, basedOn) -> Promise, back() }
  function create(o) {
    var core = o.core, box = el('div', 'rc'), list = [], pick = -1, basedOn = 0, dirty = false, busy = false, message = '', bad = false;
    box.id = 'recessEditor';
    if (!document.getElementById('rcStyle')) { var st = el('style', '', CSS); st.id = 'rcStyle'; document.head.appendChild(st); }
    function load() {
      var saved = o.recess() || {};
      list = core.windowsOf(saved).map(function (w) { return { label: w.label, days: w.days.slice(), start: w.start, end: w.end, items: w.items.slice() }; });
      basedOn = Number(saved.updatedAt) || 0; dirty = false;
      if (pick >= list.length || pick < 0) pick = list.length ? 0 : -1;
    }
    function touched() { dirty = true; message = ''; paintFoot(); paintList(); paintWarn(); }
    var side = el('div', 'rc-list'), form = el('div', 'rc-form'), warn = el('div', 'rc-warn'), status = el('span', 'rc-status'), saveBtn, undoBtn, backBtn;
    status.setAttribute('role', 'status');
    function paintList() {
      var onNow = dirty ? [] : core.onNow(o.recess(), o.now()).map(function (w) { return w.id; });
      var top = side.scrollTop;
      side.replaceChildren();
      list.forEach(function (w, i) {
        var c = button('', 'rc-card', function () { pick = i; draw(); });
        c.setAttribute('aria-pressed', i === pick ? 'true' : 'false');
        c.append(el('b', '', w.label || 'Recess'), el('div', '', core.daysText(w.days) || 'No days yet'),
          el('div', '', (core.timeText(w.start) || '?') + ' – ' + (core.timeText(w.end) || '?')), el('div', '', w.items.length + (w.items.length === 1 ? ' thing opens' : ' things open')));
        if (onNow.indexOf('r' + (i + 1)) >= 0) c.appendChild(el('div', 'rc-on', 'On right now'));
        side.appendChild(c);
      });
      var add = button('+ Add a recess', '', function () {
        // A second one starts with the same games: usually only the days or times differ (Friday).
        var last = list[list.length - 1];
        list.push(last ? { label: last.label, days: [], start: last.start, end: last.end, items: last.items.slice() }
          : { label: 'Lunch', days: ['mon', 'tue', 'wed', 'thu'], start: '12:00', end: '12:45', items: [] });
        pick = list.length - 1; touched(); draw();
      });
      add.id = 'recessAdd'; add.disabled = busy || list.length >= core.MAX_WINDOWS;
      side.appendChild(add); side.scrollTop = top;
    }
    function paintWarn() { var t = pick >= 0 ? o.warn(list[pick]) : ''; warn.textContent = t; warn.hidden = !t; }
    function paintFoot() {
      saveBtn.disabled = busy || !dirty; undoBtn.hidden = !dirty; undoBtn.disabled = busy; backBtn.disabled = busy;
      status.textContent = message || (dirty ? 'Not saved yet.' : ''); status.className = 'rc-status' + (bad && message ? ' bad' : '');
    }
    function drawForm() {
      form.replaceChildren();
      var w = list[pick];
      if (!w) { form.appendChild(el('p', 'rc-empty', 'No recess times yet. Press “Add a recess” to choose the days, the time and what opens by itself.')); return; }
      var row = el('div', 'rc-row'), name = el('input'), from = el('input'), to = el('input');
      name.type = 'text'; name.maxLength = 40; name.value = w.label; name.id = 'recessName';
      from.type = to.type = 'time'; from.value = w.start; to.value = w.end; from.id = 'recessStart'; to.id = 'recessEnd';
      [['Name', name, 'label'], ['Opens', from, 'start'], ['Closes', to, 'end']].forEach(function (x) {
        var l = el('label', '', x[0]); l.appendChild(x[1]); row.appendChild(l);
        x[1].addEventListener('input', function () { w[x[2]] = x[1].value; touched(); });
      });
      var del = button('Delete', 'rc-danger', function () { list.splice(pick, 1); pick = Math.min(pick, list.length - 1); touched(); draw(); });
      del.id = 'recessDelete'; del.setAttribute('aria-label', 'Delete ' + (w.label || 'this recess')); row.appendChild(del);
      var days = el('div', 'rc-row'); days.setAttribute('role', 'group'); days.setAttribute('aria-label', 'Days');
      WEEK.forEach(function (d) {
        var b = button(core.DAY_SHORT[d], 'rc-day', function () {
          var at = w.days.indexOf(d); if (at >= 0) w.days.splice(at, 1); else w.days.push(d);
          b.setAttribute('aria-pressed', at < 0 ? 'true' : 'false'); touched();
        });
        b.setAttribute('data-day', d); b.setAttribute('aria-pressed', w.days.indexOf(d) >= 0 ? 'true' : 'false'); days.appendChild(b);
      });
      var items = el('div', 'rc-items');
      o.sections.forEach(function (sec) {
        var h = el('h4', '', sec.name), grid = el('div', 'rc-grid'), boxes = [];
        var all = button('', '', function () {
          var on = boxes.some(function (c) { return !c.checked; });
          boxes.forEach(function (c) { if (c.checked !== on) { c.checked = on; set(c.value, on); } });
          touched(); label();
        });
        function set(id, on) { var at = w.items.indexOf(id); if (on && at < 0) w.items.push(id); if (!on && at >= 0) w.items.splice(at, 1); }
        function label() { all.textContent = boxes.some(function (c) { return !c.checked; }) ? 'Pick all' : 'Clear'; all.setAttribute('aria-label', all.textContent + ' ' + sec.name); }
        sec.items.forEach(function (item) {
          var l = el('label'), c = el('input'); c.type = 'checkbox'; c.value = item.id; c.checked = w.items.indexOf(item.id) >= 0;
          c.addEventListener('change', function () { set(item.id, c.checked); touched(); label(); });
          boxes.push(c); l.append(c, el('span', '', item.name)); grid.appendChild(l);
        });
        label(); h.appendChild(all); items.append(h, grid);
      });
      form.append(row, days, warn, items);
    }
    function draw() { paintList(); drawForm(); paintWarn(); paintFoot(); }
    var head = el('div', 'rc-head');
    backBtn = button('← Back', '', function () { if (!dirty || root.confirm('Leave without saving the recess times?')) o.back(); });
    backBtn.id = 'recessBack';
    head.append(backBtn, el('strong', '', 'Recess times'), el('span', '', 'What you pick opens and closes by itself' + (o.className ? ' for ' + o.className : '') + ', every week. New York time.'));
    var body = el('div', 'rc-body'), foot = el('div', 'rc-foot'); body.append(side, form); foot.setAttribute('data-bug-avoid', '');   // Report a bug never sits on this bar
    saveBtn = button('Save', 'rc-main', function () {
      var clean; message = '';
      // Checked here first, so a mistake is named at once and the recess it is in is shown.
      for (var i = 0; i < list.length; i++) {
        try { core.normalize([list[i]], o.policy); } catch (e) { bad = true; message = e.message; pick = i; draw(); return; }
      }
      clean = list; busy = true; paintFoot(); paintList();
      o.save(clean, basedOn).then(function (r) { basedOn = Number(r && r.updatedAt) || basedOn; dirty = false; bad = false; message = 'Saved.'; },
        function (e) { bad = true; message = (e && e.message) || 'That did not save. Please try again.'; })
        .then(function () { busy = false; paintFoot(); paintList(); });
    });
    saveBtn.id = 'recessSave';
    undoBtn = button('Undo changes', '', function () { message = ''; load(); draw(); });
    undoBtn.id = 'recessUndo';
    foot.append(status, undoBtn, saveBtn);
    box.append(head, body, foot);
    load(); draw();
    // New data from the server: shown, unless the teacher is in the middle of a change (the server refuses to overwrite the newer one).
    box.refresh = function () { if (dirty || busy) return; load(); draw(); };
    return box;
  }
  root.B3RecessEditor = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
