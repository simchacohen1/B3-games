const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const effort = require('../backend/functions/effort-stars-core.cjs');
const island = require('../backend/functions/my-island-core.cjs');
const layout = require('../backend/functions/my-island-layout.cjs');
const purchase = require('../backend/functions/rewards-purchase-core.cjs');
const prizeWeek = require('../backend/functions/prize-week-core.cjs');
const NOW = Date.parse('2026-12-14T20:00:00Z'), DAY = 86400000;

function mem(initial) {
  const data = structuredClone(initial || {}), parts = p => p.split('/').filter(Boolean);
  const clean = v => { if (v == null) return undefined; if (typeof v !== 'object' || Array.isArray(v)) return v; const o = {}; for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) o[k] = c; } return Object.keys(o).length ? o : undefined; };
  const get = p => { let n = data; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : structuredClone(n); };
  const put = (p, v) => { const ks = parts(p); let n = data; for (const k of ks.slice(0, -1)) n = n[k] = n[k] && typeof n[k] === 'object' ? n[k] : {}; const c = clean(v); if (c === undefined) delete n[ks.at(-1)]; else n[ks.at(-1)] = c; };
  return { data, get: async p => get(p), set: async (p, v) => put(p, v), update: async (p, v) => { for (const [k, x] of Object.entries(v)) put(`${p}/${k}`, x); },
    tx: async (p, fn) => { fn(null); const next = fn(get(p)); if (next === undefined) return { committed: false, snapshot: { val: () => get(p) } }; put(p, next); return { committed: true, snapshot: { val: () => get(p) } }; } };
}
const world = (extra = {}, setting = { enabled: true }) => mem({ studentRewards: { settings: { effortStars: setting }, students: { s1: { name: 'Test Boy', classId: 'c1', rewardBalance: 0, ...extra } } } });
const payer = store => { const paid = new Set(); const list = []; return { list, bonus: async b => { if (paid.has(b.requestId)) return { ok: true, newlyAwarded: false }; paid.add(b.requestId); list.push(b); return { ok: true, newlyAwarded: true }; } }; };
let n = 0;
const send = (store, bonus, o) => effort.report({ store, bonus, studentId: 's1', rewardStudentId: 's1', tool: 'shorashim', batchId: `b${++n}`, seconds: 60, answers: [], nowMs: NOW, ...o });
const stars = store => effort.starsOf(store.data.studentRewards.students.s1.rewardBalance);
const slow = (ok, w = 'w1') => ({ w, ok, ms: 6000 });

