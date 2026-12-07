/* Shorashim revamp: saving and loading (Firebase Realtime Database, compat SDK). Everything lives under its OWN node:
     shorashimPath/<workspace>/<classId>/settings                       (teacher switch)
     shorashimPath/<workspace>/<classId>/students/<studentId>/...       (profile, words/<id>, daily/<day>, points, summary)
   The old Shorashim node (posukPractice/shorashimLearning) is never read or written here.
   Saves are per field, so two tabs or a quick refresh cannot wipe a boy's progress. */
(function (root) {
  'use strict';
  const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
  const clean = v => JSON.parse(JSON.stringify(v));

  /* The school day in New York, 'YYYY-MM-DD' (a boy working at 11 pm counts for that day, not tomorrow in UTC). */
  function schoolDay(date) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date || new Date());
    const v = t => (p.find(x => x.type === t) || {}).value;
    return `${v('year')}-${v('month')}-${v('day')}`;
  }

  function paths(ws, classId, studentId) {
    if (![ws, classId].every(x => ID_RE.test(String(x || '')))) throw new Error('bad class');
    const cls = `shorashimPath/${ws}/${classId}`;
    return { settings: cls + '/settings', students: cls + '/students', student: studentId ? `${cls}/students/${studentId}` : null };
  }

  /* The class a signed-in boy is in: the one he came from, else B3's own classes, else the first active one. */
  async function resolveClass(db, ws, studentId) {
    const m = (await db.ref('b3Games/students/' + studentId + '/memberships').once('value')).val() || {};
    const valid = Object.values(m).filter(x => x && x.active !== false && x.workspaceId === ws && ID_RE.test(String(x.classId || '')));
    let stored = '';
    try { stored = sessionStorage.getItem('b3Games_studentClass') || ''; } catch (e) { /* no storage */ }
    const hit = valid.find(x => x.classId === stored) || valid.find(x => ['wt', 'et'].includes(x.classId)) || valid[0];
    return hit ? String(hit.classId) : '';
  }

  function forStudent(db, ws, classId, studentId) {
    const P = paths(ws, classId, studentId);
    const ref = p => db.ref(P.student + (p ? '/' + p : ''));
    return {
      paths: P,
      async load() { return (await ref('').once('value')).val() || {}; },
      saveWord: (id, w) => ref('words/' + id).set(clean(w)),
      saveWords: map => ref('words').update(clean(map)),   // several words at once (the placement test)
      saveProfile: p => ref('profile').set(clean(p)),
      saveSummary: s => ref('summary').set(clean(s)),
      saveDaily: (day, d) => ref('daily/' + day).set(clean(d)),
      savePoints: p => ref('points').set(clean(p)),
    };
  }
  const readSettings = async (db, ws, classId) => (await db.ref(paths(ws, classId).settings).once('value')).val() || {};
  const writeSettings = (db, ws, classId, s) => db.ref(paths(ws, classId).settings).set(clean(s));
  /* The teacher's note on one boy: { startLevel, retakeAt, updatedAt }. Only the teacher writes it; the boy reads it when he opens the page. */
  const writeTeacherNote = (db, ws, classId, studentId, note) => db.ref(paths(ws, classId, studentId).student + '/teacher').set(clean(note));

  root.ShorashimStore = { schoolDay, paths, resolveClass, forStudent, readSettings, writeSettings, writeTeacherNote };
})(typeof window !== 'undefined' ? window : globalThis);
