'use strict';
// Chayus Meter points: one point per level, at most 10 points a school day.
//
// The student's own page measures how many seconds a voice was heard (weighted: a normal voice 1x, a stronger
// voice up to 2x) and reports that running total. It never sends sound. The server does not trust the number
// blindly, because anyone can call this function by hand:
//   * the day's total can only grow, and no faster than real time: after one starting allowance, each real second
//     earns at most one second, however many requests are sent, so the top level needs about 27 real minutes;
//   * each level pays out once, under a fixed request id (chayus_<student>_<day>_L<n>), so retries, two open
//     tabs or a replayed request can never pay a level twice;
//   * a day can never pay more than 10 points (one per level), whatever number is reported.
// The points go through Student Rewards the same way other automatic awards do (a pointRequests entry plus the
// student's rewardBalance), so teachers see and can undo them from the normal history.
const SR = 'studentRewards';
const LEVEL_MINUTES = Object.freeze([1, 3, 5, 7, 10, 14, 18, 22, 26, 30]);
const LEVEL_NAMES = Object.freeze(['Spark', 'Kindling', 'Warm Glow', 'Steady Flame', 'Bright Light', 'Shining Star', 'Radiant', 'Blazing Fire', 'Burning Bright', 'Chayus Champion']);
const MAX_LEVEL = LEVEL_MINUTES.length;
const MAX_POINTS_PER_DAY = MAX_LEVEL;
const MAX_DAY_SECONDS = LEVEL_MINUTES[MAX_LEVEL - 1] * 60 + 60;
// What the first report of a day may bring with it (the meter may have been on before it could save).
const FIRST_ALLOWANCE_SECONDS = 184;
// The most unused real time kept for later, so a boy whose saves failed for a while still gets that time.
const MAX_BANK_SECONDS = 600;
// For a day already running when this limit arrived: a little room for timing, once.
const SLACK_SECONDS = 4;
const SOURCE = 'chayus-level';

function nyDay(ms) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function levelFor(countedSeconds) {
  const seconds = Number.isFinite(countedSeconds) ? countedSeconds : 0;
  let level = 0;
  for (let i = 0; i < MAX_LEVEL; i++) if (seconds >= LEVEL_MINUTES[i] * 60) level = i + 1;
  return level;
}
const safeId = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 100);
const requestIdFor = (studentId, day, level) => `chayus_${safeId(studentId)}_${day}_L${level}`;

// How many counted seconds the day can still take now. Unused time is carried in `bank`; a request by itself adds
// nothing, so sending many requests gains no more than sending one.
function budgetAt(record, nowMs) {
  if (!record || !Number.isFinite(record.lastAt)) return FIRST_ALLOWANCE_SECONDS;
  const bank = Number.isFinite(record.bank) ? Math.max(0, record.bank) : SLACK_SECONDS;
  return Math.min(MAX_BANK_SECONDS, bank + Math.max(0, (nowMs - record.lastAt) / 1000));
}

