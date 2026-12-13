/*
 * My Island: the island grid, the land steps and the starter shop. ONE source for the page (my-island/index.html), the
 * Add item page and the server (backend/functions/my-island-layout.cjs is an exact copy; tests/my-island-core.test.cjs
 * keeps them equal).
 *
 * The island is a grid of COLS x ROWS land tiles. A boy starts with START (a small square in the middle). Each land step
 * he buys adds the tiles of the next entry in LAND_STEPS, so the island grows outwards in visible pieces. The price of
 * each step is the catalog's "land" item levels (the owner can change them on the Add item page).
 *
 * Catalog item: { id, name, category: 'land'|'buildings'|'details', multi: bool (may own more than one),
 *   picture: url or 'starter:<key>', levels: [{ price, picture? }], hidden: bool, order: number }
 *   Prices are in ISLAND COINS (boys trade Student Rewards points for coins in the Prize Store).
 *   levels[0].price = the price to buy it; levels[n].price = the price to upgrade it to level n+1.
 *   For 'land', levels[n].price = the price of land step n+1.
 */
(function (root) {
  'use strict';
  var COLS = 10, ROWS = 7;
  function range(a, b) { var out = []; for (var i = a; i <= b; i++) out.push(i); return out; }
  function col(c, r1, r2) { return range(r1, r2).map(function (r) { return [c, r]; }); }
  function row(r, c1, c2) { return range(c1, c2).map(function (c) { return [c, r]; }); }

  // The starter island: 4 x 3 tiles in the middle.
  var START = [].concat(row(2, 3, 6), row(3, 3, 6), row(4, 3, 6));
  // Each land step adds these tiles (6 steps fill the whole 10 x 7 grid).
  var LAND_STEPS = [
    [].concat(col(2, 2, 4), col(7, 2, 4)),
    row(1, 2, 7),
    row(5, 2, 7),
    [].concat(col(1, 1, 5), col(8, 1, 5)),
    [].concat(row(0, 1, 8), row(6, 1, 8)),
    [].concat(col(0, 0, 6), col(9, 0, 6))
  ];
  var CATEGORIES = [
    { id: 'land', name: 'Land' },
    { id: 'buildings', name: 'Buildings' },
    { id: 'details', name: 'Details' }
  ];
  var MAX_LEVELS = 5;
  var MAX_PRICE = 100000;

  var STARTER_CATALOG = [
    { id: 'land', name: 'More land', category: 'land', multi: false, picture: 'starter:land', order: 0,
      levels: [{ price: 600 }, { price: 900 }, { price: 1300 }, { price: 1800 }, { price: 2400 }, { price: 3000 }] },
    { id: 'house', name: 'House', category: 'buildings', multi: true, picture: 'starter:house', order: 10, unlock: 1,
      levels: [{ price: 800 }, { price: 1200 }, { price: 1800 }] },
    { id: 'bakery', name: 'Bakery', category: 'buildings', multi: false, picture: 'starter:bakery', order: 20, unlock: 2,
      levels: [{ price: 1500 }, { price: 2200 }, { price: 3000 }] },
    { id: 'beis-chabad', name: 'Beis Chabad', category: 'buildings', multi: false, picture: 'starter:beis-chabad', order: 5, unlock: 1,
      levels: [{ price: 2000 }, { price: 3000 }, { price: 4500 }] },
    { id: 'tree', name: 'Tree', category: 'details', multi: true, picture: 'starter:tree', order: 40, unlock: 1,
      levels: [{ price: 200 }, { price: 450 }] },
    { id: 'flower-bed', name: 'Flower bed', category: 'details', multi: true, picture: 'starter:flower-bed', order: 50, unlock: 2,
      levels: [{ price: 150 }] }
  ];
  // ---------- the goal: grow the Beis Chabad ----------
  // The island level is the Beis Chabad's level + 1 (1 before he builds it). Each Beis Chabad level needs certain
  // buildings first (GOALS[n] = what he needs to reach Beis Chabad level n + 1). Each island level opens more land
  // (LAND_LIMIT), new shop items (item.unlock = the island level that opens it) and higher upgrade levels.
  var BEIS_CHABAD = 'beis-chabad';
  var GOALS = [
    { title: 'Build your Beis Chabad', needs: [{ itemId: 'house', count: 1, label: 'a House' }] },
    { title: 'Grow your Beis Chabad to level 2', needs: [{ itemId: 'bakery', count: 1, label: 'a Bakery' }, { itemId: 'house', count: 2, label: '2 Houses' }] },
    { title: 'Grow your Beis Chabad into a big center', needs: [{ itemId: 'bakery', count: 1, level: 2, label: 'Bakery at level 2' },
      { itemId: 'house', count: 3, label: '3 Houses' }, { itemId: 'tree', count: 2, label: '2 Trees' }, { itemId: 'flower-bed', count: 2, label: '2 Flower beds' }] }
  ];
  var LAND_LIMIT = [0, 1, 3, 5, 6]; // land steps open at island level 1, 2, 3, 4
  var MAX_ISLAND_LEVEL = LAND_LIMIT.length - 1;
  function itemsOf(island) {
    var items = island && island.items && typeof island.items === 'object' ? island.items : {};
    return Object.keys(items).map(function (k) { return items[k]; }).filter(function (it) { return it && it.itemId; });
  }
  function beisChabadLevel(island) {
    return itemsOf(island).reduce(function (m, it) { return it.itemId === BEIS_CHABAD ? Math.max(m, Math.floor(Number(it.level) || 1)) : m; }, 0);
  }
  function islandLevel(island) { return Math.min(MAX_ISLAND_LEVEL, 1 + beisChabadLevel(island)); }
  function landLimit(level) { return LAND_LIMIT[Math.max(1, Math.min(MAX_ISLAND_LEVEL, level))]; }
  // The highest level an upgrade may reach at this island level (the Beis Chabad itself follows the goals instead).
  function maxItemLevel(level) { return level >= 3 ? 99 : level; }
  // The goal he is working on now, with a tick per need. null when the Beis Chabad is as big as it gets.
  function currentGoal(island) {
    var bc = beisChabadLevel(island), goal = GOALS[bc];
    if (!goal) return null;
    var items = itemsOf(island);
    var needs = goal.needs.map(function (n) {
      var have = items.filter(function (it) { return it.itemId === n.itemId && (Number(it.level) || 1) >= (n.level || 1); }).length;
      return { itemId: n.itemId, count: n.count, level: n.level || 1, label: n.label, have: Math.min(have, n.count), done: have >= n.count };
    });
    return { toLevel: bc + 1, title: goal.title, needs: needs, done: needs.every(function (n) { return n.done; }), step: bc + 1, steps: GOALS.length };
  }
  // Why he cannot buy / upgrade this yet ('' = he can). kind 'buy' | 'upgrade' (toLevel) | 'land'.
  function lockReason(island, item, kind, toLevel) {
    var lv = islandLevel(island);
    if (kind === 'land') return (Number(island && island.land) || 0) >= landLimit(lv) && landLimit(lv) < LAND_LIMIT[MAX_ISLAND_LEVEL]
      ? 'Grow your Beis Chabad to get more land.' : '';
    if (!item) return '';
    var goalText = function (g) {
      var l = g.needs.filter(function (n) { return !n.done; }).map(function (n) { return n.label; });
      return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l.join('');
    };
    if (item.id === BEIS_CHABAD && (kind === 'buy' || kind === 'upgrade')) {
      var g = currentGoal(island);
      if (g && !g.done) return 'First build ' + goalText(g) + '.';
      return '';
    }
    if (kind === 'buy' && (Number(item.unlock) || 1) > lv) return 'Opens at island level ' + item.unlock + '. Grow your Beis Chabad first.';
    if (kind === 'upgrade' && toLevel > maxItemLevel(lv)) return 'Level ' + toLevel + ' opens at island level ' + toLevel + '. Grow your Beis Chabad first.';
    return '';
  }
  // ---------- the avatar ----------
  // One avatar per boy. Each part has options; price 0 = free for everyone, a price = bought once with island coins
  // (then his to wear any time). The look and what he owns are saved on his island (avatar: { look, owned }).
  function opt(id, name, price, color) { var o = { id: id, name: name, price: price || 0 }; if (color) o.color = color; return o; }
  var AVATAR_PARTS = [
    { id: 'skin', name: 'Skin', colors: true, options: [opt('s1', 'Light', 0, '#f8dcc4'), opt('s2', 'Fair', 0, '#f1c7a3'), opt('s3', 'Medium', 0, '#d9a57b'),
      opt('s4', 'Tan', 0, '#b97f55'), opt('s5', 'Brown', 0, '#8a5a3b')] },
    { id: 'hair', name: 'Hair', options: [opt('short', 'Short'), opt('curly', 'Curly'), opt('wavy', 'Wavy'), opt('buzz', 'Buzz cut')] },
    { id: 'hairColor', name: 'Hair color', colors: true, options: [opt('black', 'Black', 0, '#1f1a17'), opt('brown', 'Brown', 0, '#5b3a21'),
      opt('light-brown', 'Light brown', 0, '#8c5e34'), opt('red', 'Red', 0, '#a8461f'), opt('blond', 'Blond', 0, '#d8b25c')] },
    { id: 'beard', name: 'Beard', options: [opt('none', 'No beard'), opt('short', 'Short beard'), opt('full', 'Full beard')] },
    { id: 'eyes', name: 'Eye color', colors: true, options: [opt('brown', 'Brown', 0, '#5a3a1e'), opt('hazel', 'Hazel', 0, '#8a6a2f'),
      opt('green', 'Green', 0, '#3f7d4a'), opt('blue', 'Blue', 0, '#3a6fc4'), opt('gray', 'Gray', 0, '#6b7380')] },
    { id: 'kippah', name: 'Kippah', options: [opt('velvet', 'Velvet kippah'), opt('knitted', 'Knitted kippah', 300), opt('gold-rim', 'Kippah with gold rim', 600)] },
    { id: 'kippahColor', name: 'Kippah color', colors: true, options: [opt('black', 'Black', 0, '#15171c'), opt('navy', 'Navy', 0, '#1d2d5c'),
      opt('blue', 'Blue', 0, '#2f6fe0'), opt('gray', 'Gray', 0, '#6b7280'), opt('maroon', 'Maroon', 0, '#7a1f2b'), opt('white', 'White', 0, '#f4f4f0')] },
    { id: 'clothes', name: 'Clothes', options: [opt('white-shirt', 'White shirt'), opt('polo', 'Polo shirt'), opt('sweater', 'Striped sweater', 250),
      opt('vest', 'Shirt and vest', 400), opt('suit', 'Suit jacket', 900)] },
    { id: 'clothesColor', name: 'Shirt / vest color', colors: true, options: [opt('blue', 'Blue', 0, '#3a86e8'), opt('navy', 'Navy', 0, '#24366e'),
      opt('green', 'Green', 0, '#2e9a5a'), opt('red', 'Red', 0, '#c8423a'), opt('purple', 'Purple', 0, '#7247c9'), opt('gray', 'Gray', 0, '#7b8494')] }
  ];
  function avatarOption(part, id) {
    var p = AVATAR_PARTS.filter(function (x) { return x.id === part; })[0];
    return p ? p.options.filter(function (o) { return o.id === id; })[0] || null : null;
  }
  function avatarDefaults() {
    return { skin: 's2', hair: 'short', hairColor: 'brown', beard: 'none', eyes: 'brown', kippah: 'velvet', kippahColor: 'black', clothes: 'white-shirt', clothesColor: 'blue' };
  }
  // A saved avatar made safe: every part a real option, worn only if free or owned; owned = "part:id" keys of real priced options.
  function cleanAvatar(raw) {
    var a = raw && typeof raw === 'object' ? raw : {}, look = {}, owned = {}, d = avatarDefaults();
    var ownedRaw = a.owned && typeof a.owned === 'object' ? a.owned : {};
    Object.keys(ownedRaw).forEach(function (k) {
      var p = String(k).split(':'), o = avatarOption(p[0], p[1]);
      if (ownedRaw[k] === true && o && o.price > 0) owned[k] = true;
    });
    var l = a.look && typeof a.look === 'object' ? a.look : {};
    AVATAR_PARTS.forEach(function (p) {
      var o = avatarOption(p.id, String(l[p.id] || ''));
      look[p.id] = o && (o.price === 0 || owned[p.id + ':' + o.id]) ? o.id : d[p.id];
    });
    return { look: look, owned: owned };
  }
  // How many tiles an item stands on: buildings 2 x 2, everything else 1 x 1. Its (x, y) is the back corner tile
  // (smallest column and row); it covers x..x+size-1 and y..y+size-1.
  function sizeOf(item) { return item && item.category === 'buildings' ? 2 : 1; }
  function footprint(x, y, size) {
    var out = [];
    for (var dx = 0; dx < size; dx++) for (var dy = 0; dy < size; dy++) out.push(key(x + dx, y + dy));
    return out;
  }
  // Can item `iid` stand at (x, y)? All its tiles are his land and no other placed item covers any of them.
  // items: { iid: { itemId, x, y } }, catalog: { itemId: item } (or an array). Returns '' or the reason.
  function placeProblem(level, items, catalog, iid, x, y) {
    var cat = Array.isArray(catalog) ? catalog.reduce(function (m, i) { m[i.id] = i; return m; }, {}) : (catalog || {});
    var me = items[iid];
    if (!me) return 'That is not on your island.';
    var land = tilesFor(level), mine = footprint(x, y, sizeOf(cat[me.itemId]));
    if (!mine.every(function (k) { return land[k]; })) return 'That spot is water. Buy more land to build there.';
    var taken = {};
    Object.keys(items).forEach(function (id) {
      var o = items[id];
      if (id === iid || !Number.isInteger(o.x) || !Number.isInteger(o.y)) return;
      footprint(o.x, o.y, sizeOf(cat[o.itemId])).forEach(function (k) { taken[k] = true; });
    });
    if (mine.some(function (k) { return taken[k]; })) return 'Something is already there.';
    return '';
  }

  function key(c, r) { return c + ',' + r; }
  function landLevel(island) {
    var n = Math.floor(Number(island && island.land) || 0);
    return Math.max(0, Math.min(LAND_STEPS.length, n));
  }
  // Every tile the boy owns at this land level, as "c,r" keys.
  function tilesFor(level) {
    var out = {};
    START.forEach(function (t) { out[key(t[0], t[1])] = true; });
    for (var i = 0; i < Math.min(level, LAND_STEPS.length); i++) LAND_STEPS[i].forEach(function (t) { out[key(t[0], t[1])] = true; });
    return out;
  }
  function isOwnedTile(level, c, r) { return tilesFor(level)[key(c, r)] === true; }

  var api = { COLS: COLS, ROWS: ROWS, START: START, LAND_STEPS: LAND_STEPS, CATEGORIES: CATEGORIES, MAX_LEVELS: MAX_LEVELS,
    MAX_PRICE: MAX_PRICE, STARTER_CATALOG: STARTER_CATALOG, AVATAR_PARTS: AVATAR_PARTS, avatarOption: avatarOption,
    avatarDefaults: avatarDefaults, cleanAvatar: cleanAvatar, GOALS: GOALS, LAND_LIMIT: LAND_LIMIT, MAX_ISLAND_LEVEL: MAX_ISLAND_LEVEL,
    beisChabadLevel: beisChabadLevel, islandLevel: islandLevel, landLimit: landLimit, maxItemLevel: maxItemLevel, currentGoal: currentGoal, lockReason: lockReason, sizeOf: sizeOf, footprint: footprint, placeProblem: placeProblem, tilesFor: tilesFor, isOwnedTile: isOwnedTile, landLevel: landLevel, tileKey: key };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MyIslandLayout = api;
})(typeof window !== 'undefined' ? window : null);
