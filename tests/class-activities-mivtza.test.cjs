'use strict';
// The mivtza (issue #1683): one activity open while Class Activities is locked, and only approved acts count. Fictional names, real server code.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { world, owner, teacher, boy, core } = require('./helpers/class-activities-owner-world.cjs');
const HTML = '<!doctype html><script>parent.postMessage({type:"sols-approval-submit"},"*")</script>', PLAIN = '<!doctype html><p>game</p>';
const CLS = 'b3Games/workspaces/b3-2026/classes/', nyDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(ms));
const no = (p, code, reason) => assert.rejects(p, e => { assert.equal(e.code, code, e.message); if (reason) assert.equal(e.reason, reason); return true; });

// s4 (B4 ET), s5 (B4 WT) and "both", a boy of both classes. Class Activities is closed in both; a second activity is there too.
async function setup() {
  const w = world(), t4 = teacher('tB4'), tW = teacher('tWT');
  await w.set('b3Games/workspaces/b3-2026/teachers/tWT', { active: true, classIds: { b4wt: true } });
  for (const c of ['b4et', 'b4wt']) { await w.set(CLS + c + '/members/both', { active: true, name: 'Both' }); await w.set(CLS + c + '/access', { siteOpen: false }); await w.set(CLS + c + '/toolGrants/class-activities', false); }
  const id = (await w.run(owner, { action: 'upload', name: 'Ahavas Yisroel', classIds: ['b4et', 'b4wt'], html: HTML })).id;
  const other = (await w.run(owner, { action: 'upload', name: 'Other', classIds: ['b4et', 'b4wt'], html: PLAIN })).id;
  const save = more => w.run(owner, { action: 'mivtzaSave', id, on: true, title: 'Yud Shevat Mivtza', day: '2027-01-18', classes: ['b4et', 'b4wt'], ...more });
  const send = (who, act, text = 'I helped') => w.run(who, { action: 'approvalSubmit', id, entry: { id: act, date: nyDay(w.clock.t), category: 'Help', text } });
  const decide = (who, classId, studentId, act, rev, decision = 'approve') => w.run(who, { action: 'approvalDecide', id, classId, studentId, entryId: act, rev, decision, ...(decision === 'sendBack' ? { note: 'Say more' } : {}) });
  const seen = async who => (await w.run(who, { action: 'approvalState', id }));
  const nums = async who => { const { mine, classTotal } = (await seen(who)).mivtza; return [mine, classTotal]; };
  return { w, id, other, save, send, decide, seen, nums, t4, tW, s4: boy('s4', 'b4et'), s5: boy('s5', 'b4wt'), bothE: boy('both', 'b4et'), bothW: boy('both', 'b4wt') };
}
const opens = async (x, who, id = x.id) => { try { await x.w.run(who, { action: 'open', id }); return true; } catch (e) { return false; } };
const stays = async (x, who, id = x.id) => (await x.w.run(who, { action: 'check', id })).open;

test('locked: only the mivtza opens, for its classes only', async () => {
  const x = await setup();
  assert.equal(await opens(x, x.s4), false, 'locked before the owner turned it on');
  assert.equal((await x.w.run(x.s4, { action: 'mivtza' })).mivtza, null);
  await x.save({ classes: ['b4et'] });
  assert.equal(await opens(x, x.s4), true); assert.equal(await stays(x, x.s4), true);
  assert.equal(await opens(x, x.s4, x.other), false, 'the other activity stays locked'); assert.equal(await stays(x, x.s4, x.other), false);
  assert.equal((await x.w.run(x.s4, { action: 'list' })).locked, true, 'Class Activities itself stays locked');
  assert.equal(await opens(x, x.s5), false, 'a class that was not chosen'); await no(x.send(x.s5, 'a1'), 403, 'closed');
  assert.equal(await opens(x, boy('s6', 'b5')), false, 'a class without the activity');
  await assert.rejects(x.w.run(boy('s4', 'b4wt'), { action: 'mivtza' }), 'not a boy of that class');
  assert.deepEqual((await x.w.run(x.s4, { action: 'mivtza' })).mivtza, { id: x.id, title: 'Yud Shevat Mivtza', day: '2027-01-18', submitUntil: 0, icon: '🧩' });
  assert.equal((await x.w.run(x.s5, { action: 'mivtza' })).mivtza, null);
});

