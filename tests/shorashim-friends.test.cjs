'use strict';
// Shorashim "Play with Friends" (issue 1637): the questions come only from words every starting boy learned, they are fixed once the race starts, and the teacher's switch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');

const core = require('../backend/functions/shorashim-friends-core.cjs');
const words = require('../backend/functions/shorashim-friends-words.json');
const F = require('../shorashim/revamp/friends.js');
// the function's file needs the Firebase packages only to be deployed: here they are stand-ins
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === 'firebase-admin') return { apps: [1], database: () => null };
  if (name === 'firebase-functions/v2/https') return { onCall: (_, fn) => fn, HttpsError: class extends Error { constructor(code, m) { super(m); this.code = code; } } };
  if (name === './multiplayer-games.js') return { _test: { authorizeActor: async () => { throw new Error('not here'); } } };
  return load.call(this, name, ...rest);
};
const { start } = require('../backend/functions/shorashim-friends.js')._test;
const callable = require('../backend/functions/shorashim-friends.js').shorashimFriendsStart;
Module._load = load;

const seeded = () => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
// 24 built-in words that really mean different things
const parts = en => String(en).toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9']+/).filter(w => w && !['the', 'a', 'an', 'to', 'of', 'and', 'or', 'be'].includes(w));
const ids = [], used = new Set(), aliased = new Set(Object.values(words.same));
for (const id of Object.keys(words.words)) {
  const [he, en] = words.words[id], p = parts(en), h = he.replace(/[\u0591-\u05c7]/g, ''); if (words.same[id] || aliased.has(id) || !p.length || used.has(h) || p.some(w => used.has(w))) continue;
  ids.push(id); used.add(h); p.forEach(w => used.add(w)); if (ids.length === 24) break;
}
const know = list => Object.fromEntries(list.map(id => [id, { s: 'mastered' }]));
const en = id => words.words[id][1];

const WS = 'b3-2026', C = 'multiplayerCenter/workspaces/b3-2026/';
function fakeDb(tree) {
  const at = p => p.split('/').reduce((o, k) => (o == null ? null : o[k] ?? null), tree), copy = v => (v == null ? null : JSON.parse(JSON.stringify(v))), reads = [];
  const put = (p, v) => { const k = p.split('/'), last = k.pop(); let o = tree; k.forEach(x => { o = o[x] ||= {}; }); o[last] = v; };
  return { tree, reads, writes: [], put, before: null, ref(p) { const self = this; return {
    get: async () => { reads.push(p); return { val: () => copy(at(p)) }; },
    transaction: async fn => { if (self.before) { const b = self.before; self.before = null; b(); } fn(null); const next = fn(copy(at(p))); if (next === undefined) return { committed: false, snapshot: { val: () => copy(at(p)) } }; self.writes.push(p); put(p, copy(next)); return { committed: true, snapshot: { val: () => copy(next) } }; } }; } };
}
function school(learned, more = {}) {   // learned = { boy: [word ids] } in class alpha, all of them waiting in room 1234, the first is the host
  const boys = Object.keys(learned), tree = {};
  const db = fakeDb(tree);
  boys.forEach(b => { db.put(`b3Games/workspaces/${WS}/classes/alpha/members/${b}`, { active: true }); db.put(`shorashimPath/${WS}/alpha/students/${b}/words`, know(learned[b])); });
  db.put(C + 'classes/alpha/games/shorashim/rooms/1234', { host: boys[0], state: 'lobby', players: Object.fromEntries(boys.map(b => [b, { name: b, score: 0, q: 0 }])) });
  Object.entries(more).forEach(([p, v]) => db.put(p, v));
  return db;
}
const actor = (id = 'avi', o = {}) => ({ workspaceId: WS, classId: 'alpha', participantId: id, actorRole: 'student', scope: 'classes/alpha', lobbyClassIds: ['alpha'], ...o });
const room = db => db.tree.multiplayerCenter.workspaces[WS].classes.alpha.games.shorashim.rooms['1234'];

test('only words every boy learned are asked, also as wrong answers (2 boys and 3 boys)', async () => {
  for (const learned of [{ avi: ids.slice(0, 12), ben: ids.slice(6, 20) }, { avi: ids.slice(0, 14), ben: ids.slice(4, 18), chaim: ids.slice(6, 24) }]) {
    const db = school(learned), all = Object.values(learned), both = ids.filter(id => all.every(l => l.includes(id))).map(en);
    assert.deepEqual(await start(db, actor(), '1234', seeded()), { ok: true });
    const r = room(db); assert.equal(r.state, 'playing'); assert.ok(r.startedAt > 0); assert.equal(r.questions.length, Math.min(10, both.length));
    for (const q of r.questions) { assert.equal(q.choices.length, 4); assert.equal(new Set(q.choices).size, 4); assert.ok(q.choices.includes(q.answer)); q.choices.forEach(c => assert.ok(both.includes(c), c + ' was learned by everybody')); assert.match(q.big, /[\u05d0-\u05ea]/); }
    assert.deepEqual(db.writes, [C + 'classes/alpha/games/shorashim/rooms/1234'], 'nothing is written but the room');
  }
});

