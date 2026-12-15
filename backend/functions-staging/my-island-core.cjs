'use strict';
// My Island: boys grow their own island with ISLAND COINS.
//
// Coins: each island has its own coin balance (myIsland/islands/<id>/coins). Every price in the island shop is in coins.
// A boy gets coins by trading Student Rewards points for them (the "exchange", from the Prize Store), at the rate
// the owner sets (myIsland/settings/coinsPerPoint, default 10).
// Every boy also starts with 500 free coins, once (welcome coins, grantWelcome below). They take no points.
// Returning coins (returnCoins below): coins he BOUGHT and has not used yet can go back into points, at the rate he bought
// them at. Each trade is kept as a batch (islands/<id>/bought/<purchaseId> = {coins, points, left}); spending uses his
// free coins first (welcome coins, gifts), then the oldest batch. Free coins can never become points.
// Spending coins (land, buildings, upgrades) is ONE atomic write on the island: check the coins, take them off, apply
// the change and log it. Coins can never go below zero.
//
// The exchange is the only step that touches points (studentRewards/students/<id>/rewardBalance). It runs here, on the
// server, never in the browser:
//   1. reserve   one purchase at a time per island (islands/<id>/pending/<purchaseId>), so a double click or two tabs
//                can never buy a single building twice or skip an upgrade level;
//   2. charge    the price comes off the balance together with a marker (pendingCharges/<purchaseId>, kind 'my-island'),
//                in ONE atomic write. If the balance is too low nothing changes: the balance can never go below zero;
//   3. apply     the island change and its log entry (islands/<id>/log/<purchaseId>) are ONE atomic write;
//   4. history   the exchange goes into the boy's Student Rewards point history
//                (studentRewards/myIslandSpendsByStudent/<id>/<purchaseId>, "Island coins (+200 coins)" -20), the same
//                way Prize Store purchases and class contributions do, so boys and teachers see where points went;
//   5. confirm   the marker is cleared.
// A crash at any step is repaired on the boy's next visit: marker + log entry -> the purchase stands (marker cleared);
// marker without a log entry -> the points go back (refund and marker removal are one atomic write, so only once).
// Placing and moving things is free, but also only through here: nobody can change an island from the browser.
//
// Natural resources (my-island-layout RESOURCES): every island makes 2 or 3 (islands/<id>/res = {list, stock, grownAt}),
// given once (ensureResources, also to islands made before resources existed). They regrow a little each day up to a cap.
// Some buildings use resources up (catalog levels[n].needs); one his island does not make he buys from a classmate:
// trade() below. The visitor pays island coins at the fixed price; the coins go to the island's owner automatically.
// A trade touches two islands, so it is three atomic steps, each safe to repeat, finished by repairSales() if a crash
// stops it half-way: 1. the seller's stock goes down and the sale is noted (islands/<seller>/sold/<purchaseId>, paid:false);
// 2. the buyer pays and gets the resource, with a log entry (islands/<buyer>/log/<purchaseId>), in ONE atomic write;
// 3. the seller gets the coins (sale marked paid). If step 2 cannot happen, the stock goes back and the sale is removed.
// A visitor can never change anything else on the other island.
//
// Catalog: myIsland/catalog/items/<id>. The starter items (my-island-layout.cjs) are the defaults; a saved item with the
// same id replaces its default. The owner adds and edits items on the Add item page, with no code change.
//
// store.get(path) -> value     store.tx(path, fn) -> RTDB-style transaction ({committed, snapshot})
// store.set(path, value)       store.update(path, flatValues)
const layout = require('./my-island-layout.cjs');
const purchase = require('./rewards-purchase-core.cjs');

const SR = 'studentRewards';
const ROOT = 'myIsland';
const KIND = 'my-island';
const STALE_MS = 5 * 60 * 1000;
const PENDING_STALE_MS = 2 * 60 * 1000;
const LOG_KEEP = 40;
const DEFAULT_COINS_PER_POINT = 10;
const MAX_COINS_PER_POINT = 1000;
const MAX_EXCHANGE_POINTS = 500;
const WELCOME_COINS = 500;
const ID = /^[A-Za-z0-9_-]{1,120}$/;
const ITEM_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const key = s => typeof s === 'string' && ID.test(s);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const err = (code, message, extra) => Object.assign(new Error(message), { code }, extra || {});
const studentPath = id => `${SR}/students/${id}`;
const historyPath = (id, pid) => `${SR}/myIslandSpendsByStudent/${id}/${pid}`;
const islandPath = id => `${ROOT}/islands/${id}`;
const RETURN_KIND = 'coins-return';
const TRADE_KIND = 'trade';
const SALES_KEEP = 12;

// ---------- natural resources ----------
function rawList(r) {
  const l = r && r.list;
  if (Array.isArray(l)) return l;
  // RTDB can hand back an array as an object with number keys.
  if (l && typeof l === 'object') return Object.keys(l).sort((a, b) => Number(a) - Number(b)).map(k => l[k]);
  return null;
}
// His resources grown to nowMs, or null while the island has none yet (ensureResources gives them).
function islandRes(raw, nowMs = Date.now()) {
  const r = raw && typeof raw === 'object' && raw.res && typeof raw.res === 'object' ? raw.res : null;
  const list = rawList(r);
  if (!list || list.length < 2 || list.length > 3 || !list.every(id => layout.resource(id)) || new Set(list).size !== list.length) return null;
  return layout.cleanRes({ ...r, list }, '', nowMs);
}
// The resources of an island that may not exist yet (a visit only reads): saved ones, or the ones it will get.
function resOrFuture(raw, studentId, nowMs) { return islandRes(raw, nowMs) || layout.cleanRes(null, studentId, nowMs); }
const storedRes = res => ({ list: res.list.slice(), stock: { ...res.stock }, grownAt: res.grownAt });
// Give an island its natural resources, once (new islands and islands made before resources existed). Safe to repeat.
async function ensureResources(store, studentId, nowMs = Date.now()) {
  if (!key(studentId)) return null;
  const attempt = create => store.tx(islandPath(studentId), cur => {
    if (cur === null && !create) return null; // cold start: wait for the real value
    const node = cur && typeof cur === 'object' ? cur : {};
    if (islandRes(node, nowMs)) return; // already has them: change nothing
    return { ...node, res: storedRes(layout.cleanRes(null, studentId, nowMs)) };
  });
  let tx = await attempt(false);
  if (tx && tx.committed && tx.snapshot.val() === null) tx = await attempt(true);
  return islandRes(await store.get(islandPath(studentId)), nowMs);
}
function publicRes(res) {
  if (!res) return null;
  return { list: res.list, stock: res.stock, cap: layout.RES_CAP, perDay: layout.RES_PER_DAY, nextAt: layout.nextGrowAt(res) };
}
// The sales he made to visitors, newest first (paid ones only), for his "coins from trading" panel.
function publicSales(raw) {
  const sold = raw && raw.sold && typeof raw.sold === 'object' ? raw.sold : {};
  return Object.values(sold).filter(x => x && x.paid === true && layout.resource(x.resource))
    .sort((a, b) => num(b.at) - num(a.at)).slice(0, 5)
    .map(x => ({ name: String(x.buyerName || 'A classmate').slice(0, 40), resource: x.resource, qty: Math.floor(num(x.qty)), coins: Math.floor(num(x.coins)), at: num(x.at) }));
}
function shortText(missing) {
  return missing.map(m => `${m.short} more ${m.name}`).join(' and ');
}

