/* Shorashim revamp: carry-over of existing progress (Stage 1). Pure: it READS an old student record and RETURNS what the new
   node would hold. It never writes anything and never changes the old record (the old data stays untouched until the owner
   says it can be retired). Writing the result to Firebase is a later, separate step (dry run first, staging first).

   Rules (docs/shorashim-revamp-plan.md section 8):
     old mastered (5 of 7 activities, or the legacy flag/rule)  -> learning, credited, rightDays = [yesterday], due today:
                                                                  one quick early check; right = mastered at once, wrong = normal rules
     partway (1 to 4 activities)                                -> learning with those activities credited
     learned, untouched                                         -> learning, no credit
     not learned                                                -> no state (new)
     level: where his most advanced mastered word falls; lower levels are NOT credited, only the checked words. */
(function (root, factory) {
  const api = factory(typeof require === 'function' && typeof module === 'object' ? require('../mastery-core.js') : root.ShorashimMastery, typeof require === 'function' && typeof module === 'object' ? require('./engine.js') : root.ShorashimEngine);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimMigrate = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Mastery, Engine) {
  'use strict';

  // The old rule (before 2026-12-01): tracing, multiple choice and matching all done. Not exported by mastery-core, same list as there.
  const LEGACY_STAGES = ['trace', 'mc', 'match'];
  const dayOf = (ms, fallback) => { const n = Number(ms); if (!n || !isFinite(n)) return fallback; const d = new Date(n); return isNaN(d) ? fallback : d.toISOString().slice(0, 10); };
  const stripPrefix = k => String(k || '').replace(/^shorashim:/, '');

  /* What the OLD tool counts as mastered for one word key. Same rule as shorashim/mastery-core.js. */
  function oldStatus(rec, key) {
    const p = (rec.practice && rec.practice[key]) || {};
    const card = (rec.cards && rec.cards[key]) || null;
    const done = Mastery.MASTERY_ACTIVITIES.filter(a => Number(p[a]) > 0);
    const learned = !!(card && card.learnedAt) || Number(p.learned) > 0 || done.length > 0;
    const legacyRule = LEGACY_STAGES.every(a => Number(p[a]) > 0) && Number(p.last) > 0 && Number(p.last) < Mastery.LEGACY_CUTOFF;
    const mastered = learned && (done.length >= Mastery.MASTERY_NEEDED || !!p.legacy || legacyRule);
    return { learned, mastered, done, p, card };
  }

  /* oldRecord: the boy's record under posukPractice/shorashimLearning/.../students/<id>
     returns { profile, words, report } and never changes oldRecord. */
  function migrateStudent(oldRecord, bank, today) {
    const rec = oldRecord || {};
    const yesterday = Engine.addDays(today, -1);
    const words = {};
    const report = { learnedSeen: 0, mastered: 0, partway: 0, untouched: 0, unmapped: [], notLearned: 0, placedLevel: 1 };
    const keys = new Set([].concat(Object.keys(rec.cards || {}), Object.keys(rec.practice || {})));
    let topLevel = 0;
    const byId = new Map(bank.entries.map(e => [e.id, e]));
    for (const key of keys) {
      const st = oldStatus(rec, key);
      if (!st.learned) { report.notLearned++; continue; }
      report.learnedSeen++;
      const id = bank.oldIdMap[stripPrefix(key)];
      if (!id) { report.unmapped.push(stripPrefix(key)); continue; }       // a teacher's own word: stays where it is
      const w = words[id] || (words[id] = Engine.newWord(today, 'migrated'));
      const when = dayOf(st.p.last || (st.card && st.card.learnedAt), today);
      w.first = w.first > when ? when : w.first;
      for (const a of st.done) w.right['legacy:' + a] = Math.max(w.right['legacy:' + a] || 0, Number(st.p[a]) || 0);
      if (st.mastered) {
        // credited as five different kinds of right answers on yesterday; today's single right answer then completes the two-day rule
        for (const a of Mastery.MASTERY_ACTIVITIES) if (!w.right['legacy:' + a] && Object.keys(w.right).length < Mastery.MASTERY_NEEDED) w.right['legacy:' + a] = 1;
        w.rightDays = [yesterday]; w.recheck = 0; w.due = today;
        w.mig = 'mastered';
        report.mastered++;
        topLevel = Math.max(topLevel, byId.get(id).level);
      } else if (st.done.length) { w.mig = 'partway'; w.rightDays = []; w.due = today; report.partway++; }
      else { w.mig = 'untouched'; w.due = today; report.untouched++; }
    }
    // Level: where his most advanced mastered word falls. Nothing below it is credited.
    const level = Math.max(1, topLevel);
    report.placedLevel = level;
    const profile = { level, openLevels: [level], completed: [] };
    if (rec.totalActiveSeconds) profile.totalActiveSeconds = Number(rec.totalActiveSeconds) || 0;
    if (rec.lastActive) profile.lastActive = rec.lastActive;
    return { profile, words, report };
  }

  return { migrateStudent, oldStatus };
});
