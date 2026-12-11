const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../backend/functions/my-island-core.cjs');
const layout = require('../my-island/island-layout.js');
const prize = require('../backend/functions/rewards-purchase-core.cjs');
const policy = require('../arcade-open-policy.js');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = Date.parse('2026-12-13T20:00:00Z');

// A tiny in-memory Realtime Database with transaction semantics.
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
    data, failApply: false,
    get: async p => get(p),
    set: async (p, v) => put(p, v),
    update: async (p, v) => { for (const [k, x] of Object.entries(v)) put(p + '/' + k, x); },
    tx: async (p, fn) => {
      if (store.failApply && p.startsWith('myIsland/islands/') && get(p)?.pending && Object.keys(get(p).pending).length && store.chargedOnce) throw new Error('maxretry');
      const next = fn(get(p));
      if (next === undefined) return { committed: false, snapshot: { val: () => get(p) } };
      put(p, next);
      if (p.startsWith('studentRewards/students/')) store.chargedOnce = true;
      return { committed: true, snapshot: { val: () => get(p) } };
    }
  };
  return store;
}
const world = (balance, island) => memStore({ studentRewards: { students: { s1: { rewardBalance: balance, name: 'Test' } } }, myIsland: island ? { islands: { s1: island } } : {} });
const ctx = (pid, extra) => ({ studentId: 's1', b3StudentId: 'b1', purchaseId: pid, nowMs: NOW, ...(extra || {}) });
const balance = s => s.data.studentRewards.students.s1.rewardBalance;

test('the page and the server use the same island layout file', () => {
  assert.equal(read('backend/functions/my-island-layout.cjs'), read('my-island/island-layout.js'));
  assert.equal(read('backend/functions-staging/my-island-layout.cjs'), read('my-island/island-layout.js'));
  assert.equal(read('backend/functions-staging/my-island-core.cjs'), read('backend/functions/my-island-core.cjs'));
});

test('land steps fill the whole grid once, with no tile twice', () => {
  const all = [layout.START, ...layout.LAND_STEPS].flat().map(t => t.join(','));
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, layout.COLS * layout.ROWS);
  assert.equal(Object.keys(layout.tilesFor(0)).length, 12);
  assert.equal(Object.keys(layout.tilesFor(99)).length, 70);
});

test('My Island is closed by default like every other tool', () => {
  assert.ok(policy.isKnown('my-island'));
  assert.equal(policy.evaluate(undefined, 'my-island', NOW).open, false);
  assert.equal(policy.evaluate({ itemAccess: {} }, 'my-island', NOW).open, false);
});

test('buying a building takes its price from the Student Rewards balance and puts it in his things', async () => {
  const s = world(200);
  const r = await core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'bakery' });
  assert.equal(r.ok, true);
  assert.equal(r.cost, 120);
  assert.equal(balance(s), 80);
  assert.equal(s.data.myIsland.islands.s1.items.p1.itemId, 'bakery');
  assert.equal(s.data.myIsland.islands.s1.items.p1.level, 1);
  assert.equal(s.data.studentRewards.students.s1.pendingCharges, undefined, 'marker cleared');
  assert.equal(s.data.myIsland.islands.s1.pending, undefined, 'reservation cleared');
  const h = s.data.studentRewards.myIslandSpendsByStudent.s1.p1;
  assert.equal(h.cost, 120);
  assert.equal(h.amount, -120);
  assert.equal(h.source, 'my-island');
  assert.equal(h.reason, 'My Island: Bakery');
  assert.equal(h.balanceAfter, 80);
});

test('never below zero: too few points changes nothing and says how many more he needs', async () => {
  const s = world(50);
  await assert.rejects(core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'bakery' }), e => e.code === 402 && e.need === 70);
  assert.equal(balance(s), 50);
  assert.deepEqual(s.data.myIsland.islands?.s1?.items || {}, {});
  assert.equal(s.data.myIsland.islands?.s1?.pending, undefined);
  assert.equal(s.data.studentRewards.students.s1.pendingCharges, undefined);
});

