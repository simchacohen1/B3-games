'use strict';
// Effort stars: every boy earns the same stars for a minute of real practice, whatever his level or speed.
//
// Unit: 1 Student Rewards point = 10 stars. Balances stay saved in points (a minute, 5 stars, is 0.5 point), so turning
// the switch on or off never rewrites a balance, a prize price or an old refund. Pages show points x 10 as stars.
//
// Switch: studentRewards/settings/effortStars = { enabled: true, classes?: { <rewardsClassId>: true } }.
//   Missing or enabled !== true = off, everything works as before. With `classes`, only those classes have it.
//
// The page reports small batches of active seconds. The server does not trust them blindly:
//   * one clock per boy for all tools, tabs and devices: a report can never add more than the real time since the last;
//   * a batch id is counted once, so a retry never pays twice;
//   * for question tools, a batch needs enough careful answers. Fast wrong tapping earns nothing; slow wrong answers do.
// There is no daily limit. Balance and paid-minutes marker change in ONE atomic write, so a minute is paid exactly once.
//
// store.get(path) -> value     store.tx(path, fn) -> RTDB-style transaction ({committed, snapshot})
const { nyDay } = require('./chayus-points-core.cjs');
const SR = 'studentRewards';
const STARS_PER_POINT = 10;
const STARS_PER_MINUTE = 5;
const TOOLS = Object.freeze({
  shorashim: { name: 'Shorashim', answers: true },
  posuk: { name: 'Posuk Practice' },
  chazara: { name: 'Chazara' },
  mishnayos: { name: 'Mishnayos Practice' },
  rashi: { name: 'Rashi Letters' }
});
const MAX_BATCH_SECONDS = 120;
const FIRST_BATCH_SECONDS = 60;
const SLACK_SECONDS = 3;
// A microphone needs a second or two to hear him start: a day's last minute counts from its 55th second. Same for every boy.
const GRACE_SECONDS = 5;
const minutesOf = seconds => Math.floor((num(seconds) + GRACE_SECONDS) / 60);
const FAST_MS = 1500;            // an answer quicker than this was not read
const SECONDS_PER_ANSWER = 30;   // one careful answer carries up to 30 seconds (2 a minute), enough for a slow reader
const MAX_ANSWERS = 120;
const KEEP_BATCHES = 40;
// Perseverance
const HARD_MISSES = 4, HARD_DAYS = 2, HARD_RIGHTS = 3, HARD_STARS = 50;
const LEVEL_DAYS = 4, LEVEL_DAY_SECONDS = 600, LEVEL_STARS = 100;
const REDO_STARS = 50;

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const tenth = v => Math.round(num(v) * 10) / 10;
const starsOf = points => Math.round(num(points) * STARS_PER_POINT);
const pointsOf = stars => tenth(num(stars) / STARS_PER_POINT);
const validId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const root = id => `${SR}/effort/${id}`;

function isOn(setting, classId) {
  if (!setting || typeof setting !== 'object' || setting.enabled !== true) return false;
  const classes = setting.classes;
  return !classes || typeof classes !== 'object' ? true : classes[String(classId || '')] === true;
}
async function enabledFor(store, rewardStudentId) {
  const setting = await store.get(`${SR}/settings/effortStars`);
  if (!setting || setting.enabled !== true) return false;
  if (!setting.classes) return true;
  return isOn(setting, await store.get(`${SR}/students/${rewardStudentId}/classId`));
}

function cleanAnswers(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ANSWERS)
    .map(a => ({ w: validId(a && a.w) ? a.w : '', ok: !!(a && a.ok === true), ms: Math.max(0, num(a && a.ms)) }));
}
// Answers he really thought about: right ones, and wrong ones he took time over.
const careful = answers => answers.filter(a => a.ms >= FAST_MS || (a.ok && a.ms >= FAST_MS / 2));
// Mostly fast AND wrong = tapping at random.
function randomTapping(answers) {
  return answers.length >= 4 && answers.filter(a => !a.ok && a.ms < FAST_MS).length / answers.length >= 0.5;
}
function creditable(tool, seconds, answers) {
  if (!TOOLS[tool].answers) return seconds;
  if (randomTapping(answers)) return 0;
  return Math.min(seconds, careful(answers).length * SECONDS_PER_ANSWER);
}

