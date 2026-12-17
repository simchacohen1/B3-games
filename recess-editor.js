/*
 * The Recess tab of the Class times page. All games open by themselves at recess, with nothing to set up: here a teacher can keep
 * single games closed, let tools open too, and add a recess time of his own. The first card is the breaks between the class times; it
 * is always there. New York school time. The rules are in recess-core.js; saving goes through the studentLocks function, which checks
 * that he teaches this class.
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
    + '.rc-gaps{font-size:14px;font-weight:700}.rc-gaps[hidden]{display:none}.rc .rc-gap{padding:4px 10px;font-size:14px}.rc .rc-gap[aria-pressed=true]{background:#15803d;border-color:#15803d;color:#fff}'
    + '.rc-when{margin:0;font-size:14px;line-height:1.45}.rc-when b{font-size:16px}.rc-when span{display:block}'
    + '.rc-empty{color:#475569;font-size:15px;margin:auto;max-width:360px;text-align:center}'
    + '@media(max-width:700px){.rc{overflow:auto}.rc-body{display:block;flex:none}.rc-list{border-right:0}.rc-items{max-height:50vh}}';
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  // hidden(id): the owner switched it off for the whole school: not shown or counted, but a saved pick is kept for when it is on again.
  // o: { core, className, hidden, sections:[{name, items:[{id,name}]}], now(), recess(), times() -> the class times by day, row() -> what class-day.js needs, save({ between, breaks }, basedOn) -> Promise }
  // list[0] = the breaks between classes ({ between: true, closed, items }), then the recess times he added (breaks b1, b2, ..).
  // closed = games kept closed, items = tools that open too.
  function create(o) {
    var core = o.core, box = el('div', 'rc'), list = [], pick = -1, basedOn = 0, dirty = false, edits = 0, busy = false, message = '', bad = false;
    box.id = 'recessEditor';
    if (!document.getElementById('rcStyle')) { var st = el('style', '', CSS); st.id = 'rcStyle'; document.head.appendChild(st); }
    function load() {
      var saved = o.recess() || {};
      var between = core.betweenOf(saved);
      list = [{ between: true, closed: between.closed.slice(), items: between.items.slice() }].concat(core.breaksOf(saved).map(function (w) { return { label: w.label, days: w.days.slice(), start: w.start, end: w.end, closed: w.closed.slice(), items: w.items.slice() }; }));
      basedOn = Number(saved.updatedAt) || 0; dirty = false;
      // A class that does not keep to class times starts on its own recess time, if it has one.
      if (pick < 0) pick = list.length > 1 && !keeps() ? 1 : 0;
      if (pick >= list.length) pick = 0;
    }
    function keeps() { return !o.row || core.keepsTimes(o.row()); }
    function things(w) {
      var shown = core.opens(w).filter(function (id) { return !o.hidden || !o.hidden(id); }), n = shown.filter(core.isGame).length, t = shown.length - n;
      return (!w.closed.length ? 'All games open' : n ? n + (n === 1 ? ' game opens' : ' games open') : 'Games stay closed') + (t ? ', and ' + t + (t === 1 ? ' tool' : ' tools') : '');
    }
    // The breaks of the class times in words: ['Mon–Thu: 10:17 am – 10:25 am, ...', 'Fri: ...'].
    function gapLines() {
      var groups = [];
      WEEK.forEach(function (d) {
        var text = core.gaps(o.times(), [d]).map(function (g) { return core.timeText(g.start) + ' – ' + core.timeText(g.end); }).join(', ');
        if (!text) return;
        var same = groups.filter(function (g) { return g.text === text; })[0];
        if (same) same.days.push(d); else groups.push({ text: text, days: [d] });
      });
      return groups.map(function (g) { return core.daysText(g.days) + ': ' + g.text; });
    }
    function touched() { dirty = true; edits += 1; message = ''; paintFoot(); paintList(); paintWarn(); }
    var side = el('div', 'rc-list'), form = el('div', 'rc-form'), warn = el('div', 'rc-warn'), status = el('span', 'rc-status'), gapRow = el('div', 'rc-row rc-gaps'), saveBtn, undoBtn;
    status.setAttribute('role', 'status');
    function paintList() {
      var onNow = dirty || !o.row ? [] : core.onNow(o.recess(), o.now(), o.row()).map(function (w) { return w.id; });
      var top = side.scrollTop;
      side.replaceChildren();
      list.forEach(function (w, i) {
        var c = button('', 'rc-card', function () { pick = i; draw(); });
        c.setAttribute('aria-pressed', i === pick ? 'true' : 'false');
        if (w.between) c.append(el('b', '', 'Between classes'), el('div', '', keeps() ? (gapLines().length ? 'Every break of 10 minutes or more' : 'No break of 10 minutes or more') : 'Off until you choose Keep to schedule'), el('div', '', things(w)));
        else c.append(el('b', '', w.label || 'Recess'), el('div', '', core.daysText(w.days) || 'No days yet'),
          el('div', '', (core.timeText(w.start) || '?') + ' – ' + (core.timeText(w.end) || '?')), el('div', '', things(w)));
        c.setAttribute('data-recess', w.between ? 'between' : 'b' + i);
        if (onNow.indexOf(w.between ? 'between' : 'b' + i) >= 0) c.appendChild(el('div', 'rc-on', 'On right now'));
        side.appendChild(c);
      });
      var add = button('+ Add a recess time', '', function () {
        // A new one starts with the same choices: usually only the days or times differ (Friday).
        var last = list[list.length - 1];
        list.push(last.between ? { label: 'Lunch', days: ['mon', 'tue', 'wed', 'thu'], start: '12:00', end: '12:45', closed: last.closed.slice(), items: last.items.slice() }
          : { label: last.label, days: [], start: last.start, end: last.end, closed: last.closed.slice(), items: last.items.slice() });
        pick = list.length - 1; touched(); draw();
      });
      add.id = 'recessAdd'; add.disabled = busy || list.length > core.MAX_BREAKS;
      side.appendChild(add); side.scrollTop = top;
    }
    // Part of it in a class time: said plainly. It stays closed then, unless the class does not keep to its class times yet.
    function paintWarn() {
      var w = list[pick], days = w && !w.between ? core.inClass(w, o.times()) : [];
      warn.hidden = !days.length;
      warn.textContent = days.length ? 'Part of this is during class time on ' + core.daysText(days) + (!o.row || core.keepsTimes(o.row()) ? '. It stays closed until that class is over.' : '. It opens anyway, until you choose Keep to schedule on Teacher Home.') : '';
      paintGaps();
    }
    // One tap for a break between two class times that all of the chosen days have.
    function paintGaps() {
      var w = list[pick], found = w && !w.between ? core.gaps(o.times(), w.days) : [];
      gapRow.replaceChildren(); gapRow.hidden = !found.length;
      if (!found.length) return;
      gapRow.appendChild(el('span', '', 'Between classes:'));
      found.forEach(function (g) {
        var b = button(core.timeText(g.start) + ' – ' + core.timeText(g.end), 'rc-gap', function () { w.start = g.start; w.end = g.end; touched(); drawForm(); });
        b.setAttribute('data-gap', g.start + '-' + g.end); b.setAttribute('aria-pressed', w.start === g.start && w.end === g.end ? 'true' : 'false');
        gapRow.appendChild(b);
      });
    }
    function paintFoot() {
      saveBtn.disabled = busy || !dirty; undoBtn.hidden = !dirty; undoBtn.disabled = busy;
      status.textContent = message || (dirty ? 'Not saved yet.' : ''); status.className = 'rc-status' + (bad && message ? ' bad' : '');
    }
    function drawForm() {
      form.replaceChildren();
      var w = list[pick];
      if (w.between) {
        var when = el('p', 'rc-when'), lines = gapLines(); when.id = 'recessBetween';
        when.append(el('b', '', 'The breaks between this class’s class times'));
        if (!keeps()) when.append(el('span', '', 'Off for now. They start when you choose Keep to schedule on Teacher Home.'));
        else if (!lines.length) when.append(el('span', '', 'There is no break of 10 minutes or more between two class times on the same day. You can change them under Class times.'));
        lines.forEach(function (t) { when.append(el('span', '', t)); });
        form.append(when, itemsBox(w)); return;
      }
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
      form.append(row, days, gapRow, warn, itemsBox(w));
    }
    // Games are ticked unless he keeps them closed; tools only when he picked them.
    function itemsBox(w) {
      var items = el('div', 'rc-items');
      function isOn(id) { return core.isGame(id) ? w.closed.indexOf(id) < 0 : w.items.indexOf(id) >= 0; }
      o.sections.forEach(function (sec) {
        var h = el('h4', '', sec.name), grid = el('div', 'rc-grid'), boxes = [];
        var all = button('', '', function () {
          var on = boxes.some(function (c) { return !c.checked; });
          boxes.forEach(function (c) { if (c.checked !== on) { c.checked = on; set(c.value, on); } });
          touched(); label();
        });
        function set(id, on) { var game = core.isGame(id), to = game ? w.closed : w.items, at = to.indexOf(id), put = game ? !on : on; if (put && at < 0) to.push(id); if (!put && at >= 0) to.splice(at, 1); }
        function label() { all.textContent = boxes.some(function (c) { return !c.checked; }) ? 'Open all' : 'Close all'; all.setAttribute('aria-label', all.textContent + ' ' + sec.name); }
        sec.items.forEach(function (item) {
          var l = el('label'), c = el('input'); c.type = 'checkbox'; c.value = item.id; c.checked = isOn(item.id);
          c.addEventListener('change', function () { set(item.id, c.checked); touched(); label(); });
          boxes.push(c); l.append(c, el('span', '', item.name)); grid.appendChild(l);
        });
        label(); h.appendChild(all); items.append(h, grid);
      });
      return items;
    }
    function draw() { paintList(); drawForm(); paintWarn(); paintFoot(); }
    var head = el('div', 'rc-head');
    head.append(el('span', '', 'At recess all games open by themselves and close again at the end. You don’t have to set anything. Untick a game to keep it closed at recess; tick a tool to open it too. New York time.'));
    var body = el('div', 'rc-body'), foot = el('div', 'rc-foot'); body.append(side, form); foot.setAttribute('data-bug-avoid', '');   // Report a bug never sits on this bar
    saveBtn = button('Save', 'rc-main', function () {
      var clean; message = '';
      // Checked here first, so a mistake is named at once and the recess it is in is shown.
      for (var i = 1; i < list.length; i++) {
        try { core.normalize([list[i]], o.policy); } catch (e) { bad = true; message = e.message; pick = i; draw(); return; }
      }
      clean = { between: { closed: list[0].closed, items: list[0].items }, breaks: list.slice(1) }; var sent = edits; busy = true; paintFoot(); paintList();
      o.save(clean, basedOn).then(function (r) { basedOn = Number(r && r.updatedAt) || basedOn; bad = false;
          // Something changed while it was saving: that is not saved yet, so Save stays on.
          if (edits === sent) { dirty = false; message = 'Saved.'; } else message = ''; },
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
    box.dirty = function () { return dirty; };
    box.refresh = function () { if (dirty || busy) return; load(); draw(); };
    return box;
  }

  // The Recess tab of the Class times screen (class-schedule.html): one class at a time. o: { db, wid, core, policy, now(), times(), row(), signedInUser() }
  function page(host, o) {
    var editor = null, offs = [], turn = 0;
    function say(text) { host.replaceChildren(el('p', 'rc-empty', text)); }
    function post(fn, body) {
      var user = o.signedInUser();
      if (!user) return Promise.reject(new Error('Please sign in again.'));
      return user.getIdToken().then(function (token) {
        return fetch(fn, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'That did not save. Please try again.'); return d; }); });
    }
    function once(path) { return o.db.ref(path).once('value').then(function (s) { return s.val(); }).catch(function () { return null; }); }
    function sections(groups, own, labs, off) {
      var P = o.policy, shown = P.ITEMS.filter(function (i) { return off[i.id] !== false; }), out = P.GROUPS.slice().reverse().map(function (g) {
        return { name: g.name, items: shown.filter(function (i) { return (i.group === 'game' || i.category) && P.groupOf(i.id, groups || {}, own || {}) === g.id; }) };
      });
      out.push({ name: 'Student tools', items: shown.filter(function (i) { return i.group === 'tool' && !i.exempt && !i.category; }) });
      if (labs.length) out.push({ name: 'Lab tools', items: labs });
      return out.filter(function (s) { return s.items.length; });
    }
    function choose(id) {
      var mine = ++turn, recess = null, first = true;
      offs.splice(0).forEach(function (off) { off(); }); editor = null;
      if (!o.core.applies(id)) { say('B3 ET and B3 WT keep their own settings for when games open. Recess here is for the other classes.'); return; }
      say('Loading…');
      var center = 'multiplayerCenter/workspaces/' + o.wid;
      var labs = Promise.race([post('https://us-central1-b3-games.cloudfunctions.net/teacherLabs', { action: 'forClass', classId: id }).then(function (d) {
        return (d.tools || []).filter(function (t) { return o.policy.isLabItem(t.item); }).map(function (t) { return { id: t.item, name: String(t.name || 'Lab tool') }; });
      }), new Promise(function (done) { setTimeout(done, 5000, []); })]).catch(function () { return []; });
      var rest = Promise.all([once(center + '/gameGroups'), once(center + '/classes/' + id + '/itemAccess/group'), labs,
        // The owner's ON/OFF switches. Not readable: My Island counts as off, as on the other teacher pages.
        o.db.ref('b3Games/siteSettings/games').once('value').then(function (s) { return s.val() || {}; }).catch(function () { return { 'my-island': false }; })]);
      var ref = o.db.ref('b3Games/workspaces/' + o.wid + '/classes/' + id + '/locks/recess');
      var cb = ref.on('value', function (snap) {
        recess = snap.val();
        if (!first) { if (editor) editor.refresh(); return; }
        first = false;
        rest.then(function (r) {
          if (mine !== turn) return;
          editor = create({ core: o.core, policy: o.policy, sections: sections(r[0], r[1], r[2], r[3]), hidden: function (id) { return r[3][id] === false; }, now: o.now, recess: function () { return recess; }, times: o.times,
            row: function () { var row = o.row(); row.settings = Object.assign({}, row.settings, { games: r[3] }); return row; },
            save: function (what, basedOn) { return post('https://us-central1-b3-games.cloudfunctions.net/studentLocks', { action: 'saveRecess', classId: id, between: what.between, breaks: what.breaks, basedOn: basedOn }); } });
          host.replaceChildren(editor);
        });
      }, function () { if (mine === turn) { editor = null; say('This class’s recess can’t be shown right now. Try again in a minute.'); } });
      offs.push(function () { ref.off('value', cb); });
    }
    return { choose: choose, dirty: function () { return !!editor && editor.dirty(); }, refresh: function () { if (editor) editor.refresh(); } };
  }
  root.B3RecessEditor = { create: create, page: page };
})(typeof window !== 'undefined' ? window : globalThis);
