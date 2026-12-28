'use strict';
// Teacher changes to the Chumash Chidon questions of one posuk. No Firebase or AI in here: `store` and `generate` are passed in.
//
// Where a set lives (the students' pages may read both, only the server writes):
//   posukPractice/generatedQuestions/<setKey>                        the shared set, for every class without its own
//   posukPractice/generatedQuestions/classSets/<setKey>/<classId>    one class's own set
// Server only:
//   b3Private/questionUndo/<setKey>/<all | class_<classId>>          the last changes, newest last: what each place held before
//   b3Private/questionArchive/<setKey>/<questionId>                  every replaced question, so a boy still on it can be checked
const crypto = require('node:crypto');
const ids = require('./question-id-core.js');
const { gradeByAnswerWords } = require('./answer-word-grading.cjs');

const WS = 'b3-2026', KEEP_UNDO = 10;
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const validClass = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const sharedPath = key => 'posukPractice/generatedQuestions/' + key;
const classSetsPath = key => 'posukPractice/generatedQuestions/classSets/' + key;
const undoPath = (key, classId) => 'b3Private/questionUndo/' + key + '/' + (classId ? 'class_' + classId : 'all');
const archivePath = key => 'b3Private/questionArchive/' + key;
const stamp = set => Number(set && set.generatedAt) || 0;
const itemsOf = set => (Array.isArray(set && set.items) ? set.items : Object.values((set && set.items) || {})).filter(i => i && i.question);
const newId = () => 'q' + crypto.randomBytes(8).toString('hex');
const withIds = items => items.map(i => ({ ...i, id: ids.idOf(i) }));

// The teacher asking. Boys (and passcodes) are refused. options: { ownerEmail, providers }
async function teacherOf(store, token, options) {
  if (!token || token.b3StudentId) fail(403, 'Changing questions is for teachers only.');
  if (token.email_verified !== true || !options.providers.includes(token.firebase && token.firebase.sign_in_provider)) fail(403, 'Use your teacher Google account.');
  const owner = String(token.email || '').toLowerCase() === options.ownerEmail;
  const [admin, teacher] = await Promise.all([store.get('b3Games/admins/' + token.uid), store.get('b3Games/workspaces/' + WS + '/teachers/' + token.uid)]);
  const isAdmin = owner || !!(admin && admin.active !== false);
  if (!isAdmin && !(teacher && teacher.active === true)) fail(403, 'This account cannot change questions.');
  return { uid: token.uid, owner, isAdmin, teacher };
}
// Class scope: a class of this teacher. All classes: the owner only.
async function scopeOf(store, who, body) {
  if (body.scope === 'all') {
    if (!who.owner) fail(403, 'Only the owner can change the questions for all classes.');
    return '';
  }
  if (body.scope !== 'class') fail(400, 'Choose which class the questions are for.');
  if (!validClass(body.classId)) fail(400, 'Choose a class first.');
  const root = 'b3Games/workspaces/' + WS + '/classes/' + body.classId;
  const cls = await store.get(root);
  if (!cls || cls.active === false) fail(404, 'This class is not available.');
  const mine = (who.teacher && who.teacher.classIds && who.teacher.classIds[body.classId] === true) || (cls.teacherIds && cls.teacherIds[who.uid] === true);
  if (!who.isAdmin && !mine) fail(403, 'You are not a teacher of this class.');
  return body.classId;
}

const undoList = value => (Array.isArray(value) ? value : Object.values(value || {})).filter(Boolean);
// The newest change can be undone only while the place it changed still holds that change.
function undoable(list, current) {
  const last = list[list.length - 1];
  return last && last.places && last.places[0].after === stamp(current) ? last : null;
}

// Saves `writes` ([{ path, value, now: what is there now }]) in one step, with the undo copy and the archive of what is replaced.
async function commit(store, { key, classId, action, uid, writes, at }) {
  const list = undoList(await store.get(undoPath(key, classId)));
  const updates = {};
  for (const w of writes) {
    updates[w.path] = w.value;
    if (w.path.startsWith('b3Private/')) continue;
    const kept = new Set(itemsOf(w.value).map(ids.idOf));
    for (const item of itemsOf(w.now)) if (!kept.has(ids.idOf(item))) updates[archivePath(key) + '/' + ids.idOf(item)] = { ...item, id: ids.idOf(item) };
  }
  list.push({ at, by: uid, action, places: writes.map(w => ({ path: w.path, after: stamp(w.value), before: w.now || null })) });
  updates[undoPath(key, classId)] = list.slice(-KEEP_UNDO);
  await store.update(updates);
}

