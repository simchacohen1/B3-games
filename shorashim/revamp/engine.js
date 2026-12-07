/* Shorashim revamp: the learning engine (Stage 1). Pure functions: no DOM, no Firebase, no clock of its own.
   Days are 'YYYY-MM-DD' strings; every function that needs "today" is given it, so thousands of days can be simulated in tests.
   Nothing here is loaded by the live Shorashim tool.

   A word's saved state (one per bank entry id), see docs/shorashim-revamp-plan.md section 5 and 6:
     s        'learning' | 'mastered' | 'needs'   (a word with no state is 'new')
     right    { activity: count }     wrong { activity: count }
     rightDays ['2026-12-04', ...]    days with at least one right answer
     recheck  number of extra right answers still owed after a mistake
     due      day the word is next due      gap  current review gap in days
     recent   last (up to 3) maintenance results, 1 right / 0 wrong
     first / last  first and last day seen   lastAct  activity of the latest question   m  number of maintenance checks passed
     src      'new' | 'migrated'
     sl       after slipping back: { right, days, acts } counted since the slip (a slipped word needs fewer to come back)
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimEngine = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /* ---------- rules in one place (tuning = changing these numbers) ---------- */
  const RULES = Object.freeze({
    needRight: 5,            // right answers in total
    needActivities: 3,       // different question types with a right answer
    needDays: 2, keepRightDays: 12,             // different calendar days with a right answer
    recheckAfterMistake: 3,  // a mistake does not reset anything: the word comes back this many more times
    maintenanceGaps: [3, 7, 14, 30, 45],   // days between checks after mastery, the last gap repeats
    slipWrongOf: 3, slipWrongCount: 2,     // two wrong among the last 3 maintenance checks: back to "needs"
    slipNeedRight: 2, slipNeedDays: 2, slipNeedActivities: 2,   // a slipped word needs fewer to come back
    levelSize: 10, openAt: 8, completeAt: 10,
    newPerDay: 3, dueCap: 10, maintenancePerSession: 3, catchUpCap: 12, catchUpAfterDays: 3,
    minMinutes: 6, maxMinutes: 12, wordsPerMinute: 1.8, maxWords: 14,
    olderEvery: 4,           // in every 4 questions at least one is an older word (when older words exist)
  });

  const ACTIVITIES = Object.freeze(['heb_to_meaning', 'meaning_to_heb', 'hear_to_heb', 'spot_base', 'odd_one_out', 'match', 'word_family', 'fill_pasuk']);
  // easiest first: used for the extra checks after a mistake
  const EASE = Object.freeze(['hear_to_heb', 'heb_to_meaning', 'meaning_to_heb', 'match', 'spot_base', 'word_family', 'odd_one_out', 'fill_pasuk']);

  /* ---------- days ---------- */
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const toMs = d => { if (!DAY.test(d)) throw new Error('bad day: ' + d); return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); };
  const addDays = (d, n) => new Date(toMs(d) + n * 864e5).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((toMs(a) - toMs(b)) / 864e5);   // a - b
  const clone = o => JSON.parse(JSON.stringify(o));
  const sum = o => Object.values(o || {}).reduce((t, n) => t + (Number(n) || 0), 0);
  const kinds = o => Object.keys(o || {}).filter(k => Number((o || {})[k]) > 0).length;

  /* ---------- seeded random numbers (tests) ---------- */
  function mulberry32(seed) { let a = seed >>> 0; return function () { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(arr, rand) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor((rand || Math.random)() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /* ---------- one word ---------- */
  function newWord(day, src) { return { s: 'learning', right: {}, wrong: {}, rightDays: [], recheck: 0, due: day, gap: 1, recent: [], first: day, last: day, lastAct: '', m: 0, src: src || 'new' }; }
  /* The fields a word record may hold. The database rules (separate HIGH RISK PR) accept exactly these. */
  const WORD_FIELDS = Object.freeze(['s', 'right', 'wrong', 'rightDays', 'recheck', 'due', 'gap', 'recent', 'first', 'last', 'lastAct', 'm', 'src', 'masteredOn', 'sl', 'mig', 'pic']);
  const list = v => (Array.isArray(v) ? v.slice() : (v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : []));
  /* Firebase drops empty lists and objects and may give a list back as an object: this puts a record read from there into the full shape. */
  function normalizeWord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const w = clone(raw);
    w.right = (w.right && typeof w.right === 'object') ? w.right : {};
    w.wrong = (w.wrong && typeof w.wrong === 'object') ? w.wrong : {};
    w.rightDays = list(w.rightDays); w.recent = list(w.recent);
    w.recheck = Number(w.recheck) || 0; w.gap = Number(w.gap) || 1; w.m = Number(w.m) || 0;
    if (w.sl) w.sl = { right: Number(w.sl.right) || 0, days: list(w.sl.days), acts: list(w.sl.acts) };
    return w;
  }
  const statusOf = w => (!w ? 'new' : (w.s === 'mastered' ? 'mastered' : (w.s === 'needs' ? 'needs' : 'learning')));

  /* Is the word mastered right now? All five conditions of the plan (so a word can never be mastered on day one). */
  function meetsMastery(w, lastCorrect, day) {
    if (!w || w.recheck > 0 || !lastCorrect) return false;
    if (w.sl) return w.sl.right >= RULES.slipNeedRight && w.sl.days.length >= RULES.slipNeedDays && w.sl.acts.length >= RULES.slipNeedActivities && day > w.sl.days[0];
    const days = w.rightDays;
    return sum(w.right) >= RULES.needRight && kinds(w.right) >= RULES.needActivities && days.length >= RULES.needDays && day > days[0];
  }

  /* Record one answer. Returns a NEW state, the old one is never changed.
     answer = { activity, correct, day, tries?: 1 or 2 } */
  function applyAnswer(word, answer) {
    const { activity, correct, day } = answer;
    if (!ACTIVITIES.includes(activity) && !/^legacy:/.test(activity)) throw new Error('unknown activity: ' + activity);
    const w = word ? normalizeWord(word) : newWord(day);
    w.last = day; w.lastAct = activity;
    const bucket = correct ? 'right' : 'wrong';
    w[bucket][activity] = (w[bucket][activity] || 0) + 1;
    const wasMastered = w.s === 'mastered';

    if (correct) {
      if (!w.rightDays.includes(day)) w.rightDays.push(day);
      // the record stays small: keep the first right day (the two-day rule needs it) and the latest 11
      if (w.rightDays.length > RULES.keepRightDays) w.rightDays.splice(1, w.rightDays.length - RULES.keepRightDays);
      if (w.sl) { w.sl.right++; if (!w.sl.days.includes(day)) { w.sl.days.push(day); if (w.sl.days.length > RULES.keepRightDays) w.sl.days.splice(1, w.sl.days.length - RULES.keepRightDays); } if (!w.sl.acts.includes(activity)) w.sl.acts.push(activity); }
      if (w.recheck > 0 && !wasMastered) w.recheck--;
    }

    if (wasMastered) {
      // Maintenance check. One wrong answer drops nothing; two wrong among the last 3 slip the word back.
      w.recent = w.recent.concat(correct ? 1 : 0).slice(-RULES.slipWrongOf);
      const wrongs = w.recent.filter(x => !x).length;
      if (wrongs >= RULES.slipWrongCount) {
        w.s = 'needs'; w.recheck = RULES.recheckAfterMistake - 1; w.gap = 1; w.due = addDays(day, 1);
        w.sl = { right: 0, days: [], acts: [] }; w.recent = [];
      } else if (correct) {
        w.m = (w.m || 0) + 1;
        w.gap = RULES.maintenanceGaps[Math.min(w.m, RULES.maintenanceGaps.length - 1)];
        w.due = addDays(day, w.gap);
      } else { w.due = addDays(day, 1); }
      return w;
    }

    if (!correct) {
      // One mistake: nothing is reset. The word is owed 3 more right answers and is always checked the next day.
      w.recheck = RULES.recheckAfterMistake; w.gap = 1; w.due = addDays(day, 1);
      return w;
    }
    if (meetsMastery(w, true, day)) {
      w.s = 'mastered'; w.recheck = 0; w.m = 0; w.gap = RULES.maintenanceGaps[0]; w.due = addDays(day, w.gap); w.recent = []; w.masteredOn = day; delete w.sl;
      return w;
    }
    // Still learning: due again on the next day so right answers land on different days (the two-day rule).
    w.gap = 1; w.due = addDays(day, 1);
    return w;
  }

  /* ---------- levels ---------- */
  const levelsOf = bank => bank.levels.map(l => l.ids);
  function levelCounts(bank, words) {
    return bank.levels.map(l => ({ n: l.n, total: l.ids.length, mastered: l.ids.filter(id => statusOf(words[id]) === 'mastered').length }));
  }
  const needToOpen = total => Math.min(RULES.openAt, Math.ceil(total * RULES.openAt / RULES.levelSize));
  /* Updates the boy's level profile from his words. Rules: the next level opens at 8 of 10 mastered and stays open;
     he levels up (badge, number) only at 10 of 10, and a badge is never taken back when a word slips. Returns a new profile
     plus the events to celebrate. */
  function updateProfile(bank, words, profile) {
    const p = Object.assign({ level: 1, openLevels: [1], completed: [] }, clone(profile || {}));
    const events = [];
    const counts = levelCounts(bank, words);
    for (const c of counts) {
      if (c.total && c.mastered >= c.total && !p.completed.includes(c.n)) { p.completed.push(c.n); events.push({ type: 'levelUp', level: c.n }); }
      const next = c.n + 1;
      if (next <= counts.length && c.total && c.mastered >= needToOpen(c.total) && !p.openLevels.includes(next)) { p.openLevels.push(next); events.push({ type: 'levelOpened', level: next }); }
    }
    p.completed.sort((a, b) => a - b); p.openLevels.sort((a, b) => a - b);
    // his working level: the lowest open level that is not completed yet
    p.level = p.openLevels.find(n => !p.completed.includes(n)) || p.openLevels[p.openLevels.length - 1];
    return { profile: p, events };
  }

  function summary(bank, words, profile) {
    let mastered = 0, learning = 0, needsWork = 0;
    for (const id of Object.keys(words || {})) { const s = statusOf(words[id]); if (s === 'mastered') mastered++; else if (s === 'needs') needsWork++; else learning++; }
    const lv = (profile && profile.level) || 1;
    return { mastered, learning, needsWork, level: lv };
  }

  /* ---------- the daily plan ---------- */
  const entryMap = bank => bank._byId || (bank._byId = new Map(bank.entries.map(e => [e.id, e])));
  function availableActivities(entry) {
    const real = (entry.forms || []).filter(f => !f.base).length;
    return ACTIVITIES.filter(a => {
      if (a === 'word_family' || a === 'spot_base') return real >= 2;
      if (a === 'odd_one_out') return !!((entry.look && entry.look.length) || (entry.same && entry.same.length));
      if (a === 'fill_pasuk') return !!(entry.perek && entry.perek.length);
      return true;
    });
  }
  /* The type he has used least for this word, never the one he just had; after a mistake the easiest one first. */
  function chooseActivity(entry, word, rand, easy) {
    const avail = availableActivities(entry).filter(a => !word || a !== word.lastAct);
    const pool = avail.length ? avail : availableActivities(entry);
    if (easy) return EASE.find(a => pool.includes(a)) || pool[0];
    const used = a => (word ? (Number((word.right || {})[a]) || 0) + (Number((word.wrong || {})[a]) || 0) : 0);
    const least = Math.min(...pool.map(used));
    const ties = pool.filter(a => used(a) === least);
    return ties[Math.floor((rand || Math.random)() * ties.length)];
  }

  function minutesBudget(minutes) { return Math.max(RULES.minMinutes, Math.min(RULES.maxMinutes, Math.round(Number(minutes) || 8))); }

  /* Builds today's session when the boy presses Start. He never chooses.
       { bank, words, profile, day, minutes (his own average), lastActiveDay, rand, noNew ("keep going": review only) }
     returns { items:[{id, activity, reason}], counts:{due,maintenance,fresh}, catchUp, target } */
  function buildPlan(opts) {
    const { bank, profile, day } = opts;
    const rand = opts.rand || Math.random;
    const E = entryMap(bank);
    const target = Math.min(RULES.maxWords, Math.round(minutesBudget(opts.minutes) * RULES.wordsPerMinute));
    const gap = opts.lastActiveDay ? diffDays(day, opts.lastActiveDay) : 0;
    const catchUp = gap >= RULES.catchUpAfterDays;
    const words = {};
    for (const id of Object.keys(opts.words || {})) { const n = normalizeWord(opts.words[id]); if (n) words[id] = n; }
    const ids = Object.keys(words).filter(id => E.has(id));

    const owed = ids.filter(id => statusOf(words[id]) !== 'mastered' && words[id].due <= day);
    const rank = id => { const w = words[id]; return (w.s === 'needs' ? 0 : 1) + (w.recheck > 0 ? 0 : 0.5); };
    owed.sort((a, b) => rank(a) - rank(b) || (words[a].due < words[b].due ? -1 : words[a].due > words[b].due ? 1 : 0) || (a < b ? -1 : 1));
    const dueCap = catchUp ? RULES.catchUpCap : RULES.dueCap;
    const dueIds = owed.slice(0, Math.min(dueCap, target));
    const maint = ids.filter(id => statusOf(words[id]) === 'mastered' && words[id].due <= day)
      .sort((a, b) => (words[a].due < words[b].due ? -1 : words[a].due > words[b].due ? 1 : (a < b ? -1 : 1))).slice(0, RULES.maintenancePerSession);

    // New words: only from open levels, only when the due work is under the cap, never during a catch-up.
    const fresh = [];
    if (!catchUp && !opts.noNew && owed.length < RULES.dueCap) {
      const room = Math.min(RULES.newPerDay, target - dueIds.length - maint.length, RULES.dueCap - owed.length);
      const open = (profile && profile.openLevels && profile.openLevels.length ? profile.openLevels : [1]).slice().sort((a, b) => a - b);
      outer: for (const n of open) {
        const lv = bank.levels[n - 1]; if (!lv) continue;
        for (const id of lv.ids) { if (fresh.length >= room) break outer; if (!words[id]) fresh.push(id); }
      }
    }

    // Order: two older words, then a new one, and so on. So in every 4 questions at least one is an older word (while older words last).
    const older = dueIds.map(id => ({ id, reason: statusOf(words[id]) === 'needs' ? 'needs' : (words[id].recheck > 0 ? 'recheck' : 'due') })).concat(maint.map(id => ({ id, reason: 'maintenance' })));
    const order = []; let o = 0, f = 0;
    while (o < older.length || f < fresh.length) {
      for (let k = 0; k < 2 && o < older.length; k++) order.push(older[o++]);
      if (f < fresh.length) order.push({ id: fresh[f++], reason: 'new' });
    }

    // Look-alike and same-meaning words that are both still learning go back to back, as an odd-one-out or a match.
    const items = order.map(x => ({ id: x.id, reason: x.reason, activity: null }));
    const paired = new Set();
    const stillLearning = id => ['learning', 'needs', 'new'].includes(statusOf(words[id]));
    for (const x of order) {
      const e = E.get(x.id); if (!e) continue;
      for (const [group, act] of [[e.look, 'odd_one_out'], [e.same, 'match']]) {
        for (const other of group || []) {
          if (other === x.id || paired.has(x.id) || paired.has(other) || !stillLearning(x.id) || !stillLearning(other)) continue;
          const b = items.findIndex(i => i.id === other); if (b < 0) continue;
          const m = items.splice(b, 1)[0];
          const a = items.findIndex(i => i.id === x.id);
          items.splice(a + 1, 0, m);
          items[a].activity = act; m.activity = act; paired.add(x.id); paired.add(other);
        }
      }
    }
    for (const it of items) {
      if (it.activity) continue;
      const w = words[it.id], e = E.get(it.id);
      it.activity = chooseActivity(e, w, rand, !!(w && (w.recheck > 0 || w.s === 'needs')));
    }
    // the same word is never asked twice in a row (a recheck may repeat later, in a different type)
    return { items, counts: { due: dueIds.length, maintenance: maint.length, fresh: fresh.length }, catchUp, target };
  }

  /* After a wrong answer in a live session: the word reappears 3 more times soon, each time in a different type, easiest first.
     Returns the new item list (the queue after the wrong answer at position `at`). */
  function requeueAfterWrong(items, at, entry, word, rand) {
    const out = items.slice();
    const id = items[at].id;
    let last = items[at].activity;
    const tmp = Object.assign({}, word || {}, { lastAct: last });
    const gaps = [2, 5, 9];
    gaps.forEach((g, i) => {
      const act = chooseActivity(entry, tmp, rand, i === 0);
      tmp.lastAct = act; last = act;
      out.splice(Math.min(out.length, at + g), 0, { id, activity: act, reason: 'recheck' });
    });
    return out;
  }

  /* Wrong answers for a question: look-alike and same-meaning words, but only after the word itself has been right once. */
  function distractors(bank, words, id, n, rand) {
    const E = entryMap(bank), e = E.get(id), w = words[id];
    const picks = [], group = e ? [].concat(e.look || [], e.same || []) : [], rightOnce = !!(w && sum(w.right) >= 1);
    if (e && rightOnce) for (const o of [].concat(e.look || [], e.same || [])) if (E.has(o) && !picks.includes(o)) picks.push(o);
    const out = shuffle(picks, rand).slice(0, n);
    if (out.length < n) {
      // fill with other words of the same level
      const lv = e ? bank.levels[e.level - 1].ids : [];
      for (const o of shuffle(lv, rand)) { if (out.length >= n) break; if (o !== id && !out.includes(o) && (rightOnce || !group.includes(o))) out.push(o); }
      const all = bank.entries;
      while (out.length < n && all.length > n) { const o = all[Math.floor((rand || Math.random)() * all.length)].id; if (o !== id && !out.includes(o) && (rightOnce || !group.includes(o))) out.push(o); }
    }
    return out;
  }

  /* ---------- points (stay inside Shorashim) ---------- */
  function questionPoints(correct, tries) { return correct ? (tries >= 2 ? 5 : 10) : 0; }
  function dayPoints(opts) {
    const { questionPoints: q = 0, finishedPlan = false, streakDays = 0 } = opts || {};
    let effort = (finishedPlan ? 25 : 0) + Math.min(25, 5 * Math.max(0, streakDays));
    effort = Math.min(effort, Math.floor(q / 3));   // effort is never more than a quarter of the day's points
    return { accuracy: q, effort, total: q + effort };
  }

  return { RULES, WORD_FIELDS, normalizeWord, ACTIVITIES, EASE, addDays, diffDays, mulberry32, shuffle, newWord, statusOf, meetsMastery, applyAnswer, levelCounts, needToOpen, updateProfile, summary, availableActivities, chooseActivity, buildPlan, requeueAfterWrong, distractors, questionPoints, dayPoints };
});
