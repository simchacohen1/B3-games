/* Shorashim, the boy's page: "Join your teacher's game" at the top while his teacher has a live game open (issue 1603). Only a link: nothing is saved, and a boy with no
   game sees nothing. A teacher's game opened from the Multiplayer Center comes in here too and goes on to its own page. */
(function () {
  'use strict';
  const C = window.ShorashimLiveCore, q = new URLSearchParams(location.search), code = String(q.get('b3MultiplayerRoom') || '');
  if (C.CODE.test(code)) { location.replace('live.html?room=' + code); return; }
  const link = document.getElementById('liveInvite'), id = String(sessionStorage.getItem('b3Games_studentId') || '').trim();
  if (!link || !id || !window.firebase || !window.FunTorahStudentClass) return;
  let rooms = {};
  const paint = () => { const a = C.invites(rooms, Date.now())[0]; link.classList.toggle('hidden', !a); if (a) link.href = 'live.html?room=' + a.roomCode; };
  function watch(user) {
    if (!user) return; off(); const db = firebase.database();
    window.FunTorahStudentClass.resolve(db, id).then(info => {
      if (!info || !info.classId) return;
      db.ref(C.paths(info.workspaceId, info.classId).center).on('value', s => { rooms = s.val() || {}; paint(); }, () => {});   // no Multiplayer Center in this class: no link
      setInterval(paint, 60000);   // an invitation with no sign of life goes away by itself
    }).catch(() => {});
  }
  let off = () => {};
  const go = () => { if (!firebase.apps.length) return setTimeout(go, 300); off = firebase.auth().onAuthStateChanged(watch); };
  go();
})();