test('a word still being learned does not count', () => {
  const m = core.learned({ [ids[0]]: { s: 'mastered' }, [ids[1]]: { s: 'learning' }, [ids[2]]: { s: 'needs' }, 'no-such-word': { s: 'mastered' } }, words, null);
  assert.deepEqual([...m.values()].map(w => w.en), [en(ids[0])]);
});

test('the same word learned on another list is the same word', () => {
  const [other, main] = Object.entries(words.same).find(([o]) => words.words[o]);
  assert.deepEqual([...core.learned(know([other]), words, null).keys()], [...core.learned(know([main]), words, null).keys()]);
  // a teacher's own list: his typed word has another id, and may have no nekudos
  const typed = { 'x-1': { he: words.words[ids[0]][0].replace(/[\u0591-\u05c7]/g, ''), en: en(ids[0]).toUpperCase() } };
  assert.equal(core.shared([core.learned(know(['x-1']), words, typed), core.learned(know([ids[0]]), words, null)]).length, 1);
});

test('fewer than 4 different meanings in common: no race, a clear message, and nobody learns whose words are missing', async () => {
  const db = school({ avi: ids.slice(0, 12), ben: ids.slice(9, 20) }), was = JSON.stringify(room(db)), res = await start(db, actor(), '1234', seeded());
  assert.deepEqual(res, { ok: false, reason: 'few' }); assert.equal(JSON.stringify(room(db)), was); assert.match(F.why(res), /everybody here has learned.*ask your teacher/);
  assert.equal(core.questions([{ he: 'א', en: 'go' }, { he: 'ב', en: 'to go' }, { he: 'ג', en: 'go (away)' }, { he: 'ד', en: 'come' }, { he: 'ה', en: 'sit' }]).length, 0, 'three words for "go" are one meaning');
});

test('pressed twice, or a boy joins after the start: the questions never change', async () => {
  const db = school({ avi: ids.slice(0, 12), ben: ids.slice(0, 12) });
  await start(db, actor(), '1234', seeded()); const was = JSON.stringify(room(db).questions), at = room(db).startedAt;
  room(db).players.late = { name: 'late', score: 0, q: 0 }; room(db).players.ben.left = true;
  assert.deepEqual(await start(db, actor(), '1234', () => 0.3), { ok: true });
  assert.equal(JSON.stringify(room(db).questions), was); assert.equal(room(db).startedAt, at);
});

test('a boy who comes in while it is starting is counted; one who left is not', async () => {
  const db = school({ avi: ids.slice(0, 16), ben: ids.slice(0, 16), chaim: ids.slice(8, 16), dovid: ids.slice(20, 24) });
  delete room(db).players.chaim; room(db).players.dovid.left = true;
  db.before = () => { room(db).players.chaim = { name: 'chaim' }; };
  assert.deepEqual(await start(db, actor(), '1234', seeded()), { ok: true });
  const ok = ids.slice(8, 16).map(en); room(db).questions.forEach(q => q.choices.forEach(c => assert.ok(ok.includes(c))));
});

test('only the host, only boys of the class, and never alone', async () => {
  const db = school({ avi: ids.slice(0, 12), ben: ids.slice(0, 12) });
  assert.equal((await start(db, actor('ben'), '1234', seeded())).reason, 'gone'); assert.equal((await start(db, actor(), '9999', seeded())).reason, 'gone');
  room(db).players.stranger = { name: 'x' };   // put in by hand: not a boy of this class
  assert.deepEqual(await start(db, actor(), '1234', seeded()), { ok: true }); assert.equal(room(db).players.stranger.left, true);
  assert.ok(!db.reads.some(p => p.includes('/students/stranger/')), 'his words are not read');
  const alone = school({ avi: ids.slice(0, 12), ben: ids.slice(0, 12) }); room(alone).players.ben.left = true;
  assert.equal((await start(alone, actor(), '1234', seeded())).reason, 'players');
});

test('the switch: off refuses the race; another class and an unset switch are not touched', async () => {
  const boys = { avi: ids.slice(0, 12), ben: ids.slice(0, 12) };
  assert.equal((await start(school(boys, { [F.switchPath(WS, 'alpha')]: false }), actor(), '1234', seeded())).reason, 'off');
  assert.equal((await start(school(boys, { [F.switchPath(WS, 'beta')]: false }), actor(), '1234', seeded())).ok, true);
  assert.equal((await start(school(boys, { [F.switchPath(WS, 'alpha')]: true }), actor(), '1234', seeded())).ok, true);
});

