'use strict';
// Teacher changes to the Chumash Chidon questions: new set, redo one question, undo; own class only, all classes for the owner.
// Firebase and the AI are stand-ins.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { teacherAction, checkAnswer } = require('../backend/functions/chumash-question-sets-core.cjs');
const { parseIndex } = require('../scripts/plan-live-functions.cjs');

const KEY = 'Vayeira_18_2_phrases_v7';
const SHARED = 'posukPractice/generatedQuestions/' + KEY, SETS = 'posukPractice/generatedQuestions/classSets/' + KEY;
const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const OWNER = { uid: 'own', email: 'owner@x.test', ...google }, TEACHER = { uid: 't1', email: 't1@x.test', ...google };
const POSUK = 'ויבאו שני המלאכים סדמה בערב';
const Q = (question, words, id) => ({ ...(id ? { id } : {}), question, expectedAnswer: 'a', sourceFact: 'f', answerHebrewPhrases: ['x'], answerWordSets: [words] });

function setup() {
  const db = {};
  const at = p => p.split('/');
  const get = p => { let v = db; for (const k of at(p)) v = v == null ? undefined : v[k]; return v == null ? null : JSON.parse(JSON.stringify(v)); };
  const put = (p, value) => {
    const keys = at(p), last = keys.pop(); let v = db;
    for (const k of keys) v = v[k] = v[k] && typeof v[k] === 'object' ? v[k] : {};
    if (value == null) delete v[last]; else v[last] = JSON.parse(JSON.stringify(value));
  };
  put('b3Games/workspaces/b3-2026/teachers/t1', { active: true, classIds: { c1: true } });
  put('b3Games/workspaces/b3-2026/classes', { c1: { active: true }, c2: { active: true } });
  put(SHARED, { items: [Q('Old one?', [0]), Q('Old two?', [1, 2])], generatedAt: 1 });
  let clock = 100, made = [];
  const deps = {
    store: { get: async p => get(p), update: async u => Object.entries(u).forEach(([p, v]) => put(p, v)) },
    ownerEmail: 'owner@x.test', providers: ['google.com'], cacheKey: () => 'hash', now: () => ++clock,
    generate: async (ask, opts) => { made.push(opts); return deps.next ? deps.next() : { status: 200, body: { items: [Q('Fresh ' + made.length + 'a?', [3]), Q('Fresh ' + made.length + 'b?', [4])] } }; }
  };
  const act = (token, body) => teacherAction(deps, token, { setKey: KEY, posukText: POSUK, posukTranslation: 'They came.', ...body });
  const texts = p => (get(p)?.items || []).map(i => i.question);
  return { deps, get, put, act, texts, made };
}
const refused = (promise, code) => assert.rejects(promise, e => e.code === code);
const C1 = { scope: 'class', classId: 'c1' }, C2 = { scope: 'class', classId: 'c2' }, ALL = { scope: 'all' };

