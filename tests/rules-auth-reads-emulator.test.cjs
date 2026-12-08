'use strict';
// The exact deploy file (rules-deploy/database.rules.deploy.json) run in the Realtime Database emulator.
// Runs in CI with B3_RUN_RTDB_EMULATOR_TESTS=1; skipped otherwise.
const test = require('node:test');
const fs = require('node:fs');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { get, ref, set } = require('firebase/database');
const { CLOSED } = require('../scripts/rules-auth-reads-check.cjs');

const enabled = process.env.B3_RUN_RTDB_EMULATOR_TESTS === '1';
const port = Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT || 19100);
const WS = 'b3-2026';
const MC = `multiplayerCenter/workspaces/${WS}`;

(enabled ? test : test.skip)('deploy file: anonymous reads closed, signed-in reads open, arcade rules behave', async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-b3-auth-reads', database: { host: '127.0.0.1', port, rules: fs.readFileSync('rules-deploy/database.rules.deploy.json', 'utf8') } });
  try {
    await env.clearDatabase();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.database();
      const rows = {
        [`b3Games/workspaces/${WS}/teachers/t_alpha`]: { active: true, role: 'teacher', classIds: { alpha: true } },
        [`b3Games/workspaces/${WS}/classes/alpha`]: { active: true, teacherIds: { t_alpha: true }, toolGrants: { 'multiplayer-center': true }, members: { s_a: { active: true } } },
        [`b3Games/workspaces/${WS}/teachers/t_owner`]: { active: true, role: 'owner' },
        'b3Games/admins/t_owner': { active: true },
        'b3Games/siteSettings/x': 1,
      };
      for (const [p, v] of Object.entries(rows)) await set(ref(db, p), v);
      for (const p of CLOSED) await set(ref(db, p + '/_probe'), 1);
    });
    const anon = env.unauthenticatedContext().database();
    const boy = env.authenticatedContext('u_s_a', { b3StudentId: 's_a', b3ClassId: 'alpha' }).database();
    const teacher = env.authenticatedContext('t_alpha', {}).database();
    const owner = env.authenticatedContext('t_owner', {}).database();
    for (const p of CLOSED) {
      await assertFails(get(ref(anon, p)));
      await assertSucceeds(get(ref(boy, p)));
      await assertSucceeds(get(ref(teacher, p)));
    }
    await assertSucceeds(get(ref(anon, 'b3Games/siteSettings')));
    // Shorashim open/closed switch stays readable before sign-in; its siblings do not
    await assertSucceeds(get(ref(anon, 'posukPractice/shorashimLearning/settings/studentSiteOpen')));
    await assertSucceeds(get(ref(anon, 'posukPractice/shorashimLearning/classes/et/settings/studentSiteOpen')));
    await assertFails(get(ref(anon, 'posukPractice/shorashimLearning/settings')));
    await assertFails(get(ref(anon, 'posukPractice/shorashimLearning/classes/et/settings')));
    await assertFails(get(ref(anon, 'posukPractice/shorashimLearning/_probe')));
    // arcade (#1255)
    await assertSucceeds(set(ref(teacher, `${MC}/classes/alpha/itemAccess/defaultOn/dreidel`), true));
    await assertFails(set(ref(boy, `${MC}/classes/alpha/itemAccess/defaultOn/dreidel`), true));
    await assertSucceeds(set(ref(owner, `${MC}/schoolDefaults/defaultOn/dreidel`), true));
    await assertFails(set(ref(teacher, `${MC}/schoolDefaults/defaultOn/dreidel`), true)); // school defaults are owner-only
    await assertFails(set(ref(boy, `${MC}/schoolDefaults/defaultOn/dreidel`), false));
    await assertFails(get(ref(anon, `${MC}/schoolDefaults`)));
    await assertSucceeds(get(ref(boy, `${MC}/schoolDefaults`)));
    const gt = (db, who, day = '2026-12-08') => ref(db, `${MC}/classes/alpha/gameTime/${day}/${who}/dreidel`);
    await assertSucceeds(set(gt(boy, 's_a'), 60));
    await assertFails(set(gt(boy, 's_a'), 5000));
    await assertFails(set(gt(boy, 's_a'), 10));
    await assertFails(set(gt(boy, 's_other'), 10));
  } finally { await env.cleanup(); }
});
