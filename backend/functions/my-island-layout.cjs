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
    { id: 'house', name: 'House', category: 'buildings', multi: false, picture: 'starter:house', order: 10,
      levels: [{ price: 800 }, { price: 1200 }, { price: 1800 }] },
    { id: 'bakery', name: 'Bakery', category: 'buildings', multi: false, picture: 'starter:bakery', order: 20,
      levels: [{ price: 1500 }, { price: 2200 }, { price: 3000 }] },
    { id: 'beis-chabad', name: 'Beis Chabad', category: 'buildings', multi: false, picture: 'starter:beis-chabad', order: 30,
      levels: [{ price: 2000 }, { price: 3000 }, { price: 4500 }] },
    { id: 'tree', name: 'Tree', category: 'details', multi: true, picture: 'starter:tree', order: 40,
      levels: [{ price: 200 }, { price: 300 }, { price: 450 }] }
  ];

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
    MAX_PRICE: MAX_PRICE, STARTER_CATALOG: STARTER_CATALOG, tilesFor: tilesFor, isOwnedTile: isOwnedTile, landLevel: landLevel, tileKey: key };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MyIslandLayout = api;
})(typeof window !== 'undefined' ? window : null);
