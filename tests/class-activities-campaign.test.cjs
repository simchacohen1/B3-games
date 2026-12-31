'use strict';
// One activity for all 23 B2-B6 sections and one read-only report (issue #1683, docs/class-activities-campaign.md). Fictional only.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { school, SECTIONS, FILE, WS, me, teacher, boy, core } = require('./helpers/class-activities-campaign-world.cjs'), Page = require('../class-activities/campaign-report.js');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const code = (p, c) => assert.rejects(p, e => { assert.equal(e.code, c, e.message); return true; });
const classesOf = (w, id) => Object.keys(w.data.teacherAddons.profile[id].classIds).sort();

test('one upload reaches all 23 sections, and every boy opens the same activity', async () => {
  const { w, ids, give } = await school(); assert.equal(ids.length, 23);
  const id = await give();
  assert.deepEqual(classesOf(w, id), ids); assert.equal(w.files.size, 1); assert.equal(Object.keys(w.data.teacherAddons.profile).length, 1);
  for (const [i, c] of ids.entries()) {
    assert.equal(w.data.teacherAddons.byClass[c][id], true);
    const url = new URL((await w.run(boy('a' + i, c), { action: 'open', id })).url);
    assert.equal((await core.serve({ id, token: url.searchParams.get('t'), store: w.store, bucket: w.bucket, now: Date.now, fetchDest: 'iframe' })).status, 200, c);
  }
  const m = await w.run(me, { action: 'mine' });
  assert.equal(m.owner, true); assert.equal(m.maxClasses, 40); assert.equal(m.activities[0].approval, true); assert.equal(m.activities[0].classIds.length, 23);
});

test('all or nothing: one bad class and nothing is written', async () => {
  const { w, ids, give } = await school();
  for (const bad of ['nope', 'old', 'arch', '../x', '__proto__']) { await assert.rejects(give([...ids, bad])); assert.equal(w.files.size, 0); assert.equal(w.data.teacherAddons.profile, undefined); }
  for (let i = 0; i < 20; i++) await w.set(`${WS}classes/x${i}`, { name: 'B2 x' + i, active: true });
  await code(give([...ids, ...[...Array(18)].map((_, i) => 'x' + i)]), 400); assert.equal(w.files.size, 0);
});

test('adding, taking away, hiding, replacing: only his own activity', async () => {
  const { w, ids, give } = await school(), id = await give(ids.slice(0, 20));
  await w.run(me, { action: 'assign', id, add: ids.slice(20) }); assert.equal(classesOf(w, id).length, 23);
  await w.run(me, { action: 'assign', id, remove: ['sec05'] }); assert.equal(classesOf(w, id).length, 22);
  await w.set(`${WS}classes/sec06/active`, false); // no longer in use: replacing the file must still work and keep it
  await w.run(me, { action: 'upload', id, name: 'Kind acts', classIds: classesOf(w, id), html: FILE }); assert.equal(classesOf(w, id).length, 22);
  await w.run(me, { action: 'update', id, hidden: true }); await assert.rejects(w.run(boy('a0', 'sec01'), { action: 'open', id }), /hidden/);
  const theirs = (await w.run(teacher('r3'), { action: 'upload', name: 'Not his', classIds: ['sec04'], html: FILE })).id;
  for (const body of [{ action: 'assign', id: theirs, add: ['sec01'] }, { action: 'update', id: theirs, hidden: true }, { action: 'delete', id: theirs }, { action: 'campaignReport', id: theirs }]) await code(w.run(me, body), 404);
  await assert.rejects(w.run(me, { action: 'upload', id: theirs, name: 'x', classIds: ['sec04'], html: FILE }));
  assert.equal(w.data.teacherAddons.profile[theirs].name, 'Not his');
});

test('the permission is narrow: no other class\'s approvals, answers, reports or lists', async () => {
  const { w, give, send, report } = await school(), id = await give(); await send(id, 'a0', 'sec01', 'e1', 'I helped');
  for (const body of [{ action: 'approvals' }, { action: 'approvalDecide', id, studentId: 'a0', entryId: 'e1', rev: 1, decision: 'approve' }, { action: 'report' }, { action: 'answers', id, studentId: 'a0' }, { action: 'progress', id }, { action: 'resetProgress', id }, { action: 'list' }, { action: 'open', id }])
    await code(w.run(me, { ...body, classId: 'sec01' }), 403);
  assert.equal((await report(id)).totals.pending, 1, 'still waiting for its own rebbi');
});

