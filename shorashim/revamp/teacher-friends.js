/* Shorashim, teacher page: "Allow boys to play with friends", for this class only (friends.js says what it does). On unless the teacher turned it off. */
(function () {
  'use strict';
  function init(o) {   // { db, ws, classId, box, status }
    const F = window.ShorashimFriends, input = o.box.querySelector('input'), note = o.box.querySelector('[data-note]'), ref = o.db.ref(F.switchPath(o.ws, o.classId));
    const show = on => { input.checked = on; input.disabled = false; note.textContent = on ? 'Boys can start their own races.' : 'Off. They still learn, play alone, and join your live game.'; };
    ref.on('value', s => show(s.val() !== false), () => { input.disabled = true; note.textContent = 'Could not check this. Refresh the page.'; });
    input.onchange = async () => {
      const on = input.checked; input.disabled = true;
      try { await ref.set(on); o.status(on ? 'Boys can play with friends' : 'Play with friends is off'); }
      catch (e) { console.error(e); o.status('Could not save. Try again.', true); show(!on); }
    };
  }
  window.ShorashimTeacherFriends = { init };
})();