test('a fast boy who is right and a slow boy who is wrong earn the same for the same time', async () => {
  const fast = world(), slowBoy = world(), p = payer();
  for (let m = 1; m <= 20; m++) {
    await send(fast, p.bonus, { nowMs: NOW + m * 60000, answers: Array.from({ length: 8 }, () => ({ w: 'a', ok: true, ms: 2500 })) });
    await send(slowBoy, p.bonus, { nowMs: NOW + m * 60000, answers: [{ w: 'a', ok: false, ms: 20000 }, { w: 'b', ok: true, ms: 25000 }] });
  }
  assert.equal(stars(fast), 100); assert.equal(stars(slowBoy), 100);
});
test('no daily limit: three hours pay every minute, and half points never drift', async () => {
  const s = world({ rewardBalance: 0.1 }), p = payer();
  for (let m = 1; m <= 180; m++) await send(s, p.bonus, { tool: 'posuk', nowMs: NOW - 4 * 3600000 + m * 60000 });
  assert.equal(s.data.studentRewards.students.s1.rewardBalance, 90.1);
});
test('idle, random tapping, a retry and a second tab earn nothing extra', async () => {
  const s = world(), p = payer();
  await send(s, p.bonus, { answers: [] });
  assert.equal(stars(s), 0, 'no answers');
  const tap = await send(s, p.bonus, { nowMs: NOW + 60000, answers: Array.from({ length: 30 }, () => ({ w: 'a', ok: false, ms: 300 })) });
  assert.equal(tap.tapping, true); assert.equal(stars(s), 0, 'tapping');
  await send(s, p.bonus, { nowMs: NOW + 120000, batchId: 'same', answers: [slow(true), slow(true)] });
  assert.equal(stars(s), 5);
  await send(s, p.bonus, { nowMs: NOW + 180000, batchId: 'same', answers: [slow(true), slow(true)] });
  assert.equal(stars(s), 5, 'retry');
  for (let i = 0; i < 10; i++) await send(s, p.bonus, { tool: 'posuk', nowMs: NOW + 121000, seconds: 120 });
  assert.equal(stars(s), 5, 'other tabs at the same moment');
});
test('a made-up time is refused or cut to real time', async () => {
  const s = world(), p = payer();
  assert.equal((await send(s, p.bonus, { tool: 'posuk', seconds: 9999 })).ok, false);
  assert.equal((await send(s, p.bonus, { tool: 'toString' })).ok, false);
  await send(s, p.bonus, { tool: 'posuk', seconds: 1 });
  assert.ok((await send(s, p.bonus, { tool: 'posuk', seconds: 120, nowMs: NOW + 10000 })).accepted <= 13);
});
test('+50 for a hard word: 4 real misses over 2 days, then 3 right; once', async () => {
  const s = world(), p = payer();
  await send(s, p.bonus, { nowMs: NOW, answers: [slow(false), slow(false)] });
  await send(s, p.bonus, { nowMs: NOW + 60000, answers: [slow(false), slow(false), slow(true), slow(true), slow(true)] });
  assert.equal(p.list.length, 0, 'one day is not enough');
  await send(s, p.bonus, { nowMs: NOW + DAY, answers: [slow(false), slow(true), slow(true), slow(true)] });
  assert.deepEqual(p.list.map(b => b.stars), [50]);
  await send(s, p.bonus, { nowMs: NOW + 2 * DAY, answers: [slow(true), slow(true), slow(true)] });
  assert.equal(p.list.length, 1);
});
test('missing on purpose by fast tapping never builds a hard word', () => {
  let w = null; for (let i = 0; i < 9; i++) w = effort.nextWord(w, [{ ok: false, ms: 400 }], `d${i}`);
  assert.equal(w.miss, 0);
});
test('+100 for 4 days on the same level, and the next one needs 4 new days', async () => {
  const s = world(), p = payer(); let at = NOW;
  const day = async (level, d) => { for (let m = 0; m <= 11; m++) await send(s, p.bonus, { level, nowMs: at + d * DAY + m * 60000, answers: [slow(true), slow(true)] }); };
  for (let d = 0; d < 4; d++) await day(3, d);
  assert.deepEqual(p.list.map(b => b.stars), [100]);
  for (let d = 4; d < 7; d++) await day(3, d);
  assert.equal(p.list.length, 1);
  await day(3, 7); assert.equal(p.list.length, 2);
});
test('the switch: off by default, on for all, or only for named classes', async () => {
  assert.equal(await effort.enabledFor(world({}, null), 's1'), false);
  assert.equal(await effort.enabledFor(world({}, { enabled: false }), 's1'), false);
  assert.equal(await effort.enabledFor(world(), 's1'), true);
  assert.equal(await effort.enabledFor(world({}, { enabled: true, classes: { c1: true } }), 's1'), true);
  assert.equal(await effort.enabledFor(world({}, { enabled: true, classes: { other: true } }), 's1'), false);
});
test('history: one line a day', () => {
  const [r] = effort.historyRows({ '2026-12-14': { seconds: 605, tools: { shorashim: 605 }, lastAt: 5 } });
  assert.equal(r.amount, 5); assert.match(r.reason, /10 minutes \(Shorashim\)/);
});