test('a building he owns cannot be bought again; details (trees) can', async () => {
  const s = world(1000);
  await core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' });
  await assert.rejects(core.spend(s, ctx('p2'), { kind: 'buy', itemId: 'house' }), e => e.code === 409);
  assert.equal(balance(s), 920);
  await core.spend(s, ctx('p3'), { kind: 'buy', itemId: 'tree' });
  await core.spend(s, ctx('p4'), { kind: 'buy', itemId: 'tree' });
  assert.equal(balance(s), 880);
});

test('the same purchase sent twice is charged once', async () => {
  const s = world(500);
  await core.spend(s, ctx('p1'), { kind: 'land' });
  const again = await core.spend(s, ctx('p1'), { kind: 'land' });
  assert.equal(again.repeated, true);
  assert.equal(balance(s), 440);
  assert.equal(s.data.myIsland.islands.s1.land, 1);
});

test('upgrades go one level at a time, each costing its own price, and stop at the top level', async () => {
  const s = world(1000);
  await core.spend(s, ctx('b'), { kind: 'buy', itemId: 'bakery' });
  const u1 = await core.spend(s, ctx('u1'), { kind: 'upgrade', instanceId: 'b' });
  assert.equal(u1.cost, 180); assert.equal(u1.toLevel, 2);
  const u2 = await core.spend(s, ctx('u2'), { kind: 'upgrade', instanceId: 'b' });
  assert.equal(u2.cost, 260); assert.equal(u2.toLevel, 3);
  await assert.rejects(core.spend(s, ctx('u3'), { kind: 'upgrade', instanceId: 'b' }), e => e.code === 409);
  assert.equal(balance(s), 1000 - 120 - 180 - 260);
});

test('land grows step by step with rising prices, up to the last step', async () => {
  const s = world(5000);
  const prices = [];
  for (let i = 0; i < 6; i++) prices.push((await core.spend(s, ctx('l' + i), { kind: 'land' })).cost);
  assert.deepEqual(prices, [60, 90, 130, 180, 240, 300]);
  await assert.rejects(core.spend(s, ctx('l7'), { kind: 'land' }), e => e.code === 409);
  assert.equal(s.data.myIsland.islands.s1.land, 6);
});