test('nobody else gets it: not a rebbi, an admin, a boy or a look-alike sign-in', async () => {
  const { w, ids, give, report } = await school(), id = await give();
  const others = [teacher('r0'), teacher('adm'), boy('a0', 'sec01'), { ...me, email_verified: false }, { ...me, firebase: { sign_in_provider: 'password' } }, { ...me, b3StagingAccount: true, firebase: { sign_in_provider: 'password' } }, { ...me, b3StudentRole: 'student' }, {}, null];
  for (const who of others) { await assert.rejects(report(id, '', who)); await assert.rejects(report(id, 'all', who)); await assert.rejects(w.run(who, { action: 'distribution' })); await assert.rejects(w.run(who, { action: 'assign', id, add: ['b2'] })); }
  await code(w.run(teacher('r0'), { action: 'upload', name: 'x', classIds: ids, html: FILE }), 400); // a teacher's limit is still 20
  await code(w.run(teacher('r0'), { action: 'upload', name: 'x', classIds: ['sec01', 'sec02'], html: FILE }), 403);
  assert.equal((await w.run(teacher('r0'), { action: 'mine' })).owner, undefined);
  // Not set, taken away, or not plain text = nobody.
  for (const v of [null, '', true, { camp: true }]) { await w.set('teacherAddons/campaignOwner', v); await assert.rejects(report(id)); await assert.rejects(w.run(me, { action: 'distribution' })); }
});

test('the numbers: only approved is approved; one act once; repeats are pointed out, not joined', async () => {
  const { w, give, send, decide, report } = await school(), id = await give();
  await send(id, 'a0', 'sec01', 'e1', 'I helped'); await send(id, 'a0', 'sec01', 'e1', 'I helped'); // pressed twice
  await send(id, 'a0', 'sec01', 'e2', 'i  HELPED!'); await send(id, 'b0', 'sec01', 'e3', 'I shared');
  await send(id, 'both', 'sec01', 'x1', 'I gave tzedaka'); await send(id, 'both', 'sec02', 'x1', 'I gave tzedaka');
  await send(id, 'a22', 'sec23', 'e1', 'I called my Zaidy');
  await decide(id, 'sec01', 'a0', 'e1', 'approve'); await decide(id, 'sec01', 'a0', 'e2', 'approve'); await decide(id, 'sec01', 'b0', 'e3', 'sendBack', 'r0', 1, 'With whom?'); await decide(id, 'sec02', 'both', 'x1', 'approve');
  const d = await report(id), by = Object.fromEntries(d.classes.map(c => [c.id, c]));
  assert.equal(d.complete, true); assert.equal(d.classes.length, 23);
  assert.deepEqual(d.totals, { approved: 3, pending: 1, sentBack: 1, boys: 4, boysApproved: 2, repeats: 1, inTwoClasses: 1 });
  assert.deepEqual(by.sec01.counts, { approved: 2, pending: 1, sentBack: 1 }); assert.deepEqual(by.sec02.counts, { approved: 1, pending: 0, sentBack: 0 }); assert.equal(by.sec01.boys, 3); assert.equal(by.sec01.repeats, 2);
  assert.deepEqual(by.sec07.counts, { approved: 0, pending: 0, sentBack: 0 }, 'read, and really empty');
  assert.ok(!/Ari|Ben|Both|helped/.test(JSON.stringify(d)), 'the first page has numbers only');
  await decide(id, 'sec01', 'a0', 'e2', 'undo'); assert.equal((await report(id)).totals.approved, 2, 'an approval taken back does not count');
  const one = (await report(id, 'sec01')).entries; assert.equal(one.length, 4); assert.ok(one.every(e => e.classId === 'sec01' && e.name && e.inClass === true)); assert.equal(one.find(e => e.entryId === 'e3').note, 'With whom?');
  assert.deepEqual(one.filter(e => e.repeat).map(e => e.entryId).sort(), ['e1', 'e2']);
  assert.equal((await report(id, 'all')).entries.length, 6); await code(report(id, '../x'), 400); await code(report(id, { a: 1 }), 400);
  assert.equal(w.data.studentRewards, undefined, 'no points');
});