// ---------- bought coins (the only coins that can go back into points) ----------
// The batches he bought, oldest first: {id, coins, points, left, at}. A broken batch is left out (nothing to return).
function boughtBatches(raw) {
  const node = raw && typeof raw === 'object' && raw.bought && typeof raw.bought === 'object' ? raw.bought : {};
  return Object.entries(node).map(([id, b]) => {
    const coins = Math.floor(num(b && b.coins)), points = Math.floor(num(b && b.points));
    const ok = key(id) && points >= 1 && coins >= points && coins % points === 0;
    return ok ? { id, coins, points, rate: coins / points, left: Math.max(0, Math.min(coins, Math.floor(num(b.left)))), at: num(b.at) } : null;
  }).filter(b => b && b.left > 0).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
// What he can return now: newest batch first, whole points only, never more than the coins he has.
// Returns {coins, points, take: [{id, coins, points}]}; `wantPoints` limits it (default: all he can).
function returnPlan(raw, wantPoints) {
  const have = cleanIsland(raw).coins;
  let room = have, want = wantPoints == null ? Infinity : Math.max(0, Math.floor(num(wantPoints)));
  const take = []; let coins = 0, points = 0;
  for (const b of boughtBatches(raw).reverse()) {
    if (!(want > 0)) break;
    const p = Math.min(want, Math.floor(Math.min(b.left, room) / b.rate));
    if (!(p > 0)) continue;
    take.push({ id: b.id, coins: p * b.rate, points: p });
    coins += p * b.rate; points += p; room -= p * b.rate; want -= p;
  }
  return { coins, points, take };
}
function returnable(raw) { const p = returnPlan(raw); return { coins: p.coins, points: p.points }; }
// The bought batches after spending `cost` coins: free coins go first, then the oldest batch.
function spendBought(raw, cost) {
  const batches = boughtBatches(raw);
  const paid = batches.reduce((a, b) => a + b.left, 0);
  let fromBought = Math.max(0, cost - Math.max(0, cleanIsland(raw).coins - paid));
  const out = {};
  for (const b of batches) {
    const use = Math.min(b.left, fromBought); fromBought -= use;
    if (b.left - use > 0) out[b.id] = { coins: b.coins, points: b.points, left: b.left - use, at: b.at };
  }
  return Object.keys(out).length ? out : null;
}
const CATEGORY_IDS = layout.CATEGORIES.map(c => c.id);

// ---------- catalog ----------
function cleanPicture(v) {
  const s = String(v || '').trim();
  if (/^starter:[a-z0-9-]{1,40}$/.test(s)) return s;
  if (/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[A-Za-z0-9._-]+\/o\/[^\s"'<>]{1,400}$/.test(s)) return s;
  return '';
}
// Validate an item the owner saves. Throws a 400 with a plain message.
function cleanItem(raw) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const id = String(item.id || '').trim().toLowerCase();
  if (!ITEM_ID.test(id)) throw err(400, 'The item needs a short id: small letters, numbers and dashes.');
  const name = String(item.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) throw err(400, 'Give the item a name.');
  const category = String(item.category || '');
  if (!CATEGORY_IDS.includes(category)) throw err(400, 'Choose a category.');
  if ((id === 'land') !== (category === 'land')) throw err(400, 'Only the "More land" item can be in the Land category.');
  const levels = (Array.isArray(item.levels) ? item.levels : []).slice(0, category === 'land' ? layout.LAND_STEPS.length : layout.MAX_LEVELS);
  if (!levels.length) throw err(400, 'Give the item at least one price.');
  const cleanLevels = levels.map((l, i) => {
    const price = Math.floor(num(l && l.price));
    if (!(price >= 1 && price <= layout.MAX_PRICE)) throw err(400, `Level ${i + 1} needs a price from 1 to ${layout.MAX_PRICE}.`);
    const out = { price };
    const pic = cleanPicture(l && l.picture);
    if (pic) out.picture = pic;
    return out;
  });
  const picture = cleanPicture(item.picture);
  if (!picture) throw err(400, 'Add a picture for the item.');
  const out = { id, name, category, multi: category === 'details' || category === 'fun' ? item.multi !== false : item.multi === true, picture,
    levels: cleanLevels, hidden: item.hidden === true, order: Math.max(0, Math.min(100000, Math.floor(num(item.order)))),
    unlock: Math.max(1, Math.min(layout.MAX_ISLAND_LEVEL, Math.floor(num(item.unlock)) || 1)) };
  if (category === 'fun') out.action = layout.funAction({ category, action: item.action }); // what the avatar does on it
  return out;
}
// The catalog the boys see: starter defaults, replaced by any saved item with the same id, plus new saved items.
function mergeCatalog(saved) {
  const out = {};
  for (const item of layout.STARTER_CATALOG) out[item.id] = { ...item, levels: item.levels.map(l => ({ ...l, ...(l.needs ? { needs: { ...l.needs } } : {}) })), starter: true };
  for (const [id, raw] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
    try {
      const item = cleanItem({ ...raw, id }), starter = out[id] && out[id].starter ? out[id] : null;
      // The resources a starter item needs are set in my-island-layout (not on the Add item page): they stay with each level.
      if (starter) item.levels = item.levels.map((l, i) => (starter.levels[i] && starter.levels[i].needs ? { ...l, needs: { ...starter.levels[i].needs } } : l));
      out[id] = { ...item, starter: !!starter };
    } catch (_) { /* a broken record is left out, never shown half-made */ }
  }
  return out;
}
async function readCatalog(store) { return mergeCatalog(await store.get(`${ROOT}/catalog/items`)); }

// ---------- settings ----------
function cleanRate(v) { const n = Math.floor(num(v)); return n >= 1 && n <= MAX_COINS_PER_POINT ? n : DEFAULT_COINS_PER_POINT; }
async function readSettings(store) {
  const s = (await store.get(`${ROOT}/settings`)) || {};
  return { coinsPerPoint: cleanRate(s.coinsPerPoint) };
}
async function saveSettings(store, actor, raw, nowMs = Date.now()) {
  const n = Math.floor(num(raw && raw.coinsPerPoint));
  if (!(n >= 1 && n <= MAX_COINS_PER_POINT)) throw err(400, `Coins for 1 point must be a whole number from 1 to ${MAX_COINS_PER_POINT}.`);
  await store.update(`${ROOT}/settings`, { coinsPerPoint: n, updatedAt: nowMs, updatedBy: String(actor && (actor.email || actor.uid) || '') });
  return { ok: true, settings: { coinsPerPoint: n } };
}

// ---------- island ----------
function cleanIsland(raw) {
  const island = raw && typeof raw === 'object' ? raw : {};
  const items = {};
  for (const [iid, it] of Object.entries(island.items && typeof island.items === 'object' ? island.items : {})) {
    if (!key(iid) || !it || !ITEM_ID.test(String(it.itemId || ''))) continue;
    const placed = Number.isInteger(it.x) && Number.isInteger(it.y);
    items[iid] = { itemId: it.itemId, level: Math.max(1, Math.floor(num(it.level)) || 1), boughtAt: num(it.boughtAt),
      ...(placed ? { x: it.x, y: it.y } : {}) };
  }
  return { land: layout.landLevel(island), items, coins: Math.max(0, Math.floor(num(island.coins))), avatar: layout.cleanAvatar(island.avatar) };
}
function publicIsland(raw, nowMs = Date.now()) {
  const island = cleanIsland(raw);
  return { land: island.land, items: island.items, coins: island.coins, avatar: island.avatar, tiles: Object.keys(layout.tilesFor(island.land)),
    returnable: returnable(raw), res: publicRes(islandRes(raw, nowMs)), earned: Math.max(0, Math.floor(num(raw && raw.earned))), sales: publicSales(raw) };
}
// The natural resources a purchase uses, checked against what he has. '' = he has them all.
function needsProblem(res, needs) {
  if (!Object.keys(needs).length) return '';
  const missing = layout.missingNeeds(res, needs);
  if (!missing.length) return '';
  const away = missing.filter(m => !m.makes).map(m => m.name);
  return `You need ${shortText(missing)} for this.` + (away.length ? ` Your island does not make ${away.join(' or ')}: sail to a classmate who has it and buy some.` : ' It grows back a little every day.');
}
// How much the next step of a purchase costs, or why it cannot be bought. Pure, used by the page too (via the API answer).
function quote(catalog, islandRaw, req, nowMs = Date.now()) {
  const island = cleanIsland(islandRaw);
  const res = islandRes(islandRaw, nowMs);
  const kind = String(req && req.kind || '');
  if (kind === 'land') {
    const land = catalog.land;
    if (!land || land.hidden) return { ok: false, error: 'Land is not for sale right now.' };
    const steps = Math.min(land.levels.length, layout.LAND_STEPS.length);
    if (island.land >= steps) return { ok: false, error: 'Your island is as big as it can get for now.', maxed: true };
    const locked = layout.lockReason(island, null, 'land');
    if (locked) return { ok: false, error: locked, locked: true };
    return { ok: true, kind, itemId: 'land', itemName: land.name, cost: land.levels[island.land].price, toLevel: island.land + 1, fromLevel: island.land };
  }
  if (kind === 'buy') {
    const item = catalog[String(req.itemId || '')];
    if (!item || item.hidden || item.category === 'land') return { ok: false, error: 'That item is not in the shop.' };
    if (!item.multi && Object.values(island.items).some(it => it.itemId === item.id)) return { ok: false, error: 'You already own this. Upgrade it instead.', owned: true };
    if (Object.keys(island.items).length >= 60) return { ok: false, error: 'Your island is full of things already.' };
    const locked = layout.lockReason(island, item, 'buy');
    if (locked) return { ok: false, error: locked, locked: true };
    const needs = layout.needsOf(item, 1), short = needsProblem(res, needs);
    if (short) return { ok: false, error: short, short: true };
    return { ok: true, kind, itemId: item.id, itemName: item.name, cost: item.levels[0].price, toLevel: 1, fromLevel: 0, needs };
  }
  if (kind === 'upgrade') {
    const iid = String(req.instanceId || '');
    const it = key(iid) ? island.items[iid] : null;
    if (!it) return { ok: false, error: 'That is not on your island.' };
    const item = catalog[it.itemId];
    if (!item) return { ok: false, error: 'That item cannot be upgraded right now.' };
    if (it.level >= item.levels.length) return { ok: false, error: 'This is already the biggest level.', maxed: true };
    const locked = layout.lockReason(island, item, 'upgrade', it.level + 1);
    if (locked) return { ok: false, error: locked, locked: true };
    const needs = layout.needsOf(item, it.level + 1), short = needsProblem(res, needs);
    if (short) return { ok: false, error: short, short: true };
    return { ok: true, kind, itemId: item.id, itemName: item.name, instanceId: iid, cost: item.levels[it.level].price, toLevel: it.level + 1, fromLevel: it.level, needs };
  }
  if (kind === 'avatar') {
    const part = String(req.part || ''), o = layout.avatarOption(part, String(req.optionId || ''));
    if (!o || !(o.price > 0)) return { ok: false, error: 'That is not for sale.' };
    if (island.avatar.owned[`${part}:${o.id}`]) return { ok: false, error: 'You already have this.', owned: true };
    return { ok: true, kind, itemId: 'avatar', itemName: o.name, part, optionId: o.id, cost: o.price, toLevel: 1, fromLevel: 0 };
  }
  return { ok: false, error: 'Unknown action.' };
}
// The island after a quoted purchase. Returns null when the island changed so the quote no longer fits.
function applyPurchase(islandRaw, q, purchaseId, nowMs) {
  const cur = islandRaw && typeof islandRaw === 'object' ? islandRaw : {};
  const island = cleanIsland(cur);
  const next = { ...cur, land: island.land, items: { ...(cur.items || {}) } };
  if (q.kind === 'coins') {
    next.coins = island.coins + q.coins;
    // Kept as a batch, so the coins he does not use can go back into points at this rate.
    const kept = {};
    for (const b of boughtBatches(cur)) kept[b.id] = { coins: b.coins, points: b.points, left: b.left, at: b.at };
    kept[purchaseId] = { coins: q.coins, points: q.cost, left: q.coins, at: nowMs };
    next.bought = kept;
  } else {
    // Everything in the shop is paid in island coins. Not enough: no change at all.
    if (!(island.coins >= q.cost)) return null;
    next.coins = island.coins - q.cost;
    next.bought = spendBought(cur, q.cost);
    // The natural resources it uses come off in the same write. Not enough (any more): no change at all.
    const needs = q.needs || {};
    if (Object.keys(needs).length) {
      const res = islandRes(cur, nowMs);
      if (!res || layout.missingNeeds(res, needs).length) return null;
      for (const id of Object.keys(needs)) res.stock[id] -= needs[id];
      next.res = storedRes(res);
    }
  }
  if (q.kind === 'coins') { /* only the coins change */ } else if (q.kind === 'land') {
    if (island.land !== q.fromLevel) return null;
    next.land = q.toLevel;
  } else if (q.kind === 'buy') {
    next.items[purchaseId] = { itemId: q.itemId, level: 1, boughtAt: nowMs };
  } else if (q.kind === 'upgrade') {
    const it = island.items[q.instanceId];
    if (!it || it.level !== q.fromLevel) return null;
    next.items[q.instanceId] = { ...cur.items[q.instanceId], level: q.toLevel };
  } else if (q.kind === 'avatar') {
    // Bought: his to keep, and he wears it right away.
    next.avatar = { look: { ...island.avatar.look, [q.part]: q.optionId }, owned: { ...island.avatar.owned, [`${q.part}:${q.optionId}`]: true } };
  } else return null;
  const log = { ...(cur.log && typeof cur.log === 'object' ? cur.log : {}),
    [purchaseId]: q.kind === 'coins'
      ? { kind: 'coins', itemId: 'coins', itemName: 'Island coins', points: q.cost, coins: q.coins, cost: q.cost, currency: 'points', at: nowMs }
      : { kind: q.kind, itemId: q.itemId, itemName: q.itemName || '', toLevel: q.toLevel, cost: q.cost, currency: 'coins', at: nowMs,
        ...(q.needs && Object.keys(q.needs).length ? { used: q.needs } : {}) } };
  const ids = Object.keys(log);
  if (ids.length > LOG_KEEP) {
    // Oldest first, but never a coin return that still has points to give (repair needs it).
    const old = ids.filter(id => !(log[id] && log[id].credited === false)).sort((a, b) => num(log[a].at) - num(log[b].at));
    for (const id of old.slice(0, ids.length - LOG_KEEP)) delete log[id];
  }
  next.log = log;
  if (next.pending) { const p = { ...next.pending }; delete p[purchaseId]; next.pending = Object.keys(p).length ? p : null; }
  next.updatedAt = nowMs;
  return next;
}

// ---------- point history ----------
// The line the boy and his teacher see in the Student Rewards point history.
function historyReason(e) {
  const name = String(e.itemName || e.itemId || 'item');
  if (e.kind === 'coins') return `Island coins (+${Math.floor(num(e.coins))} coins)`;
  if (e.kind === RETURN_KIND) return `Island coins returned (−${Math.floor(num(e.coins))} coins)`;
  if (e.kind === 'land') return `My Island: more land (step ${e.toLevel})`;
  if (e.kind === 'upgrade') return `My Island: ${name} → level ${e.toLevel}`;
  return `My Island: ${name}`;
}
function historyEntry(studentId, purchaseId, e, extra) {
  if (e.kind === RETURN_KIND) {
    // Points coming BACK: a positive amount, no cost.
    const points = Math.abs(Math.floor(num(e.points)));
    return { id: purchaseId, studentId, source: KIND, kind: RETURN_KIND, itemId: 'coins', itemName: 'Island coins', toLevel: null,
      coins: Math.floor(num(e.coins)), points, amount: points, cost: 0, reason: historyReason(e), createdAt: num(e.at), ...(extra || {}) };
  }
  const cost = Math.abs(Math.floor(num(e.cost)));
  return { id: purchaseId, studentId, source: KIND, kind: e.kind, itemId: e.itemId, itemName: String(e.itemName || ''),
    toLevel: e.toLevel || null, coins: e.kind === 'coins' ? Math.floor(num(e.coins)) : null, amount: -cost, cost,
    reason: historyReason(e), createdAt: num(e.at), ...(extra || {}) };
}
async function writeHistory(store, studentId, purchaseId, entry) {
  try { await store.set(historyPath(studentId, purchaseId), entry); return true; }
  catch (e) { console.warn('my-island history', e); return false; }
}

// ---------- points ----------
// Take `cost` off the balance and write the marker in one atomic step. Never below zero.
async function charge(store, studentId, purchaseId, { itemId, cost, nowMs }) {
  cost = Math.floor(num(cost));
  if (!(cost >= 1)) throw err(400, 'Invalid price.');
  let insufficient = false, balanceSeen = 0;
  const tx = await store.tx(studentPath(studentId), cur => {
    if (cur === null) return null; // cold start: Firebase retries with the real value
    const balance = num(cur.rewardBalance);
    balanceSeen = balance;
    if (balance < cost) { insufficient = true; return; }
    return { ...cur, rewardBalance: balance - cost,
      pendingCharges: { ...(cur.pendingCharges || {}), [purchaseId]: { kind: KIND, rewardId: `my-island:${itemId}`, cost, at: nowMs } } };
  });
  if (!tx || !tx.committed || tx.snapshot.val() === null) return { ok: false, insufficient, balance: balanceSeen };
  return { ok: true, balance: num(tx.snapshot.val().rewardBalance) };
}
const refund = (store, studentId, purchaseId) => purchase.refund(store, studentId, purchaseId);
const confirm = (store, studentId, purchaseId) => purchase.confirm(store, studentId, purchaseId);

// Best effort: a reservation left behind is dropped by repair() after PENDING_STALE_MS anyway.
async function releasePending(store, studentId, purchaseId) {
  try { await releasePendingNow(store, studentId, purchaseId); } catch (e) { console.warn('my-island release', e); }
}
async function releasePendingNow(store, studentId, purchaseId) {
  await store.tx(islandPath(studentId), cur => {
    if (cur === null) return null;
    if (!cur || !cur.pending || !cur.pending[purchaseId]) return;
    const p = { ...cur.pending }; delete p[purchaseId];
    return { ...cur, pending: Object.keys(p).length ? p : null };
  });
}

// Finish or undo My Island charges an interrupted purchase left behind. Never touches other kinds of marker.
async function repair(store, studentId, nowMs = Date.now()) {
  if (!key(studentId)) return { cleared: 0, refunded: 0 };
  const pending = (await store.get(`${studentPath(studentId)}/pendingCharges`)) || {};
  let cleared = 0, refunded = 0;
  for (const [pid, m] of Object.entries(pending)) {
    if (!key(pid) || !m || m.kind !== KIND || nowMs - num(m.at) < STALE_MS) continue;
    const logged = await store.get(`${islandPath(studentId)}/log/${pid}`);
    if (logged) {
      // The purchase stands. Make sure it is in his point history (an interrupted save may have missed it), then confirm.
      if (!(await store.get(historyPath(studentId, pid)))) await writeHistory(store, studentId, pid, historyEntry(studentId, pid, logged, { rebuilt: true }));
      await confirm(store, studentId, pid); cleared++; continue;
    }
    const r = await refund(store, studentId, pid);
    if (r.removed) { refunded += r.refunded; cleared++; }
    await releasePending(store, studentId, pid);
  }
  // A coin return whose points were not all given back yet (a crash in the middle): finish it. Safe to repeat.
  const island = await store.get(islandPath(studentId));
  for (const [pid, e] of Object.entries(island && island.log || {})) {
    if (key(pid) && e && e.kind === RETURN_KIND && e.credited === false && nowMs - num(e.at) >= STALE_MS) await finishReturn(store, studentId, pid, e);
  }
  // A trade with a visitor that stopped half-way (he sold, but was not paid yet): finish it or undo it.
  await repairSales(store, studentId, nowMs, island).catch(e => console.warn('my-island repair sales', e));
  // A reservation whose charge never happened (crash between the two) is simply dropped.
  for (const [pid, p] of Object.entries(island && island.pending || {})) {
    if (nowMs - num(p && p.at) >= PENDING_STALE_MS && !(pending[pid])) await releasePending(store, studentId, pid);
  }
  return { cleared, refunded };
}

// Trade Student Rewards points for island coins (the Prize Store's "Island coins"). One way only.
// ctx = { studentId, b3StudentId, purchaseId, nowMs }, req = { points }.
async function exchange(store, ctx, req) {
  const { studentId, purchaseId } = ctx;
  const nowMs = ctx.nowMs || Date.now();
  if (!key(studentId) || !key(purchaseId)) throw err(400, 'Invalid purchase.');
  const points = Math.floor(num(req && req.points));
  if (!(points >= 1 && points <= MAX_EXCHANGE_POINTS)) throw err(400, `Choose from 1 to ${MAX_EXCHANGE_POINTS} points.`);
  // The same exchange sent twice (a retry after a lost answer): it already happened, say so, charge nothing.
  const done = await store.get(`${islandPath(studentId)}/log/${purchaseId}`);
  if (done) return { ok: true, repeated: true };
  const { coinsPerPoint } = await readSettings(store);
  const q = { ok: true, kind: 'coins', itemId: 'coins', itemName: 'Island coins', cost: points, coins: points * coinsPerPoint };

  // 1. reserve: one exchange at a time on this island.
  let busy = false;
  const reserved = await store.tx(islandPath(studentId), cur => {
    const node = cur && typeof cur === 'object' ? cur : {};
    const pend = node.pending && typeof node.pending === 'object' ? node.pending : {};
    if (Object.entries(pend).some(([id, p]) => id !== purchaseId && nowMs - num(p && p.at) < PENDING_STALE_MS)) { busy = true; return; }
    return { ...node, pending: { [purchaseId]: { kind: q.kind, at: nowMs } } };
  });
  if (busy || !reserved || !reserved.committed) throw err(409, 'Another trade is still going through. Try again in a moment.');

  // 2. charge the points (never below zero)
  const c = await charge(store, studentId, purchaseId, { itemId: 'coins', cost: points, nowMs });
  if (!c.ok) {
    await releasePending(store, studentId, purchaseId);
    if (c.insufficient) throw err(402, `You need ${points - c.balance} more points for this.`, { need: points - c.balance });
    throw err(409, 'Could not take the points. Try again.');
  }

  // 3. apply (coins + log entry in one atomic write)
  let applied = null;
  try {
    const tx = await store.tx(islandPath(studentId), cur => {
      if (cur === null) return null;
      if (!cur || !cur.pending || !cur.pending[purchaseId]) return; // reservation gone: do not apply
      return applyPurchase(cur, q, purchaseId, nowMs) || undefined;
    });
    if (tx && tx.committed && tx.snapshot.val() && tx.snapshot.val().log && tx.snapshot.val().log[purchaseId]) applied = tx.snapshot.val();
  } catch (e) { console.warn('my-island apply', e); }
  if (!applied) {
    await refund(store, studentId, purchaseId);
    await releasePending(store, studentId, purchaseId);
    throw err(409, 'Could not save that. Your points were given back.');
  }

  // 4. point history. If this write fails the marker stays, and repair() writes the history line from the island log later.
  const saved = await writeHistory(store, studentId, purchaseId, historyEntry(studentId, purchaseId, { ...q, at: nowMs },
    { b3StudentId: String(ctx.b3StudentId || ''), balanceAfter: c.balance }));
  // 5. confirm
  if (saved) await confirm(store, studentId, purchaseId);
  return { ok: true, kind: 'coins', points, coins: q.coins, coinsPerPoint, balance: c.balance, island: publicIsland(applied, nowMs) };
}

// Give coins he bought and did not use back as Student Rewards points, at the rate he bought them at.
// ctx = { studentId, b3StudentId, purchaseId, nowMs }, req = { points } (how many points he wants back).
//   1. the island: coins and bought batches come off, with a log entry (credited: false), in ONE atomic write;
//   2. the points: balance + points and a marker (myIslandReturns/<purchaseId>) in ONE atomic write, only if the marker
//      is not there yet, so a retry or repair can never give them twice;
//   3. his point history ("Island coins returned (−190 coins)" +19), then the log entry is marked credited.
// A crash after step 1 is finished by repair() on his next visit.
async function returnCoins(store, ctx, req) {
  const { studentId, purchaseId } = ctx;
  const nowMs = ctx.nowMs || Date.now();
  if (!key(studentId) || !key(purchaseId)) throw err(400, 'Invalid request.');
  const want = Math.floor(num(req && req.points));
  if (!(want >= 1)) throw err(400, 'Choose how many points to get back.');
  let problem = '', plan = null;
  const tx = await store.tx(islandPath(studentId), cur => {
    if (cur === null) return null; // cold start: Firebase retries with the real value
    problem = ''; plan = null;
    if (cur.log && cur.log[purchaseId]) { problem = 'repeated'; return; }
    const p = returnPlan(cur, want);
    if (p.points < want) { problem = p.points ? `You can get back up to ${p.points} points.` : 'You have no bought coins left to return.'; return; }
    const bought = {};
    for (const b of boughtBatches(cur)) bought[b.id] = { coins: b.coins, points: b.points, left: b.left, at: b.at };
    for (const t of p.take) { bought[t.id].left -= t.coins; if (!(bought[t.id].left > 0)) delete bought[t.id]; }
    const log = { ...(cur.log && typeof cur.log === 'object' ? cur.log : {}),
      [purchaseId]: { kind: RETURN_KIND, itemId: 'coins', itemName: 'Island coins', points: p.points, coins: p.coins, cost: 0, currency: 'points', credited: false, at: nowMs } };
    const ids = Object.keys(log);
    // Old entries are trimmed, but never a return that still has points to give.
    if (ids.length > LOG_KEEP) { ids.filter(id => log[id].credited !== false).sort((a, b) => num(log[a].at) - num(log[b].at)).slice(0, ids.length - LOG_KEEP).forEach(id => { delete log[id]; }); }
    plan = p;
    return { ...cur, coins: cleanIsland(cur).coins - p.coins, bought: Object.keys(bought).length ? bought : null, log, updatedAt: nowMs };
  });
  if (problem === 'repeated') return { ok: true, repeated: true };
  if (problem) throw err(409, problem);
  if (!tx || !tx.committed || !tx.snapshot.val() || !plan) throw err(409, 'You have no bought coins left to return.');
  const entry = tx.snapshot.val().log[purchaseId];
  const done = await finishReturn(store, studentId, purchaseId, entry, { b3StudentId: String(ctx.b3StudentId || '') });
  const island = publicIsland(await store.get(islandPath(studentId)), nowMs);
  return { ok: true, kind: RETURN_KIND, points: plan.points, coins: plan.coins, balance: done.balance, credited: done.credited, island };
}
// Steps 2 and 3 of returnCoins. Safe to run more than once for the same return.
async function finishReturn(store, studentId, purchaseId, entry, extra) {
  const points = Math.floor(num(entry && entry.points));
  if (!(points >= 1)) return { credited: false, balance: null };
  const tx = await store.tx(studentPath(studentId), cur => {
    if (cur === null) return null; // cold start
    if (!cur || typeof cur !== 'object') return; // no such boy: change nothing
    if (cur.myIslandReturns && cur.myIslandReturns[purchaseId]) return; // already given back
    return { ...cur, rewardBalance: num(cur.rewardBalance) + points,
      myIslandReturns: { ...(cur.myIslandReturns || {}), [purchaseId]: { points, at: num(entry.at) } } };
  });
  const after = tx && tx.snapshot && tx.snapshot.val();
  const credited = !!(after && after.myIslandReturns && after.myIslandReturns[purchaseId]);
  if (!credited) return { credited: false, balance: null };
  const balance = num(after.rewardBalance);
  const saved = await writeHistory(store, studentId, purchaseId, historyEntry(studentId, purchaseId, entry, { ...(extra || {}), balanceAfter: balance }));
  if (saved) await store.update(`${islandPath(studentId)}/log/${purchaseId}`, { credited: true });
  return { credited: true, balance };
}

// Spend island coins on land, a new item, or an upgrade: ONE atomic write on the island. Points are never touched.
// ctx = { studentId, purchaseId, nowMs }.
async function spend(store, ctx, req) {
  const { studentId, purchaseId } = ctx;
  const nowMs = ctx.nowMs || Date.now();
  if (!key(studentId) || !key(purchaseId)) throw err(400, 'Invalid purchase.');
  const done = await store.get(`${islandPath(studentId)}/log/${purchaseId}`);
  if (done) return { ok: true, repeated: true };
  const catalog = await readCatalog(store);
  if (req && req.kind !== 'avatar') await ensureResources(store, studentId, nowMs);
  let problem = '', need = 0, quoted = null;
  const tx = await store.tx(islandPath(studentId), cur => {
    if (cur === null) return null; // cold start: Firebase retries with the real value
    problem = ''; need = 0; quoted = null;
    if (cur.log && cur.log[purchaseId]) { problem = 'repeated'; return; }
    const q = quote(catalog, cur, req, nowMs);
    if (!q.ok) { problem = q.error; return; }
    const have = cleanIsland(cur).coins;
    if (have < q.cost) { need = q.cost - have; return; }
    const next = applyPurchase(cur, q, purchaseId, nowMs);
    if (!next) { problem = 'Something changed. Try again.'; return; }
    quoted = q;
    return next;
  });
  if (problem === 'repeated') return { ok: true, repeated: true };
  if (problem) throw err(409, problem);
  if (need) throw err(402, `You need ${need} more coins for this.`, { need });
  const after = tx && tx.committed ? tx.snapshot.val() : null;
  if (!after || !quoted) {
    // No island yet means no coins yet.
    if (!after) { const q = quote(catalog, null, req, nowMs); if (q.ok) throw err(402, `You need ${q.cost} more coins for this.`, { need: q.cost }); if (!q.ok) throw err(409, q.error); }
    throw err(409, 'Could not save that. Try again.');
  }
  const island = publicIsland(after, nowMs);
  return { ok: true, kind: quoted.kind, itemId: quoted.itemId, instanceId: quoted.kind === 'buy' ? purchaseId : quoted.instanceId,
    toLevel: quoted.toLevel, cost: quoted.cost, coins: island.coins, island };
}

// Place, move or put away an item the boy owns. Free.
async function place(store, ctx, req) {
  const { studentId } = ctx;
  const iid = String(req && req.instanceId || '');
  if (!key(studentId) || !key(iid)) throw err(400, 'Choose something to place.');
  const away = req.away === true;
  const x = Math.floor(num(req.x)), y = Math.floor(num(req.y));
  const catalog = away ? {} : await readCatalog(store);
  let problem = '';
  const tx = await store.tx(islandPath(studentId), cur => {
    if (cur === null) return null;
    const island = cleanIsland(cur);
    if (!island.items[iid]) { problem = 'That is not on your island.'; return; }
    const items = { ...cur.items };
    const it = { ...items[iid] };
    if (away) { delete it.x; delete it.y; }
    else {
      // Buildings stand on 2 x 2 tiles: every one must be his land and free (my-island-layout placeProblem).
      problem = layout.placeProblem(island.land, island.items, catalog, iid, x, y);
      if (problem) return;
      it.x = x; it.y = y;
    }
    items[iid] = it;
    return { ...cur, items, updatedAt: ctx.nowMs || Date.now() };
  });
  if (problem) throw err(409, problem);
  if (!tx || !tx.committed) throw err(409, 'Could not move it. Try again.');
  return { ok: true, island: publicIsland(tx.snapshot.val(), ctx.nowMs || Date.now()) };
}

// Change how his avatar looks. Free, but every part must be free or already bought.
async function saveAvatar(store, ctx, req) {
  const { studentId } = ctx;
  if (!key(studentId)) throw err(400, 'Please sign in again.');
  const want = req && req.look && typeof req.look === 'object' ? req.look : {};
  let problem = '';
  // Firebase may first call a transaction with null before it has read the island (cold start). Returning undefined then
  // would abort the save, so wait for the real value (return null); only a second try, when the island truly does not
  // exist yet, starts a new one.
  const attempt = create => store.tx(islandPath(studentId), cur => {
    problem = '';
    if (cur === null && !create) return null;
    const node = cur && typeof cur === 'object' ? cur : {};
    const avatar = layout.cleanAvatar(node.avatar);
    const look = { ...avatar.look };
    for (const part of layout.AVATAR_PARTS) {
      if (!(part.id in want)) continue;
      const o = layout.avatarOption(part.id, String(want[part.id]));
      if (!o) { problem = 'That is not an avatar choice.'; return; }
      if (o.price > 0 && !avatar.owned[`${part.id}:${o.id}`]) { problem = `Buy the ${o.name} first.`; return; }
      look[part.id] = o.id;
    }
    return { ...node, avatar: { look, owned: avatar.owned }, updatedAt: ctx.nowMs || Date.now() };
  });
  let tx = await attempt(false);
  if (!problem && tx && tx.committed && tx.snapshot.val() === null) tx = await attempt(true);
  if (problem) throw err(409, problem);
  if (!tx || !tx.committed) throw err(409, 'Could not save your avatar. Try again.');
  return { ok: true, island: publicIsland(tx.snapshot.val(), ctx.nowMs || Date.now()) };
}

// ---------- welcome coins ----------
// Every boy starts with WELCOME_COINS free island coins, given ONCE, also to boys who already had an island. The coins and
// the marker (islands/<id>/welcomeCoins = {coins, at}) are ONE atomic write, so two tabs, a retry or a later visit can
// never give them twice. No Student Rewards points are touched. Returns {granted, coins}.
async function grantWelcome(store, studentId, nowMs = Date.now()) {
  if (!key(studentId)) return { granted: false, coins: 0 };
  let granted = false;
  // Firebase may first call a transaction with null before it has read the island (cold start): wait for the real value
  // (return null); only a second try, when the island truly does not exist yet, starts a new island with the coins.
  const attempt = create => store.tx(islandPath(studentId), cur => {
    granted = false;
    if (cur === null && !create) return null;
    const node = cur && typeof cur === 'object' ? cur : {};
    if (node.welcomeCoins) return; // already given: change nothing
    granted = true;
    return { ...node, coins: cleanIsland(node).coins + WELCOME_COINS, welcomeCoins: { coins: WELCOME_COINS, at: nowMs }, updatedAt: nowMs };
  });
  let tx = await attempt(false);
  if (tx && tx.committed && tx.snapshot.val() === null) tx = await attempt(true);
  const ok = granted && !!(tx && tx.committed && tx.snapshot.val() && tx.snapshot.val().welcomeCoins);
  return { granted: ok, coins: ok ? WELCOME_COINS : 0 };
}

// ---------- visiting ----------
// A boy may sail to a classmate's island: same Student Rewards class only (enrollments/<class>/<boy>), both active.
// A visit only reads: it shows the placed buildings, the land and the owner's avatar, never coins, the log or what he owns.
const MAX_CLASSMATES = 60;
async function classOf(store, studentId) {
  const me = await store.get(`studentRewards/students/${studentId}`);
  if (!me || typeof me !== 'object' || me.active === false || !key(String(me.classId || ''))) return null;
  return String(me.classId);
}
function shortNames(list) {
  // First names. Where two classmates share a first name, add the last initial; where that still matches, the whole
  // last name; where even the whole name matches, a number.
  const words = n => String(n || '').trim().split(/\s+/).filter(Boolean);
  const tally = arr => { const t = {}; arr.forEach(x => { t[x] = (t[x] || 0) + 1; }); return t; };
  const first = list.map(c => words(c.name)[0] || 'A classmate');
  const last = list.map(c => { const w = words(c.name); return w.length > 1 ? w[w.length - 1] : ''; });
  const f = tally(first);
  let names = first.map((n, i) => (f[n] > 1 && last[i] ? `${n} ${last[i][0]}.` : n));
  const s = tally(names);
  names = names.map((n, i) => (s[n] > 1 && last[i] ? `${first[i]} ${last[i]}` : n));
  const full = tally(names), seen = {};
  return list.map((c, i) => {
    const n = names[i];
    if (full[n] > 1) { seen[n] = (seen[n] || 0) + 1; return { ...c, name: `${n} ${seen[n]}` }; }
    return { ...c, name: n };
  });
}
async function classmates(store, ctx) {
  const { studentId } = ctx;
  if (!key(studentId)) throw err(400, 'Please sign in again.');
  const cls = await classOf(store, studentId);
  if (!cls) return { ok: true, classmates: [] };
  const enrolled = await store.get(`studentRewards/enrollments/${cls}`) || {};
  const ids = Object.keys(enrolled).filter(id => enrolled[id] && id !== studentId && key(id)).slice(0, MAX_CLASSMATES);
  const rows = await Promise.all(ids.map(async id => {
    const [s, avatar, land, res] = await Promise.all([store.get(`studentRewards/students/${id}`), store.get(`${islandPath(id)}/avatar`), store.get(`${islandPath(id)}/land`),
      store.get(`${islandPath(id)}/res`)]);
    if (!s || typeof s !== 'object' || s.active === false || String(s.classId || '') !== cls) return null;
    // Which resources his island makes, so a boy knows whom to sail to.
    return { id, name: String(s.name || ''), look: layout.cleanAvatar(avatar).look, land: Math.max(0, Math.floor(num(land))),
      resources: resOrFuture({ res }, id, ctx.nowMs || Date.now()).list };
  }));
  const list = shortNames(rows.filter(Boolean)).sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, classmates: list };
}
// The classmate's student record, or a 403 when he is not an active classmate in the same class.
async function classmate(store, studentId, target) {
  if (!key(studentId)) throw err(400, 'Please sign in again.');
  if (!key(target) || target === studentId) throw err(400, 'Choose a classmate to visit.');
  const cls = await classOf(store, studentId);
  const [enrolled, them] = await Promise.all([cls ? store.get(`studentRewards/enrollments/${cls}/${target}`) : null, store.get(`studentRewards/students/${target}`)]);
  if (!cls || !enrolled || !them || typeof them !== 'object' || them.active === false || String(them.classId || '') !== cls) {
    throw err(403, 'You can only visit classmates in your own class.');
  }
  return them;
}
// What a visitor may buy on this island: its natural resources, how many are left, at the fixed prices.
function forSale(res) {
  return res.list.map(id => { const r = layout.resource(id); return { id, name: r.name, icon: r.icon, price: r.price, left: res.stock[id] || 0 }; });
}
async function visit(store, ctx, req) {
  const { studentId } = ctx;
  const target = String(req && req.studentId || '');
  const them = await classmate(store, studentId, target);
  const raw = await store.get(islandPath(target));
  const island = cleanIsland(raw);
  const items = {};
  Object.keys(island.items).forEach(id => {
    const it = island.items[id];
    if (Number.isInteger(it.x) && Number.isInteger(it.y)) items[id] = { itemId: it.itemId, level: it.level, x: it.x, y: it.y };
  });
  const [named] = shortNames([{ name: String(them.name || '') }]);
  const res = resOrFuture(raw, target, ctx.nowMs || Date.now());
  return { ok: true, id: target, name: named.name, island: { land: island.land, items, tiles: Object.keys(layout.tilesFor(island.land)), avatar: { look: island.avatar.look, owned: {} } },
    forSale: forSale(res) };
}

// ---------- trading ----------
// A visitor buys some of a classmate's natural resource with island coins. ctx = { studentId (the buyer), purchaseId, nowMs },
// req = { studentId (the island he visits), resource, qty }. Steps (see the top of this file): take the stock off the
// seller, the buyer pays, the seller is paid. Everything is checked again on the server; the page only asks.
async function trade(store, ctx, req) {
  const buyer = ctx.studentId, purchaseId = ctx.purchaseId;
  const nowMs = ctx.nowMs || Date.now();
  const seller = String(req && req.studentId || '');
  if (!key(buyer) || !key(purchaseId)) throw err(400, 'Invalid purchase.');
  const def = layout.resource(String(req && req.resource || ''));
  if (!def) throw err(400, 'Choose something to buy.');
  const qty = Math.floor(num(req && req.qty));
  if (!(qty >= 1 && qty <= layout.RES_CAP)) throw err(400, `Choose from 1 to ${layout.RES_CAP}.`);
  // The same trade sent twice (a retry after a lost answer): it already happened.
  if (await store.get(`${islandPath(buyer)}/log/${purchaseId}`)) return { ok: true, repeated: true };
  await classmate(store, buyer, seller); // same class, both active (a 403 otherwise)
  const [mine, theirs] = await Promise.all([ensureResources(store, buyer, nowMs), ensureResources(store, seller, nowMs)]);
  if (!theirs || !layout.makes(theirs, def.id)) throw err(409, `This island does not make ${def.name}.`);
  if (mine && layout.makes(mine, def.id)) throw err(409, `Your own island makes ${def.name}. Buy something your island does not have.`);
  await repairSales(store, seller, nowMs).catch(e => console.warn('my-island repair sales', e));
  const cost = qty * def.price;
  // A quick check first, so a boy who cannot pay never holds the classmate's stock even for a moment.
  const before = await store.get(islandPath(buyer));
  const have = cleanIsland(before).coins, held = (islandRes(before, nowMs) || { stock: {} }).stock[def.id] || 0;
  if (have < cost) throw err(402, `You need ${cost - have} more coins for this.`, { need: cost - have });
  if (held + qty > layout.RES_CAP) throw err(409, held >= layout.RES_CAP ? `You already have ${layout.RES_CAP} ${def.name}, the most you can keep.` : `You can keep ${layout.RES_CAP} ${def.name} at most. Buy ${layout.RES_CAP - held} or fewer.`);
  const buyerName = await store.get(`${studentPath(buyer)}/name`).catch(() => '');
  const [named] = shortNames([{ name: String(buyerName || '') }]);

  // 1. the seller's stock goes down, and the sale is noted (not paid yet).
  let left = -1;
  const t1 = await store.tx(islandPath(seller), cur => {
    if (cur === null) return null; // cold start (ensureResources made sure the island exists)
    left = -1;
    if (cur.sold && cur.sold[purchaseId]) return; // already noted
    const res = islandRes(cur, nowMs);
    if (!res || !layout.makes(res, def.id)) return;
    if (res.stock[def.id] < qty) { left = res.stock[def.id]; return; }
    res.stock[def.id] -= qty;
    return { ...cur, res: storedRes(res), sold: { ...(cur.sold || {}),
      [purchaseId]: { buyer, buyerName: named.name, resource: def.id, qty, coins: cost, at: nowMs, paid: false } } };
  });
  const sale = t1 && t1.snapshot && t1.snapshot.val() && t1.snapshot.val().sold && t1.snapshot.val().sold[purchaseId];
  if (!sale) {
    if (left >= 0) throw err(409, left ? `Only ${left} ${def.name} left on this island. Buy ${left} or fewer.` : `No ${def.name} left on this island right now. It grows back a little every day.`);
    throw err(409, 'Could not buy that. Try again.');
  }

  // 2. the buyer pays and gets the resource, with a log entry, in ONE atomic write.
  let problem = '', problemCode = 409, paid = null;
  try {
    const t2 = await store.tx(islandPath(buyer), cur => {
      if (cur === null) return null;
      problem = ''; problemCode = 409;
      if (cur.log && cur.log[purchaseId]) return; // already done
      const coinsNow = cleanIsland(cur).coins, res = islandRes(cur, nowMs);
      if (!res) { problem = 'Could not buy that. Try again.'; return; }
      if (coinsNow < cost) { problem = `You need ${cost - coinsNow} more coins for this.`; problemCode = 402; return; }
      if (res.stock[def.id] + qty > layout.RES_CAP) { problem = `You can keep ${layout.RES_CAP} ${def.name} at most.`; return; }
      res.stock[def.id] += qty;
      const log = { ...(cur.log && typeof cur.log === 'object' ? cur.log : {}),
        [purchaseId]: { kind: TRADE_KIND, itemId: def.id, itemName: def.name, seller, qty, cost, currency: 'coins', at: nowMs } };
      const ids = Object.keys(log);
      if (ids.length > LOG_KEEP) ids.filter(id => !(log[id] && log[id].credited === false)).sort((a, b) => num(log[a].at) - num(log[b].at)).slice(0, ids.length - LOG_KEEP).forEach(id => { delete log[id]; });
      return { ...cur, coins: coinsNow - cost, bought: spendBought(cur, cost), res: storedRes(res), log, updatedAt: nowMs };
    });
    const v = t2 && t2.snapshot && t2.snapshot.val();
    if (v && v.log && v.log[purchaseId]) paid = v;
  } catch (e) {
    console.warn('my-island trade pay', e);
    const v = await store.get(islandPath(buyer)).catch(() => null);
    if (v && v.log && v.log[purchaseId]) paid = v;
  }
  if (!paid) {
    await undoSale(store, seller, purchaseId, nowMs);
    throw err(problem ? problemCode : 409, problem || 'Could not buy that. Try again.');
  }
  // 3. the seller gets the coins. If this fails, repairSales() pays him on his (or the next visitor's) next visit.
  await settleSale(store, seller, purchaseId).catch(e => console.warn('my-island trade settle', e));
  return { ok: true, kind: TRADE_KIND, resource: def.id, qty, cost, coins: cleanIsland(paid).coins, island: publicIsland(paid, nowMs),
    forSale: forSale(islandRes(await store.get(islandPath(seller)), nowMs) || resOrFuture(null, seller, nowMs)) };
}
// Step 3: the seller gets the coins once (they are free coins on his island: they can never become points).
async function settleSale(store, seller, purchaseId) {
  await store.tx(islandPath(seller), cur => {
    if (cur === null) return null;
    const s = cur && cur.sold && cur.sold[purchaseId];
    if (!s || s.paid) return;
    const coins = Math.max(0, Math.floor(num(s.coins)));
    const sold = { ...cur.sold, [purchaseId]: { ...s, paid: true } };
    // Keep the newest sales; never drop one that is not paid yet.
    const done = Object.keys(sold).filter(id => sold[id] && sold[id].paid === true).sort((a, b) => num(sold[b].at) - num(sold[a].at));
    for (const id of done.slice(SALES_KEEP)) delete sold[id];
    return { ...cur, coins: cleanIsland(cur).coins + coins, earned: Math.max(0, Math.floor(num(cur.earned))) + coins, sold };
  });
}
// Step 2 could not happen: the stock goes back and the sale is removed (only a sale not paid yet).
async function undoSale(store, seller, purchaseId, nowMs = Date.now()) {
  await store.tx(islandPath(seller), cur => {
    if (cur === null) return null;
    const s = cur && cur.sold && cur.sold[purchaseId];
    if (!s || s.paid) return;
    const sold = { ...cur.sold }; delete sold[purchaseId];
    const res = islandRes(cur, nowMs);
    const next = { ...cur, sold: Object.keys(sold).length ? sold : null };
    if (res && layout.resource(s.resource)) { res.stock[s.resource] = Math.min(layout.RES_CAP, res.stock[s.resource] + Math.floor(num(s.qty))); next.res = storedRes(res); }
    return next;
  });
}
// A sale left half-done by a crash (older than STALE_MS): the buyer paid -> pay the seller; he did not -> undo it.
async function repairSales(store, seller, nowMs = Date.now(), raw) {
  const island = raw === undefined ? await store.get(islandPath(seller)) : raw;
  for (const [pid, s] of Object.entries(island && island.sold || {})) {
    if (!key(pid) || !s || s.paid || nowMs - num(s.at) < STALE_MS || !key(String(s.buyer || ''))) continue;
    if (await store.get(`${islandPath(s.buyer)}/log/${pid}`)) await settleSale(store, seller, pid);
    else await undoSale(store, seller, pid, nowMs);
  }
}

async function load(store, ctx) {
  const welcome = await grantWelcome(store, ctx.studentId, ctx.nowMs);
  await ensureResources(store, ctx.studentId, ctx.nowMs || Date.now());
  const [catalog, island, student, settings] = await Promise.all([readCatalog(store), store.get(islandPath(ctx.studentId)),
    store.get(`${studentPath(ctx.studentId)}/rewardBalance`), readSettings(store)]);
  return { ok: true, catalog: Object.values(catalog).filter(i => !i.hidden).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    island: publicIsland(island, ctx.nowMs || Date.now()), balance: Math.max(0, num(student)), coinsPerPoint: settings.coinsPerPoint,
    grid: { cols: layout.COLS, rows: layout.ROWS }, welcomeCoins: welcome.coins };
}
// For the Prize Store's "Island coins" card: his coins, his points and the rate.
async function coinInfo(store, ctx) {
  if (ctx.giveWelcome) await grantWelcome(store, ctx.studentId, ctx.nowMs);
  const [island, student, settings] = await Promise.all([store.get(islandPath(ctx.studentId)),
    store.get(`${studentPath(ctx.studentId)}/rewardBalance`), readSettings(store)]);
  return { ok: true, coins: cleanIsland(island).coins, balance: Math.max(0, num(student)), coinsPerPoint: settings.coinsPerPoint,
    maxPoints: MAX_EXCHANGE_POINTS, returnable: returnable(island) };
}

// ---------- owner ----------
async function ownerCatalog(store) {
  const [catalog, settings] = await Promise.all([readCatalog(store), readSettings(store)]);
  return { ok: true, catalog: Object.values(catalog).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)), settings };
}
async function saveItem(store, actor, raw, nowMs = Date.now()) {
  const item = cleanItem(raw);
  await store.set(`${ROOT}/catalog/items/${item.id}`, { ...item, updatedAt: nowMs, updatedBy: String(actor.email || actor.uid || '') });
  return { ok: true, item };
}

module.exports = { KIND, STALE_MS, historyReason, historyEntry, cleanItem, mergeCatalog, readCatalog, cleanIsland, publicIsland, quote, applyPurchase,
  charge, refund, repair, exchange, returnCoins, finishReturn, returnable, returnPlan, boughtBatches, RETURN_KIND, spend, place, saveAvatar, classmates, visit, load, coinInfo, ownerCatalog, saveItem, readSettings, saveSettings,
  DEFAULT_COINS_PER_POINT, MAX_EXCHANGE_POINTS, WELCOME_COINS, grantWelcome,
  TRADE_KIND, islandRes, ensureResources, trade, settleSale, undoSale, repairSales };
