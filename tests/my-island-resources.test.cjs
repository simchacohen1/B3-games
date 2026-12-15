// My Island natural resources and trading between islands (backend/functions/my-island-core.cjs, my-island-layout).
// Regression tests: every island gets 2 or 3 resources (also old islands), they regrow a little each day up to a cap,
// some buildings use resources up, and a visitor buys a classmate's resource with coins that go to the classmate,
// atomically and never twice, without being able to change anything else on that island.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../backend/functions/my-island-core.cjs');
const layout = require('../my-island/island-layout.js');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = Date.parse('2026-12-14T20:00:00Z');
const DAY = layout.DAY_MS;

function memStore(initial) {
  const data = JSON.parse(JSON.stringify(initial || {}));
  const parts = p => p.split('/').filter(Boolean);
  const get = p => { let n = data; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : JSON.parse(JSON.stringify(n)); };
  const put = (p, v) => {
    const ks = parts(p); let n = data;
    for (const k of ks.slice(0, -1)) { if (!n[k] || typeof n[k] !== 'object') n[k] = {}; n = n[k]; }
    const clean = v => { if (v === null || v === undefined) return undefined; if (typeof v !== 'object' || Array.isArray(v)) return v; const o = {}; for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) o[k] = c; } return Object.keys(o).length ? o : undefined; };
    const c = clean(v); if (c === undefined) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = c;
  };
  const store = {
    data, failOn: null,
    get: async p => get(p),
    set: async (p, v) => put(p, v),
    update: async (p, v) => { for (const [k, x] of Object.entries(v)) put(p + '/' + k, x); },
    tx: async (p, fn) => {
      if (store.failOn && store.failOn(p)) throw new Error('maxretry');
      if (store.coldStart && fn(null) === undefined) return { committed: false, snapshot: { val: () => get(p) } };
      const next = fn(get(p));
      if (next === undefined) return { committed: false, snapshot: { val: () => get(p) } };
      put(p, next);
      return { committed: true, snapshot: { val: () => get(p) } };
    }
  };
  return store;
}
// Two classmates (buyer b, seller s) and a boy in another class (o).
const res = (list, stock) => ({ list, stock: { wood: 0, stone: 0, fish: 0, wool: 0, clay: 0, ...stock }, grownAt: NOW });
function classWorld(buyerIsland, sellerIsland) {
  return memStore({
    studentRewards: {
      students: { b: { name: 'Avi Buyer', classId: 'c1' }, s: { name: 'Sholom Seller', classId: 'c1' }, o: { name: 'Other Boy', classId: 'c2' } },
      enrollments: { c1: { b: true, s: true }, c2: { o: true } }
    },
    myIsland: { islands: { ...(buyerIsland ? { b: buyerIsland } : {}), ...(sellerIsland ? { s: sellerIsland } : {}) } }
  });
}
const isl = (st, id) => st.data.myIsland.islands[id];
const buy = (st, pid, req, now = NOW) => core.trade(st, { studentId: 'b', purchaseId: pid, nowMs: now }, { studentId: 's', ...req });

test('the page and both server copies use the same layout and core', () => {
  assert.equal(read('backend/functions/my-island-layout.cjs'), read('my-island/island-layout.js'));
  assert.equal(read('backend/functions-staging/my-island-layout.cjs'), read('my-island/island-layout.js'));
  assert.equal(read('backend/functions-staging/my-island-core.cjs'), read('backend/functions/my-island-core.cjs'));
});

// ---------- 1. every island gets 2 or 3 natural resources ----------
test('every boy gets 2 or 3 different real resources, always the same ones for the same boy, and all kinds are used', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const l = layout.resourcesFor('boy' + i);
    assert.ok(l.length === 2 || l.length === 3, l.join());
    assert.equal(new Set(l).size, l.length);
    l.forEach(id => { assert.ok(layout.resource(id)); seen.add(id); });
    assert.deepEqual(layout.resourcesFor('boy' + i), l, 'stable');
  }
  assert.equal(seen.size, layout.RESOURCES.length);
});

test('a new island gets its resources on first load, with a starting stock', async () => {
  const st = classWorld(null, null);
  const r = await core.load(st, { studentId: 'b', nowMs: NOW });
  const want = layout.resourcesFor('b');
  assert.deepEqual(r.island.res.list, want);
  for (const id of want) assert.equal(r.island.res.stock[id], layout.RES_START);
  assert.deepEqual(isl(st, 'b').res.list, want, 'saved on the island');
  assert.equal(r.island.earned, 0);
  assert.deepEqual(r.island.sales, []);
});

