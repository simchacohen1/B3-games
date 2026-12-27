'use strict';
// Automatic ticks for homework parts that a tool can see being finished (#1574). Pure: no database access.
// The server reads the boy's own saved work and the assignment's own settings (never the address the page was opened
// with), so work done straight from the tool's normal page counts, just as work opened from the homework link does.
// Posuk Practice for now; Mishnayos, Rashi Letters, Shoroshim, Quiz Center and Chazara follow the same pattern later.
// This file is copied unchanged into homework-staging/ (a test keeps them equal).

const SKILL_NAMES = { reading: 'Reading', translate: 'Translate', understand: 'Understand (Chumash Chidon)' };
const has = v => v !== null && v !== undefined && v !== '';
const filled = v => !!(v && typeof v === 'object' && Object.keys(v).length);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Which skills of a saved Posuk Practice try (posukPractice/attempts) count. A recording counts only through its
// submission record (below): a draft or a recording whose Send failed never counts, whatever the try says.
const TRY_COUNTS = {
  reading: a => has(a.hebrewFinalScore) || has(a.hebrewScore),
  translate: a => filled(a.translationChunkResults) || has(a.translationScore),
  understand: a => filled(a.questionResults) || has(a.comprehensionScore) || has(a.questionScore)
};

// Can this part be ticked by the site from saved work?
const tracked = item => !!item && item.type === 'posuk' && !!item.details && num(item.details.perek) > 0 && num(item.details.from) > 0;

// A sent recording (posukPractice/submissions/<boy>/<id>) is written only by the server, when it is really sent.
// It covers Reading and Translate together (one recording does both since #694).
function submissionCovers(sub, want) {
  if (!sub || typeof sub !== 'object' || sub.unit === 'mishnah' || sub.status === 'deleted') return null;
  if (num(sub.submittedAt) < want.since) return null;
  if (sub.classId && sub.classId !== want.classId) return null; // sent while signed in to another class
  if ((sub.sefer || 'Bereishis') !== want.sefer || num(sub.perek) !== want.perek) return null;
  return { start: num(sub.startPosuk), end: num(sub.endPosuk || sub.startPosuk) };
}
function tryCovers(a, want) {
  if (!a || typeof a !== 'object' || a.combinedDiscarded === true) return null;
  if (num(a.timestamp) < want.since) return null;
  if ((a.sefer || 'Bereishis') !== want.sefer || num(a.perek) !== want.perek) return null;
  return { start: num(a.posukStart), end: num(a.posukEnd || a.posukStart) };
}

const skillsOf = item => (Array.isArray(item.details.skills) && item.details.skills.length ? item.details.skills : ['reading']);

// item: a posuk homework part. since: work saved before this does not count (when the homework was given, or later).
// classId: the homework's class. submissions / attempts: the boy's own records (attempts may be null when not needed).
// Returns { complete, skills: {reading: {done, total}}, left: 'Reading 2/3 · Translate 0/3' }.
function posukProgress({ item, since, classId, submissions, attempts }) {
  const d = item.details, from = num(d.from), to = num(d.to || d.from), total = to - from + 1;
  const skills = skillsOf(item);
  const want = { since: num(since), classId, sefer: d.sefer || 'Bereishis', perek: num(d.perek) };
  const covered = {};
  skills.forEach(k => { covered[k] = new Set(); });
  const add = (k, span) => { if (!span || !covered[k]) return; for (let v = Math.max(span.start, from); v <= Math.min(span.end, to); v++) covered[k].add(v); };
  Object.values(submissions || {}).forEach(sub => { const span = submissionCovers(sub, want); add('reading', span); add('translate', span); });
  Object.values(attempts || {}).forEach(tries => Object.values(tries || {}).forEach(a => {
    const span = tryCovers(a, want);
    if (span) skills.forEach(k => { if (TRY_COUNTS[k] && TRY_COUNTS[k](a)) add(k, span); });
  }));
  const out = {};
  skills.forEach(k => { out[k] = { done: covered[k].size, total }; });
  const complete = total > 0 && skills.every(k => out[k].done >= total);
  return { complete, skills: out, left: complete ? '' : skills.map(k => (SKILL_NAMES[k] || k) + ' ' + out[k].done + '/' + total).join(' · ') };
}

module.exports = { tracked, posukProgress, skillsOf, SKILL_NAMES };