// Dot's review (comment 8233395103): Class Activities is OPEN, so nothing else would stop a boy who has the address.
test('Class Activities open: off, paused, not started or not his class closes every way in', async () => {
  const H = 3600000;
  for (const [name, close] of Object.entries({
    'off': x => x.save({ on: false }), 'paused': x => x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: true }),
    'not started': x => x.save({ startAt: x.w.clock.t + H }), 'class not chosen': x => x.save({ classes: ['b4wt'] }),
    'boy blocked': x => x.w.set(CLS + 'b4et/members/s4/toolAccess', { 'class-activities': false }),
  })) {
    const x = await setup(); await x.w.set('b3Games/siteSettings', { classAccess: {} });
    for (const c of ['b4et', 'b4wt']) { await x.w.set(CLS + c + '/access', null); await x.w.set(CLS + c + '/toolGrants/class-activities', true); }
    const has = async id => (await x.w.run(x.s4, { action: 'list' })).activities.some(a => a.id === id);
    await x.save(); assert.equal(await has(x.id), true); await x.send(x.s4, 'a1');
    const pass = new URL((await x.w.run(x.s4, { action: 'open', id: x.id })).url).searchParams.get('t');
    await close(x);
    assert.equal(await opens(x, x.s4), false, name + ': open'); assert.equal(await stays(x, x.s4), false, name + ': check');
    assert.equal((await core.serve({ id: x.id, token: pass, store: x.w.store, bucket: x.w.bucket, now: () => x.w.clock.t, fetchDest: 'iframe' })).status, 404, name + ': a link he already has');
    for (const action of ['approvalState', 'approvalSubmit']) await no(x.w.run(x.s4, { action, id: x.id, entry: { id: 'a2', date: nyDay(x.w.clock.t), text: 'late' } }), 403, 'closed');
    assert.equal(await has(x.id), false, name + ': the list'); assert.equal((await x.w.run(x.s4, { action: 'mivtza' })).mivtza, null, name + ': home');
    assert.equal(await opens(x, x.s4, x.other), true, name + ': the other activity is not affected');
    assert.equal((await x.w.run(x.t4, { action: 'approvals', classId: 'b4et' })).activities[0].students[0].entries.length, 1, name + ': what he sent is kept');
  }
});

test('emergency setting: on or unreadable closes it, never written counts as no emergency, like the rest of the site', async () => {
  const x = await setup(); await x.save(); await x.w.set('b3Games/siteSettings', null); assert.equal(await opens(x, x.s4), true);
  await x.w.set('b3Games/siteSettings', { siteEnabled: false }); assert.equal(await opens(x, x.s4), false);
});

test('the rebbi sees his class’s mivtza with its Pause; nobody else’s, and not when it is off', async () => {
  const x = await setup(), at = async (who, classId) => (await x.w.run(who, { action: 'approvals', classId })).mivtza;
  assert.equal(await at(x.t4, 'b4et'), null); await x.save({ classes: ['b4et'] });
  assert.deepEqual(await at(x.t4, 'b4et'), { id: x.id, title: 'Yud Shevat Mivtza', paused: false, startAt: 0, submitUntil: 0, open: true });
  assert.equal(await at(x.tW, 'b4wt'), null); await no(at(x.tW, 'b4et'), 403);
  await x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: true }); const p = await at(x.t4, 'b4et'); assert.equal(p.paused, true); assert.equal(p.open, false);
  await x.save({ on: false }); assert.equal(await at(x.t4, 'b4et'), null);
});

test('the settings form: New York times both ways, also around the clock change', () => {
  const { toBox, fromBox } = require('../class-activities/mivtza-settings.js');
  assert.equal(new Date(fromBox('2027-01-18T15:30')).toISOString(), '2027-01-18T20:30:00.000Z'); assert.equal(new Date(fromBox('2027-06-01T09:00')).toISOString(), '2027-06-01T13:00:00.000Z');
  for (const t of ['2027-01-18T00:00', '2027-03-14T03:00', '2027-11-07T01:30', '2027-11-07T12:00']) assert.equal(toBox(fromBox(t)), t);
  assert.equal(fromBox(''), 0); assert.equal(toBox(0), ''); assert.equal(fromBox('2027-03-14T02:30'), null, 'skipped in March'); assert.equal(fromBox('x'), null);
});