test('an existing island made before resources gets them too, and keeps everything else', async () => {
  const st = classWorld({ coins: 900, land: 2, items: { h: { itemId: 'house', level: 1, x: 3, y: 2 } }, welcomeCoins: { coins: 500, at: 1 } }, null);
  const r = await core.load(st, { studentId: 'b', nowMs: NOW });
  assert.deepEqual(r.island.res.list, layout.resourcesFor('b'));
  assert.equal(r.island.coins, 900);
  assert.equal(r.island.land, 2);
  assert.ok(r.island.items.h);
});

test('resources are given only once: a second load does not reset a used-up stock or change the list', async () => {
  const st = classWorld({ coins: 0, res: res(['fish', 'wool'], { fish: 1, wool: 0 }) }, null);
  const r = await core.load(st, { studentId: 'b', nowMs: NOW });
  assert.deepEqual(r.island.res.list, ['fish', 'wool']);
  assert.equal(r.island.res.stock.fish, 1);
  assert.equal(r.island.res.stock.wool, 0);
});

test('resources are given on a cold start too (Firebase first shows null)', async () => {
  const st = classWorld(null, null); st.coldStart = true;
  await core.ensureResources(st, 'b', NOW);
  assert.deepEqual(isl(st, 'b').res.list, layout.resourcesFor('b'));
});

// ---------- 2. regrowth with a cap ----------
test('natural resources regrow a little each day and stop at the cap; bought ones do not grow', () => {
  const r0 = layout.cleanRes(res(['wood', 'stone'], { wood: 0, stone: 11, clay: 2 }), 'x', NOW);
  const day1 = layout.cleanRes(r0, 'x', NOW + DAY - 1);
  assert.equal(day1.stock.wood, 0, 'not a whole day yet');
  const day2 = layout.cleanRes(r0, 'x', NOW + 2 * DAY + 5);
  assert.equal(day2.stock.wood, 2 * layout.RES_PER_DAY);
  assert.equal(day2.stock.stone, layout.RES_CAP, 'never above the cap');
  assert.equal(day2.stock.clay, 2, 'bought clay does not grow');
  const month = layout.cleanRes(r0, 'x', NOW + 30 * DAY);
  assert.equal(month.stock.wood, layout.RES_CAP, 'a long break still stops at the cap: no stockpiling');
  assert.equal(month.grownAt, NOW + 30 * DAY, 'only whole days are used up');
});

test('regrowth is saved as whole days, so part of a day is never lost', async () => {
  const st = classWorld({ coins: 0, res: res(['wood', 'stone'], { wood: 0 }) }, null);
  const r = await core.load(st, { studentId: 'b', nowMs: NOW + 1.5 * DAY });
  assert.equal(r.island.res.stock.wood, layout.RES_PER_DAY);
  assert.equal(r.island.res.nextAt, NOW + 2 * DAY);
});

// ---------- 3. buildings that need resources ----------
test('some buildings need a resource; without it the purchase is refused with a plain reason and nothing changes', async () => {
  const bakery = layout.STARTER_CATALOG.find(i => i.id === 'bakery');
  assert.deepEqual(layout.needsOf(bakery, 1), { clay: 3, wood: 2 });
  const st = classWorld({ coins: 5000, items: { bc: { itemId: 'beis-chabad', level: 3 } }, res: res(['fish', 'wool'], { fish: 6, wool: 6 }) }, null);
  await assert.rejects(core.spend(st, { studentId: 'b', purchaseId: 'p1', nowMs: NOW }, { kind: 'buy', itemId: 'bakery' }),
    e => e.code === 409 && /3 more Clay and 2 more Wood/.test(e.message) && /does not make Clay or Wood/.test(e.message) && /sail to a classmate/.test(e.message));
  assert.equal(isl(st, 'b').coins, 5000);
  assert.equal(Object.keys(isl(st, 'b').items).length, 1);
});

test('with the resources, buying uses them up together with the coins, in one write', async () => {
  const st = classWorld({ coins: 5000, items: { bc: { itemId: 'beis-chabad', level: 3 } }, res: res(['wood', 'clay'], { wood: 5, clay: 4 }) }, null);
  const r = await core.spend(st, { studentId: 'b', purchaseId: 'p1', nowMs: NOW }, { kind: 'buy', itemId: 'bakery' });
  assert.equal(r.ok, true);
  assert.equal(r.coins, 3500);
  assert.equal(r.island.res.stock.wood, 3);
  assert.equal(r.island.res.stock.clay, 1);
  assert.deepEqual(isl(st, 'b').log.p1.used, { clay: 3, wood: 2 });
});

