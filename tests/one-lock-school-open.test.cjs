'use strict';
// Issue 1711: a tool the owner makes open for the whole school (first SOLS Shoroshim & Shas Milim). It fills in only where a class chose
// nothing. Every saved close wins, and the emergency lock, unreadable settings and signed-out users stay closed. Made-up names only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../shared/one-lock.js');
const P = require('../arcade-open-policy.js');
const server = require('../backend/functions/one-lock-server.cjs');
const { statusOf } = require('../backend/functions/one-lock-status-core.cjs');
const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');

const W = 'b3-2026', ID = 'sols-shoroshim', OWNER = 'owner@example.test';
const at = (hh, mm, day = 14) => Date.UTC(2026, 11, day, hh + 5, mm);   // Monday 14 Dec 2026, New York
const yes = (t = 1) => ({ on: true, at: t, by: 'Rabbi A' }), no = (t = 1) => ({ on: false, at: t, by: 'Rabbi A' });
const DAYS = ['mon', 'tue', 'wed', 'thu'];
const TIMES = Object.fromEntries(DAYS.map(d => [d, { a: { start: '09:00', end: '10:00' }, b: { start: '10:15', end: '11:00' } }]));
const TIMES_B = Object.fromEntries(DAYS.map(d => [d, { a: { start: '13:00', end: '14:00' } }]));
const SCHOOL = { [ID]: { on: true, at: 1, by: 'Owner' } };
const ALL_TIMES = { 'before school': at(7, 0), 'class time': at(9, 30), break: at(10, 5), 'end of the break': at(10, 15), 'after school': at(16, 0), night: at(23, 30), 'day off': at(12, 0, 13) };

// Avi: grade3 (mornings) and grade4 (1-2). Benny: grade3 only.
function school({ on = true, a = null, b = null, settings = {}, open = SCHOOL, timesB = TIMES_B } = {}) {
  const member = c => ({ [`${W}_${c}`]: { workspaceId: W, classId: c, active: true } });
  const d = { b3Games: { siteSettings: settings, admins: { boss: { active: true } }, students: { avi: { memberships: { ...member('grade3'), ...member('grade4') } }, benny: { memberships: member('grade3') } },
    workspaces: { [W]: { oneLockSwitch: { on }, oneLockSchoolOpen: open, oneLock: { grade3: a, grade4: b },
      teachers: { rabbiA: { active: true, name: 'Rabbi A', classIds: { grade3: true } } },
      classes: { grade3: { name: 'Grade 3', active: true, teacherIds: { rabbiA: true }, members: { avi: { name: 'Avi', active: true }, benny: { name: 'Benny', active: true } } }, grade4: { name: 'Grade 4', active: true } } },
    'other-school': { oneLockSwitch: { on: true }, oneLock: {} } } },
  multiplayerCenter: { workspaces: { [W]: { classes: { grade3: { schedule: { days: TIMES } }, grade4: { schedule: { days: timesB } } } } } } };
  const store = { get: async p => { const v = p.split('/').reduce((o, k) => o?.[k], d); return v == null ? null : structuredClone(v); },
    change: async (p, mutate) => { const keys = p.split('/'), last = keys.pop(), o = keys.reduce((x, k) => (x[k] = x[k] || {}), d);
      const out = mutate(o[last] == null ? null : structuredClone(o[last])) || {}; if (out.record === null) delete o[last]; else if (out.record !== undefined) o[last] = out.record; return out; } };
  return { d, store };
}
const ask = (store, item, now, studentId = 'avi', extra = {}) => server.forBoy(store, { workspaceId: W, studentId, classId: 'grade3', item, now, ...extra });
const boy = (id = 'avi') => ({ uid: 'u-' + id, b3StudentId: id, b3ClassId: 'grade3' });
const teacher = { uid: 'rabbiA', email: 'a@example.test', email_verified: true }, owner = { uid: 'own', email: OWNER, email_verified: true };
const save = (store, who, body, now) => saveOneLock(store, who, body, now, { ownerEmail: OWNER, ownerOnly: false });

test('nobody chose anything: this tool is open at every time of the day, and nothing else is', async () => {
  const { store } = school();
  for (const [name, t] of Object.entries(ALL_TIMES)) {
    assert.deepEqual(await ask(store, ID, t), { open: true, reason: 'school-open', classId: '', by: '' }, name);
    assert.deepEqual((await statusOf(store, boy(), {}, t, { ownerEmail: OWNER })).open.sort(), ['class-pointer', ID].sort(), name);
    for (const i of P.ITEMS) if (![ID, 'class-pointer'].includes(i.id)) assert.equal((await ask(store, i.id, t)).open, false, `${name}: ${i.id}`);
  }
});

test('not on the list, off, or a broken value: closed as before', async () => {
  for (const open of [null, {}, { [ID]: { on: false } }, { [ID]: true }, { [ID]: { on: 'true' } }]) {
    assert.equal((await ask(school({ open }).store, ID, at(9, 30))).open, false, JSON.stringify(open));
  }
});

