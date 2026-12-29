'use strict';
/* Shorashim "Play with Friends": the host presses Start, and this picks the questions (issue 1637). A boy can read only his own words, so no page can work out what all of them learned.
   It reads the learned words of the boys who are in the room at that moment and writes only to that room: the questions, once, together with "playing". They never change after that:
   a boy who comes late or comes back gets the same ones. It tells the host nothing about anybody's words, and writes nothing to any boy's record. */
const admin = require('firebase-admin');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { authorizeActor } = require('./multiplayer-games.js')._test;   // who is asking, in which class, and the lobby of linked classes: the same check as every other game
const core = require('./shorashim-friends-core.cjs');
const BUILT = require('./shorashim-friends-words.json');

const ITEM = 'shorashim-friends', ID = /^[A-Za-z0-9_-]{1,64}$/, NOT_LISTS = ['c-sourcelog', 'c-boysources'];
const active = room => Object.keys((room && room.players) || {}).filter(id => room.players[id] && !room.players[id].left).sort();

async function start(db, actor, code, rand) {
  const get = async p => (await db.ref(p).get()).val(), ws = actor.workspaceId, center = `multiplayerCenter/workspaces/${ws}/`;
  const path = `${center}${actor.scope}/games/shorashim/rooms/${code}`;
  const classes = actor.lobbyClassIds && actor.lobbyClassIds.length ? actor.lobbyClassIds : [actor.classId];
  const off = {}, own = {};
  await Promise.all(classes.map(async c => { off[c] = (await get(`${center}classes/${c}/itemAccess/defaultOn/${ITEM}`)) === false; }));
  if (off[actor.classId]) return { ok: false, reason: 'off' };
  if ((await get(`${center}classes/${actor.classId}/gamesLocked`)) === true && actor.actorRole === 'student') return { ok: false, reason: 'off' };
  const ownWords = c => own[c] || (own[c] = get(`shorashimPath/${ws}/${c}/lists`).then(lists => Object.keys(lists || {}).filter(k => !NOT_LISTS.includes(k)).reduce((o, k) => Object.assign(o, (lists[k] || {}).words), {})));
  const known = {};   // each boy is read once, also when another boy comes in while this is working
  const wordsOf = id => known[id] || (known[id] = (async () => {
    const his = (await Promise.all(classes.filter(c => !off[c]).map(async c => { const m = await get(`b3Games/workspaces/${ws}/classes/${c}/members/${id}`); return m && m.active !== false ? c : ''; }))).filter(Boolean);
    if (!his.length) return null;   // not a boy of this class, or his class may not play
    const all = await Promise.all(his.map(async c => { const saved = await get(`shorashimPath/${ws}/${c}/students/${id}/words`); return core.learned(saved, BUILT, saved && Object.keys(saved).some(k => !BUILT.words[k] && !BUILT.same[k]) ? await ownWords(c) : null); }));
    return new Map(all.flatMap(m => Array.from(m)));
  })());

  for (let i = 0; i < 4; i++) {
    const room = await get(path);
    if (!room || room.host !== actor.participantId) return { ok: false, reason: 'gone' };
    if (room.state !== 'lobby') return { ok: true };   // pressed twice: it has started
    const here = active(room), boys = here.filter(id => ID.test(id) && !id.startsWith('teacher_')), words = await Promise.all(boys.map(wordsOf));
    const out = here.filter(id => id !== actor.participantId && (boys.includes(id) ? !words[boys.indexOf(id)] : !ID.test(id))), playing = words.filter(Boolean);
    if (!playing.length || here.length - out.length < 2) return { ok: false, reason: 'players' };
    const list = core.questions(core.shared(playing), rand);
    if (!list.length) return { ok: false, reason: 'few' };
    const res = await db.ref(path).transaction(now => {
      if (!now) return now;
      if (now.state !== 'lobby' || now.host !== actor.participantId || active(now).join() !== here.join()) return undefined;   // somebody came or left: look again
      out.forEach(id => { now.players[id].left = true; });
      return Object.assign(now, { questions: list, state: 'playing', startedAt: Date.now() });
    });
    if (res.committed && res.snapshot.val()) return { ok: true };
  }
  return { ok: false, reason: 'busy' };
}

exports.shorashimFriendsStart = onCall({ region: 'us-central1', memory: '256MiB', maxInstances: 5 }, async request => {
  const d = request.data || {}, code = String(d.room || '');
  if (!/^\d{4}$/.test(code)) throw new HttpsError('invalid-argument', 'That race could not be found.');
  const db = admin.database(), actor = await authorizeActor(request, db, String(d.workspaceId || ''), String(d.classId || (request.auth && request.auth.token && request.auth.token.b3ClassId) || ''));
  try { return await start(db, actor, code, Math.random); }
  catch (error) { console.error('Shorashim friends race', error && error.message); throw new HttpsError('internal', 'Could not start the race. Try again.'); }
});
exports._test = { start };