test('the first House still needs no resources, so every boy can start', async () => {
  const house = layout.STARTER_CATALOG.find(i => i.id === 'house');
  assert.deepEqual(layout.needsOf(house, 1), {});
  const st = classWorld({ coins: 400 }, null);
  const r = await core.spend(st, { studentId: 'b', purchaseId: 'p1', nowMs: NOW }, { kind: 'buy', itemId: 'house' });
  assert.equal(r.ok, true);
});

test('every resource is needed by something, so each island has a reason to visit others', () => {
  const used = new Set();
  layout.STARTER_CATALOG.forEach(it => it.levels.forEach((l, i) => Object.keys(layout.needsOf(it, i + 1)).forEach(id => used.add(id))));
  assert.deepEqual([...used].sort(), layout.RESOURCES.map(r => r.id).sort());
  // With 2 or 3 of 5, every island is missing at least 2 resources that some building needs.
  for (let i = 0; i < 50; i++) assert.ok(layout.RESOURCES.length - layout.resourcesFor('k' + i).length >= 2);
});

test('the owner editing a starter item on the Add item page keeps its resource needs', () => {
  const cat = core.mergeCatalog({ bakery: { name: 'Bakery', category: 'buildings', picture: 'starter:bakery', levels: [{ price: 999 }, { price: 1999 }] } });
  assert.equal(cat.bakery.levels[0].price, 999);
  assert.deepEqual(cat.bakery.levels[0].needs, { clay: 3, wood: 2 });
  assert.deepEqual(cat.bakery.levels[1].needs, { stone: 3 });
  // A saved item can never add needs of its own.
  const custom = core.mergeCatalog({ hut: { name: 'Hut', category: 'buildings', picture: 'starter:house', levels: [{ price: 5, needs: { wood: 99 } }] } });
  assert.equal(custom.hut.levels[0].needs, undefined);
});

// ---------- 4. trading on a classmate's island ----------
test('a visitor buys a classmate\'s resource at the fixed price; the coins go to the owner automatically', async () => {
  const st = classWorld({ coins: 300, res: res(['fish', 'wool'], {}) }, { coins: 50, res: res(['wood', 'stone'], { wood: 8 }) });
  const r = await buy(st, 't1', { resource: 'wood', qty: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.cost, 3 * layout.resource('wood').price);
  assert.equal(isl(st, 'b').coins, 300 - 60);
  assert.equal(isl(st, 'b').res.stock.wood, 3, 'the buyer has the wood');
  assert.equal(isl(st, 's').res.stock.wood, 5, 'taken from the seller');
  assert.equal(isl(st, 's').coins, 50 + 60, 'the seller got the coins');
  assert.equal(isl(st, 's').earned, 60);
  assert.equal(isl(st, 's').sold.t1.paid, true);
  assert.equal(r.forSale.find(x => x.id === 'wood').left, 5);
  // The seller sees the sale, with the buyer's first name only.
  const seen = await core.load(st, { studentId: 's', nowMs: NOW });
  assert.equal(seen.island.earned, 60);
  assert.deepEqual(seen.island.sales[0], { name: 'Avi', resource: 'wood', qty: 3, coins: 60, at: NOW });
});

test('the same trade sent twice is paid once', async () => {
  const st = classWorld({ coins: 300, res: res(['fish', 'wool'], {}) }, { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) });
  await buy(st, 't1', { resource: 'wood', qty: 2 });
  const again = await buy(st, 't1', { resource: 'wood', qty: 2 });
  assert.equal(again.repeated, true);
  assert.equal(isl(st, 'b').coins, 260);
  assert.equal(isl(st, 's').coins, 40);
  assert.equal(isl(st, 's').res.stock.wood, 6);
});

test('too few coins: nothing changes on either island', async () => {
  const st = classWorld({ coins: 30, res: res(['fish', 'wool'], {}) }, { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) });
  await assert.rejects(buy(st, 't1', { resource: 'wood', qty: 2 }), e => e.code === 402 && e.need === 10);
  assert.equal(isl(st, 'b').coins, 30);
  assert.equal(isl(st, 's').res.stock.wood, 8);
  assert.equal(isl(st, 's').sold, undefined);
});