test('another purchase still going through blocks a second one (no double buy from two tabs)', async () => {
  const s = world(1000, { pending: { other: { kind: 'buy', at: NOW - 1000 } } });
  await assert.rejects(core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' }), e => e.code === 409);
  assert.equal(balance(s), 1000);
});

test('if saving the island fails after the charge, the points are given back', async () => {
  const s = world(300);
  s.failApply = true;
  await assert.rejects(core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' }), e => e.code === 409);
  assert.equal(balance(s), 300);
  assert.equal(s.data.studentRewards.students.s1.pendingCharges, undefined);
});

test('repair: a stale charge with no island change is refunded; one that was applied is kept', async () => {
  const s = world(100, { land: 1, log: { kept: { kind: 'land', cost: 60, at: NOW - 600000 } } });
  s.data.studentRewards.students.s1.pendingCharges = {
    lost: { kind: 'my-island', cost: 40, at: NOW - 600000 },
    kept: { kind: 'my-island', cost: 60, at: NOW - 600000 },
    fresh: { kind: 'my-island', cost: 10, at: NOW - 1000 },
    prize: { rewardId: 'x', cost: 5, at: NOW - 600000 },
    goal: { kind: 'class-reward', cost: 7, at: NOW - 600000 }
  };
  const r = await core.repair(s, 's1', NOW);
  assert.equal(r.refunded, 40);
  assert.equal(balance(s), 140);
  assert.deepEqual(Object.keys(s.data.studentRewards.students.s1.pendingCharges).sort(), ['fresh', 'goal', 'prize']);
});

test('Prize Store repair never refunds a My Island charge', async () => {
  const s = world(0, { land: 1, log: { k: { at: NOW } } });
  s.data.studentRewards.students.s1.pendingCharges = { k: { kind: 'my-island', cost: 60, at: NOW - 600000 } };
  await prize.repair(s, 's1', NOW);
  assert.equal(balance(s), 0);
  assert.ok(s.data.studentRewards.students.s1.pendingCharges.k);
});

test('placing: only on his own land, never on top of something, and it is free', async () => {
  const s = world(1000);
  await core.spend(s, ctx('h'), { kind: 'buy', itemId: 'house' });
  await core.spend(s, ctx('t'), { kind: 'buy', itemId: 'tree' });
  const before = balance(s);
  await assert.rejects(core.place(s, ctx(), { instanceId: 'h', x: 0, y: 0 }), /water/);
  await core.place(s, ctx(), { instanceId: 'h', x: 3, y: 2 });
  await assert.rejects(core.place(s, ctx(), { instanceId: 't', x: 3, y: 2 }), /already there/);
  await core.place(s, ctx(), { instanceId: 't', x: 4, y: 2 });
  const moved = await core.place(s, ctx(), { instanceId: 'h', away: true });
  assert.equal(moved.island.items.h.x, undefined);
  await assert.rejects(core.place(s, ctx(), { instanceId: 'nope', x: 3, y: 3 }));
  assert.equal(balance(s), before);
});

test('owner items: checked before saving, then appear in the shop without a code change', async () => {
  const s = world(0);
  assert.throws(() => core.cleanItem({ id: 'Bad Id', name: 'x', category: 'buildings', picture: 'starter:house', levels: [{ price: 5 }] }));
  assert.throws(() => core.cleanItem({ id: 'swing', name: 'Swing', category: 'details', picture: 'starter:tree', levels: [{ price: 0 }] }));
  assert.throws(() => core.cleanItem({ id: 'swing', name: 'Swing', category: 'details', picture: 'javascript:alert(1)', levels: [{ price: 5 }] }));
  assert.throws(() => core.cleanItem({ id: 'swing', name: 'Swing', category: 'land', picture: 'starter:tree', levels: [{ price: 5 }] }));
  const pic = 'https://firebasestorage.googleapis.com/v0/b/b3-games.firebasestorage.app/o/myIsland%2Fitems%2Fa.webp?alt=media&token=t';
  await core.saveItem(s, { email: 'owner' }, { id: 'swing', name: 'Swing set', category: 'details', picture: pic, levels: [{ price: 40 }, { price: 60 }], order: 50 });
  await core.saveItem(s, { email: 'owner' }, { id: 'bakery', name: 'Bakery', category: 'buildings', picture: 'starter:bakery', levels: [{ price: 150 }] });
  const shop = await core.load(s, { studentId: 's1' });
  const swing = shop.catalog.find(i => i.id === 'swing');
  assert.equal(swing.levels[1].price, 60);
  assert.equal(swing.multi, true);
  assert.equal(shop.catalog.find(i => i.id === 'bakery').levels[0].price, 150, 'a saved item replaces its starter default');
  await core.saveItem(s, { email: 'owner' }, { ...swing, hidden: true });
  assert.equal((await core.load(s, { studentId: 's1' })).catalog.some(i => i.id === 'swing'), false, 'hidden items leave the shop');
});

test('a broken catalog record is left out, never shown half-made', () => {
  const c = core.mergeCatalog({ junk: { name: 'x' }, house: { name: '' } });
  assert.equal(c.junk, undefined);
  assert.equal(c.house.name, 'House');
});

test('every spend shows in his Student Rewards point history with a plain line', async () => {
  const s = world(1000);
  await core.spend(s, ctx('l1'), { kind: 'land' });
  await core.spend(s, ctx('b'), { kind: 'buy', itemId: 'bakery' });
  await core.spend(s, ctx('u'), { kind: 'upgrade', instanceId: 'b' });
  const h = s.data.studentRewards.myIslandSpendsByStudent.s1;
  assert.deepEqual([h.l1.reason, h.b.reason, h.u.reason], ['My Island: more land (step 1)', 'My Island: Bakery', 'My Island: Bakery → level 2']);
  assert.deepEqual([h.l1.amount, h.b.amount, h.u.amount], [-60, -120, -180]);
  const spent = Object.values(h).reduce((a, r) => a + r.cost, 0);
  assert.equal(balance(s) + spent, 1000, 'history adds up to what left the balance');
});

test('a refused or failed purchase leaves no history line', async () => {
  const s = world(10);
  await assert.rejects(core.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' }));
  const f = world(300); f.failApply = true;
  await assert.rejects(core.spend(f, ctx('p2'), { kind: 'buy', itemId: 'house' }));
  assert.equal(s.data.studentRewards.myIslandSpendsByStudent, undefined);
  assert.equal(f.data.studentRewards.myIslandSpendsByStudent, undefined);
});

test('if the history line could not be saved, repair writes it later from the island log', async () => {
  const s = world(100, { land: 1, log: { k: { kind: 'land', itemId: 'land', itemName: 'More land', toLevel: 1, cost: 60, at: NOW - 600000 } } });
  s.data.studentRewards.students.s1.pendingCharges = { k: { kind: 'my-island', cost: 60, at: NOW - 600000 } };
  await core.repair(s, 's1', NOW);
  const h = s.data.studentRewards.myIslandSpendsByStudent.s1.k;
  assert.equal(h.reason, 'My Island: more land (step 1)');
  assert.equal(h.amount, -60);
  assert.equal(balance(s), 100, 'kept, not refunded');
  assert.equal(s.data.studentRewards.students.s1.pendingCharges, undefined);
});

test('boys and teachers see My Island lines: server history, boy page, teacher page and teacher load all read them', () => {
  for (const f of ['backend/functions/student-rewards-auto-award.js', 'backend/functions-staging/student-rewards-auto-award.js']) {
    const src = read(f);
    assert.match(src, /myIslandSpendsByStudent\/\$\{studentId\}/, f);
    assert.match(src, /source:"my-island"/, f);
  }
  for (const f of ['backend/functions/rewards-teacher-core.cjs', 'backend/functions-staging/rewards-teacher-core.cjs'])
    assert.match(read(f), /'classRewardContributionsByStudent','myIslandSpendsByStudent'/, f);
  const boy = read('student-rewards/student.js');
  assert.match(boy, /'my-island':'Spent on My Island'/);
  assert.match(boy, /src==='my-island'/);
  const teacher = read('student-rewards/teacher.js');
  assert.match(teacher, /OWNER_OPTIONAL_PATHS=\["myIslandSpendsByStudent"\]/);
  assert.match(teacher, /source:"my-island"/);
  assert.match(teacher, /kind:"My Island"/);
});

test('teacher load includes each boy\'s My Island spends', async () => {
  const src = read('backend/functions/rewards-teacher-core.cjs');
  assert.match(src, /myIslandSpendsByStudent:\{\}/);
});

test('My Island fits one screen under anything above it (staging banner, teacher bar): column layout, island and shop take the rest', () => {
  const css = read('my-island/island.css');
  assert.match(css, /body\{display:flex;flex-direction:column\}/);
  assert.match(css, /\.top\{height:var\(--top\);flex:none;/);
  assert.match(css, /\.layout\{display:flex;flex:1;min-height:0\}/, 'no fixed 100vh height that pushes the bottom off the screen');
  assert.doesNotMatch(css, /calc\(100vh - var\(--top\)\)/);
  assert.match(read('my-island/island.js'), /new ResizeObserver\(/, 'the island redraws when its area changes size');
});

test('myIslandAction caps its instances (cost safety, like teacherLabs), live and staging copies', () => {
  for (const f of ['backend/functions/my-island.js', 'backend/functions-staging/my-island.js'])
    assert.match(read(f), /onRequest\(\{ region: 'us-central1', maxInstances: 10,/, f);
});
