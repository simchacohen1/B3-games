'use strict';
// My Island: boys spend their Student Rewards points on land, buildings and details for their own island.
//
// Points: the SAME balance as the Prize Store (studentRewards/students/<id>/rewardBalance). No new currency.
// Everything that costs points runs here, on the server, never in the browser:
//   1. reserve   one purchase at a time per island (islands/<id>/pending/<purchaseId>), so a double click or two tabs
//                can never buy a single building twice or skip an upgrade level;
//   2. charge    the price comes off the balance together with a marker (pendingCharges/<purchaseId>, kind 'my-island'),
//                in ONE atomic write. If the balance is too low nothing changes: the balance can never go below zero;
//   3. apply     the island change and its log entry (islands/<id>/log/<purchaseId>) are ONE atomic write;
//   4. history   the spend goes into the boy's Student Rewards point history
//                (studentRewards/myIslandSpendsByStudent/<id>/<purchaseId>, e.g. "My Island: Bakery" -150), the same
//                way Prize Store purchases and class contributions do, so boys and teachers see where points went;
//   5. confirm   the marker is cleared.
// A crash at any step is repaired on the boy's next visit: marker + log entry -> the purchase stands (marker cleared);
// marker without a log entry -> the points go back (refund and marker removal are one atomic write, so only once).
// Placing and moving things is free, but also only through here: nobody can change an island from the browser.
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
const ID = /^[A-Za-z0-9_-]{1,120}$/;
const ITEM_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const key = s => typeof s === 'string' && ID.test(s);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const err = (code, message, extra) => Object.assign(new Error(message), { code }, extra || {});
const studentPath = id => `${SR}/students/${id}`;
const historyPath = (id, pid) => `${SR}/myIslandSpendsByStudent/${id}/${pid}`;
const islandPath = id => `${ROOT}/islands/${id}`;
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
  return { id, name, category, multi: category === 'details' ? item.multi !== false : item.multi === true, picture,
    levels: cleanLevels, hidden: item.hidden === true, order: Math.max(0, Math.min(100000, Math.floor(num(item.order)))) };
}
// The catalog the boys see: starter defaults, replaced by any saved item with the same id, plus new saved items.
function mergeCatalog(saved) {
  const out = {};
  for (const item of layout.STARTER_CATALOG) out[item.id] = { ...item, levels: item.levels.map(l => ({ ...l })), starter: true };
  for (const [id, raw] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
    try { const item = cleanItem({ ...raw, id }); out[id] = { ...item, starter: !!(out[id] && out[id].starter) }; }
    catch (_) { /* a broken record is left out, never shown half-made */ }
  }
  return out;
}
async function readCatalog(store) { return mergeCatalog(await store.get(`${ROOT}/catalog/items`)); }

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
  return { land: layout.landLevel(island), items };
}
function publicIsland(raw) {
  const island = cleanIsland(raw);
  return { land: island.land, items: island.items, tiles: Object.keys(layout.tilesFor(island.land)) };
}
// How much the next step of a purchase costs, or why it cannot be bought. Pure, used by the page too (via the API answer).
function quote(catalog, islandRaw, req) {
  const island = cleanIsland(islandRaw);
  const kind = String(req && req.kind || '');
  if (kind === 'land') {
    const land = catalog.land;
    if (!land || land.hidden) return { ok: false, error: 'Land is not for sale right now.' };
    const steps = Math.min(land.levels.length, layout.LAND_STEPS.length);
    if (island.land >= steps) return { ok: false, error: 'Your island is as big as it can get for now.', maxed: true };
    return { ok: true, kind, itemId: 'land', itemName: land.name, cost: land.levels[island.land].price, toLevel: island.land + 1, fromLevel: island.land };
  }
  if (kind === 'buy') {
    const item = catalog[String(req.itemId || '')];
    if (!item || item.hidden || item.category === 'land') return { ok: false, error: 'That item is not in the shop.' };
    if (!item.multi && Object.values(island.items).some(it => it.itemId === item.id)) return { ok: false, error: 'You already own this. Upgrade it instead.', owned: true };
    if (Object.keys(island.items).length >= 60) return { ok: false, error: 'Your island is full of things already.' };
    return { ok: true, kind, itemId: item.id, itemName: item.name, cost: item.levels[0].price, toLevel: 1, fromLevel: 0 };
  }
  if (kind === 'upgrade') {
    const iid = String(req.instanceId || '');
    const it = key(iid) ? island.items[iid] : null;
    if (!it) return { ok: false, error: 'That is not on your island.' };
    const item = catalog[it.itemId];
    if (!item) return { ok: false, error: 'That item cannot be upgraded right now.' };
    if (it.level >= item.levels.length) return { ok: false, error: 'This is already the biggest level.', maxed: true };
    return { ok: true, kind, itemId: item.id, itemName: item.name, instanceId: iid, cost: item.levels[it.level].price, toLevel: it.level + 1, fromLevel: it.level };
  }
  return { ok: false, error: 'Unknown action.' };
}
// The island after a quoted purchase. Returns null when the island changed so the quote no longer fits.
function applyPurchase(islandRaw, q, purchaseId, nowMs) {
  const cur = islandRaw && typeof islandRaw === 'object' ? islandRaw : {};
  const island = cleanIsland(cur);
  const next = { ...cur, land: island.land, items: { ...(cur.items || {}) } };
  if (q.kind === 'land') {
    if (island.land !== q.fromLevel) return null;
    next.land = q.toLevel;
  } else if (q.kind === 'buy') {
    next.items[purchaseId] = { itemId: q.itemId, level: 1, boughtAt: nowMs };
  } else if (q.kind === 'upgrade') {
    const it = island.items[q.instanceId];
    if (!it || it.level !== q.fromLevel) return null;
    next.items[q.instanceId] = { ...cur.items[q.instanceId], level: q.toLevel };
  } else return null;
  const log = { ...(cur.log && typeof cur.log === 'object' ? cur.log : {}),
    [purchaseId]: { kind: q.kind, itemId: q.itemId, itemName: q.itemName || '', toLevel: q.toLevel, cost: q.cost, at: nowMs } };
  const ids = Object.keys(log);
  if (ids.length > LOG_KEEP) { ids.sort((a, b) => num(log[a].at) - num(log[b].at)); for (const id of ids.slice(0, ids.length - LOG_KEEP)) delete log[id]; }
  next.log = log;
  if (next.pending) { const p = { ...next.pending }; delete p[purchaseId]; next.pending = Object.keys(p).length ? p : null; }
  next.updatedAt = nowMs;
  return next;
}

