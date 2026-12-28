// Shorashim live games the teacher runs for his class (issue 1603): the questions, the board, the invitation, and what the pages may and may not do.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const D = path.join(__dirname, '..', 'shorashim', 'revamp'), read = f => fs.readFileSync(path.join(D, f), 'utf8').replace(/\r\n/g, '\n');
const C = require('../shorashim/revamp/live-core.js'), Quiz = require('../shorashim/revamp/quiz.js');
const bank = JSON.parse(read('bank.json')).entries;
const seeded = n => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };

test('every question has one right answer and four meanings that cannot be mixed up', () => {
  for (let s = 1; s <= 20; s++) {
    const qs = C.questions(bank, 20, {}, seeded(s)); assert.equal(qs.length, 20); assert.equal(new Set(qs.map(q => Quiz.hebKey(q.he))).size, 20, 'no word twice');
    for (const q of qs) { assert.equal(q.choices.length, 4); assert.equal(q.choices.filter(c => c.id === q.answer).length, 1); assert.equal(bank.find(e => e.id === q.answer).he, q.he);
      q.choices.forEach((a, i) => q.choices.slice(i + 1).forEach(b => assert.ok(!Quiz.sameMeaning(a.en, b.en), a.en + ' / ' + b.en))); }
  }
});
test('pictures: on all four meanings or on none, and never on the Hebrew', () => {
  const pics = {}; bank.slice(0, 60).forEach(e => { pics[e.id] = 'u-' + e.id; }); let withPics = 0;
  C.questions(bank.slice(0, 120), 40, pics, seeded(7)).forEach(q => { const n = q.choices.filter(c => c.pic).length; assert.ok(n === 0 || n === 4, 'a picture on some meanings only gives the answer away'); if (n) withPics++; assert.deepEqual(Object.keys(q).sort(), ['answer', 'choices', 'he']); });
  assert.ok(withPics > 5);
});
test('too few words give fewer questions, never a broken one', () => { assert.deepEqual(C.questions(bank.slice(0, 3), 10, {}, seeded(1)), []); assert.deepEqual(C.questions(null, 10), []); });
test('the board: more right first, then who finished sooner; the same place only when all is the same', () => {
  const r = { total: 10, players: { a: { name: 'A', score: 5, q: 10, finishedAt: 20 }, b: { name: 'B', score: 7, q: 10, finishedAt: 30 }, c: { name: 'C', score: 5, q: 10, finishedAt: 10 }, d: { name: 'D', score: 0, q: 0 }, e: { name: 'E', score: 0, q: 0 } } };
  assert.deepEqual(C.ranked(r).map(p => p.id + p.place), ['b1', 'c2', 'a3', 'd4', 'e4']);
});
test('the game is over when everyone still here has finished; a boy who left does not hold it up', () => {
  assert.equal(C.allDone({ players: {} }), false); assert.equal(C.allDone({ players: { a: { finishedAt: 1 }, b: { q: 2 } } }), false); assert.equal(C.allDone({ players: { a: { finishedAt: 1 }, b: { q: 2, left: true } } }), true); assert.equal(C.allDone({ players: { b: { left: true } } }), false);
});
test('a refresh goes on in the same round; a new round starts from zero', () => {
  const room = { round: 2, players: { a: { round: 2, q: 4, score: 3 }, b: { round: 1, q: 9, score: 9, finishedAt: 5 } } };
  assert.deepEqual(C.resume(room, 'a'), { q: 4, score: 3, finishedAt: 0, got: '' }); assert.deepEqual(C.resume(room, 'b'), { q: 0, score: 0, finishedAt: 0, got: '' }); assert.deepEqual(C.resume(room, 'x'), { q: 0, score: 0, finishedAt: 0, got: '' });
  const n = C.again({ round: 2, players: { a: { name: 'A', score: 3 }, b: { name: 'B', left: true } } }); assert.deepEqual(Object.keys(n), ['a']); assert.equal(n.a.round, 3); assert.equal(n.a.score, 0);
});
test('a boy sees only a teacher’s fresh live game, never another boy’s race', () => {
  const now = 1e12, ok = { roomCode: 'L1234', host: 'teacher_x', hostRole: 'teacher', state: 'lobby', updatedAt: now - 1000, createdAt: now - 1000 };
  const see = o => C.invites({ r: { ...ok, ...o } }, now).length; assert.equal(see({}), 1); assert.equal(see({ state: 'ended' }), 0); assert.equal(see({ roomCode: '123456' }), 0); assert.equal(see({ host: 'boy1' }), 0); assert.equal(see({ updatedAt: now - C.INVITE_MS - 1 }), 0);
});
test('always the class’s own part, never a shared lobby or an odd path', () => { assert.equal(C.paths('b3-2026', 'et').rooms, 'multiplayerCenter/workspaces/b3-2026/classes/et/games/shorashim-live/rooms'); assert.throws(() => C.paths('b3-2026', 'a/b')); for (const f of ['live.js', 'live-host.js', 'live-invite.js']) assert.doesNotMatch(read(f), /scopePath|lobbyId/); });
test('only the English is ever said, and only after a tap on 🔊', () => {
  assert.equal(C.spoken('to eat אוכל'), 'to eat'); assert.equal(C.spoken('אוכל'), '');
  const s = read('live.js'); assert.equal((s.match(/\.speak\(/g) || []).length, 1); assert.match(s, /closest\('\[data-say\]'\); if \(b && window\.SolsVoice\) window\.SolsVoice\.speak/); assert.doesNotMatch(s, /say\((q|esc\(q)\.he/);
});
test('a live game never touches stars, words, levels or the class’s own word list', () => {
  for (const f of ['live.js', 'live-host.js', 'live-invite.js']) assert.doesNotMatch(read(f), /savePoints|saveWord|saveProfile|addPoints|writeSettings|updateSettings|switchSource/, f);
  assert.doesNotMatch(read('live.html'), /store\.js|app\.js/);
});
test('the teacher is never a player, and the boy page listens to the state, not the whole room', () => {
  assert.doesNotMatch(read('live-host.js'), /child\('players/); const s = read('live.js'); assert.doesNotMatch(s, /roomRef\(code\)\.on|g\.ref\.on\(/); assert.match(s, /\['questions', 'mode', 'seconds', 'startedAt'\]\.map\(k => g\.ref\.child\(k\)\.once/);
});
test('a game against the clock: the same end for everyone by the server’s time, and enough questions from a short list', () => {
  const room = { seconds: 120, startedAt: 1000000 }; assert.equal(C.leftMs(room, 1000000, 0), 120000); assert.equal(C.leftMs(room, 1000000 - 30000, 30000), 120000, 'a computer whose clock is behind'); assert.equal(C.leftMs(room, 2e6, 0), 0); assert.equal(C.leftMs({ seconds: 0, startedAt: 5 }, 9, 0), Infinity); assert.equal(C.clock(61000), '1:01'); assert.equal(C.clock(0), '0:00');
  const qs = C.manyQuestions(bank.slice(0, 12), 60, {}, seeded(3)); assert.equal(qs.length, 60); qs.slice(1).forEach((q, i) => assert.notEqual(q.answer, qs[i].answer, 'never the same word twice in a row')); assert.deepEqual(C.manyQuestions(bank.slice(0, 2), 60, {}, seeded(3)), []);
  assert.equal(C.modeOf('toString'), 'race'); assert.equal(C.modeOf('space'), 'space');
});
test('Space words: every planet stays in its own part of the sky, moving is never sent, and the 🔊 is not an answer', () => {
  const w = {}; new Function('window', read('live-space.js'))(w); for (let i = 0; i < 4; i++) for (let t = 0; t < 20000; t += 37) { const p = w.ShorashimLiveSpace.place(i, t); assert.ok(Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1); }
  const s = read('live-space.js'); assert.doesNotMatch(s, /firebase|\.ref\(|speak\(|https?:/); assert.match(s, /querySelectorAll\('\.choice'\)/); assert.match(s, /prefers-reduced-motion/);
});
test('Matching: every board has 6 pairs that cannot be mixed up, no word twice, and pictures on all the meanings or none', () => {
  const pics = {}; bank.slice(0, 40).forEach(e => { pics[e.id] = 'u-' + e.id; });
  for (let s = 1; s <= 15; s++) { const bs = C.boards(bank.slice(0, 200), 24, pics, seeded(s)); assert.equal(bs.length, 4); assert.equal(new Set(bs.flatMap(b => b.pairs.map(p => Quiz.hebKey(p.he)))).size, 24);
    for (const b of bs) { const n = b.pairs.filter(p => p.pic).length; assert.ok(n === 0 || n === 6); b.pairs.forEach((p, i) => b.pairs.slice(i + 1).forEach(q => assert.ok(!Quiz.sameMeaning(p.en, q.en), p.en + ' / ' + q.en))); } assert.ok(bs[0].pairs[0].pic, 'boards with pictures come first'); }
  assert.deepEqual(C.boards(bank.slice(0, 4), 12, {}, seeded(1)), []); assert.equal(C.boards(bank.slice(0, 15), 24, {}, seeded(1)).length <= 2, true);
});
test('Matching: a refresh keeps the pairs he found; the Hebrew card has only the word', () => {
  assert.deepEqual(C.gotOf('101', 4), [true, false, true, false]); assert.equal(C.resume({ round: 1, players: { a: { q: 2, score: 2, got: '1100' } } }, 'a').got, '1100'); assert.equal(C.resume({ round: 2, players: { a: { round: 1, got: '11' } } }, 'a').got, ''); assert.equal(C.resume({ players: { a: { got: '<b>' } } }, 'a').got, '');
  const s = read('live-match.js'); assert.match(s, /lang="he">' \+ esc\(c\.p\.he\)\.replace\(\/\\\/\/g, '\/<wbr>'\) \+ '<\/button><\/div>'/); assert.doesNotMatch(s, /firebase|\.ref\(|speak\(/);
});
test('the invitation goes out from the game itself, so the boys see it at once', () => {
  const s = read('live-host.js'); assert.match(s, /paint\(\); tell\(\); if/); assert.match(s, /function tell\(\)/); assert.equal((s.match(/[^\w.]invite\(\)/g) || []).length, 2, 'only where it is made and in tell()');
});
test('after a refresh the teacher keeps the words he chose for this game', () => {
  const s = read('live-host.js'); assert.match(s, /watch\(live\[0\]\); recall\(\)/); assert.match(s, /watch\(code\); keep\(\)/); assert.match(s, /k\.code !== st\.code/);
});
test('a late save from the round before counts as nothing, and one boy plays in one tab', () => {
  const r = { round: 2, players: { a: { name: 'A', round: 1, score: 9, q: 9, finishedAt: 5 }, b: { name: 'B', round: 2, score: 1, q: 1 } } };
  assert.deepEqual(C.ranked(r).map(p => p.id + p.score), ['b1', 'a0']); assert.equal(C.allDone({ round: 2, players: { a: r.players.a } }), false);
  const js = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'shorashim', 'revamp', 'live.js'), 'utf8');
  assert.match(js, /up = \{ score: g\.score, q: g\.q, round: g\.round/); assert.match(js, /v !== g\.tab && st\.g === g\) moved\(g\)/);
});
test('a lock that comes while a boy is still joining keeps him out', () => {
  const js = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'shorashim', 'revamp', 'live.js'), 'utf8'), at = js.indexOf('head = await Promise.all'), look = js.indexOf('if (locked()) return lockedNow();', at), letIn = js.indexOf('const g = st.g = {', at);
  assert.ok(at > 0 && look > at && look < letIn, 'the lock is looked at again after the answer and before he is let in');
});
test('the waiting screen never covers the message that games are locked', () => {
  const js = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'shorashim', 'revamp', 'live.js'), 'utf8');
  assert.match(js, /function wait\([^)]*\) \{ if \(locked\(\)\) return lockedNow\(\);/); assert.doesNotMatch(js.match(/function lockedNow\(\) \{.*\}/)[0], /wait\(/, 'and the two never call each other round and round');
});
