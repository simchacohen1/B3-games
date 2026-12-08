'use strict';
// Regression test (hardened rules, PR #1133 rebuild): a teacher keeps the Posuk Practice / Rashi lock and "Open up to here"
// controls (#1231) for HIS OWN classes, and cannot touch another teacher's class. The lock/open buttons themselves call server
// functions (funTorahClassAccess submissionOpenRead/Change), which the rules do not gate; what the browser does itself is
// read the class roster (members + each boy's name), read the lock state, and the Posuk page's own per-class practice window writes.
// Run: B3_RUN_RTDB_EMULATOR_TESTS=1 firebase emulators:exec --config firebase.security-test.json --project demo-b3-security --only database "node --test tests/hardened-teacher-lock-controls-emulator.test.cjs"
const test = require('node:test');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { get, ref, set, remove } = require('firebase/database');
const emulatorEnabled = process.env.B3_RUN_RTDB_EMULATOR_TESTS === '1';
const testEmulator = emulatorEnabled ? test : test.skip;
const rulesText = fs.readFileSync('firebase-rules.hardened.json', 'utf8');
const port = Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT || 19100);
const W = 'b3Games/workspaces/b3-2026';
let env;
const ok = p => assert.doesNotReject(p);
const denied = p => assert.rejects(p, /permission[ _]denied/i);
const as = (uid, claims) => env.authenticatedContext(uid, claims).database();
const tAlpha = () => as('teacher_alpha', { email: 'alpha@example.test', email_verified: true });
const tBeta = () => as('teacher_beta', { email: 'beta@example.test', email_verified: true });
const tEt = () => as('teacher_et', { email: 'et@example.test', email_verified: true });
const owner = () => as('owner', { email: 'simcha5770@gmail.com', email_verified: true });
const window_ = { startSefer: 'Bereishis', startPerek: 1, startPosuk: 1, endSefer: 'Bereishis', endPerek: 1, endPosuk: 5, updatedAt: 1 };

test.before(async () => {
  if (!emulatorEnabled) return;
  env = await initializeTestEnvironment({ projectId: 'demo-b3-lock-controls', database: { host: '127.0.0.1', port, rules: rulesText } });
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.database();
    const data = {
      'b3Games/students/boy_a/profile': { name: 'Boy A', active: true },
      'b3Games/students/boy_b/profile': { name: 'Boy B', active: true },
      [`${W}/classes/alpha`]: { name: 'Alpha', active: true, members: { boy_a: { active: true } }, submissionOpen: { all: true } },
      [`${W}/classes/beta`]: { name: 'Beta', active: true, members: { boy_b: { active: true } }, submissionOpen: { all: true } },
      [`${W}/classes/et`]: { name: 'ET', active: true, members: {} },
      [`${W}/teachers/teacher_alpha`]: { active: true, role: 'teacher', classIds: { alpha: true } },
      [`${W}/teachers/teacher_beta`]: { active: true, role: 'teacher', classIds: { beta: true } },
      [`${W}/teachers/teacher_et`]: { active: true, role: 'teacher', classIds: { et: true } },
      [`${W}/teacherStudentIndex/teacher_alpha/boy_a`]: true,
      [`${W}/teacherStudentIndex/teacher_beta/boy_b`]: true,
    };
    for (const [p, v] of Object.entries(data)) await set(ref(db, p), v);
  });
});
test.after(async () => { if (env) await env.cleanup(); });

testEmulator('the lock / Open-up-to-here controls can load their class roster and lock state for his own class only', async () => {
  await ok(get(ref(tAlpha(), `${W}/classes/alpha/members`)));          // roster for the controls
  await ok(get(ref(tAlpha(), 'b3Games/students/boy_a/profile/name'))); // names in the "send to one boy" list
  await ok(get(ref(tAlpha(), `${W}/classes/alpha/submissionOpen`)));   // lock state
  await denied(get(ref(tAlpha(), `${W}/classes/beta/members`)));
  await denied(get(ref(tAlpha(), 'b3Games/students/boy_b/profile/name')));
  await denied(get(ref(tAlpha(), `${W}/classes/beta/submissionOpen`)));
});

testEmulator('Posuk Practice: a teacher saves and clears the open window for his own class (own space, B3 override, ET/WT default)', async () => {
  await ok(set(ref(tAlpha(), `${W}/classes/alpha/posukPracticeLimit`), window_));
  await ok(set(ref(tAlpha(), `${W}/classes/alpha/mishnayosPracticeLimit`), window_));
  await ok(remove(ref(tAlpha(), `${W}/classes/alpha/posukPracticeLimit`)));
  await denied(set(ref(tAlpha(), `${W}/classes/beta/posukPracticeLimit`), window_));
  await denied(set(ref(tAlpha(), `${W}/classes/beta/mishnayosPracticeLimit`), window_));
  await ok(set(ref(tAlpha(), 'posukPractice/settings/classPracticeLimits/alpha'), window_));
  await ok(set(ref(tAlpha(), 'posukPractice/mishnayos/settings/classPracticeLimits/alpha'), window_));
  await denied(set(ref(tAlpha(), 'posukPractice/settings/classPracticeLimits/beta'), window_));
  await denied(set(ref(tAlpha(), 'posukPractice/settings/practiceLimit'), window_));   // the ET/WT default is for ET/WT teachers
  await ok(set(ref(tEt(), 'posukPractice/settings/practiceLimit'), window_));
  await ok(remove(ref(tEt(), 'posukPractice/settings/practiceLimit')));
  await ok(set(ref(owner(), 'posukPractice/settings/practiceLimit'), window_));
});

testEmulator('Rashi: the global "close practice for students" switch stays owner/admin only (the page hides it from teachers); per-class locks go through the server', async () => {
  await denied(set(ref(tAlpha(), 'rashiLetters/settings/accessLocked'), true));
  await ok(set(ref(owner(), 'rashiLetters/settings/accessLocked'), false));
  await denied(set(ref(tAlpha(), `${W}/classes/alpha/locks/rashi`), true));   // per-feature locks are written by the studentLocks function only
});