test('the new lock: the same answer', async () => {
  const x = await setup(); await x.w.set('b3Games/workspaces/b3-2026/oneLockSwitch/on', true);
  assert.equal(await opens(x, x.s4), false); await x.save();
  assert.equal(await opens(x, x.s4), true); assert.equal(await opens(x, x.s4, x.other), false);
  await x.w.set('b3Games/siteSettings/siteEnabled', false);
  assert.equal(await opens(x, x.s4), false); assert.equal(await stays(x, x.s4), false);
});

test('a class that has Class Activities but is locked: only the mivtza opens', async () => {
  const x = await setup(); await x.w.set(CLS + 'b4et/toolGrants/class-activities', true); await x.w.set(CLS + 'b4et/siteEnabled', false);
  assert.equal(await opens(x, x.s4), false); await x.save(); assert.equal(await opens(x, x.s4), true); assert.equal(await opens(x, x.s4, x.other), false);
});

test('everything that must close it closes an open copy, its page file and sending', async () => {
  for (const [name, close] of Object.entries({
    'the emergency lock': x => x.w.set('b3Games/siteSettings/siteEnabled', false),
    'the owner turned it off': x => x.save({ on: false }),
    'the owner took the class out': x => x.save({ classes: ['b4wt'] }),
    'switched off for the site': x => x.w.set('b3Games/siteSettings/games', { 'class-activities': false }),
    'switched off for the class (settings)': x => x.w.set('b3Games/siteSettings/classGames', { b4et: { 'class-activities': false } }),
    'taken away from this boy (left with his other tools)': x => x.w.set(CLS + 'b4et/members/s4/toolAccess', { 'class-activities': false }),
    'his rebbi paused it': x => x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: true }),
    'hidden': x => x.w.run(owner, { action: 'update', id: x.id, hidden: true }),
    'switched off by the owner': x => x.w.set('teacherAddons/admin/' + x.id + '/disabled', true),
    'taken off the class': x => x.w.run(owner, { action: 'assign', id: x.id, remove: ['b4et'] }),
    'deleted': x => x.w.run(owner, { action: 'delete', id: x.id }),
    'the boy left the class': x => x.w.set(CLS + 'b4et/members/s4/active', false),
  })) for (const oneLock of [false, true]) {
    const x = await setup(); await x.save(); if (oneLock) await x.w.set('b3Games/workspaces/b3-2026/oneLockSwitch/on', true);
    const pass = new URL((await x.w.run(x.s4, { action: 'open', id: x.id })).url).searchParams.get('t');
    assert.equal(await stays(x, x.s4), true, name); await close(x);
    assert.equal(await stays(x, x.s4).catch(() => false), false, name + ': check'); assert.equal(await opens(x, x.s4), false, name + ': open');
    assert.equal((await core.serve({ id: x.id, token: pass, store: x.w.store, bucket: x.w.bucket, now: () => x.w.clock.t, fetchDest: 'iframe' })).status, 404, name + ': serve');
    await assert.rejects(x.send(x.s4, 'late'), undefined, name + ': send');
    assert.equal(((await x.w.run(x.s4, { action: 'mivtza' }).catch(() => ({ mivtza: null }))).mivtza), null, name + ': home');
    const sign = await x.w.get(CLS + 'b4et/toolGrants/mivtza');
    if (!/emergency|switched off|left/.test(name)) assert.equal(sign, null, name + ': the sign for the home page');
  }
});

test('what cannot be read is closed, and the other activity is refused everywhere', async () => {
  for (const broken of ['b3Games/siteSettings', 'classActivityMivtza/', 'members/s4/toolAccess']) {
    const x = await setup(); await x.save(); assert.equal(await opens(x, x.s4), true);
    const get = x.w.store.get; x.w.store.get = async p => { if (p.includes(broken)) throw new Error('not read'); return get(p); };
    assert.equal(await opens(x, x.s4), false, broken); assert.notEqual(await stays(x, x.s4).catch(() => false), true, broken); await assert.rejects(x.send(x.s4, 'a1'), undefined, broken);
  }
  const x = await setup(); await x.w.run(owner, { action: 'upload', id: x.other, name: 'Other', classIds: ['b4et', 'b4wt'], html: HTML });
  await x.w.set(CLS + 'b4et/toolGrants/class-activities', true); await x.w.set(CLS + 'b4et/siteEnabled', true); await x.w.set(CLS + 'b4et/access', null);
  const pass = new URL((await x.w.run(x.s4, { action: 'open', id: x.other })).url).searchParams.get('t');
  await x.w.set(CLS + 'b4et/siteEnabled', false); await x.save();
  assert.equal(await opens(x, x.s4), true); assert.equal(await opens(x, x.s4, x.other), false); assert.equal(await stays(x, x.s4, x.other), false);
  assert.equal((await core.serve({ id: x.other, token: pass, store: x.w.store, bucket: x.w.bucket, now: () => x.w.clock.t, fetchDest: 'iframe' })).status, 404);
  for (const action of ['approvalState', 'approvalSubmit']) await no(x.w.run(x.s4, { action, id: x.other, entry: {} }), 403, 'locked');
});

