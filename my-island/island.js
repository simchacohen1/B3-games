/* My Island (student page). Every purchase and every move goes to the server (myIslandAction). Prices are in ISLAND
   COINS (state.balance here); a boy gets coins by trading Student Rewards points in the Prize Store. With no boy signed
   in (a teacher looking at the page), it runs a preview with sample coins where nothing is saved. */
(function () {
  'use strict';
  var L = window.MyIslandLayout, ART = window.MyIslandArt;
  var FUNCTIONS_BASE = 'https://us-central1-b3-games.cloudfunctions.net';
  var LOGIN_URL = FUNCTIONS_BASE + '/studentRewardsLogin';
  var API_URL = FUNCTIONS_BASE + '/myIslandAction';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var state = {
    preview: false, auth: null, db: null, studentId: '', name: '',
    catalog: [], island: { land: 0, items: {}, tiles: [] }, balance: 0, // balance = island coins
    points: 0, coinsPerPoint: 10,
    tab: 'buildings', selected: null, // {type:'shop', id} | {type:'thing', id}
    placing: null, busy: false, boy: null, T: 60
  };
  var TABS = [{ id: 'land', name: 'Land' }, { id: 'buildings', name: 'Buildings' }, { id: 'details', name: 'Details' }, { id: 'mine', name: 'My things' }];

  // ---------- server ----------
  function app() {
    var name = 'MyIslandStudent', a;
    try { a = firebase.app(name); } catch (_) { a = firebase.initializeApp(window.B3_FIREBASE_CONFIG, name); }
    return a;
  }
  async function signIn() {
    var id = sessionStorage.getItem('b3Games_studentId') || sessionStorage.getItem('posukPractice_studentId') || '';
    var name = sessionStorage.getItem('b3Games_studentName') || sessionStorage.getItem('posukPractice_studentName') || '';
    var pin = sessionStorage.getItem('b3Games_classPin') || '';
    if (!(id && name && pin)) return false;
    var a = app();
    state.auth = a.auth(); state.db = a.database(); state.name = name;
    var r = await fetch(LOGIN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ b3StudentId: id, name: name, pin: pin, classId: sessionStorage.getItem('b3Games_studentClass') || '' }) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || 'Could not open your points.');
    await state.auth.signInWithCustomToken(j.customToken);
    state.studentId = j.studentId;
    return true;
  }
  async function api(action, payload) {
    if (state.preview) return previewApi(action, payload || {});
    var user = state.auth && state.auth.currentUser;
    if (!user) throw new Error('Please sign in again.');
    var token = await user.getIdToken();
    var r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(30000), body: JSON.stringify(Object.assign({ action: action }, payload || {})) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Try again.'); e.need = j.need; throw e; }
    return j;
  }
  function newId() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^A-Za-z0-9]/g, '').slice(0, 32); }

  // Preview (no boy signed in): the same rules, run here, with sample coins. Nothing is saved.
  function previewApi(action, p) {
    var items = state.island.items, cat = {};
    state.catalog.forEach(function (i) { cat[i.id] = i; });
    function done(extra) { state.island.tiles = Object.keys(L.tilesFor(state.island.land)); state.island.coins = state.balance; return Object.assign({ ok: true, island: state.island, coins: state.balance }, extra || {}); }
    if (action === 'place') {
      var it = items[p.instanceId];
      if (p.away) { delete it.x; delete it.y; return done(); }
      if (!L.isOwnedTile(state.island.land, p.x, p.y)) throw new Error('That spot is water. Buy more land to build there.');
      it.x = p.x; it.y = p.y; return done();
    }
    var cost, to;
    if (action === 'land') { var land = cat.land; cost = land.levels[state.island.land].price; to = state.island.land + 1; }
    if (action === 'buy') { cost = cat[p.itemId].levels[0].price; to = 1; }
    if (action === 'upgrade') { var x = items[p.instanceId]; cost = cat[x.itemId].levels[x.level].price; to = x.level + 1; }
    if (state.balance < cost) { var e = new Error('You need ' + (cost - state.balance) + ' more coins for this.'); e.need = cost - state.balance; throw e; }
    state.balance -= cost;
    if (action === 'land') state.island.land = to;
    if (action === 'buy') items[p.purchaseId] = { itemId: p.itemId, level: 1 };
    if (action === 'upgrade') items[p.instanceId].level = to;
    return done({ kind: action, cost: cost, toLevel: to, instanceId: action === 'buy' ? p.purchaseId : p.instanceId, itemId: p.itemId });
  }

  // ---------- helpers ----------
  var statusTimer = 0;
  function say(text, kind) {
    var el = $('status'); el.textContent = text || ''; el.className = 'status' + (kind ? ' ' + kind : '');
    clearTimeout(statusTimer); if (text) statusTimer = setTimeout(function () { el.textContent = ''; el.className = 'status'; }, 5000);
  }
  function item(id) { return state.catalog.find(function (i) { return i.id === id; }); }
  function pictureFor(it, level) {
    var lv = it.levels[Math.max(0, (level || 1) - 1)] || {};
    var pic = lv.picture || it.picture || '';
    if (/^starter:/.test(pic)) return ART.draw(pic, level || 1) || '';
    if (/^https:\/\//.test(pic)) return '<img src="' + esc(pic) + '" alt="" loading="lazy" style="transform:scale(' + (1 + 0.08 * ((level || 1) - 1)) + ');transform-origin:bottom">';
    return '';
  }
  function owned(id) { return Object.keys(state.island.items).filter(function (k) { return state.island.items[k].itemId === id; }); }
  function maxLand() { var l = item('land'); return l ? Math.min(l.levels.length, L.LAND_STEPS.length) : 0; }

  // ---------- island ----------
  function layoutSize() {
    var box = $('island').getBoundingClientRect();
    state.T = Math.max(28, Math.floor(Math.min((box.width - 24) / (L.COLS + 1), (box.height - 16) / (L.ROWS + 1.6))));
    return { w: state.T * L.COLS, h: state.T * L.ROWS, left: Math.floor((box.width - state.T * L.COLS) / 2), top: Math.floor((box.height - state.T * (L.ROWS + 1.2)) / 2) };
  }
  function dockSpot() {
    var tiles = L.tilesFor(state.island.land), maxRow = 0;
    for (var r = 0; r < L.ROWS; r++) if (tiles['4,' + r] || tiles['5,' + r]) maxRow = r;
    return { x: 4.5, y: maxRow + 1 };
  }
  function renderIsland() {
    var s = layoutSize(), T = state.T, tiles = L.tilesFor(state.island.land), html = '';
    var occupied = {};
    Object.keys(state.island.items).forEach(function (k) { var it = state.island.items[k]; if (Number.isInteger(it.x)) occupied[it.x + ',' + it.y] = k; });
    // A sandy beach just around the grass.
    Object.keys(tiles).forEach(function (k) {
      var p = k.split(','), b = Math.round(T * 0.12);
      html += '<div class="beach" style="left:' + (p[0] * T - b) + 'px;top:' + (p[1] * T - b) + 'px;width:' + (T + 2 * b) + 'px;height:' + (T + 2 * b) + 'px"></div>';
    });
    for (var r = 0; r < L.ROWS; r++) for (var c = 0; c < L.COLS; c++) {
      var k = c + ',' + r;
      if (!tiles[k]) continue;
      var cls = 'tile' + ((c + r) % 2 ? ' alt' : '') + ((c * 7 + r * 3) % 5 === 0 ? ' fl' : '') + (!tiles[c + ',' + (r + 1)] ? ' cliff' : '') + (!occupied[k] ? ' free' : '');
      var rad = [!tiles[c + ',' + (r - 1)] && !tiles[(c - 1) + ',' + r], !tiles[c + ',' + (r - 1)] && !tiles[(c + 1) + ',' + r], !tiles[c + ',' + (r + 1)] && !tiles[(c + 1) + ',' + r], !tiles[c + ',' + (r + 1)] && !tiles[(c - 1) + ',' + r]]
        .map(function (b) { return b ? Math.round(T * 0.35) + 'px' : '0'; }).join(' ');
      html += '<div class="' + cls + '" data-c="' + c + '" data-r="' + r + '" style="left:' + c * T + 'px;top:' + r * T + 'px;width:' + T + 'px;height:' + T + 'px;border-radius:' + rad + '"></div>';
    }
    // Land tab: show the tiles the next land step adds.
    if (state.tab === 'land' && state.island.land < maxLand()) {
      L.LAND_STEPS[state.island.land].forEach(function (t) {
        html += '<div class="tile next" style="left:' + t[0] * T + 'px;top:' + t[1] * T + 'px;width:' + T + 'px;height:' + T + 'px;font-size:' + Math.round(T * 0.4) + 'px">+</div>';
      });
    }
    var d = dockSpot();
    html += '<div class="dock" style="left:' + (d.x - 0.5) * T + 'px;top:' + (d.y * T + T * 0.12) + 'px;width:' + T + 'px;height:' + T * 0.7 + 'px"></div>';
    Object.keys(state.island.items).forEach(function (id) {
      var it = state.island.items[id], cat = item(it.itemId);
      if (!cat || !Number.isInteger(it.x)) return;
      var size = cat.category === 'buildings' ? T * 1.6 : T * 1.15;
      var sel = state.selected && state.selected.type === 'thing' && state.selected.id === id;
      html += '<button type="button" class="thing' + (sel ? ' sel' : '') + '" data-thing="' + esc(id) + '" aria-label="' + esc(cat.name) + ', level ' + it.level + '" style="left:' + (it.x * T + (T - size) / 2) + 'px;top:' + ((it.y + 1) * T - size) + 'px;width:' + size + 'px;height:' + size + 'px;z-index:' + (10 + it.y) + '">' + pictureFor(cat, it.level) + (cat.levels.length > 1 ? '<span class="lv">' + it.level + '</span>' : '') + '</button>';
    });
    if (!state.boy) state.boy = { x: d.x, y: d.y + 0.2 };
    html += '<div class="boy" id="boy" style="z-index:' + (11 + Math.floor(state.boy.y)) + ';width:' + T * 0.7 + 'px;height:' + T * 0.95 + 'px;left:' + (state.boy.x * T - T * 0.35 + T / 2 - T / 2) + 'px;top:' + (state.boy.y * T - T * 0.55) + 'px">' + boySvg() + '</div>';
    var root = $('island');
    root.innerHTML = '<div class="grid" style="left:' + s.left + 'px;top:' + s.top + 'px;width:' + s.w + 'px;height:' + (s.h + T * 1.2) + 'px">' + html + '</div>';
    root.parentElement.classList.toggle('placing', !!state.placing);
    root.classList.toggle('placing', !!state.placing);
  }
  function boySvg() {
    return '<svg viewBox="0 0 60 80" aria-hidden="true"><ellipse cx="30" cy="77" rx="14" ry="3" fill="rgba(0,0,0,.25)"/>' +
      '<rect x="20" y="52" width="8" height="22" rx="3" fill="#1d3a8a"/><rect x="32" y="52" width="8" height="22" rx="3" fill="#1d3a8a"/>' +
      '<rect x="16" y="30" width="28" height="26" rx="8" fill="#3a86e8"/><circle cx="30" cy="20" r="12" fill="#f6cfa8"/>' +
      '<path d="M18 17a12 9 0 0 1 24 0" fill="#6b3d16"/><path d="M22 10a8 5 0 0 1 16 0z" fill="#1d2f7a"/>' +
      '<circle cx="26" cy="21" r="1.6" fill="#222"/><circle cx="34" cy="21" r="1.6" fill="#222"/><path d="M26 26q4 3 8 0" stroke="#a0522d" stroke-width="1.5" fill="none"/></svg>';
  }
  function walkTo(c, r) {
    state.boy = { x: c + 0.5, y: r + 0.8 };
    var el = $('boy'), T = state.T;
    if (!el) return;
    el.style.left = (state.boy.x * T - T * 0.35) + 'px';
    el.style.top = (state.boy.y * T - T * 0.55) + 'px';
    el.style.zIndex = 11 + r;
  }

  // ---------- shop ----------
  function renderTabs() {
    $('tabs').innerHTML = TABS.map(function (t) {
      var n = t.id === 'mine' ? ' (' + Object.keys(state.island.items).length + ')' : '';
      return '<button type="button" role="tab" aria-selected="' + (state.tab === t.id) + '" class="' + (state.tab === t.id ? 'on' : '') + '" data-tab="' + t.id + '">' + t.name + n + '</button>';
    }).join('');
  }
  function priceChip(it) {
    if (it.category === 'land') {
      if (state.island.land >= maxLand()) return '<span class="chip max">Biggest island</span>';
      var p = it.levels[state.island.land].price;
      return state.balance >= p ? '<span class="chip">' + p + ' 🪙</span>' : '<span class="chip need">Need ' + (p - state.balance) + ' more</span>';
    }
    if (!it.multi && owned(it.id).length) return '<span class="chip own">✓ Owned</span>';
    var price = it.levels[0].price;
    return state.balance >= price ? '<span class="chip">' + price + ' 🪙</span>' : '<span class="chip need">' + price + ' 🪙 · need ' + (price - state.balance) + '</span>';
  }
  function renderCards() {
    var html = '';
    if (state.tab === 'mine') {
      var ids = Object.keys(state.island.items);
      if (!ids.length) html = '<div class="empty">Nothing yet. Buy a building or a tree in the shop!</div>';
      ids.sort(function (a, b) { return (state.island.items[a].boughtAt || 0) - (state.island.items[b].boughtAt || 0); }).forEach(function (id) {
        var it = state.island.items[id], cat = item(it.itemId); if (!cat) return;
        var on = state.selected && state.selected.type === 'thing' && state.selected.id === id;
        html += '<button type="button" class="card' + (on ? ' on' : '') + '" data-pick-thing="' + esc(id) + '"><span class="pic">' + pictureFor(cat, it.level) + '</span><span class="nm">' + esc(cat.name) + '</span>' +
          '<span class="chip ' + (Number.isInteger(it.x) ? 'own">On island' : 'need">Not placed') + '</span><span class="chip max">Level ' + it.level + ' of ' + cat.levels.length + '</span></button>';
      });
    } else {
      var list = state.catalog.filter(function (i) { return i.category === state.tab; });
      if (!list.length) html = '<div class="empty">New items coming soon!</div>';
      list.forEach(function (it) {
        var on = state.selected && state.selected.type === 'shop' && state.selected.id === it.id;
        html += '<button type="button" class="card' + (on ? ' on' : '') + '" data-pick-shop="' + esc(it.id) + '"><span class="pic">' + pictureFor(it, it.category === 'land' ? 1 : 1) + '</span><span class="nm">' + esc(it.name) + '</span>' + priceChip(it) + '</button>';
      });
    }
    $('cards').innerHTML = html;
  }
  function renderDetail() {
    var d = $('detail'), sel = state.selected, html = '';
    if (sel && sel.type === 'shop') {
      var it = item(sel.id);
      if (it && it.category === 'land') {
        var lvl = state.island.land, max = maxLand();
        if (lvl >= max) html = head(it, 1, 'Your island is as big as it can get for now.') + '<div class="btns"><button class="gold" disabled>Biggest island</button></div>';
        else {
          var p = it.levels[lvl].price, adds = L.LAND_STEPS[lvl].length;
          html = head(it, 1, 'Land step ' + (lvl + 1) + ' of ' + max + ' · adds ' + adds + ' spots (the dashed squares)') +
            '<div class="btns"><button class="gold" data-act="land" ' + (state.balance < p || state.busy ? 'disabled' : '') + '>' + (state.balance < p ? 'Need ' + (p - state.balance) + ' more coins' : 'Buy land for ' + p + ' 🪙') + '</button></div>';
        }
      } else if (it) {
        var mine = owned(it.id), price = it.levels[0].price;
        var sub = (it.levels.length > 1 ? 'Can grow to level ' + it.levels.length + '. ' : '') + (it.multi ? 'You can buy more than one.' : 'One per island.');
        if (!it.multi && mine.length) html = head(it, 1, 'You own this. Upgrade it from My things.') + '<div class="btns"><button class="plain" data-pick-thing="' + esc(mine[0]) + '">Show my ' + esc(it.name) + '</button></div>';
        else html = head(it, 1, sub) + '<div class="btns"><button class="gold" data-act="buy" data-item="' + esc(it.id) + '" ' + (state.balance < price || state.busy ? 'disabled' : '') + '>' + (state.balance < price ? 'Need ' + (price - state.balance) + ' more coins' : 'Buy for ' + price + ' 🪙') + '</button></div>';
      }
    } else if (sel && sel.type === 'thing') {
      var t = state.island.items[sel.id], c = t && item(t.itemId);
      if (c) {
        var top = t.level >= c.levels.length, next = top ? 0 : c.levels[t.level].price, placed = Number.isInteger(t.x);
        html = head(c, t.level, 'Level ' + t.level + ' of ' + c.levels.length + (placed ? ' · on your island' : ' · not placed yet')) + '<div class="btns">' +
          (top ? '<button class="gold" disabled>Biggest level</button>' : '<button class="gold" data-act="upgrade" data-inst="' + esc(sel.id) + '" ' + (state.balance < next || state.busy ? 'disabled' : '') + '>' + (state.balance < next ? 'Upgrade: need ' + (next - state.balance) + ' more coins' : 'Upgrade to level ' + (t.level + 1) + ' · ' + next + ' 🪙') + '</button>') +
          '<button class="plain" data-act="move" data-inst="' + esc(sel.id) + '">' + (placed ? 'Move' : 'Place') + '</button>' +
          (placed ? '<button class="plain" data-act="away" data-inst="' + esc(sel.id) + '">Put away</button>' : '') + '</div>';
      }
    }
    if (!html) html = '<div class="row"><div class="big">' + ART.draw('starter:land', 1) + '</div><div><h2>Grow your island!</h2><div class="sub">Pick something in the shop. Points come from your Student Rewards.</div></div></div>';
    d.innerHTML = html;
  }
  function head(it, level, sub) {
    return '<div class="row"><div class="big">' + pictureFor(it, level) + '</div><div><h2>' + esc(it.name) + '</h2><div class="sub">' + esc(sub) + '</div></div></div>';
  }
  function renderHint() {
    var h = $('hint');
    if (state.placing) {
      var t = state.island.items[state.placing], c = t && item(t.itemId);
      $('hintText').textContent = 'Tap a green spot to put your ' + (c ? c.name : 'item') + ' there.';
      $('hintCancel').hidden = false; h.classList.add('placing');
    } else {
      $('hintText').textContent = state.tab === 'land' ? 'The dashed squares show the land you can buy next.' : 'Tap your island to walk there. Tap a building to upgrade or move it.';
      $('hintCancel').hidden = true; h.classList.remove('placing');
    }
  }
  function render() {
    $('points').textContent = state.balance;
    renderTabs(); renderCards(); renderDetail(); renderHint(); renderIsland();
  }

  // ---------- actions ----------
  function confirmBuy(it, level, question, cost) {
    return new Promise(function (resolve) {
      var dlg = $('confirm');
      $('confirmPic').innerHTML = pictureFor(it, level);
      $('confirmQ').textContent = question;
      $('confirmLeft').textContent = 'You will have ' + (state.balance - cost) + ' coins left.';
      dlg.returnValue = '';
      dlg.onclose = function () { resolve(dlg.returnValue === 'yes'); };
      dlg.showModal();
      $('confirmYes').focus();
    });
  }
  async function spend(action, payload, it, level, question, cost) {
    if (state.busy) return;
    if (!(await confirmBuy(it, level, question, cost))) return;
    state.busy = true; renderDetail();
    try {
      var r = await api(action, Object.assign({ purchaseId: newId() }, payload));
      if (r.repeated) { await reload(); return; }
      state.island = r.island; state.balance = r.coins;
      if (action === 'land') say('Your island grew! 🎉', 'good');
      else if (action === 'upgrade') say(it.name + ' is now level ' + r.toLevel + '! 🎉', 'good');
      else { say('You bought ' + it.name + '! 🎉', 'good'); state.selected = { type: 'thing', id: r.instanceId }; state.placing = r.instanceId; }
    } catch (e) { say(e.message, 'bad'); await reload().catch(function () {}); }
    finally { state.busy = false; render(); }
  }
  async function place(inst, x, y, away) {
    try {
      var r = await api('place', away ? { instanceId: inst, away: true } : { instanceId: inst, x: x, y: y });
      state.island = r.island; state.placing = null;
      if (!away) walkTo(x, y + 1 < L.ROWS && L.isOwnedTile(state.island.land, x, y + 1) ? y + 1 : y);
      say(away ? 'Put away. It is in My things.' : 'Placed!', 'good');
    } catch (e) { say(e.message, 'bad'); }
    render();
  }
  function onClick(ev) {
    var t = ev.target.closest('[data-tab]');
    if (t) { state.tab = t.dataset.tab; state.selected = state.tab === 'land' ? { type: 'shop', id: 'land' } : null; render(); return; }
    var ps = ev.target.closest('[data-pick-shop]');
    if (ps) { state.selected = { type: 'shop', id: ps.dataset.pickShop }; render(); return; }
    var pt = ev.target.closest('[data-pick-thing]');
    if (pt) { state.selected = { type: 'thing', id: pt.dataset.pickThing }; state.tab = 'mine'; render(); return; }
    var th = ev.target.closest('[data-thing]');
    if (th && !state.placing) { state.selected = { type: 'thing', id: th.dataset.thing }; render(); return; }
    var a = ev.target.closest('[data-act]');
    if (a && !a.disabled) {
      var act = a.dataset.act;
      if (act === 'land') { var land = item('land'), lvl = state.island.land, p = land.levels[lvl].price; spend('land', {}, land, 1, 'Buy more land for ' + p + ' 🪙?', p); }
      if (act === 'buy') { var it = item(a.dataset.item), pr = it.levels[0].price; spend('buy', { itemId: it.id }, it, 1, 'Buy ' + it.name + ' for ' + pr + ' 🪙?', pr); }
      if (act === 'upgrade') { var x = state.island.items[a.dataset.inst], c = item(x.itemId), np = c.levels[x.level].price; spend('upgrade', { instanceId: a.dataset.inst }, c, x.level + 1, 'Upgrade ' + c.name + ' to level ' + (x.level + 1) + ' for ' + np + ' 🪙?', np); }
      if (act === 'move') { state.placing = a.dataset.inst; render(); }
      if (act === 'away') place(a.dataset.inst, 0, 0, true);
      return;
    }
    var tile = ev.target.closest('.tile[data-c]');
    if (tile) {
      var cc = +tile.dataset.c, rr = +tile.dataset.r;
      if (state.placing) { if (tile.classList.contains('free')) place(state.placing, cc, rr); else say('Something is already there.', 'bad'); }
      else walkTo(cc, rr);
    }
  }
  async function reload() {
    var r = await api('load');
    state.catalog = r.catalog; state.island = r.island; state.balance = r.island.coins || 0;
    state.points = r.balance; state.coinsPerPoint = r.coinsPerPoint || 10;
  }

  // ---------- start ----------
  async function start() {
    document.addEventListener('click', onClick);
    $('hintCancel').addEventListener('click', function () { state.placing = null; render(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.placing) { state.placing = null; render(); } });
    window.addEventListener('resize', function () { renderIsland(); });
    // The island's area can also change size without a window resize (a banner or bar added above the page).
    if (window.ResizeObserver) { var lastH = 0; new ResizeObserver(function (e) { var h = Math.round(e[0].contentRect.height); if (h !== lastH) { lastH = h; renderIsland(); } }).observe($('island')); }
    try {
      var signedIn = await signIn();
      if (signedIn) {
        await reload();
        // Coins change when he trades points in the Prize Store (another tab): refresh when he comes back.
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible' && !state.busy) reload().then(render).catch(function () {});
        });
        var first = String(state.name || '').trim().split(/\s+/)[0];
        $('islandName').textContent = first ? first + '’s Island' : '';
      } else {
        state.preview = true;
        state.catalog = L.STARTER_CATALOG.map(function (i) { return Object.assign({}, i); });
        state.balance = 5000; state.island = { land: 0, items: {}, tiles: [], coins: 5000 };
        $('islandName').textContent = 'Preview: sample coins, nothing is saved';
      }
      $('loading').hidden = true;
      render();
    } catch (e) {
      $('loading').innerHTML = esc(e.message || 'Could not open My Island.') + '<br><a href="../index.html">Back to Fun Torah Tools</a>';
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
