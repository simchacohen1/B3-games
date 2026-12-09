'use strict';
// Teacher Home layout: database rules for b3Games/workspaces/<workspace>/teacherHomeLayout/<uid>, run against the real
// Realtime Database emulator. Runs when B3_RUN_RTDB_EMULATOR_TESTS=1 (see .github/workflows/migration-checks.yml); skipped otherwise.
// The same suite runs against the live-mirror file, the hardened file and the staging file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const files = ['firebase-rules.json', 'firebase-rules.hardened.json', 'staging/database.rules.json'];
const emulatorEnabled = process.env.B3_RUN_RTDB_EMULATOR_TESTS === '1';
const NODE = 'teacherHomeLayout';
const readRules = f => JSON.parse(fs.readFileSync(f, 'utf8')).rules.b3Games.workspaces['$workspaceId'];

test('static: every rules file has the same additive node, own-uid only, with strict validation', () => {
  const nodes = files.map(f => {
    const parent = readRules(f)[NODE], r = parent['$uid'];
    assert.match(r['.read'], /auth\.uid == \$uid/, f);
    assert.match(r['.write'], /auth\.uid == \$uid/, f);
    assert.equal(r['$other']['.validate'], false, f);
    assert.equal(parent['.read'], undefined, 'nobody can list every teacher\'s layout: ' + f);
    return JSON.stringify(r);
  });
  assert.equal(new Set(nodes).size, 1, 'identical in all three files');
});