test('paused by a rebbi: his class only, and the owner saving again does not undo it', async () => {
  const x = await setup(); await x.save();
  await no(x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4wt', paused: true }), 403);
  await x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: true });
  assert.equal(await opens(x, x.s4), false); assert.equal(await opens(x, x.s5), true);
  await x.save(); assert.equal(await opens(x, x.s4), false);
  await x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: false }); assert.equal(await opens(x, x.s4), true);
});

test('only approved acts count, each once: waiting, sent back, corrected, repeated, undone', async () => {
  const x = await setup(); await x.save();
  await x.send(x.s4, 'a1'); await x.send(x.s4, 'a1'); await x.send(x.s4, 'a2', 'I shared');
  assert.deepEqual(await x.nums(x.s4), [0, 0], 'waiting counts nothing');
  await x.decide(x.t4, 'b4et', 's4', 'a2', 1, 'sendBack'); assert.deepEqual(await x.nums(x.s4), [0, 0]);
  await x.send(x.s4, 'a2', 'I shared my snack with him'); assert.deepEqual(await x.nums(x.s4), [0, 0], 'sent again waits again');
  await Promise.all([1, 2, 3].map(() => x.decide(x.t4, 'b4et', 's4', 'a1', 1))); assert.deepEqual(await x.nums(x.s4), [1, 1], 'three clicks, one act');
  await x.send(x.s4, 'a1'); assert.deepEqual(await x.nums(x.s4), [1, 1]);
  await no(x.send(x.s4, 'a1', 'other words'), 409, 'already_approved');
  await x.decide(x.t4, 'b4et', 's4', 'a2', 2); assert.deepEqual(await x.nums(x.s4), [2, 2]);
  await x.decide(x.t4, 'b4et', 's4', 'a2', 2, 'undo'); assert.deepEqual(await x.nums(x.s4), [1, 1]);
  assert.deepEqual((await x.seen(x.s4)).counts, { pending: 1, approved: 1, sentBack: 0 });
});

test('a boy cannot approve, set his count, or see another boy or class', async () => {
  const x = await setup(); await x.save();
  await x.w.run(x.s4, { action: 'approvalSubmit', id: x.id, entry: { id: 'a1', date: nyDay(x.w.clock.t), text: 'secret act', status: 'approved', mine: 99 }, classTotal: 99 });
  assert.deepEqual(await x.nums(x.s4), [0, 0]);
  for (const action of ['approvalDecide', 'mivtzaSave', 'mivtzaPause', 'mivtzaTotals', 'mivtzaGet']) await no(x.w.run(x.s4, { action, id: x.id, classId: 'b4et', on: true }), 403);
  await no(x.decide(x.tW, 'b4et', 's4', 'a1', 1), 403); await x.decide(x.t4, 'b4et', 's4', 'a1', 1);
  const s = await x.seen(x.bothE); assert.equal(JSON.stringify(s).includes('secret'), false); assert.equal(JSON.stringify(s).includes('s4'), false);
  assert.deepEqual([s.mivtza.mine, s.mivtza.classTotal], [0, 1]); assert.deepEqual(await x.nums(x.s5), [0, 0], 'the other class');
});