// deps: { store: { get(path), update({path: value}) }, generate(body, { avoidQuestions }), cacheKey(body), ownerEmail, providers, now }
async function teacherAction(deps, token, body) {
  const { store } = deps, key = body.setKey;
  const who = await teacherOf(store, token, deps);
  if (body.action === 'state') {   // what the page may show; changes nothing
    const classId = validClass(body.classId) ? await scopeOf(store, who, { scope: 'class', classId: body.classId }) : '';
    const read = async id => {
      const [set, list] = await Promise.all([store.get(id ? classSetsPath(key) + '/' + id : sharedPath(key)), store.get(undoPath(key, id))]);
      const last = undoable(undoList(list), set);
      return { set, undo: last ? { action: last.action, at: last.at } : null };
    };
    const [mine, all] = await Promise.all([classId ? read(classId) : null, who.owner ? read('') : null]);
    return { ok: true, owner: who.owner, ownSet: !!(mine && mine.set), undoClass: mine && mine.undo, undoAll: all && all.undo };
  }

  const classId = await scopeOf(store, who, body);
  const place = classId ? classSetsPath(key) + '/' + classId : sharedPath(key);

  if (body.action === 'undo') {
    const list = undoList(await store.get(undoPath(key, classId)));
    const last = undoable(list, await store.get(place));
    if (!last) fail(409, 'There is nothing to undo here, or the questions were changed again since.');
    const updates = { [undoPath(key, classId)]: list.length > 1 ? list.slice(0, -1) : null };
    for (const p of last.places) {
      const now = await store.get(p.path);
      if (stamp(now) !== p.after) continue;   // a class changed its own questions after this: leave them
      updates[p.path] = p.before || null;
      if (p.path.startsWith('b3Private/')) continue;
      const back = new Set(itemsOf(p.before).map(ids.idOf));
      for (const item of itemsOf(now)) if (!back.has(ids.idOf(item))) updates[archivePath(key) + '/' + ids.idOf(item)] = { ...item, id: ids.idOf(item) };
    }
    await store.update(updates);
    return { ok: true, undone: last.action };
  }
  if (body.action !== 'new' && body.action !== 'redo') fail(400, 'Unknown action.');

  // The generator's own fields only, so the shared private copy is found by the same key as a boy's request.
  const ask = {};
  for (const f of ['posukText', 'posukTranslation', 'classroomReferenceTranslation', 'sefer', 'perekNum', 'posukNum', 'questionLimit']) if (body[f] !== undefined) ask[f] = body[f];
  const load = async () => {
    const [shared, sets] = await Promise.all([store.get(sharedPath(key)), store.get(classSetsPath(key))]);
    return { shared, sets: sets || {} };
  };
  const shownIn = d => (classId && d.sets[classId]) || d.shared;
  const before = await load(), old = itemsOf(shownIn(before));
  const isIt = item => ids.idOf(item) === body.questionId;
  if (body.action === 'redo' && !old.some(isIt)) fail(409, 'This question was already changed. Refresh the page and try again.');

  const made = await deps.generate(body.action === 'redo' ? { ...ask, questionLimit: 3 } : ask, { avoidQuestions: body.action === 'redo' ? old.map(i => i.question) : [] });
  if (made.status !== 200) fail(made.status, (made.body && made.body.error) || 'Could not make new questions.');
  let fresh = made.body.items.map(i => ({ ...i, id: newId() }));
  if (body.action === 'redo') {
    const had = new Set(old.map(i => ids.textId(i.question)));
    fresh = fresh.filter(i => !had.has(ids.textId(i.question))).slice(0, 1);
    if (!fresh.length) fail(422, 'No different question could be made for this posuk. The old one was kept.');
  }

  // Making questions takes a while: if someone else changed the set meanwhile, keep theirs.
  const now = await load();
  if (stamp(shownIn(now)) !== stamp(shownIn(before))) fail(409, 'Someone else just changed these questions. Refresh the page to see them.');
  const at = deps.now ? deps.now() : Date.now();
  const swap = set => ({ items: withIds(itemsOf(set)).map(i => isIt(i) ? fresh[0] : i), generatedAt: at, changedBy: who.uid });
  const next = body.action === 'redo' ? swap(shownIn(now)) : { items: fresh, generatedAt: at, changedBy: who.uid };
  const writes = [{ path: place, value: next, now: classId ? now.sets[classId] : now.shared }];
  if (!classId) {
    // All classes: a class with its own set follows too (New: it goes back to the shared set. Redo: the same question is replaced there).
    for (const [id, set] of Object.entries(now.sets)) {
      if (body.action === 'new') writes.push({ path: classSetsPath(key) + '/' + id, value: null, now: set });
      else if (itemsOf(set).some(isIt)) writes.push({ path: classSetsPath(key) + '/' + id, value: swap(set), now: set });
    }
    const cache = 'b3Private/paidApiCache/generateComprehensionQuestions/' + deps.cacheKey(ask);
    writes.push({ path: cache, value: { value: { items: next.items }, generatedAt: at }, now: await store.get(cache) });
  }
  await commit(store, { key, classId, action: body.action, uid: who.uid, writes, at });
  return { ok: true, items: next.items, generatedAt: at, scope: classId ? 'class' : 'all', newQuestionId: body.action === 'redo' ? fresh[0].id : null };
}

// A boy's tapped words, checked against the question he actually saw (also when it was replaced while he was answering). No AI.
async function checkAnswer(store, body) {
  const id = String(body.questionId || ''), key = body.setKey;
  if (!ids.VALID.test(id)) fail(400, 'Unknown question.');
  const words = String(body.posukText || '').trim().split(/\s+/).filter(Boolean), picked = body.selectionIndices;
  if (!words.length || !Array.isArray(picked) || !picked.length || picked.some(i => !Number.isInteger(i) || i < 0 || i >= words.length)) fail(400, 'Invalid selection.');
  const find = set => itemsOf(set).find(i => ids.idOf(i) === id);
  const item = (validClass(body.classId) && find(await store.get(classSetsPath(key) + '/' + body.classId))) ||
    find(await store.get(sharedPath(key))) || await store.get(archivePath(key) + '/' + id);
  const g = item && gradeByAnswerWords(picked, item.answerWordSets, words.length);
  if (!g) fail(404, 'This question was not found.');
  return { verdict: g.verdict, feedback: g.feedback, credit: g.credit, partial: g.partial, answerWordSets: g.answerWordSets,
    transcript: [...new Set(picked)].sort((a, b) => a - b).map(i => words[i]).join(' '), gradingVersion: 'semantic-v1', gradedBy: 'answer-words' };
}

module.exports = { teacherAction, checkAnswer };