test('cannot buy more than the island has left, or more than the cap he may keep', async () => {
  const st = classWorld({ coins: 5000, res: res(['fish', 'wool'], { stone: 10 }) }, { coins: 0, res: res(['wood', 'stone'], { wood: 2, stone: 12 }) });
  await assert.rejects(buy(st, 't1', { resource: 'wood', qty: 3 }), e => e.code === 409 && /Only 2 Wood left/.test(e.message));
  await assert.rejects(buy(st, 't2', { resource: 'stone', qty: 3 }), e => e.code === 409 && /12 Stone at most/.test(e.message));
  assert.equal(isl(st, 'b').coins, 5000);
  assert.equal(isl(st, 's').res.stock.stone, 12);
  await assert.rejects(buy(st, 't3', { resource: 'wood', qty: 0 }), e => e.code === 400);
  await assert.rejects(buy(st, 't4', { resource: 'wood', qty: 99 }), e => e.code === 400);
});

test('only the island\'s own natural resources are for sale (no reselling), and not one the buyer makes himself', async () => {
  const st = classWorld({ coins: 5000, res: res(['wood', 'fish'], {}) }, { coins: 0, res: res(['wood', 'stone'], { wood: 8, clay: 5 }) });
  await assert.rejects(buy(st, 't1', { resource: 'clay', qty: 1 }), e => e.code === 409 && /does not make Clay/.test(e.message));
  await assert.rejects(buy(st, 't2', { resource: 'wood', qty: 1 }), e => e.code === 409 && /Your own island makes Wood/.test(e.message));
  await assert.rejects(buy(st, 't3', { resource: 'gold', qty: 1 }), e => e.code === 400);
  assert.equal(isl(st, 's').res.stock.clay, 5);
});

test('only classmates in the same class can trade; never with yourself', async () => {
  const st = classWorld({ coins: 5000, res: res(['fish', 'wool'], {}) }, { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) });
  st.data.myIsland.islands.o = { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) };
  await assert.rejects(core.trade(st, { studentId: 'b', purchaseId: 'x', nowMs: NOW }, { studentId: 'o', resource: 'wood', qty: 1 }), e => e.code === 403);
  await assert.rejects(core.trade(st, { studentId: 'b', purchaseId: 'y', nowMs: NOW }, { studentId: 'b', resource: 'wood', qty: 1 }), e => e.code === 400);
  st.data.studentRewards.students.s.active = false;
  await assert.rejects(buy(st, 'z', { resource: 'wood', qty: 1 }), e => e.code === 403);
  assert.equal(isl(st, 'o').res.stock.wood, 8);
});

test('a trade changes only the seller\'s stock, coins and sales: never his buildings, land, avatar or log', async () => {
  const seller = { coins: 10, land: 3, items: { h: { itemId: 'house', level: 2, x: 3, y: 2 } }, avatar: { look: { hair: 'curly' }, owned: { 'clothes:polo': true } },
    log: { old: { kind: 'buy', at: 1 } }, res: res(['wood', 'stone'], { wood: 8 }) };
  const st = classWorld({ coins: 300, res: res(['fish', 'wool'], {}) }, JSON.parse(JSON.stringify(seller)));
  await buy(st, 't1', { resource: 'wood', qty: 1 });
  const after = isl(st, 's');
  assert.deepEqual(after.items, seller.items);
  assert.equal(after.land, 3);
  assert.deepEqual(after.avatar, seller.avatar);
  assert.deepEqual(after.log, seller.log);
  const changed = Object.keys(after).filter(k => JSON.stringify(after[k]) !== JSON.stringify(seller[k])).sort();
  assert.deepEqual(changed, ['coins', 'earned', 'res', 'sold']);
});

test('a visit shows what is for sale (the island\'s natural resources only), even on an island never opened', async () => {
  const st = classWorld({ coins: 0 }, { coins: 0, res: res(['wood', 'stone'], { wood: 4, clay: 9 }) });
  const v = await core.visit(st, { studentId: 'b', nowMs: NOW }, { studentId: 's' });
  assert.deepEqual(v.forSale.map(x => [x.id, x.left, x.price]), [['wood', 4, 20], ['stone', 0, 30]]);
  delete st.data.myIsland.islands.s;
  const v2 = await core.visit(st, { studentId: 'b', nowMs: NOW }, { studentId: 's' });
  assert.deepEqual(v2.forSale.map(x => x.id), layout.resourcesFor('s'));
  assert.equal(st.data.myIsland.islands.s, undefined, 'a visit never writes');
  const list = await core.classmates(st, { studentId: 'b', nowMs: NOW });
  assert.deepEqual(list.classmates[0].resources, layout.resourcesFor('s'), 'the visit list says what each island makes');
});

