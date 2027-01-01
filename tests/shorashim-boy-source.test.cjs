'use strict';
// Shorashim: the teacher may put one boy (or a few) on other words than the class (owner 2026-12-29, issue 1631). The class and the other boys never notice, and nothing of the boy's record changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Src = require('../shorashim/revamp/source.js');
const E = require('../shorashim/revamp/engine.js');
const L = require('../shorashim/revamp/lists.js');
const vocab = require('../shorashim/revamp/bank.json');
const read = f => fs.readFileSync('shorashim/revamp/' + f, 'utf8').replace(/\r\n/g, '\n');
const T = 1767000000000, H = 3600000, A = 'test_student_alef', B = 'Test_Student-2';
const put = (stored, ...list) => ({ words: Object.assign({}, (stored || {}).words, ...list.map(e => ({ [e.id]: e.word }))) });
const go = (c, to, at) => { const e = Src.entry(c.settings.listKey || 'vocab1', to, at, c.settings.updatedAt); return { settings: { listKey: to, updatedAt: at }, log: put(c.log, e) }; };
const on = (c, stored, id) => Src.forBoy({ settings: c.settings, log: c.log, mine: Src.readBoy(stored, id) });
const cls = key => ({ settings: { listKey: key, updatedAt: T - 100 * H }, log: null });

test('one boy gets other words; the class and another boy stay; a class switch does not move him; clearing puts him on the class list of that day', () => {
  let c = cls('vocab1'), s = null; assert.deepEqual([on(c, s, A).key, on(c, s, A).own], ['vocab1', false]);
  s = put(s, Src.boyEntry(A, 'c-perek12', T)); assert.deepEqual([on(c, s, A).key, on(c, s, A).own], ['c-perek12', true]); assert.deepEqual([on(c, s, B).key, on(c, s, B).own], ['vocab1', false]);
  c = go(c, 'c-perek30', T + H); assert.equal(on(c, s, A).key, 'c-perek12'); assert.equal(on(c, s, B).key, 'c-perek30');
  s = put(s, Src.boyEntry(A, 'c-mylist1234', T + 2 * H)); assert.equal(on(c, s, A).key, 'c-mylist1234');
  s = put(s, Src.boyEntry(A, Src.CLASS, T + 3 * H)); assert.deepEqual([on(c, s, A).key, on(c, s, A).own], ['c-perek30', false]);
  c = go(c, 'vocab1', T + 4 * H); assert.equal(on(c, s, A).key, 'vocab1', 'and he follows the class again');
});

test('chosen on purpose the same as the class: he still stays on it when the class changes', () => {
  let c = cls('vocab1'); const s = put(null, Src.boyEntry(A, 'vocab1', T)); assert.equal(on(c, s, A).own, true);
  c = go(c, 'c-perek5', T + H); assert.deepEqual([on(c, s, A).key, on(c, s, B).key], ['vocab1', 'c-perek5']);
});

test('his saved level counts on the list he got it on, through his own switches and the class\'s, and his record is never changed', () => {
  const data = { profile: { start: 21, startBy: 'test', placedAt: T, theme: 'sky' }, points: { total: 480, unlocked: { 'badge:m5': T } }, words: {} }, before = JSON.stringify(data);
  let c = cls('vocab1'), s = null; const see = () => { const f = on(c, s, A); return Src.view({ data, settings: c.settings, log: c.log, key: f.key, events: f.events }); };
  assert.equal(see().own, true);
  s = put(s, Src.boyEntry(A, 'c-perek12', T + H)); let v = see(); assert.deepEqual([v.own, v.keep, v.profile.start, v.profile.theme], [false, true, 1, 'sky']); assert.ok(v.unlocked['badge:m5']);
  c = go(c, 'c-perek30', T + 2 * H); s = put(s, Src.boyEntry(A, 'vocab1', T + 3 * H)); assert.equal(see().own, true, 'back on the path by himself: his level is there');
  s = put(s, Src.boyEntry(A, Src.CLASS, T + 4 * H)); assert.equal(see().own, false); c = go(c, 'vocab1', T + 5 * H); assert.equal(see().own, true);
  assert.equal(JSON.stringify(data), before);
  assert.equal(E.resolvePlacement(see().profile, see().teacher, L.halves(vocab), see().unlocked).needTest, false, 'nobody is asked for a word check');
});

