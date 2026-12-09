/* Teacher-only Open/Closed switch + tick box under every tool and game tile, and one sticky "Open selected / Close selected" bar.
 *
 * Works on any teacher page that shows tiles: Teacher Home (Learning Island tiles and Teacher Tools cards, both the current layout and the
 * redesign), and anywhere else a tile carries an item id. It uses the SAME state and the SAME writes as the Multiplayer Center bar and the
 * "Choose what to open" panel (arcade-open-policy.js), so all of them always agree. Boys never load this file.
 *
 *   B3TeacherItemSwitches.mount({ db, workspaceId, root, defaultClassId })
 *
 * A tile is any element matched by TILES below. Its item id comes from data-game-id / data-tool / data-tool-id, its class from the nearest
 * [data-class] / [data-class-id] (else defaultClassId()). Ids that are not an arcade item (or are always open) get no switch.
 * The row is placed in a wrapper around the tile, never on top of it, so nothing overlaps.
 */
(function () {
  'use strict';
  var policy = window.B3ArcadeOpen;
  var TILES = [
    { sel: '.game-card[data-game-id]', id: function (el) { return el.hasAttribute('data-companion-of') ? '' : el.getAttribute('data-game-id'); } },
    { sel: '.th-tile[data-tool]', id: function (el) { return el.getAttribute('data-tool'); } },
    { sel: '.teacher-tool-card[data-tool-id]', id: function (el) { return el.getAttribute('data-tool-id'); } }
  ];
  var cfg = null, classes = {}, picked = {}, bar = null, observer = null;
  var TIMERS = [['0', 'Rest of today'], ['10', '10 min'], ['20', '20 min'], ['30', '30 min']];

  function known(id) { return !!(policy && id && policy.ITEMS.some(function (item) { return item.id === id && !item.exempt; })); }
  function key(cid, id) { return cid + '|' + id; }
  function classPath(cid) { return 'multiplayerCenter/workspaces/' + cfg.workspaceId + '/classes/' + cid; }
  function stateOf(cid) { return classes[cid] || (classes[cid] = { state: {}, started: false }); }
  function isOpen(cid, id) { return policy.evaluate(stateOf(cid).state, id, Date.now()).open === true; }

  function css() {
    if (document.getElementById('itsStyle')) return;
    var s = document.createElement('style'); s.id = 'itsStyle';
    s.textContent =
      '.its-wrap{display:flex;flex-direction:column;min-width:0}.its-wrap>:first-child{flex:1 1 auto}' +
      '.its-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 8px;padding:6px 8px;margin-top:4px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;color:#1e293b;font:600 14px system-ui,sans-serif}' +
      '.its-pick{display:inline-flex;align-items:center;gap:6px;cursor:pointer}.its-pick input{width:20px;height:20px}' +
      '.its-switch{border:0;border-radius:999px;padding:8px 14px;min-height:40px;font:700 14px system-ui,sans-serif;cursor:pointer}' +
      '.its-switch.is-open{background:#16803c;color:#fff}.its-switch.is-closed{background:#e2e8f0;color:#334155}' +
      '.its-err{flex-basis:100%;color:#991b1b;font-size:13px}' +
      '.its-bar{position:sticky;bottom:0;z-index:50;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 10px;margin:12px 0 0;padding:10px 12px;border:1px solid #94a3b8;border-radius:14px;background:#fff;box-shadow:0 -4px 12px rgba(15,23,42,.15);font:600 15px system-ui,sans-serif;color:#1e293b}' +
      '.its-bar[hidden]{display:none}.its-bar button,.its-bar select{font:600 14px system-ui,sans-serif;padding:8px 14px;border-radius:18px;border:1px solid #94a3b8}' +
      '.its-bar button{border:0;color:#fff;cursor:pointer}';
    document.head.appendChild(s);
  }

  function startClass(cid) {
    var c = stateOf(cid); if (c.started) return; c.started = true;
    ['gamesLocked', 'itemAccess'].forEach(function (leaf) {
      cfg.db.ref(classPath(cid) + '/' + leaf).on('value', function (snap) { c.state[leaf] = snap.val(); refresh(); }, function () { refresh(); });
    });
    cfg.db.ref('multiplayerCenter/workspaces/' + cfg.workspaceId + '/schoolDefaults').on('value', function (snap) { c.state.school = snap.val() || {}; refresh(); }, function () {});
  }

  function send(cid, values, done, errEl) {
    var paths = {};
    Object.keys(values).forEach(function (k) { paths[classPath(cid) + '/' + k] = values[k]; });
    return cfg.db.ref().update(paths).then(function () { if (done) done(); }).catch(function (err) {
      var msg = err && err.code === 'PERMISSION_DENIED' ? 'This class is not set up for open/close yet.' : 'Could not change it. Try again.';
      if (errEl) { errEl.textContent = msg; errEl.hidden = false; setTimeout(function () { errEl.hidden = true; }, 6000); }
    });
  }

  var timerSel = null;
  function timerValue() { return timerSel ? timerSel.value : '0'; }

  function makeRow(cid, id, name) {
    var row = document.createElement('div'); row.className = 'its-row'; row.setAttribute('data-its-row', ''); row.setAttribute('data-item', id); row.setAttribute('data-class', cid);
    var pick = document.createElement('label'); pick.className = 'its-pick';
    var box = document.createElement('input'); box.type = 'checkbox'; box.setAttribute('aria-label', 'Select ' + name);
    box.addEventListener('change', function () { if (box.checked) picked[key(cid, id)] = true; else delete picked[key(cid, id)]; refresh(); });
    var label = document.createElement('span'); label.textContent = 'Select';
    pick.append(box, label);
    var sw = document.createElement('button'); sw.type = 'button'; sw.className = 'its-switch is-closed'; sw.textContent = '🔒 Closed';
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', 'false'); sw.setAttribute('aria-label', name + ' open or closed');
    var err = document.createElement('span'); err.className = 'its-err'; err.hidden = true; err.setAttribute('role', 'status');
    sw.addEventListener('click', function () {
      var now = Date.now();
      if (isOpen(cid, id)) send(cid, policy.closeWrites([id], now), null, err);
      else send(cid, policy.openWrites([id], now, Number(timerValue())), null, err);
    });
    row.append(pick, sw, err);
    return row;
  }

  function nameOf(el, id) {
    var t = el.querySelector('.card-title,.game-title,b,strong,[class*=title]');
    return (t && t.textContent.trim()) || (policy.ITEMS.filter(function (i) { return i.id === id; })[0] || {}).name || id;
  }

  function decorate(root) {
    if (!cfg || !policy) return;
    TILES.forEach(function (kind) {
      Array.prototype.forEach.call(root.querySelectorAll(kind.sel), function (el) {
        if (el.hasAttribute('data-its-done')) return;
        var id = kind.id(el); if (!known(id)) return;
        var host = el.closest('[data-class],[data-class-id]');
        var cid = (host && (host.getAttribute('data-class') || host.getAttribute('data-class-id'))) || (cfg.defaultClassId && cfg.defaultClassId()) || '';
        if (!cid) return;
        el.setAttribute('data-its-done', '1');
        var wrap = document.createElement('div'); wrap.className = 'its-wrap';
        var span = el.style && el.style.gridColumn; if (span) wrap.style.gridColumn = span;
        el.parentNode.insertBefore(wrap, el); wrap.appendChild(el);
        wrap.appendChild(makeRow(cid, id, nameOf(el, id)));
        startClass(cid);
      });
    });
    refresh();
  }

  function pickedList() { return Object.keys(picked).map(function (k) { var p = k.split('|'); return { cid: p[0], id: p[1] }; }); }
  function groups(list) { var g = {}; list.forEach(function (p) { (g[p.cid] = g[p.cid] || []).push(p.id); }); return g; }

  function buildBar() {
    bar = document.createElement('div'); bar.className = 'its-bar'; bar.id = 'itsSelectionBar'; bar.hidden = true;
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Selected tools and games');
    var count = document.createElement('strong'); count.id = 'itsSelectionCount';
    timerSel = document.createElement('select'); timerSel.id = 'itsTimer'; timerSel.setAttribute('aria-label', 'How long to open for');
    TIMERS.forEach(function (o) { var opt = document.createElement('option'); opt.value = o[0]; opt.textContent = o[1]; timerSel.appendChild(opt); });
    var mk = function (id, text, bg, fn) { var b = document.createElement('button'); b.type = 'button'; b.id = id; b.textContent = text; b.style.background = bg; b.addEventListener('click', fn); return b; };
    var run = function (build) {
      var g = groups(pickedList()), now = Date.now();
      Object.keys(g).forEach(function (cid) { send(cid, build(g[cid], now), function () { g[cid].forEach(function (id) { delete picked[key(cid, id)]; }); refresh(); }); });
    };
    bar.append(count, timerSel,
      mk('itsOpenSelected', '▶ Open selected', '#16803c', function () { run(function (ids, now) { return policy.openWrites(ids, now, Number(timerSel.value)); }); }),
      mk('itsCloseSelected', '⏹ Close selected', '#dc2626', function () { run(function (ids, now) { return policy.closeWrites(ids, now); }); }),
      mk('itsClear', 'Clear', '#475569', function () { picked = {}; refresh(); }));
    (cfg.barHost || document.body).appendChild(bar);
  }

  function refresh() {
    if (!cfg) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-its-row]'), function (row) {
      var cid = row.getAttribute('data-class'), id = row.getAttribute('data-item'), open = isOpen(cid, id);
      var sw = row.querySelector('.its-switch'), box = row.querySelector('input[type=checkbox]');
      sw.className = 'its-switch ' + (open ? 'is-open' : 'is-closed'); sw.textContent = open ? '🟢 Open' : '🔒 Closed'; sw.setAttribute('aria-checked', open ? 'true' : 'false');
      box.checked = picked[key(cid, id)] === true;
    });
    var n = pickedList().length;
    if (bar) { bar.hidden = n === 0; document.getElementById('itsSelectionCount').textContent = n + ' selected'; }
  }

  function mount(options) {
    if (!policy || !options || !options.db || !options.workspaceId) return;
    cfg = options; css();
    var root = options.root || document.body; cfg.root = root;
    if (!bar) buildBar();
    decorate(root);
    if (observer) observer.disconnect();
    observer = new MutationObserver(function () { decorate(root); });
    observer.observe(root, { childList: true, subtree: true });
    setInterval(refresh, 15000);
  }

  window.B3TeacherItemSwitches = { mount: mount, decorate: function (root) { decorate(root || document); }, _known: known };
})();