// ---------- point history ----------
// The line the boy and his teacher see in the Student Rewards point history.
function historyReason(e) {
  const name = String(e.itemName || e.itemId || 'item');
  if (e.kind === 'land') return `My Island: more land (step ${e.toLevel})`;
  if (e.kind === 'upgrade') return `My Island: ${name} → level ${e.toLevel}`;
  return `My Island: ${name}`;
}
function historyEntry(studentId, purchaseId, e, extra) {
  const cost = Math.abs(Math.floor(num(e.cost)));
  return { id: purchaseId, studentId, source: KIND, kind: e.kind, itemId: e.itemId, itemName: String(e.itemName || ''),
    toLevel: e.toLevel, amount: -cost, cost, reason: historyReason(e), createdAt: num(e.at), ...(extra || {}) };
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
  // A reservation whose charge never happened (crash between the two) is simply dropped.
  const island = await store.get(islandPath(studentId));
  for (const [pid, p] of Object.entries(island && island.pending || {})) {
    if (nowMs - num(p && p.at) >= PENDING_STALE_MS && !(pending[pid])) await releasePending(store, studentId, pid);
  }
  return { cleared, refunded };
}

// Spend points on land, a new item, or an upgrade. ctx = { studentId, b3StudentId, purchaseId, nowMs }.
async function spend(store, ctx, req) {
  const { studentId, purchaseId } = ctx;
  const nowMs = ctx.nowMs || Date.now();
  if (!key(studentId) || !key(purchaseId)) throw err(400, 'Invalid purchase.');
  // The same purchase sent twice (a retry after a lost answer): it already happened, say so, charge nothing.
  const done = await store.get(`${islandPath(studentId)}/log/${purchaseId}`);
  if (done) return { ok: true, repeated: true };
  const catalog = await readCatalog(store);
  const islandNow = await store.get(islandPath(studentId));
  const q = quote(catalog, islandNow, req);
  if (!q.ok) throw err(409, q.error);

  // 1. reserve: one purchase at a time on this island.
  let busy = false;
  const reserved = await store.tx(islandPath(studentId), cur => {
    const node = cur && typeof cur === 'object' ? cur : {};
    const pend = node.pending && typeof node.pending === 'object' ? node.pending : {};
    if (Object.entries(pend).some(([id, p]) => id !== purchaseId && nowMs - num(p && p.at) < PENDING_STALE_MS)) { busy = true; return; }
    return { ...node, pending: { [purchaseId]: { kind: q.kind, at: nowMs } } };
  });
  if (busy || !reserved || !reserved.committed) throw err(409, 'Another purchase is still going through. Try again in a moment.');
  // The island may have changed between reading and reserving: quote again from the reserved state.
  const q2 = quote(catalog, reserved.snapshot.val(), req);
  if (!q2.ok || q2.cost !== q.cost || q2.toLevel !== q.toLevel) { await releasePending(store, studentId, purchaseId); throw err(409, q2.ok ? 'Something changed. Try again.' : q2.error); }

  // 2. charge
  const c = await charge(store, studentId, purchaseId, { itemId: q.itemId, cost: q.cost, nowMs });
  if (!c.ok) {
    await releasePending(store, studentId, purchaseId);
    if (c.insufficient) throw err(402, `You need ${q.cost - c.balance} more points for this.`, { need: q.cost - c.balance });
    throw err(409, 'Could not take the points. Try again.');
  }

  // 3. apply (island change + log entry in one atomic write)
  let applied = null;
  try {
    const tx = await store.tx(islandPath(studentId), cur => {
      if (cur === null) return null;
      if (!cur || !cur.pending || !cur.pending[purchaseId]) return; // reservation gone: do not apply
      const next = applyPurchase(cur, q, purchaseId, nowMs);
      return next || undefined;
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
    { b3StudentId: String(ctx.b3StudentId || ''), instanceId: q.kind === 'buy' ? purchaseId : (q.instanceId || null), balanceAfter: c.balance }));
  // 5. confirm
  if (saved) await confirm(store, studentId, purchaseId);
  return { ok: true, kind: q.kind, itemId: q.itemId, instanceId: q.kind === 'buy' ? purchaseId : q.instanceId, toLevel: q.toLevel,
    cost: q.cost, balance: c.balance, island: publicIsland(applied) };
}

// Place, move or put away an item the boy owns. Free.
async function place(store, ctx, req) {
  const { studentId } = ctx;
  const iid = String(req && req.instanceId || '');
  if (!key(studentId) || !key(iid)) throw err(400, 'Choose something to place.');
  const away = req.away === true;
  const x = Math.floor(num(req.x)), y = Math.floor(num(req.y));
  let problem = '';
  const tx = await store.tx(islandPath(studentId), cur => {
    if (cur === null) return null;
    const island = cleanIsland(cur);
    if (!island.items[iid]) { problem = 'That is not on your island.'; return; }
    const items = { ...cur.items };
    const it = { ...items[iid] };
    if (away) { delete it.x; delete it.y; }
    else {
      if (!layout.isOwnedTile(island.land, x, y)) { problem = 'That spot is water. Buy more land to build there.'; return; }
      if (Object.entries(island.items).some(([id, o]) => id !== iid && o.x === x && o.y === y)) { problem = 'Something is already there.'; return; }
      it.x = x; it.y = y;
    }
    items[iid] = it;
    return { ...cur, items, updatedAt: ctx.nowMs || Date.now() };
  });
  if (problem) throw err(409, problem);
  if (!tx || !tx.committed) throw err(409, 'Could not move it. Try again.');
  return { ok: true, island: publicIsland(tx.snapshot.val()) };
}

async function load(store, ctx) {
  const [catalog, island, student] = await Promise.all([readCatalog(store), store.get(islandPath(ctx.studentId)), store.get(`${studentPath(ctx.studentId)}/rewardBalance`)]);
  return { ok: true, catalog: Object.values(catalog).filter(i => !i.hidden).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    island: publicIsland(island), balance: Math.max(0, num(student)), grid: { cols: layout.COLS, rows: layout.ROWS } };
}

// ---------- owner ----------
async function ownerCatalog(store) {
  const catalog = await readCatalog(store);
  return { ok: true, catalog: Object.values(catalog).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)) };
}
async function saveItem(store, actor, raw, nowMs = Date.now()) {
  const item = cleanItem(raw);
  await store.set(`${ROOT}/catalog/items/${item.id}`, { ...item, updatedAt: nowMs, updatedBy: String(actor.email || actor.uid || '') });
  return { ok: true, item };
}

module.exports = { KIND, STALE_MS, historyReason, historyEntry, cleanItem, mergeCatalog, readCatalog, cleanIsland, publicIsland, quote, applyPurchase,
  charge, refund, repair, spend, place, load, ownerCatalog, saveItem };