test('without a choice of his own everything is exactly as before', () => {
  let c = cls('vocab1'); for (const [i, k] of ['c-perek12', 'c-mylist1234', 'vocab1'].entries()) { c = go(c, k, T + i * H); const f = on(c, null, A); assert.deepEqual(f.events, Src.readLog(c.log, c.settings)); assert.equal(f.key, k); }
  const data = { profile: { start: 9, startBy: 'test', placedAt: T + 1.5 * H } }; const f = on(c, null, A);
  assert.deepEqual(Src.view({ data, settings: c.settings, log: c.log, key: f.key, events: f.events }), Src.view({ data, settings: c.settings, log: c.log }));
});

test('what is saved fits the live rules, holds no student number, and is different for every boy', () => {
  const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8')).rules.shorashimPath.$workspaceId.$classId, e = Src.boyEntry(A, 'c-' + 'a'.repeat(38), T);
  assert.match(e.id, /^[a-z0-9-]{3,40}$/); assert.ok(e.word.en.length <= 80); assert.deepEqual(Object.keys(e.word).sort(), ['en', 'he', 'o']); assert.match(Src.BOYS_ID, /^c-[a-z0-9]{3,38}$/);
  assert.ok(rules.lists.$listId['.validate'].includes('^c-[a-z0-9]{3,38}$')); assert.ok(!JSON.stringify(e).includes(A));
  assert.doesNotMatch(rules.lists['.write'], /b3StudentId/, 'a boy cannot write here'); assert.match(rules.students.$studentId['.write'], /b3StudentId/, 'and he can write in his own record: that is why it is not kept there');
  const tags = new Set(); for (let i = 0; i < 5000; i++) tags.add(Src.boyTag('student_' + i)); assert.equal(tags.size, 5000); assert.equal(Src.boyTag(A).length, 25);
});

test('damaged or made-up lines are left out, and a line of another boy is never his', () => {
  const tag = Src.boyTag(A), bad = { words: { [tag + '1']: { en: 'booklet ' + T }, [tag + '2']: { en: 'c-perek51 ' + T }, [tag + '3']: { en: 'c-sourcelog ' + T }, [tag + '4']: { en: 'c-perek5' }, [tag + '5']: null, [Src.boyTag(B) + 'x']: { en: 'c-perek5 ' + T } } };
  assert.deepEqual(Src.readBoy(bad, A), []); assert.deepEqual(Src.readBoy(null, A), []); assert.equal(Src.readBoy(bad, B).length, 1);
  for (const k of ['', 'booklet', 'c-perek0', Src.LOG_ID, Src.BOYS_ID, 'perek 5']) assert.throws(() => Src.boyEntry(A, k, T), k); assert.throws(() => Src.boyTag(''));
});

test('the teacher\'s save adds lines beside the lists, all in one step: no boy\'s record and not the class\'s choice', async () => {
  let wrote = null; const sb = { window: {} }; require('node:vm').runInNewContext(read('store.js'), Object.assign(sb, { Intl, Date, Object, Promise, Number, String }));
  await sb.window.ShorashimStore.writeBoySources({ ref: () => ({ update: v => { wrote = v; return Promise.resolve(); } }) }, 'ws', 'c1', { listId: Src.BOYS_ID, at: T, entries: [A, B].map(x => Src.boyEntry(x, 'c-perek12', T)) });
  const keys = Object.keys(wrote); assert.equal(keys.length, 4); keys.forEach(k => assert.match(k, /^shorashimPath\/ws\/c1\/lists\/c-boysources\/(name|updatedAt|words\/b-[a-z0-9]{22}-[a-z0-9]+)$/));
});

test('the pages: a boy has no chooser, the teacher never sees it as a list, a teacher demo stays on the class\'s words, and an unreadable choice is never guessed', () => {
  const app = read('app.js'), t = read('teacher.js'), tl = read('teacher-lists.js');
  assert.doesNotMatch(app, /writeBoySources|boyEntry/); assert.ok(t.indexOf('delete custom[Src.BOYS_ID]') < t.indexOf('L.activeFor(')); assert.match(app, /st\.demo \? \[\] : Src\.readBoy/);
  assert.match(app, /await Promise\.all\(\[S\.readSettings\([^\n]*boysOf\(\)\]\)/); assert.doesNotMatch(app, /boysOf\(\)\.catch/); assert.doesNotMatch(tl, /writeTeacherNote|\/students\//); assert.match(tl, /usedBy\(id\)/);
});