test('staff see their own class; only the owner sees the program, and only numbers', async () => {
  const x = await setup(); await x.save(); await x.send(x.s4, 'a1'); await x.decide(x.t4, 'b4et', 's4', 'a1', 1);
  assert.deepEqual(await x.w.run(x.t4, { action: 'mivtzaTotals', id: x.id, classId: 'b4et' }), { classTotal: 1, boys: [{ studentId: 's4', approved: 1 }] });
  await no(x.w.run(x.tW, { action: 'mivtzaTotals', id: x.id, classId: 'b4et' }), 403); await assert.rejects(x.w.run(x.t4, { action: 'mivtzaTotals', id: x.id }));
  for (const who of [x.t4, teacher('adm')]) for (const action of ['mivtzaSave', 'mivtzaGet']) await no(x.w.run(who, { action, id: x.id, on: true }), 403);
  assert.deepEqual(await x.w.run(owner, { action: 'mivtzaTotals', id: x.id }), { total: 1, twice: 0, classes: [{ id: 'b4et', approved: 1 }, { id: 'b4wt', approved: 0 }] });
});

test('one boy in two classes: an approval counts once, his history is per class, and leaving a class loses nothing', async () => {
  const x = await setup(); await x.save();
  await x.send(x.bothE, 'a1', 'I helped'); await x.decide(x.t4, 'b4et', 'both', 'a1', 1);
  // The other class: he does not see the act there, but his own number does not start again.
  let s = await x.seen(x.bothW); assert.deepEqual(s.entries, []); assert.deepEqual([s.mivtza.mine, s.mivtza.classTotal], [1, 0]);
  assert.equal(JSON.stringify(await x.w.run(x.tW, { action: 'approvals', classId: 'b4wt' })).includes('I helped'), false, 'the other rebbi cannot see it');
  // The same act from the other class, approved there as well: still one for him and for the program.
  await x.send(x.bothW, 'a1', 'I helped'); assert.deepEqual(await x.nums(x.bothW), [1, 0]);
  await x.decide(x.tW, 'b4wt', 'both', 'a1', 1);
  assert.deepEqual(await x.nums(x.bothW), [1, 1]); assert.deepEqual(await x.nums(x.bothE), [1, 1]);
  assert.deepEqual(await x.w.run(owner, { action: 'mivtzaTotals', id: x.id }), { total: 1, twice: 1, classes: [{ id: 'b4et', approved: 1 }, { id: 'b4wt', approved: 1 }] });
  // Same words, another act: two acts. Words are never compared.
  await x.send(x.bothW, 'a2', 'I helped'); await x.decide(x.tW, 'b4wt', 'both', 'a2', 1); assert.deepEqual(await x.nums(x.bothE), [2, 1]);
  await x.w.set(CLS + 'b4et/members/both', null);
  assert.deepEqual(await x.nums(x.bothW), [2, 2], 'out of one class'); assert.equal((await x.w.run(owner, { action: 'mivtzaTotals', id: x.id })).total, 2);
  await x.save({ classes: ['b4wt'] }); assert.deepEqual(await x.nums(x.bothW), [2, 2], 'the class was taken out of the mivtza');
  assert.equal((await x.w.get(`classActivityApprovals/b3-2026/b4et/${x.id}/students/both/a1`)).history.length, 1, 'who approved is kept');
});

