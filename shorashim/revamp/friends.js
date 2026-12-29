/* Shorashim revamp: "Play with Friends", the same live class race as before (shared ../../b3-race.js, the same per-class rooms for gameKey "shorashim").
   The questions come from words EVERY boy in the room has learned (issue 1637). They are picked by the server when the host presses Start (backend/functions/shorashim-friends.js),
   because a boy may read only his own words, and they stay the same for the whole race: a boy who comes late or comes back gets the same ones.
   The teacher can turn it off for his class: itemAccess/defaultOn/shorashim-friends = false. Nothing saved = on. The teacher's own live game has nothing to do with this switch. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimFriends = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const switchPath = (ws, classId) => 'multiplayerCenter/workspaces/' + ws + '/classes/' + classId + '/itemAccess/defaultOn/shorashim-friends';
  const OFF = 'Your teacher turned off Play with Friends for now. You can go on learning and playing by yourself.';
  const WHY = {
    few: 'You need more words that everybody here has learned. Learn some more words, or ask your teacher to start a game.',
    players: 'You need at least one friend from your class. Wait for him to join.',
    off: OFF,
    gone: 'This waiting room has closed. Go back and start a new one.',
    busy: 'Boys are still coming in. Press Start again.',
  };
  const why = res => (res && res.ok ? '' : WHY[res && res.reason] || 'Could not start the race. Try again.');

  /* Tells cb(true or false) now and each time the teacher changes it. A switch that cannot be read counts as on: the server and the rules still refuse. Returns stop(). */
  function watch(db, ws, classId, cb) {
    const ref = db.ref(switchPath(ws, classId)); if (typeof ref.on !== 'function') { cb(true); return () => {}; }
    const fn = ref.on('value', s => cb(s.val() !== false), () => cb(true));
    return () => ref.off('value', fn);
  }

  /* a teacher's page has no Functions library yet; a boy's page got it with his sign-in check */
  let lib = null;
  const library = fb => (typeof fb.functions === 'function' ? Promise.resolve() : lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '../../vendor/firebase/' + fb.SDK_VERSION + '/firebase-functions-compat.js'; s.onload = ok; s.onerror = () => { lib = null; no(new Error('no library')); }; document.head.appendChild(s);
  })));

  let race = null, unwatch = null, turn = 0;
  function leave() { turn++; if (unwatch) { unwatch(); unwatch = null; } if (race) { try { race.leave(); } catch (e) { /* already left */ } race = null; } }

  /* opts = { box, db, firebase, studentId, studentName, onExit } */
  async function open(opts) {
    const w = typeof window !== 'undefined' ? window : {}, box = opts.box;
    if (!w.B3Race || !w.B3MultiplayerIdentity) { box.textContent = 'Play with Friends is not available on this page right now.'; return; }
    leave(); const mine = turn;
    box.innerHTML = '<p class="qsub">Loading…</p>';
    let actor, path = '', centerPath = '';
    try { actor = await w.B3MultiplayerIdentity.resolve(opts.db, opts.firebase.auth().currentUser, new URLSearchParams(w.location.search).get('class') || '', opts.studentId || ''); }
    catch (e) { if (mine === turn) box.textContent = (e && e.message) || 'Sign in with an assigned class account to play.'; return; }
    try { path = await w.B3Race.classRoomsPath(opts.db, actor.participantId, 'shorashim'); } catch (e) { console.warn('Shorashim race: could not find class', e); }
    try { centerPath = await w.B3Race.classCenterRoomsPath(opts.db, actor.participantId); } catch (e) { console.warn('Shorashim center: could not find class', e); }
    if (mine !== turn) return;   // he went back while it was loading
    const begin = () => {
      race = w.B3Race.create({
        container: box, db: opts.db, roomsPath: path, centerPath,
        gameKey: 'shorashim', gameName: 'Shorashim Race', gameUrl: '../shorashim/revamp/index.html', centerUrl: '../multiplayer/index.html',
        onRoomCreated: w.B3Race.saveHostRoomCode,
        studentId: actor.participantId, studentName: actor.participantName, role: actor.role,
        startRace: async room => {
          await library(opts.firebase);
          return why((await opts.firebase.app().functions('us-central1').httpsCallable('shorashimFriendsStart')({ workspaceId: actor.workspaceId, classId: actor.classId, room })).data);
        },
        onFinish: () => {},
        onExit: () => { race = null; if (opts.onExit) opts.onExit(); },
      });
      if (!w.B3Race.launchFromUrl(race)) race.start();
    };
    let on = null; const stop = watch(opts.db, actor.workspaceId, actor.classId, now => {
      if (mine !== turn || now === on) return; on = now;
      if (now) { begin(); return; }
      if (race) { try { race.leave(); } catch (e) { /* already left */ } race = null; }   // he only leaves the race: his stars and words stay
      const p = document.createElement('p'); p.className = 'b3r-prompt'; p.setAttribute('role', 'status'); p.textContent = OFF; box.replaceChildren(p);
    });
    if (mine === turn) unwatch = stop; else stop();
  }
  return { OFF, switchPath, why, watch, open, leave };
});