const withIsland = (balance, isl) => { const s = world({ rewardBalance: balance }); s.data.myIsland = { islands: { s1: isl } }; return s; };
const ctx = (id, at = NOW) => ({ studentId: 's1', purchaseId: id, nowMs: at });
test('My Island takes the gift first, then stars, and the numbers add up', async () => {
  const s = withIsland(30.5, { coins: 150 });
  const r = await island.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' });
  assert.equal(r.ok, true); assert.equal(stars(s), 55); assert.equal(r.coins, 55); assert.equal(r.island.gift, 0);
  assert.equal((await island.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' })).repeated, true); assert.equal(stars(s), 55);
});
test('not enough stars, or a locked item: nothing is taken', async () => {
  const s = withIsland(5, { coins: 100 });
  await assert.rejects(island.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' }), /250 more stars/);
  await assert.rejects(island.spend(s, ctx('p2'), { kind: 'buy', itemId: 'swings' }));
  assert.equal(stars(s), 50); assert.equal(s.data.myIsland.islands.s1.coins, 100);
});
test('a purchase that fails after the stars moved gives them all back', async () => {
  const s = withIsland(50, { coins: 7 }), tx = s.tx; let broke = false;
  s.tx = async (p, fn) => { if (p === 'myIsland/islands/s1' && s.data.myIsland.islands.s1.coins >= 400 && !broke) { broke = true; throw new Error('network'); } return tx(p, fn); };
  await assert.rejects(island.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' }), /network/);
  assert.equal(stars(s), 500); assert.equal(s.data.myIsland.islands.s1.coins, 7);
});
test('conversion: bought coins become stars, free coins stay an island gift', async () => {
  const s = withIsland(84, { coins: 695, bought: { old: { coins: 200, points: 20, left: 195, at: 1 } }, welcomeCoins: { coins: 500, at: 1 }, res: { kinds: ['wood', 'fish'], have: { wood: 1, fish: 1 } } });
  const r = await island.load(s, ctx(null));
  assert.equal(stars(s), 840 + 195); assert.equal(r.island.gift, 500); assert.equal(r.island.coins, 1535);
  await island.load(s, ctx(null, NOW + 1000)); assert.equal(stars(s), 1035, 'only once');
});
test('buildings give materials, never stars', async () => {
  const s = withIsland(10, { coins: 0, items: { h1: { itemId: 'house', level: 1, x: 3, y: 2, boughtAt: NOW - 3 * DAY, earnFrom: NOW - 3 * DAY } }, res: { kinds: ['wood', 'fish'], have: { wood: 5, fish: 1 }, day: 99999 } });
  const r = await island.collect(s, ctx(null), { instanceId: 'h1' });
  assert.equal(r.collected, 0); assert.deepEqual(r.materials, { fish: 2 }); assert.equal(stars(s), 100);
  assert.deepEqual((await island.collect(s, ctx(null), { instanceId: 'h1' })).materials, {});
});
test('switch off: the island still works in coins', async () => {
  const s = withIsland(100, { coins: 500 }); s.data.studentRewards.settings.effortStars.enabled = false;
  const r = await island.spend(s, ctx('p1'), { kind: 'buy', itemId: 'house' });
  assert.equal(r.coins, 100); assert.equal(r.effortStars, undefined); assert.equal(stars(s), 1000);
});
test('weekly limit counts real prizes only, frees canceled ones, and two tabs cannot pass it', async () => {
  const s = world({ rewardBalance: 100 }), at = new Date(NOW).toISOString();
  s.data.studentRewards.redemptionsByStudent = { s1: { a: { status: 'pending', requestedAt: at }, b: { status: 'canceled', requestedAt: at }, c: { status: 'approved', requestedAt: new Date(NOW - 9 * DAY).toISOString() } } };
  const one = await prizeWeek.check(s, 's1', true, NOW), two = await prizeWeek.check(s, 's1', true, NOW);
  assert.equal(one.ok, true); assert.equal(one.used, 1);
  assert.equal((await purchase.charge(s, 's1', 'x1', { rewardId: 'r', cost: 10, prizeSeq: one.seq })).ok, true);
  assert.equal((await purchase.charge(s, 's1', 'x2', { rewardId: 'r', cost: 10, prizeSeq: two.seq })).changed, true);
  s.data.studentRewards.redemptionsByStudent.s1.d = { status: 'pending', requestedAt: at };
  assert.match((await prizeWeek.check(s, 's1', true, NOW)).error, /Sunday/);
  assert.equal((await prizeWeek.check(s, 's1', false, NOW)).ok, true);
});
test('staging copies match the live server files', () => {
  for (const f of ['effort-stars-core.cjs', 'prize-week-core.cjs', 'my-island-core.cjs', 'my-island-layout.cjs', 'rewards-purchase-core.cjs', 'rewards-balance-core.cjs', 'posuk-review-core.cjs'])
    assert.equal(fs.readFileSync(`backend/functions/${f}`, 'utf8'), fs.readFileSync(`backend/functions-staging/${f}`, 'utf8'), f);
});
