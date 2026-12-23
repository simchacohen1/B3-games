'use strict';
// Effort stars: how many real prizes (Prize Store, personal) one boy may ask for in a school week, Sunday to Saturday in
// New York. The owner sets it: studentRewards/settings/effortStars/prizesPerWeek (default 2, 0 = no limit). Canceled,
// declined and refunded requests do not count. Earning stars and My Island are never limited.
const { nyDay } = require('./chayus-points-core.cjs');
const { weekDays } = require('./chazara-live-core.cjs');
const SR = 'studentRewards', DEFAULT_PER_WEEK = 2;
const BACK = new Set(['canceled', 'cancelled', 'declined', 'refunded']);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const msOf = v => (typeof v === 'number' ? v : Date.parse(String(v || '')));

function limitOf(setting) {
  const n = setting && setting.prizesPerWeek;
  return Number.isInteger(n) && n >= 0 && n <= 50 ? n : DEFAULT_PER_WEEK;
}
function countThisWeek(rows, nowMs) {
  const days = new Set(weekDays(nowMs));
  return Object.values(rows || {}).filter(r => {
    if (!r || BACK.has(String(r.status || '').toLowerCase())) return false;
    const at = msOf(r.requestedAt);
    return Number.isFinite(at) && days.has(nyDay(at));
  }).length;
}
// seq goes into the charge, which refuses if another prize was charged since this count (two tabs at once).
async function check(store, studentId, on, nowMs = Date.now()) {
  if (!on) return { ok: true, seq: null };
  const limit = limitOf(await store.get(`${SR}/settings/effortStars`));
  const seq = num(await store.get(`${SR}/students/${studentId}/prizeSeq`));
  if (!limit) return { ok: true, seq };
  const used = countThisWeek(await store.get(`${SR}/redemptionsByStudent/${studentId}`), nowMs);
  if (used >= limit) return { ok: false, limit, used, error: `You already chose ${used} prize${used === 1 ? '' : 's'} this week. You can choose again on Sunday. Your stars are safe, and My Island is open.` };
  return { ok: true, seq, limit, used };
}
// For the Prize Store page: his limit (0 = none) and how many he already chose this week.
async function status(store, studentId, nowMs = Date.now()) {
  const limit = limitOf(await store.get(`${SR}/settings/effortStars`));
  return { limit, used: limit ? countThisWeek(await store.get(`${SR}/redemptionsByStudent/${studentId}`), nowMs) : 0 };
}
module.exports = { check, status, countThisWeek, limitOf, DEFAULT_PER_WEEK };
