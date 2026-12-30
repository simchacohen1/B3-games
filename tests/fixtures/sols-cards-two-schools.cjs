'use strict';
// Two made-up schools for testing SOLS Cards (#1658). DATA ONLY: this file opens no connection, holds no password or key and names no real person.
// It is the plan for a later, separately approved staging run; today only the emulator test and the review pictures use it.
//   School A: classes a5 (teachers ta and co, boys a1 a2) and a6 (teacher ta6, boy a3).   School B: class b5 (teacher tb, boy b1).
// Each run has its own ids. A teacher record names ONE invitation and so one school: never reuse a shared test teacher here, his own record would be replaced.
const WS = 'b3-2026', W = `b3Games/workspaces/${WS}`;

/** run: 4-12 small letters or digits. uids: the sign-in ids of accounts made for this run only (made-up ids when left out). */
function twoSchools(run, uids = {}) {
  if (typeof run !== 'string' || !/^[a-z0-9]{4,12}$/.test(run)) throw new Error('run must be 4-12 small letters or digits');
  const low = (x) => `test_cards_${run}_${x}`, school = { a: low('school_a'), b: low('school_b') };
  const cls = Object.fromEntries(['a5', 'a6', 'b5'].map((c) => [c, `TEST-CARDS-${run}-${c}`.toUpperCase()]));
  const boy = Object.fromEntries(['a1', 'a2', 'a3', 'b1'].map((b) => [b, low('boy_' + b)]));
  const uid = Object.fromEntries(['ta', 'co', 'ta6', 'tb'].map((t) => [t, String(uids[t] || low('teacher_' + t))]));
  if (Object.values(uid).some((u) => !/^[A-Za-z0-9_-]{1,100}$/.test(u)) || new Set(Object.values(uid)).size !== 4) throw new Error('four different, safe teacher ids are needed');
  // A teacher can open his invitation only when his (verified) sign-in address is the one written on it, so his account must use this address.
  const email = Object.fromEntries(Object.keys(uid).map((t) => [t, `${low(t)}@example.test`]));
  const NAMES = { a1: 'Test Boy Alef', a2: 'Test Boy Beis', a3: 'Test Boy Gimmel', b1: 'Test Boy Dalet', ta: 'Test Teacher Alef', co: 'Test Teacher Beis', ta6: 'Test Teacher Gimmel', tb: 'Test Teacher Dalet' };
  const put = {}, mark = { tempTestClass: true };
  for (const s of ['a', 'b']) put[`${W}/schools/${school[s]}`] = { name: `Test Cards School ${s.toUpperCase()}`, active: true, ...mark };
  const classes = { a5: ['a', 'B5 Test A', ['ta', 'co'], ['a1', 'a2']], a6: ['a', 'B6 Test A', ['ta6'], ['a3']], b5: ['b', 'B5 Test B', ['tb'], ['b1']] };
  for (const [c, [s, name, teachers, boys]] of Object.entries(classes)) {
    const id = cls[c], here = { [id]: true };
    put[`${W}/classes/${id}`] = { id, name, active: true, siteEnabled: true, access: { mode: 'open' }, schoolId: school[s], teacherIds: Object.fromEntries(teachers.map((t) => [uid[t], true])),
      members: Object.fromEntries(boys.map((b) => [boy[b], { active: true, name: NAMES[b], studentId: boy[b] }])), ...mark };
    for (const t of teachers) {
      const invite = low('invite_' + t);
      put[`${W}/teachers/${uid[t]}`] = { active: true, role: 'teacher', accountType: 'teacher', displayName: NAMES[t], email: email[t], classIds: here, inviteId: invite, ...mark };
      put[`${W}/teacherInvites/${invite}`] = { active: true, claimedUid: uid[t], displayName: NAMES[t], email: email[t], classIds: here, schoolId: school[s], ...mark };
    }
    for (const b of boys) {
      put[`b3Games/students/${boy[b]}`] = { profile: { id: boy[b], name: NAMES[b], active: true, classId: id }, memberships: { [`${WS}_${id}`]: { active: true, classId: id, workspaceId: WS } } };
      put[`${W}/students/${boy[b]}`] = { classIds: here };
    }
  }
  // What the tool and the lock write for these classes while they are tested. Nothing is put here at the start: every class begins closed.
  const N = `solsCards/${WS}`, ids = Object.values(cls);
  const written = [...Object.values(uid).map((u) => `${N}/teacherSets/${u}`), ...Object.values(school).map((s) => `${N}/schoolSets/${s}`),
    ...ids.flatMap((c) => [`${N}/classSets/${c}`, `${N}/scores/${c}`, `${N}/live/${c}`, `multiplayerCenter/workspaces/${WS}/classes/${c}`])];
  const all = [...Object.keys(put), ...written];
  return { ws: WS, school, cls, boy, uid, email, names: NAMES, put,
    mustBeEmpty: all, // read each one first and stop if any holds anything: a run may only fill empty places
    remove: Object.fromEntries(all.map((p) => [p, null])) }; // takes away exactly these places and nothing else
}
module.exports = { twoSchools };