test('the Arcade page never opens because of it; it still opens when a teacher opens the tool', async () => {
  assert.equal((await ask(school().store, 'multiplayer-center', at(9, 30))).open, false);
  const a = { now: { n1: { who: 'class', items: { [ID]: true }, at: 1, until: at(10, 0) } } };
  assert.equal((await ask(school({ a }).store, 'multiplayer-center', at(9, 30))).open, true);
  // Free time, a boy in two classes: one teacher opened it, the other chose nothing. The Arcade page opens with it, with or without the list.
  const free = { free: { every: { s1: { start: '15:00', end: '20:00', items: { [ID]: yes() } } } } };
  for (const open of [null, SCHOOL]) assert.equal((await ask(school({ a: free, open }).store, 'multiplayer-center', at(16, 0))).open, true);
});

test('a teacher closes it for his class: closed at once, and open again by itself when that ends', async () => {
  const { store } = school();
  const r = await save(store, teacher, { action: 'openNow', classId: 'grade3', who: 'class', items: [ID], on: false }, at(9, 30));
  assert.equal(r.until, at(10, 0));
  assert.equal((await ask(store, ID, at(9, 31))).reason, 'closed');
  assert.equal((await ask(store, ID, at(10, 0))).open, true, 'after the class time');
  // The boy's page is told when to look again.
  assert.equal((await statusOf(store, boy('benny'), {}, at(9, 31), { ownerEmail: OWNER })).next, at(10, 0));
});

test('"End now" after a close brings the school choice back; opening it for 5 minutes ends in open', async () => {
  const { store } = school();
  const r = await save(store, teacher, { action: 'openNow', classId: 'grade3', who: 'class', items: [ID], on: false }, at(9, 30));
  const id = Object.keys(r.record.now)[0];
  await save(store, teacher, { action: 'endNow', classId: 'grade3', id }, at(9, 32));
  assert.equal((await ask(store, ID, at(9, 33))).open, true);
  await save(store, teacher, { action: 'openNow', classId: 'grade3', who: 'class', items: [ID], on: true, minutes: 5 }, at(9, 34));
  assert.equal((await ask(store, ID, at(9, 45))).open, true);
});

test('closed for one boy: only he is closed', async () => {
  const { store } = school();
  await save(store, teacher, { action: 'openNow', classId: 'grade3', who: 'boys', boys: ['benny'], items: [ID], on: false }, at(9, 30));
  assert.equal((await ask(store, ID, at(9, 31), 'benny')).open, false);
  assert.equal((await ask(store, ID, at(9, 31), 'avi')).open, true);
});

test('the weekly schedule: this tool closed by itself, or its group saved as closed, wins; a group with nothing saved does not', async () => {
  const slot = s => ({ class: { every: { p1: s } } });
  assert.equal((await ask(school({ a: slot({ items: { [ID]: no() } }) }).store, ID, at(9, 30))).open, false, 'the tool');
  assert.equal((await ask(school({ a: slot({ open: { learning: no() } }) }).store, ID, at(9, 30))).open, false, 'a group saved as closed');
  assert.equal((await ask(school({ a: slot({ open: { learning: yes() }, items: { [ID]: no() } }) }).store, ID, at(9, 30))).open, false, 'the group open, the tool closed');
  assert.equal((await ask(school({ a: slot({ open: { recess: yes() } }) }).store, ID, at(9, 30))).open, true, 'Learning left alone: nothing was saved about it');
  assert.equal((await ask(school({ a: slot({ items: { [ID]: no() } }) }).store, ID, at(10, 30))).open, true, 'only in that time');
  const off = { free: { off: { s1: { start: '10:00', end: '14:00', items: { [ID]: no() } } } } };
  assert.equal((await ask(school({ a: off }).store, ID, at(12, 0, 13), 'benny')).open, false, 'a day-off time');
});

test('"Close everything" on the page (every tool by name) closes it too', async () => {
  const { store } = school();
  const all = P.ITEMS.map(i => i.id).filter(i => L.categoryOf(i, null, null));
  await save(store, teacher, { action: 'openNow', classId: 'grade3', who: 'class', items: all, on: false }, at(9, 30));
  assert.equal((await ask(store, ID, at(9, 31))).open, false);
});

test('a boy in two classes: the class that meets now decides; when both meet, one close is enough; in free time a close counts', async () => {
  const closedAllDay = { class: { every: { p1: { items: { [ID]: no() } } } } };
  assert.equal((await ask(school({ b: closedAllDay }).store, ID, at(9, 30))).open, true, 'grade4 is not meeting');
  assert.equal((await ask(school({ b: closedAllDay }).store, ID, at(13, 30))).open, false, 'grade4 meets and closed it');
  assert.equal((await ask(school({ b: closedAllDay, timesB: TIMES }).store, ID, at(9, 30))).open, false, 'both meet, grade4 closed it');
  const openA = { class: { every: { p1: { items: { [ID]: yes(9) } } } } };
  assert.equal((await ask(school({ a: openA, b: closedAllDay, timesB: TIMES }).store, ID, at(9, 30))).open, false, 'grade3 opened it, grade4 closed it');
  assert.equal((await ask(school({ a: openA, timesB: TIMES }).store, ID, at(9, 30))).open, true, 'grade3 opened it, grade4 chose nothing');
  const closedFree = { free: { every: { s1: { start: '15:00', end: '20:00', items: { [ID]: no() } } } } };
  assert.equal((await ask(school({ b: closedFree }).store, ID, at(16, 0))).open, false, 'free time: only grade4 chose, and it closed');
  const openFree = t => ({ free: { every: { s1: { start: '15:00', end: '20:00', items: { [ID]: yes(t) } } } } });
  assert.equal((await ask(school({ a: openFree(5), b: closedFree }).store, ID, at(16, 0))).open, true, 'free time: the newest choice wins, as always');
});