for (const rulesFile of files) {
  const suite = emulatorEnabled ? test.describe : test.describe.skip;
  suite('rules emulator: ' + rulesFile, () => {
    const { initializeTestEnvironment, assertFails, assertSucceeds } = emulatorEnabled ? require('@firebase/rules-unit-testing') : {};
    const { get, ref, set, remove } = emulatorEnabled ? require('firebase/database') : {};
    const rules = fs.readFileSync(rulesFile, 'utf8');
    const WS = 'b3-2026', projectId = 'demo-b3-thl-' + files.indexOf(rulesFile);
    let env;
    // The live-mirror file still carries the old public grants at the top of the tree, so the "who is refused" checks only hold
    // in the hardened and staging files (the live file keeps the same node, written the same way, for the day the hardened rules go live).
    const strict = { skip: rulesFile === 'firebase-rules.json' && 'live rules still have public grants at the root (hardened + staging enforce this)' };
    const path = uid => `b3Games/workspaces/${WS}/${NODE}/${uid}`;
    const layout = (extra = {}) => ({ v: 1, updatedAt: 5, sections: [{ id: 'live', title: 'Teach Live', tools: ['class-pointer', 'game-show'] }, { id: 'sec1', title: 'Mine', tools: [] }], hidden: ['gematria'], pinned: ['manage-class', 'homework'], ...extra });
    const as = (uid, claims = {}) => env.authenticatedContext(uid, claims).database();

    test.before(async () => {
      env = await initializeTestEnvironment({ projectId, database: { host: '127.0.0.1', port: Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT || 19100), rules } });
      await env.clearDatabase();
      await env.withSecurityRulesDisabled(async c => {
        const db = c.database();
        await set(ref(db, `b3Games/workspaces/${WS}/teachers/teacher_a`), { active: true, classIds: { alpha: true } });
        await set(ref(db, `b3Games/workspaces/${WS}/teachers/teacher_b`), { active: true, classIds: { beta: true } });
        await set(ref(db, `b3Games/workspaces/${WS}/teachers/teacher_off`), { active: false, classIds: { alpha: true } });
        await set(ref(db, 'b3Games/admins/admin_one'), { active: true });
      });
    });
    test.after(async () => { if (env) await env.cleanup(); });
    test.beforeEach(async () => { await env.withSecurityRulesDisabled(async c => { await set(ref(c.database(), `b3Games/workspaces/${WS}/${NODE}`), null); }); });

    test('a teacher saves and reads back their own layout', async () => {
      const db = as('teacher_a');
      await assertSucceeds(set(ref(db, path('teacher_a')), layout()));
      assert.equal((await assertSucceeds(get(ref(db, path('teacher_a'))))).val().sections[0].title, 'Teach Live');
    });
    test('a teacher can reset (delete) their own layout', async () => {
      const db = as('teacher_a');
      await assertSucceeds(set(ref(db, path('teacher_a')), layout()));
      await assertSucceeds(remove(ref(db, path('teacher_a'))));
    });
    test('a teacher can never read or write another teacher\'s layout', strict, async () => {
      await env.withSecurityRulesDisabled(async c => { await set(ref(c.database(), path('teacher_b')), layout()); });
      const db = as('teacher_a');
      await assertFails(get(ref(db, path('teacher_b'))));
      await assertFails(set(ref(db, path('teacher_b')), layout()));
      await assertFails(remove(ref(db, path('teacher_b'))));
    });
    test('nobody can list every layout', strict, async () => {
      await assertFails(get(ref(as('teacher_a'), `b3Games/workspaces/${WS}/${NODE}`)));
    });
    test('inactive teachers, students, unknown people and signed-out visitors are refused', strict, async () => {
      await assertFails(set(ref(as('teacher_off'), path('teacher_off')), layout()));
      await assertFails(set(ref(as('kid_uid', { b3StudentId: 's1', b3ClassId: 'alpha' }), path('kid_uid')), layout()));
      await assertFails(set(ref(as('stranger'), path('stranger')), layout()));
      await assertFails(get(ref(env.unauthenticatedContext().database(), path('teacher_a'))));
      await assertFails(set(ref(env.unauthenticatedContext().database(), path('teacher_a')), layout()));
    });
    test('the owner and admins keep their own layout too', strict, async () => {
      await assertSucceeds(set(ref(as('admin_one'), path('admin_one')), layout()));
      await assertSucceeds(set(ref(as('owner_uid', { email: 'simcha5770@gmail.com', email_verified: true }), path('owner_uid')), layout()));
      await assertFails(set(ref(as('owner_uid2', { email: 'simcha5770@gmail.com', email_verified: false }), path('owner_uid2')), layout()));
    });
    test('the shape is enforced: version, size limits, and no extra fields', async () => {
      const db = as('teacher_a'), p = ref(db, path('teacher_a'));
      const noV = layout(); delete noV.v;
      await assertFails(set(p, noV));
      await assertFails(set(p, layout({ v: 2 })));
      await assertFails(set(p, layout({ toolGrants: { chazara: true } })));
      await assertFails(set(p, layout({ sections: [{ id: 'a', title: 'x'.repeat(41), tools: [] }] })));
      await assertFails(set(p, layout({ sections: [{ id: 'a', title: '', tools: [] }] })));
      await assertFails(set(p, layout({ sections: [{ id: 'a', title: 'A', tools: [], note: 'x' }] })));
      await assertFails(set(p, layout({ sections: [{ id: 'a', title: 'A', tools: [5] }] })));
      await assertFails(set(p, layout({ sections: Array.from({ length: 31 }, (_, i) => ({ id: 's' + i, title: 'S' + i, tools: [] })) })));
      await assertFails(set(p, layout({ hidden: [{ a: 1 }] })));
      await assertFails(set(p, layout({ pinned: ['x'.repeat(61)] })));
      await assertSucceeds(set(p, layout({ sections: Array.from({ length: 30 }, (_, i) => ({ id: 's' + i, title: 'S' + i, tools: ['a', 'b'] })) })));
    });
    test('writing a layout changes nothing about any class, grant or student', async () => {
      const db = as('teacher_a');
      await assertSucceeds(set(ref(db, path('teacher_a')), layout()));
      await assertFails(set(ref(db, `b3Games/workspaces/${WS}/classes/alpha/toolGrants/chazara`), true));
    });
  });
}