test('linked classes: each boy counts with his own class, and a class that is off stays out', async () => {
  const make = more => { const db = school({ avi: ids.slice(0, 12) }, { [`b3Games/workspaces/${WS}/classes/beta/members/gad`]: { active: true }, [`shorashimPath/${WS}/beta/students/gad/words`]: know(ids.slice(4, 16)),
    [C + 'lobbies/L1/games/shorashim/rooms/1234']: { host: 'avi', state: 'lobby', players: { avi: { name: 'a' }, gad: { name: 'g' } } }, ...more }); return db; };
  const who = actor('avi', { scope: 'lobbies/L1', lobbyClassIds: ['alpha', 'beta'] }), ok = ids.slice(4, 12).map(en), db = make({});
  assert.deepEqual(await start(db, who, '1234', seeded()), { ok: true });
  db.tree.multiplayerCenter.workspaces[WS].lobbies.L1.games.shorashim.rooms['1234'].questions.forEach(q => assert.ok(ok.includes(q.answer)));
  assert.equal((await start(make({ [F.switchPath(WS, 'beta')]: false }), who, '1234', seeded())).reason, 'players');
});

test('a bad room number is refused before anything is read', async () => { for (const r of ['', '12', '../x', '12345']) await assert.rejects(callable({ data: { room: r } }), /could not be found/); });

test('watch: on when nothing is saved, off only for false, and it can be stopped', () => {
  let cb, off = 0; const seen = [], db = { ref: p => ({ p, on: (_, f) => (cb = f), off: () => off++ }) }, stop = F.watch(db, WS, 'alpha', v => seen.push(v));
  [null, false, true].forEach(v => cb({ val: () => v })); stop();
  assert.deepEqual(seen, [true, false, true]); assert.equal(off, 1);
});

test('the word file is up to date, and staging has the same code as live', () => {
  const b = require('../scripts/shorashim-revamp/build-friends-words.cjs'), lf = s => s.replace(/\r\n/g, '\n');
  b.OUT.forEach(f => assert.equal(lf(fs.readFileSync(f, 'utf8')), b.build(), f + ': run node scripts/shorashim-revamp/build-friends-words.cjs'));
  for (const f of ['shorashim-friends.js', 'shorashim-friends-core.cjs']) assert.equal(lf(fs.readFileSync('backend/functions-staging/' + f, 'utf8')), lf(fs.readFileSync('backend/functions/' + f, 'utf8')));
  for (const f of ['backend/functions/index.js', 'backend/functions-staging/index.js']) assert.match(fs.readFileSync(f, 'utf8'), /exports\.shorashimFriendsStart ?= ?require\('\.\/shorashim-friends'\)\.shorashimFriendsStart;/);
});

test('the same meaning check as the quiz', () => {
  const Q = require('../shorashim/revamp/quiz.js');
  for (const [a, b] of [['to go', 'go (away)'], ['the king', 'a queen'], ['sit, dwell', 'dwell'], ['come', 'go']]) {
    const four = [{ he: 'א', en: a }, { he: 'ב', en: b }, { he: 'ג', en: 'xx' }, { he: 'ד', en: 'yy' }];
    assert.equal(core.questions(four).length, Q.sameMeaning(a, b) ? 0 : 4, a + ' / ' + b);
  }
});

/* the whole old rule is in brackets, joined to the new part by && */
function onlyNarrows(w) { let d = 0, i = 0; if (w[0] !== '(') return false; do { if (w[i] === '(') d++; if (w[i] === ')') d--; i++; } while (d && i < w.length); return w.slice(i).startsWith(" && ($gameKey != 'shorashim' || "); }
test('the race rule asks the switch of the boy\'s own class, in all three rules files; other games are untouched', () => {
  const own = "root.child('multiplayerCenter/workspaces/' + $workspaceId + '/classes/' + auth.token.b3ClassId + '/itemAccess/defaultOn/shorashim-friends').val() != false";
  for (const f of ['firebase-rules.json', 'firebase-rules.hardened.json', 'staging/database.rules.json']) {
    const m = JSON.parse(fs.readFileSync(f, 'utf8')).rules.multiplayerCenter.workspaces.$workspaceId;
    for (const n of [m.classes.$classId, m.lobbies.$lobbyId]) { const r = n.games.$gameKey.rooms.$roomId; for (const w of [r['.write'], r.players.$studentId['.write']]) { assert.ok(w.endsWith('|| (auth.token.b3ClassId != null && ' + own + '))'), f); assert.ok(onlyNarrows(w), 'the old rule must still hold: the new part only adds a condition'); assert.ok(w.includes("&& ($gameKey != 'shorashim' || auth.token.b3StudentId == null || !newData.exists()")); } }
  }
});