// Issue #1683: the same act approved by two rebbis, taken back one at a time, and the boy or the class removed at every step.
test('one act in two classes: each undo and each removal changes the number only when no approval is left', async () => {
  const x = await setup(); await x.save(); const total = async () => { const { total, twice } = await x.w.run(owner, { action: 'mivtzaTotals', id: x.id }); return [total, twice]; };
  for (const who of [x.bothE, x.bothW]) await x.send(who, 'same', 'I helped');
  await Promise.all([x.decide(x.t4, 'b4et', 'both', 'same', 1), x.decide(x.tW, 'b4wt', 'both', 'same', 1)]);
  assert.deepEqual([await x.nums(x.bothE), await x.nums(x.bothW), await total()], [[1, 1], [1, 1], [1, 1]], 'approved twice, counted once');
  await no(x.decide(x.tW, 'b4et', 'both', 'same', 1, 'undo'), 403);
  await x.decide(x.t4, 'b4et', 'both', 'same', 1, 'undo');
  assert.deepEqual([await x.nums(x.bothE), await x.nums(x.bothW), await total()], [[1, 0], [1, 1], [1, 0]], 'the other rebbi’s approval still holds');
  await x.decide(x.t4, 'b4et', 'both', 'same', 1, 'undo'); assert.deepEqual(await total(), [1, 0], 'undo twice is one undo');
  await x.decide(x.tW, 'b4wt', 'both', 'same', 1, 'undo');
  assert.deepEqual([await x.nums(x.bothE), await x.nums(x.bothW), await total()], [[0, 0], [0, 0], [0, 0]], 'no approval is left');
  await x.decide(x.t4, 'b4et', 'both', 'same', 1); await x.decide(x.tW, 'b4wt', 'both', 'same', 1); assert.deepEqual(await total(), [1, 1], 'approved again');
  // Out of the class where he did it: he cannot use that class any more, and nothing he earned is lost or doubled when he comes back.
  await x.w.set(CLS + 'b4et/members/both/active', false); assert.equal(await opens(x, x.bothE), false); await assert.rejects(x.send(x.bothE, 'late'));
  assert.deepEqual([await x.nums(x.bothW), await total()], [[1, 1], [1, 1]]);
  await x.w.set(CLS + 'b4et/members/both/active', true); assert.deepEqual([await x.nums(x.bothE), await total()], [[1, 1], [1, 1]]);
  await x.save({ classes: ['b4wt'] }); await no(x.send(x.bothE, 'late'), 403, 'closed'); assert.deepEqual([await x.nums(x.bothW), await total()], [[1, 1], [1, 1]], 'the class was taken out');
  await x.save(); assert.deepEqual([await x.nums(x.bothE), await total()], [[1, 1], [1, 1]], 'the class is back');
});

test('emergency lock: nothing the owner or a rebbi presses opens it, and afterwards every act and number is as it was', async () => {
  for (const oneLock of [false, true]) {
    const x = await setup(); await x.save(); if (oneLock) await x.w.set('b3Games/workspaces/b3-2026/oneLockSwitch/on', true);
    await x.send(x.s4, 'a1'); await x.send(x.s4, 'a2', 'I shared'); await x.decide(x.t4, 'b4et', 's4', 'a1', 1);
    const kept = JSON.stringify(await x.w.get('classActivityApprovals/b3-2026'));
    await x.w.set('b3Games/siteSettings/siteEnabled', false);
    for (const press of [() => 0, () => x.save(), () => x.w.run(x.t4, { action: 'mivtzaPause', id: x.id, classId: 'b4et', paused: false }), () => x.w.set(CLS + 'b4et/siteEnabled', true)]) {
      await press(); assert.equal(await opens(x, x.s4), false); assert.equal(await stays(x, x.s4), false);
      await assert.rejects(x.send(x.s4, 'late')); assert.equal((await x.w.run(x.s4, { action: 'mivtza' }).catch(() => ({ mivtza: null }))).mivtza, null);
    }
    assert.equal(JSON.stringify(await x.w.get('classActivityApprovals/b3-2026')), kept, 'nothing was written');
    await x.w.set('b3Games/siteSettings/siteEnabled', true);
    assert.equal(await opens(x, x.s4), true); assert.deepEqual(await x.nums(x.s4), [1, 1]); assert.deepEqual((await x.seen(x.s4)).counts, { pending: 1, approved: 1, sentBack: 0 });
  }
});

test('dates: not before the start, nothing new after the end, checking goes on until its own end, the history stays', async () => {
  const x = await setup(), H = 3600000, t0 = x.w.clock.t;
  await x.save({ startAt: t0 + H, submitUntil: t0 + 2 * H, reviewUntil: t0 + 3 * H });
  assert.equal(await opens(x, x.s4), false); assert.equal((await x.w.run(x.s4, { action: 'mivtza' })).mivtza, null);
  x.w.clock.t = t0 + H + 10; assert.equal(await opens(x, x.s4), true); await x.send(x.s4, 'a1'); await x.send(x.s4, 'a2');
  x.w.clock.t = t0 + 2 * H; await no(x.send(x.s4, 'a3'), 403, 'closed');
  const s = await x.seen(x.s4); assert.equal(s.entries.length, 2); assert.equal(s.mivtza.open, false);
  await x.decide(x.t4, 'b4et', 's4', 'a1', 1); assert.deepEqual(await x.nums(x.s4), [1, 1]);
  x.w.clock.t = t0 + 3 * H; await no(x.decide(x.t4, 'b4et', 's4', 'a2', 1), 403, 'closed'); assert.deepEqual((await x.seen(x.s4)).counts, { pending: 1, approved: 1, sentBack: 0 });
});