// One hard word's history after these answers. Pure.
function nextWord(cur, answers, day) {
  const w = { miss: num(cur && cur.miss), days: { ...(cur && cur.days || {}) }, right: num(cur && cur.right), paid: !!(cur && cur.paid) };
  for (const a of answers) {
    if (a.ok) { if (w.miss >= HARD_MISSES) w.right++; }
    else if (a.ms >= FAST_MS) { w.miss++; w.days[day] = true; w.right = 0; }   // a fast wrong tap is never a real miss
  }
  return w;
}
const wordEarned = w => !w.paid && w.miss >= HARD_MISSES && Object.keys(w.days).length >= HARD_DAYS && w.right >= HARD_RIGHTS;

// Adds the unpaid whole minutes to his balance: balance and marker together, so it is safe to repeat.
async function payMinutes({ store, rewardStudentId, day, minutes }) {
  let paid = 0;
  const tx = await store.tx(`${SR}/students/${rewardStudentId}`, cur => {
    paid = 0;
    if (cur === null) return null;   // not loaded yet: Firebase retries with the real value
    const marks = cur.effortPaid && typeof cur.effortPaid === 'object' ? cur.effortPaid : {};
    const owed = minutes - num(marks[day]);
    if (!(owed > 0)) return cur;
    paid = owed;
    const kept = Object.fromEntries(Object.entries({ ...marks, [day]: minutes }).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 7));
    return { ...cur, rewardBalance: tenth(num(cur.rewardBalance) + pointsOf(owed * STARS_PER_MINUTE)), effortPaid: kept };
  });
  const row = tx && tx.committed ? tx.snapshot.val() : null;
  return row ? { ok: true, stars: paid * STARS_PER_MINUTE, balance: tenth(row.rewardBalance) } : { ok: false, stars: 0, balance: null };
}