test('boys, other sign-ins and strangers are refused, and no AI is used', async () => {
  const x = setup();
  await refused(x.act(null, { action: 'new', ...C1 }), 403);
  await refused(x.act({ b3StudentId: 's1' }, { action: 'new', ...C1 }), 403);
  await refused(x.act({ ...TEACHER, firebase: { sign_in_provider: 'password' } }, { action: 'new', ...C1 }), 403);
  await refused(x.act({ ...TEACHER, uid: 'nobody' }, { action: 'new', ...C1 }), 403);
  assert.equal(x.made.length, 0);
});
test('a teacher changes only their own class; "all classes" is only for the owner', async () => {
  const x = setup();
  await refused(x.act(TEACHER, { action: 'new', ...ALL }), 403);
  await refused(x.act(TEACHER, { action: 'new', ...C2 }), 403);
  await refused(x.act(TEACHER, { action: 'new' }), 400);
  assert.equal(x.made.length, 0);
  const r = await x.act(TEACHER, { action: 'new', ...C1 });
  assert.equal(r.scope, 'class');
  assert.deepEqual(x.texts(SETS + '/c1'), ['Fresh 1a?', 'Fresh 1b?']);
  assert.deepEqual(x.texts(SHARED), ['Old one?', 'Old two?']);
  assert.equal(x.get(SETS + '/c2'), null);
  assert.equal(x.get('b3Private/paidApiCache'), null);
  const all = x.get(SETS + '/c1').items.map(i => i.id);
  assert.ok(all.every(id => /^q[0-9a-f]{16}$/.test(id)) && new Set(all).size === 2);
});
test('Redo replaces one question, in its place, and keeps the others', async () => {
  const x = setup();
  const id = require('../shared/question-id-core.js').textId('Old two?');
  const r = await x.act(TEACHER, { action: 'redo', questionId: id, ...C1 });
  assert.deepEqual(x.texts(SETS + '/c1'), ['Old one?', 'Fresh 1a?']);
  assert.equal(x.get(SETS + '/c1').items[1].id, r.newQuestionId);
  assert.deepEqual(x.made[0].avoidQuestions, ['Old one?', 'Old two?']);
  assert.deepEqual(x.texts(SHARED), ['Old one?', 'Old two?']);
  await refused(x.act(TEACHER, { action: 'redo', questionId: id, ...C1 }), 409);
});
test('Redo never gives the same question back', async () => {
  const x = setup();
  x.deps.next = () => ({ status: 200, body: { items: [Q('old ONE?', [0])] } });
  await refused(x.act(TEACHER, { action: 'redo', questionId: require('../shared/question-id-core.js').textId('Old one?'), ...C1 }), 422);
  assert.equal(x.get(SETS), null);
});
test('Undo goes back one change at a time, to the shared questions', async () => {
  const x = setup();
  await x.act(TEACHER, { action: 'new', ...C1 });
  await x.act(TEACHER, { action: 'redo', questionId: x.get(SETS + '/c1').items[0].id, ...C1 });
  assert.deepEqual(x.texts(SETS + '/c1'), ['Fresh 2a?', 'Fresh 1b?']);
  assert.equal((await x.act(TEACHER, { action: 'state', classId: 'c1' })).undoClass.action, 'redo');
  await x.act(TEACHER, { action: 'undo', ...C1 });
  assert.deepEqual(x.texts(SETS + '/c1'), ['Fresh 1a?', 'Fresh 1b?']);
  await x.act(TEACHER, { action: 'undo', ...C1 });
  assert.equal(x.get(SETS + '/c1'), null);
  assert.equal((await x.act(TEACHER, { action: 'state', classId: 'c1' })).undoClass, null);
  await refused(x.act(TEACHER, { action: 'undo', ...C1 }), 409);
});
test('the owner changes every class at once, and Undo puts back each class as it was', async () => {
  const x = setup();
  await x.act(TEACHER, { action: 'new', ...C1 });
  await x.act(OWNER, { action: 'new', ...ALL });
  assert.deepEqual(x.texts(SHARED), ['Fresh 2a?', 'Fresh 2b?']);
  assert.equal(x.get(SETS + '/c1'), null);
  assert.equal(x.get('b3Private/paidApiCache/generateComprehensionQuestions/hash').value.items[0].question, 'Fresh 2a?');
  await refused(x.act(TEACHER, { action: 'undo', ...C1 }), 409);   // the class's own change is no longer what the boys see
  await x.act(OWNER, { action: 'undo', ...ALL });
  assert.deepEqual(x.texts(SHARED), ['Old one?', 'Old two?']);
  assert.deepEqual(x.texts(SETS + '/c1'), ['Fresh 1a?', 'Fresh 1b?']);
  assert.equal(x.get('b3Private/paidApiCache/generateComprehensionQuestions/hash'), null);
});
test('Undo for all classes leaves a class that changed its questions afterwards', async () => {
  const x = setup();
  await x.act(TEACHER, { action: 'new', ...C1 });
  await x.act(OWNER, { action: 'new', ...ALL });
  await x.act(TEACHER, { action: 'new', ...C1 });
  await x.act(OWNER, { action: 'undo', ...ALL });
  assert.deepEqual(x.texts(SETS + '/c1'), ['Fresh 3a?', 'Fresh 3b?']);
});
test('a failed AI run, or someone else changing the set meanwhile, keeps what is saved', async () => {
  const x = setup();
  x.deps.next = () => ({ status: 422, body: { error: 'No verified questions were produced. Please retry.' } });
  await refused(x.act(TEACHER, { action: 'new', ...C1 }), 422);
  assert.equal(x.get(SETS), null);
  x.deps.next = () => { x.put(SETS + '/c1', { items: [Q('Theirs?', [0])], generatedAt: 50 }); return { status: 200, body: { items: [Q('Mine?', [0])] } }; };
  await refused(x.act(TEACHER, { action: 'new', ...C1 }), 409);
  assert.deepEqual(x.texts(SETS + '/c1'), ['Theirs?']);
});
test('a boy who is still on a replaced question has it checked against that question, with no AI', async () => {
  const x = setup();
  await x.act(TEACHER, { action: 'new', ...C1 });
  const old = x.get(SETS + '/c1').items[0];
  await x.act(TEACHER, { action: 'new', ...C1 });
  const ask = picked => checkAnswer(x.deps.store, { setKey: KEY, classId: 'c1', questionId: old.id, posukText: POSUK, selectionIndices: picked });
  assert.equal((await ask([3])).verdict, 'correct');
  assert.equal((await ask([0])).verdict, 'incorrect');
  await refused(ask([99]), 400);
  await refused(checkAnswer(x.deps.store, { setKey: KEY, questionId: 'q0000000000000000', posukText: POSUK, selectionIndices: [0] }), 404);
});
test('the live function ships by itself after a merge, and an out-of-date page is told to refresh', () => {
  const entry = parseIndex(fs.readFileSync('backend/functions/index.js', 'utf8')).entries.find(e => e.name === 'regenerateComprehensionQuestions');
  assert.equal(entry.module, 'chumash-question-sets');
  const source = fs.readFileSync('backend/functions/chumash-question-sets.js', 'utf8');
  assert.match(source, /!body\.setKey && body\.questionCacheKey\) return res\.status\(409\)/);
  // The page never sends the old field to this function: the version before this one would replace the questions of every class.
  const page = fs.readFileSync('record_pesukim/student.html', 'utf8');
  const tools = page.slice(page.indexOf('/* Teachers only (the page in Teacher Preview'));
  assert.match(tools, /setKey: generatedQuestionCacheKey\(part\)/);
  assert.doesNotMatch(tools, /questionCacheKey/);
});