test('a class that cannot be read is "not known", never 0, and the totals say they are not complete', async () => {
  const { w, give, send, report, breakClass } = await school(), id = await give(); await send(id, 'a4', 'sec05', 'e1', 'I helped');
  const fix = breakClass('sec05'), d = await report(id), c = d.classes.find(x => x.id === 'sec05');
  assert.equal(d.complete, false); assert.equal(c.counts, null); assert.equal(c.boys, null); assert.equal(d.classes.length, 23);
  fix(); assert.equal((await report(id)).totals.pending, 1);
  w.store.keys = async () => { throw new Error('down'); }; await assert.rejects(report(id), /down/);
});

test('only this activity; a class taken off or a boy who left keeps his record', async () => {
  const { w, give, send, decide, report } = await school(), id = await give();
  const other = (await w.run(teacher('r0'), { action: 'upload', name: 'Other', classIds: ['sec01'], html: FILE })).id; await send(other, 'a0', 'sec01', 'o1', 'SECRET other activity');
  await send(id, 'a2', 'sec03', 'e1', 'I helped'); await decide(id, 'sec03', 'a2', 'e1', 'approve'); await send(id, 'a0', 'sec01', 'e1', 'I shared');
  w.reads.length = 0; assert.ok(!JSON.stringify(await report(id, 'all')).includes('SECRET'));
  const paths = w.reads.filter(p => p.startsWith('classActivityApprovals/')); assert.ok(paths.length > 23 && paths.every(p => p.split('/')[3] === id), 'the other activity is never even read');
  assert.ok(!w.reads.some(p => /classPin|\/members$|\/classes$|\/profile$/.test(p) && !p.startsWith('teacherAddons/')));
  await w.run(me, { action: 'assign', id, remove: ['sec03'] }); await w.set(`${WS}classes/sec01/members/a0/active`, false);
  const d = await report(id, 'all'), c = d.classes.find(x => x.id === 'sec03');
  assert.equal(c.assigned, false); assert.equal(c.counts.approved, 1); assert.equal(d.totals.approved, 1); assert.equal(d.classes.length, 23); assert.equal(d.entries.find(e => e.studentId === 'a0').inClass, false);
});

test('normal locks stay: a class with Class Activities off stays closed, and the report says it is off', async () => {
  const { w, give, send, report } = await school({ on: false }), id = await give();
  await assert.rejects(w.run(boy('a0', 'sec01'), { action: 'open', id }), /locked/); await assert.rejects(send(id, 'a0', 'sec01', 'e1', 'I helped'), /locked/);
  assert.ok((await report(id)).classes.every(c => c.on === false && c.assigned)); assert.equal(w.data[`b3Games`].workspaces['b3-2026'].classes.sec01.toolGrants, undefined, 'giving an activity never turns it on');
});

test('the page and the file: safe text, both copies the same, no address in the code', () => {
  assert.deepEqual(Page.byGrade(SECTIONS).map(g => [g.grade, g.classes.length]), [['B2', 4], ['B3', 4], ['B4', 5], ['B5', 4], ['B6', 6]]);
  const out = Page.csv([{ className: 'B2', name: 'Ari "A"', date: '2026-12-31', category: '', text: '=HYPERLINK("x")', status: 'approved', note: '', studentId: 'a0', entryId: '-1' }]);
  assert.match(out, /"Ari ""A"""/); assert.match(out, /"'=HYPERLINK\(""x""\)"/); assert.match(out, /"'-1"/);
  assert.doesNotMatch(read('class-activities/campaign-report.js'), /innerHTML|document\.write/);
  for (const f of ['core', 'approval', 'campaign']) assert.equal(read(`backend/functions/class-activities-${f}.cjs`), read(`backend/functions-staging/class-activities-${f}.cjs`));
  assert.doesNotMatch(read('backend/functions/class-activities-campaign.cjs'), /@[a-z]+\.|store\.(set|update|remove|transaction)/, 'it only reads');
  for (const f of ['firebase-rules.json', 'firebase-rules.hardened.json']) assert.doesNotMatch(read(f), /campaignOwner/, 'no browser rule opens it');
});