test('the buyer\'s coins come from free coins first, so bought coins still return at their rate; sale coins can never become points', async () => {
  const st = classWorld({ coins: 1100, welcomeCoins: { coins: 500, at: 1 }, bought: { x: { coins: 1000, points: 100, left: 1000, at: 1 } }, res: res(['fish', 'wool'], {}) },
    { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) });
  await buy(st, 't1', { resource: 'wood', qty: 5 });
  assert.equal(isl(st, 'b').bought.x.left, 1000, '100 free coins paid first');
  assert.deepEqual(core.returnable(isl(st, 's')), { coins: 0, points: 0 }, 'the seller\'s coins are free coins');
});

// ---------- crash safety ----------
test('if the buyer cannot pay after the stock was taken, the stock goes back and no sale is left', async () => {
  const st = classWorld({ coins: 300, res: res(['fish', 'wool'], {}) }, { coins: 0, res: res(['wood', 'stone'], { wood: 8 }) });
  let n = 0;
  st.failOn = p => p === 'myIsland/islands/b' && ++n > 0 && st.data.myIsland.islands.s.sold;
  await assert.rejects(buy(st, 't1', { resource: 'wood', qty: 2 }), e => e.code === 409);
  st.failOn = null;
  assert.equal(isl(st, 's').res.stock.wood, 8);
  assert.equal(isl(st, 's').sold, undefined);
  assert.equal(isl(st, 'b').coins, 300);
});

test('repair: a sale the buyer paid for but the seller was not credited is paid once; an unpaid one is undone', async () => {
  const st = classWorld(
    { coins: 0, res: res(['fish', 'wool'], { wood: 2 }), log: { paid1: { kind: 'trade', itemId: 'wood', seller: 's', qty: 2, cost: 40, at: NOW - 600000 } } },
    { coins: 5, res: res(['wood', 'stone'], { wood: 3 }), sold: {
      paid1: { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 2, coins: 40, at: NOW - 600000, paid: false },
      lost1: { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 4, coins: 80, at: NOW - 600000, paid: false },
      fresh: { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 1, coins: 20, at: NOW - 1000, paid: false } } });
  await core.repair(st, 's', NOW);
  await core.repair(st, 's', NOW); // twice: still once
  const s = isl(st, 's');
  assert.equal(s.coins, 45);
  assert.equal(s.earned, 40);
  assert.equal(s.sold.paid1.paid, true);
  assert.equal(s.sold.lost1, undefined);
  assert.equal(s.res.stock.wood, 7, 'the unpaid 4 came back');
  assert.equal(s.sold.fresh.paid, false, 'a trade still going through is left alone');
});

test('the sales list keeps the newest sales only, and never drops one not paid yet', async () => {
  const sold = {};
  for (let i = 0; i < 20; i++) sold['p' + i] = { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 1, coins: 20, at: NOW - 100000 + i, paid: true };
  sold.open = { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 1, coins: 20, at: NOW - 200000, paid: false };
  sold.last = { buyer: 'b', buyerName: 'Avi', resource: 'wood', qty: 1, coins: 20, at: NOW, paid: false };
  const st = classWorld(null, { coins: 0, res: res(['wood', 'stone'], {}), sold });
  await core.settleSale(st, 's', 'last');
  const s = isl(st, 's');
  assert.ok(s.sold.open, 'not paid yet: kept');
  assert.equal(Object.values(s.sold).filter(x => x.paid).length, 12);
  assert.ok(s.sold.last && s.sold.p19 && !s.sold.p0);
});

// ---------- the page ----------
test('the page shows resources and earnings, and offers trading only while visiting', () => {
  const html = read('my-island/index.html'), js = read('my-island/island.js');
  assert.match(html, /id="resBar"/);
  assert.match(js, /api\('trade'/);
  assert.match(js, /earned/);
  // The visit panel's buy buttons send the classmate's id; the server checks everything again.
  assert.match(js, /studentId: state\.visiting\.id/);
});