// Records a student's reported total for today and pays any levels reached.
//   store.tx(path, fn)  -> RTDB-style transaction ({committed, snapshot})
//   store.get(path)     -> value
//   award({requestId, level, name, day}) -> {ok, newlyAwarded?, amount?}   (pays 1 point, idempotent by requestId)
// reportedSeconds === null only reads today's state.
// noRewardRow: this boy has no Student Rewards row yet. His time is still saved (nothing is lost, and nothing is
// refused); the points wait: awardedLevel does not move, so the levels are paid as soon as a row exists.
async function report({ store, award, studentId, reportedSeconds = null, nowMs = Date.now(), enabled = true, noRewardRow = false }) {
  if (!studentId) return { ok: false, status: 400, error: 'Missing student.' };
  const day = nyDay(nowMs);
  // The owner's off-switch (studentRewards/settings/chayusPointsEnabled = false): nothing is recorded or paid.
  if (enabled === false) {
    return { ok: true, paused: true, day, countedSeconds: 0, level: 0, points: 0, maxPoints: MAX_POINTS_PER_DAY, newlyAwarded: [], acceptedGainSeconds: 0 };
  }
  const path = `${SR}/chayusDaily/${safeId(studentId)}/${day}`;
  const reporting = reportedSeconds !== null && reportedSeconds !== undefined;
  const claimed = reporting ? Number(reportedSeconds) : 0;
  if (reporting && (!Number.isFinite(claimed) || claimed < 0)) return { ok: false, status: 400, error: 'Invalid Chayus time.' };
  let accepted = 0;
  if (reporting) {
    await store.tx(path, cur => {
      const record = cur && typeof cur === 'object' ? cur : null;
      const total = Math.min(MAX_DAY_SECONDS, Math.max(0, Number(record?.countedSeconds) || 0));
      const budget = budgetAt(record, nowMs);
      // Rounded down to a tenth: rounding up, request after request, would be free time.
      const gain = Math.floor(Math.min(Math.max(0, claimed - total), budget) * 10 + 1e-6) / 10;
      accepted = gain;
      return {
        ...(record || {}),
        countedSeconds: Math.round((total + gain) * 10) / 10,
        // Never backwards: a request that arrives late must not let the same stretch of time be earned twice.
        lastAt: Number.isFinite(record?.lastAt) ? Math.max(record.lastAt, nowMs) : nowMs,
        bank: Math.max(0, budget - gain),
        firstAt: Number.isFinite(record?.firstAt) ? record.firstAt : nowMs,
        awardedLevel: Math.min(MAX_LEVEL, Math.max(0, Math.floor(Number(record?.awardedLevel) || 0)))
      };
    });
  }
  const record = (await store.get(path)) || { countedSeconds: 0, awardedLevel: 0 };
  const countedSeconds = Math.min(MAX_DAY_SECONDS, Math.max(0, Number(record.countedSeconds) || 0));
  const level = Math.min(MAX_LEVEL, levelFor(countedSeconds));
  let awardedLevel = Math.min(MAX_LEVEL, Math.max(0, Math.floor(Number(record.awardedLevel) || 0)));
  const newlyAwarded = [];
  let awardError = null;
  if (reporting && !noRewardRow) {
    for (let n = awardedLevel + 1; n <= level && n <= MAX_LEVEL; n++) {
      const result = await award({ requestId: requestIdFor(studentId, day, n), level: n, name: LEVEL_NAMES[n - 1], day });
      if (!result || !result.ok) { awardError = (result && result.error) || 'Could not add the Chayus point.'; break; }
      if (result.newlyAwarded) newlyAwarded.push(n);
      // Only ever move forward, so a slow retry cannot lower what has already been paid.
      await store.tx(path, cur => cur && typeof cur === 'object' ? { ...cur, awardedLevel: Math.max(Number(cur.awardedLevel) || 0, n) } : cur);
      awardedLevel = n;
    }
  }
  return {
    ok: true, day, countedSeconds, level, points: awardedLevel,
    maxPoints: MAX_POINTS_PER_DAY, newlyAwarded, acceptedGainSeconds: Math.round(accepted * 10) / 10,
    ...(awardError ? { awardError } : {}),
    ...(noRewardRow ? { pointsNotSetUp: true } : {})
  };
}

// Read-only history for the teacher dashboard and the full student report: for each student in the class, the
// counted seconds, level and points recorded for each of the last `days` school days. Nothing is written.
const MAX_HISTORY_DAYS = 90;
const DEFAULT_HISTORY_DAYS = 30;
function dayKeys(nowMs, count) {
  const [y, m, d] = nyDay(nowMs).split('-').map(Number);
  const out = [];
  for (let k = 0; k < count; k++) out.push(new Date(Date.UTC(y, m - 1, d - k)).toISOString().slice(0, 10));
  return out;
}
async function classHistory({ get, students, days = DEFAULT_HISTORY_DAYS, nowMs = Date.now() }) {
  const asked = Math.floor(Number(days));
  const count = Math.min(MAX_HISTORY_DAYS, Math.max(1, Number.isFinite(asked) && asked > 0 ? asked : DEFAULT_HISTORY_DAYS));
  const keys = dayKeys(nowMs, count);
  const wanted = new Set(keys);
  const ids = Object.keys(students || {}).filter(id => /^[A-Za-z0-9_-]{1,100}$/.test(id)).slice(0, 300);
  const out = {};
  await Promise.all(ids.map(async id => {
    const rows = (await get(`${SR}/chayusDaily/${safeId(id)}`)) || {};
    const byDay = {};
    for (const [day, record] of Object.entries(rows)) {
      if (!wanted.has(day) || !record || typeof record !== 'object') continue;
      const seconds = Math.min(MAX_DAY_SECONDS, Math.max(0, Number(record.countedSeconds) || 0));
      const level = Math.min(MAX_LEVEL, levelFor(seconds));
      byDay[day] = {
        countedSeconds: Math.round(seconds * 10) / 10,
        minutes: Math.round(seconds / 6) / 10,
        level,
        levelName: level ? LEVEL_NAMES[level - 1] : '',
        points: Math.min(MAX_LEVEL, Math.max(0, Math.floor(Number(record.awardedLevel) || 0)))
      };
    }
    out[id] = { name: String((students[id] && students[id].name) || id), days: byDay };
  }));
  return { today: keys[0], days: keys, maxPoints: MAX_POINTS_PER_DAY, levelNames: LEVEL_NAMES.slice(), levelMinutes: LEVEL_MINUTES.slice(), students: out };
}

module.exports = { report, classHistory, dayKeys, levelFor, nyDay, requestIdFor, budgetAt, LEVEL_MINUTES, LEVEL_NAMES, MAX_LEVEL, MAX_POINTS_PER_DAY, MAX_DAY_SECONDS, SOURCE };