test('the emergency lock, settings or a class that cannot be read, no class and nobody signed in: closed', async () => {
  assert.equal((await ask(school({ settings: { siteEnabled: false } }).store, ID, at(9, 30))).reason, 'emergency');
  for (const part of ['siteSettings', 'oneLock/grade4', 'oneLockSchoolOpen', 'grade4/schedule', 'memberships']) {
    const { store } = school();
    const broken = { get: async p => { if (p.endsWith(part)) throw new Error('offline'); return store.get(p); } };
    assert.equal((await ask(broken, ID, at(9, 30))).open, false, part);
  }
  // Only the school list cannot be read: everything a teacher opened still works.
  const { store } = school({ a: { class: { every: { p1: { items: { chazara: yes() } } } } } });
  const noList = { get: async p => { if (p.endsWith('oneLockSchoolOpen')) throw new Error('offline'); return store.get(p); } };
  assert.equal((await ask(noList, 'chazara', at(9, 30))).open, true);
  assert.equal((await ask(school().store, ID, at(9, 30), 'nobody', { classId: '' })).open, false);
  await assert.rejects(statusOf(school().store, null, {}, at(9, 30), { ownerEmail: OWNER }), { code: 401 });
});

test('another school, and the switch off: no change', async () => {
  const { store } = school();
  assert.equal((await server.forClass(store, { workspaceId: 'other-school', classId: 'grade3', item: ID, now: at(9, 30) })).open, false);
  assert.deepEqual(await statusOf(school({ on: false }).store, boy(), {}, at(9, 30), { ownerEmail: OWNER }), { on: false });
});

test('only the owner changes the list; no class record is touched; taking it off closes it again', async () => {
  const a = { class: { every: { p2: { items: { [ID]: no() } } } } }, { d, store } = school({ open: null, a });
  const before = JSON.stringify(d.b3Games.workspaces[W].oneLock);
  for (const who of [teacher, { uid: 'boss', email: 'boss@example.test', email_verified: true }, boy(), null, { ...owner, email_verified: false }, { ...owner, b3StudentId: 'avi' }]) {
    await assert.rejects(save(store, who, { action: 'schoolOpen', item: ID, on: true }, at(9, 0)), { code: 403 });
  }
  for (const item of ['checkers', 'shorashim', 'davening', 'my-island', 'multiplayer-center', 'class-pointer', 'work-timer', 'lab-abcdefgh', '__proto__', 'a/b', '']) {
    await assert.rejects(save(store, owner, { action: 'schoolOpen', item, on: true }, at(9, 0)), { code: 400 }, item);
  }
  await assert.rejects(save(store, owner, { action: 'schoolOpen', item: ID }, at(9, 0)), { code: 400 });
  await save(store, owner, { action: 'schoolOpen', item: ID, on: true }, at(9, 0));
  assert.equal((await ask(store, ID, at(9, 30))).open, true);
  assert.equal((await ask(store, ID, at(10, 30))).open, false, 'the close saved before still wins');
  assert.deepEqual((await statusOf(store, teacher, { classId: 'grade3' }, at(9, 30), { ownerEmail: OWNER })).schoolOpen, [ID]);
  assert.equal(JSON.stringify(d.b3Games.workspaces[W].oneLock), before);
  await save(store, owner, { action: 'schoolOpen', item: ID, on: false }, at(9, 40));
  assert.equal((await ask(store, ID, at(9, 41))).open, false);
});

test('reusable: another tool can be added later; a tool nobody listed is never open by itself', () => {
  const can = P.ITEMS.map(i => i.id).filter(L.canStartOpen);
  assert.ok(can.includes(ID) && can.includes('halacha') && can.includes('word-bank'));
  const o = { emergency: false, classes: { c: null }, schoolOpen: { halacha: true, checkers: true, davening: true } };
  assert.deepEqual(L.openItems(o, at(9, 30)).sort(), ['class-pointer', 'halacha'], 'a game of the Arcade or Davening on the list opens nothing');
});

test('no browser can write or read the list: the database rules do not name it, and the staging copies match', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['firebase-rules.json', 'staging/database.rules.json']) assert.ok(!read(f).includes('oneLockSchoolOpen'), f);
  for (const f of ['one-lock.cjs', 'one-lock-server.cjs', 'one-lock-save-core.cjs', 'one-lock-status-core.cjs']) assert.equal(read('backend/functions-staging/' + f), read('backend/functions/' + f), f);
});