// bonus({ requestId, stars, reason, record }) -> { ok, newlyAwarded }   pays once per requestId
async function report({ store, bonus, studentId, rewardStudentId, tool, batchId, seconds, answers, level, nowMs = Date.now() }) {
  if (!validId(studentId) || !validId(rewardStudentId)) return { ok: false, status: 400, error: 'Missing student.' };
  if (!Object.prototype.hasOwnProperty.call(TOOLS, String(tool))) return { ok: false, status: 400, error: 'Unknown learning tool.' };
  if (!validId(batchId)) return { ok: false, status: 400, error: 'Missing batch.' };
  const claimed = Number(seconds);
  if (!Number.isFinite(claimed) || claimed < 0 || claimed > MAX_BATCH_SECONDS) return { ok: false, status: 400, error: 'Invalid practice time.' };
  const day = nyDay(nowMs), list = cleanAnswers(answers), path = `${root(studentId)}/days/${day}`;
  const want = creditable(tool, claimed, list), tapping = !!TOOLS[tool].answers && randomTapping(list);

  // The clock is shared by every day and tab, so midnight or a second tab never opens extra time.
  let room = 0, repeated = false;
  await store.tx(`${root(studentId)}/clock`, cur => {
    const c = cur && typeof cur === 'object' ? cur : {}, seen = Array.isArray(c.batches) ? c.batches : [];
    repeated = seen.includes(batchId); room = 0;
    if (repeated) return cur;
    room = Number.isFinite(c.lastAt) ? Math.max(0, (nowMs - c.lastAt) / 1000) + SLACK_SECONDS : FIRST_BATCH_SECONDS;
    return { lastAt: Math.max(nowMs, num(c.lastAt)), batches: seen.concat(batchId).slice(-KEEP_BATCHES) };
  });
  const gain = repeated ? 0 : tenth(Math.min(want, room));
  if (gain > 0) {
    await store.tx(path, cur => {
      const d = cur && typeof cur === 'object' ? cur : {}, tools = { ...(d.tools || {}) };
      tools[tool] = tenth(num(tools[tool]) + gain);
      return { ...d, seconds: tenth(num(d.seconds) + gain), tools, lastAt: nowMs };
    });
  }
  const today = (await store.get(path)) || {};
  const minutes = minutesOf(today.seconds);
  const pay = await payMinutes({ store, rewardStudentId, day, minutes });

  const bonuses = [];
  const give = async (requestId, stars, reason, record) => {
    const r = await bonus({ requestId, stars, reason, record });
    if (r && r.ok && r.newlyAwarded) {
      bonuses.push({ stars, reason });
      await store.tx(`${path}/bonus`, cur => num(cur) + stars);
    }
    return !!(r && r.ok);
  };
  if (!repeated && !tapping && tool === 'shorashim') {
    const byWord = {};
    for (const a of list) if (a.w) (byWord[a.w] = byWord[a.w] || []).push(a);
    for (const [w, own] of Object.entries(byWord)) {
      const wordPath = `${root(studentId)}/words/${w}`, before = await store.get(wordPath);
      if (!before && own.every(a => a.ok)) continue;   // never missed: nothing to remember
      await store.tx(wordPath, cur => nextWord(cur, own, day));
      const now = await store.get(wordPath);
      // One hard word a day. The id holds the day, so another word the same day waits for its next right answer.
      if (now && wordEarned(now) && !(await store.get(`${path}/hardWord`))) {
        if (await give(`effort_hard_${studentId}_${day}`, HARD_STARS, 'Perseverance: you kept at a hard word until you got it', { effortWord: w })) {
          await store.tx(`${path}/hardWord`, cur => cur || w);
          await store.tx(wordPath, cur => (cur && typeof cur === 'object' ? { ...cur, paid: true } : cur));
        }
      }
    }
  }
  const lv = Math.floor(num(level));
  if (tool === 'shorashim' && lv >= 1 && lv <= 1000 && num(today.tools && today.tools.shorashim) >= LEVEL_DAY_SECONDS) {
    const levelPath = `${root(studentId)}/level`;
    await store.tx(levelPath, cur => {
      const same = cur && num(cur.n) === lv;
      if (same && cur.usedDay === day) return cur;   // this day already paid a bonus
      return { n: lv, days: { ...(same && cur.days || {}), [day]: true }, round: same ? num(cur.round) : 0 };
    });
    const l = await store.get(levelPath);
    if (l && Object.keys(l.days || {}).length >= LEVEL_DAYS) {
      const first = Object.keys(l.days).sort()[0];
      if (await give(`effort_level_${studentId}_${lv}_${first}`, LEVEL_STARS, `Perseverance: ${LEVEL_DAYS} days of practice on Level ${lv}`, { effortLevel: lv })) {
        // Paid days are taken out; today is used up too, so the next bonus needs 4 new days.
        await store.tx(levelPath, cur => (cur && num(cur.n) === lv ? { n: lv, days: null, round: num(cur.round) + 1, usedDay: day } : cur));
      }
    }
  }
  return { ok: true, day, stars: pay.stars, bonuses, tapping, ...(await todayOf(store, studentId, day)),
    toNextMinute: 60 - Math.floor((num(today.seconds) + GRACE_SECONDS) % 60), accepted: gain, ...(pay.ok ? {} : { pointsNotSetUp: true }) };
}

// Today's stars from practice and perseverance, for the pages to show.
async function todayOf(store, studentId, day) {
  const d = (await store.get(`${root(studentId)}/days/${day}`)) || {}, minutes = minutesOf(d.seconds);
  return { todayStars: minutes * STARS_PER_MINUTE + num(d.bonus), todayMinutes: minutes };
}
const today = (store, studentId, nowMs = Date.now()) => todayOf(store, studentId, nyDay(nowMs));

// His practice days for the point history: one line a day, never one a minute.
function historyRows(days) {
  return Object.entries(days && typeof days === 'object' ? days : {}).map(([day, d]) => {
    const minutes = minutesOf(d && d.seconds);
    const names = Object.keys(d && d.tools || {}).filter(t => TOOLS[t]).map(t => TOOLS[t].name).join(', ');
    return { id: `effort_${day}`, source: 'effort-stars', day, minutes, amount: pointsOf(minutes * STARS_PER_MINUTE),
      reason: `Practice: ${minutes} minute${minutes === 1 ? '' : 's'}${names ? ` (${names})` : ''}`, createdAt: num(d && d.lastAt) };
  }).filter(r => r.minutes > 0);
}

module.exports = { report, today, payMinutes, isOn, enabledFor, historyRows, creditable, randomTapping, nextWord, wordEarned, starsOf, pointsOf, tenth, TOOLS,
  STARS_PER_POINT, STARS_PER_MINUTE, HARD_STARS, LEVEL_STARS, REDO_STARS, LEVEL_DAYS, LEVEL_DAY_SECONDS, MAX_BATCH_SECONDS };