test('Class Activities open: the mivtza rules still hold, and an ordinary approval activity is not affected', async () => {
  const x = await setup(); await x.w.set('b3Games/siteSettings', { classAccess: {} });
  for (const c of ['b4et', 'b4wt']) { await x.w.set(CLS + c + '/access', null); await x.w.set(CLS + c + '/toolGrants/class-activities', true); }
  const plain = (await x.w.run(owner, { action: 'upload', name: 'Ordinary', classIds: ['b4et'], html: HTML })).id;
  assert.equal(await opens(x, x.s4, plain), true, 'Class Activities is open here');
  await x.save({ classes: ['b4et'] }); await no(x.send(x.s5, 'a1'), 403, 'closed');
  await x.save({ on: false }); await no(x.send(x.s4, 'a1'), 403, 'closed');
  await x.w.run(x.s4, { action: 'approvalSubmit', id: plain, entry: { id: 'p1', date: nyDay(x.w.clock.t), text: 'ok' } });
  assert.equal('mivtza' in await x.w.run(x.s4, { action: 'approvalState', id: plain }), false);
});

test('the owner form refuses what cannot work', async () => {
  const x = await setup();
  await no(x.w.run(owner, { action: 'mivtzaSave', id: x.other, on: true, title: 'x', classes: ['b4et'] }), 400, 'not_enabled');
  for (const bad of [{ title: '' }, { classes: [] }, { classes: ['b2'] }, { classes: ['a/b'] }, { day: '2027-02-30' }, { startAt: 5 }, { submitUntil: 1.5 }, { on: 'yes' }, { startAt: 1800000000000, submitUntil: 1700000000000 }, { reviewUntil: 1800000000000 }]) await no(x.save(bad), 400);
  await x.save();
  const two = (await x.w.run(owner, { action: 'upload', name: 'Two', classIds: ['b4et'], html: HTML })).id;
  await no(x.w.run(owner, { action: 'mivtzaSave', id: two, on: true, title: 'Two', classes: ['b4et'] }), 409);
  await no(x.w.run(owner, { action: 'upload', id: x.id, name: 'New', classIds: ['b4et'], html: PLAIN }), 400);
  await x.w.run(owner, { action: 'upload', id: x.id, name: 'New', classIds: ['b4et'], html: HTML });
  assert.equal(await x.w.get(CLS + 'b4et/toolGrants/mivtza'), true); assert.equal(await x.w.get(CLS + 'b4wt/toolGrants/mivtza'), null);
});

test('one mivtza for all 22 classes of B2 to B6', async () => {
  const w = world(), ids = Array.from({ length: 22 }, (_, i) => 'g' + i);
  for (const c of ids) await w.set(CLS + c, { name: 'B2 class ' + c, active: true, schoolId: 'main', members: { ['m' + c]: { active: true, name: 'Boy' } } });
  const id = (await w.run(owner, { action: 'upload', name: 'All', classIds: ids, html: HTML })).id;
  await w.run(owner, { action: 'mivtzaSave', id, on: true, title: 'All', classes: ids });
  for (const c of [ids[0], ids[21]]) assert.ok((await w.run(boy('m' + c, c), { action: 'open', id })).url);
  assert.equal((await w.run(owner, { action: 'mivtzaTotals', id })).classes.length, 22);
});

test('the class total is read once a minute, and an approval shows at once', async () => {
  const x = await setup(); await x.save(); x.w.clock.cache = new Map(); await x.send(x.s4, 'a1');
  const whole = `classActivityApprovals/b3-2026/b4et/${x.id}/students`, reads = () => x.w.reads.filter(p => p === whole).length;
  await x.nums(x.s4); await x.nums(x.bothE); assert.equal(reads(), 1);
  await x.decide(x.t4, 'b4et', 's4', 'a1', 1); assert.deepEqual(await x.nums(x.bothE), [0, 1]); assert.equal(reads(), 2);
  x.w.clock.t += 61000; await x.nums(x.bothE); assert.equal(reads(), 3);
});

test('the two copies are the same, and no database rule opens the mivtza', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['class-activities-mivtza.cjs', 'class-activities-core.cjs']) assert.equal(read('backend/functions/' + f), read('backend/functions-staging/' + f));
  assert.equal(read('staging/database.rules.json').includes('classActivityMivtza'), false);
});
