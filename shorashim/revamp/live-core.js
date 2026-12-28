/* Shorashim live games that the teacher runs for his own class (owner 2026-12-28, issue 1603). Pure: no DOM, no Firebase.
   The room is kept in the class's own part of the Multiplayer Center: multiplayerCenter/workspaces/<ws>/classes/<class>/games/shorashim-live/rooms/<code>
     { host: 'teacher_<uid>', hostName, hostRole: 'teacher', state: 'lobby' | 'playing' | 'ended', round, mode, label, total, createdAt, startedAt, questions,
       seconds (0 = no clock), players: { <studentId>: { name, role: 'student', round, score, q, finishedAt, left } } }
   Only the teacher who opened it writes the room; a boy writes only his own line under players (the database rules see to both). The teacher is never a player.
   Every boy gets the same questions in the same order. Nothing here touches points, grades or mastery. */
(function (root, factory) {
  const api = factory(typeof require === 'function' && typeof module === 'object' ? require('./quiz.js') : root.ShorashimQuiz);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimLiveCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Quiz) {
  'use strict';
  const GAME = 'shorashim-live', CODE = /^L\d{4}$/, COUNTS = [10, 15, 20], MINUTES = [2, 3, 5], SPACE_MAX = 60, CHOICES = 4, PAIRS = 6, PAIR_COUNTS = [12, 18, 24];
  const KEEP_MS = 3 * 3600e3, INVITE_MS = 10 * 60e3;   // a room left open is forgotten after 3 hours; an invitation is shown for 10 minutes after its last sign of life
  const MODES = Object.freeze({
    race: { icon: '🏁', name: 'Race', on: 'The race is on', how: 'Tap what each Hebrew word means. Everyone gets the same words.' },
    space: { icon: '🚀', name: 'Space words', on: 'The space game is on', clock: true, how: 'The meanings float in space. Tap the one that fits the Hebrew word. Get as many as you can before the time is up.' },
    match: { icon: '🧩', name: 'Matching', on: 'The matching game is on', clock: true, pairs: true, how: 'Tap a Hebrew word and the card with its meaning. Find every pair before the time is up.' },
  });
  const modeOf = m => (Object.prototype.hasOwnProperty.call(MODES, m) ? m : 'race');
  const list = x => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.keys(x).sort((a, b) => a - b).map(k => x[k]) : []);
  const mix = (a, rand) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const ID = /^[A-Za-z0-9_-]{1,64}$/;
  function paths(ws, classId) {
    if (!ID.test(ws) || !ID.test(classId)) throw new Error('This class cannot be opened.');
    const cls = 'multiplayerCenter/workspaces/' + ws + '/classes/' + classId;
    return { center: cls + '/rooms', rooms: cls + '/games/' + GAME + '/rooms' };   // always his own class, also when classes share a lobby
  }
  const inviteId = code => GAME + '-' + code;
  const newCode = rand => 'L' + String(1000 + Math.floor((rand || Math.random)() * 9000));
  /* two words that may stand in one question: not the same meaning and not the same letters */
  const apart = (a, b) => a.id !== b.id && !Quiz.sameMeaning(a.en, b.en) && !Quiz.sameMeaning(b.en, a.en) && a.en.trim().toLowerCase() !== b.en.trim().toLowerCase() && Quiz.hebKey(a.he) !== Quiz.hebKey(b.he);

  /* n questions: a Hebrew word and four English meanings, one right. pictures = { wordId: url } of the approved ones. A word with a picture gets other words with
     pictures, so every meaning in the question shows its own; when even one has none, none is shown. A picture never points at the answer, and none is on the Hebrew. */
  function questions(entries, n, pictures, rand) {
    const r = rand || Math.random, pics = pictures || {}, words = (entries || []).filter(e => e && e.id && e.he && e.en), out = [], used = [];
    for (const e of mix(words, r)) {
      if (out.length >= n) break;
      if (used.some(u => Quiz.hebKey(u.he) === Quiz.hebKey(e.he) || u.id === e.id)) continue;
      const others = [], pool = mix(words, r), want = !!pics[e.id];
      for (const same of [true, false]) for (const x of pool) if (others.length < CHOICES - 1 && (!!pics[x.id] === want) === same && apart(e, x) && others.every(o => apart(o, x))) others.push(x);
      if (others.length < CHOICES - 1) continue;
      const all = mix([e].concat(others), r), shown = all.every(x => pics[x.id]);
      used.push(e); out.push({ he: e.he, answer: e.id, choices: all.map(x => Object.assign({ id: x.id, en: x.en }, shown ? { pic: pics[x.id] } : {})) });
    }
    return out;
  }

  /* a game against the clock: the same words in the same order for everyone, and when the list is short it comes round again in another order */
  function manyQuestions(entries, n, pictures, rand) {
    const out = []; for (let i = 0; i < 40 && out.length < n; i++) { const more = questions(entries, n - out.length, pictures, rand); if (!more.length) break; if (out.length && more.length > 1 && more[0].answer === out[out.length - 1].answer) more.push(more.shift()); out.push(...more); }
    return out;
  }
  /* the matching game: boards of 6 pairs, the same words for everyone; where a card lies is mixed on each computer. The pictures of a board are on all its meanings or none. */
  function boards(entries, n, pictures, rand) {
    const r = rand || Math.random, pics = pictures || {}, out = [], used = new Set(); let left = mix((entries || []).filter(e => e && e.id && e.he && e.en), r);
    while (out.length * PAIRS < n) {
      let best = null;
      for (const want of [true, false]) { const b = []; for (const e of left) if (b.length < PAIRS && (!want || pics[e.id]) && !used.has(Quiz.hebKey(e.he)) && b.every(x => apart(x, e))) b.push(e); if (b.length === PAIRS) { best = b; break; } }
      if (!best) break; best.forEach(e => used.add(Quiz.hebKey(e.he))); left = left.filter(e => !best.includes(e)); const shown = best.every(e => pics[e.id]);
      out.push({ pairs: best.map(e => Object.assign({ id: e.id, he: e.he, en: e.en }, shown ? { pic: pics[e.id] } : {})) });
    }
    return out;
  }
  /* which pairs he has, one 0 or 1 for each, so a refresh brings back his board as it was */
  const gotOf = (text, total) => Array.from({ length: total }, (_, i) => String(text || '')[i] === '1');
  /* what is left on the clock: the same end for everyone, by the server's time (offset = server time minus this computer's) */
  const leftMs = (room, now, offset) => (Number(room && room.seconds) > 0 && Number(room.startedAt) > 0 ? Math.max(0, Number(room.startedAt) + 1000 * Number(room.seconds) - (now + (Number(offset) || 0))) : Infinity);
  const clock = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  /* a line that a late save brought in from the round before counts as nothing */
  const lineOf = (room, p) => (Number(room.round) > 0 && Number(p.round) > 0 && Number(p.round) !== Number(room.round) ? Object.assign({}, p, { score: 0, q: 0, finishedAt: 0, got: '' }) : p);
  const players = room => Object.entries((room && room.players) || {}).filter(([, p]) => p && typeof p === 'object').map(([id, p]) => [id, lineOf(room, p)]).map(([id, p]) => Object.assign({ id }, p, { name: String(p.name || 'Player').slice(0, 32), score: Number(p.score) || 0, q: Number(p.q) || 0, finishedAt: Number(p.finishedAt) || 0 }));
  const here = room => players(room).filter(p => !p.left || p.finishedAt);   // a boy who finished counts, also when he closed the page
  const allDone = room => { const a = here(room); return a.length > 0 && a.every(p => p.finishedAt); };
  /* best first: more right, then done sooner, then further along. Two boys with the same score and no finish time yet share the place. */
  function ranked(room) {
    const a = players(room).sort((x, y) => y.score - x.score || (x.finishedAt || Infinity) - (y.finishedAt || Infinity) || y.q - x.q || x.name.localeCompare(y.name)); let place = 0;
    a.forEach((p, i) => { const b = a[i - 1]; place = b && b.score === p.score && b.finishedAt === p.finishedAt && b.q === p.q ? place : i + 1; p.place = place; }); return a;
  }
  /* the same boys again: everyone who is still here starts from zero in the next round */
  const again = room => players(room).filter(p => !p.left).reduce((o, p) => { o[p.id] = { name: p.name, role: 'student', round: (Number(room.round) || 1) + 1, score: 0, q: 0, left: false }; return o; }, {});
  /* where a boy goes on after a refresh: only in the round he was in */
  const resume = (room, id) => { const p = room && room.players && room.players[id]; return p && (Number(p.round) || 1) === (Number(room.round) || 1) ? { q: Number(p.q) || 0, score: Number(p.score) || 0, finishedAt: Number(p.finishedAt) || 0, got: /^[01]{0,60}$/.test(String(p.got || '')) ? String(p.got || '') : '' } : { q: 0, score: 0, finishedAt: 0, got: '' }; };
  /* his teacher's open games among the class's invitations, newest first */
  const invites = (rooms, now) => Object.values(rooms || {}).filter(r => r && CODE.test(String(r.roomCode || '')) && /^teacher_/.test(String(r.host || '')) && r.hostRole === 'teacher' && (r.state === 'lobby' || r.state === 'playing') && now - Number(r.updatedAt || r.createdAt || 0) < INVITE_MS)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  /* what may be read aloud: only the English, and only when a 🔊 is tapped */
  const spoken = t => String(t || '').replace(/[\u0590-\u05FF\uFB1D-\uFB4F\u200E\u200F]+/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  return { GAME, CODE, COUNTS, MINUTES, SPACE_MAX, PAIRS, PAIR_COUNTS, boards, gotOf, MODES, modeOf, manyQuestions, leftMs, clock, KEEP_MS, INVITE_MS, list, mix, paths, inviteId, newCode, questions, players, here, allDone, ranked, again, resume, invites, spoken, apart };
});
