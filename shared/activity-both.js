/* One HTML activity, used in both places: Class Pointer Interactive and Class Activities.
 *   PROMPT                 the one text teachers give to ChatGPT (shown on both pages), so one file works fully in both.
 *   keepInMyFiles(...)     from Class Activities: also keep the file in the teacher's My files (Class Pointer, Interactive).
 *   updateMyFiles(...)     its file was replaced in Class Activities: the copy in My files gets the new file too (same My files entry,
 *                          so the boys' saved answers in Class Pointer stay with it).
 *   addToActivities(...)   from Class Pointer: also add it to Class Activities. It starts Hidden, because he may be in the middle of a lesson.
 *   inActivities(id)       is this activity still in the teacher's Class Activities?
 * They are two copies: the My files copy remembers its Class Activity in its details (activityId). Deleting or renaming one leaves the other.
 * No new permissions: My files is the teacher's own Storage folder, and Class Activities goes through its server function, as before.
 * Browser: window.B3ActivityBoth. Unit tests: require. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.B3ActivityBoth = factory(root);
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const PROMPT = `Change my HTML activity so the same file works fully in SOLS Class Pointer "Interactive" and in SOLS "Class Activities".

PART 1: THE FILE
- It must be ONE .html file, under 5 MB, with all scripts, styles, pictures, fonts and sounds inside it. Load nothing from the internet (no CDN scripts, no web fonts, no fetch).
- It runs in a locked box. Do not use localStorage, cookies, web workers, iframes, pop-up windows, alert, confirm, prompt or <form>. Use normal buttons.
- Everything must work by tapping and typing. If something can be dragged, also let the student tap it and then tap its place.
- Show the activity at once. Never wait for SOLS before showing it, and it must work fully even if SOLS never answers.
- In some places SOLS adds a small helper called SolsLab by itself. Do not add a script tag for it and do not write your own. Check for each function before using it, for example: if (window.SolsLab && SolsLab.save) { ... }. Always write the name SolsLab in full; do not copy it to another variable.

PART 2: SAVED PROGRESS
When the page opens, ask for the saved progress in both ways:
1. First listen for messages: when e.data && e.data.type === "sols-load", e.data.state is the saved progress, or null. Then send: window.parent.postMessage({ type: "sols-ready" }, "*");
2. If SolsLab.load exists, also call SolsLab.load("progress"). It returns a Promise with the saved progress, or null. If it fails, try again every 5 seconds.
Restore whichever one is not null, even if it comes late, and put the student back where he was. Ignore null.
Do not save anything until SolsLab.load has answered (if it exists) AND either "sols-load" has come or 5 seconds have passed.
Save with one function that always does both:
1. window.parent.postMessage({ type: "sols-save", state: progress }, "*");
2. If SolsLab.save exists: SolsLab.save("progress", progress). It returns a Promise. Ignore the answer false, and catch errors.
Save when an answer is finished or the page changes, not on every key press. Save at most once every 3 seconds; if more changed while waiting, save the newest progress when the 3 seconds are over.
progress is one flat object, under 100 KB, with short values a teacher can read. Keep every answer in it with its question, for example: { "page": 3, "Q1 Who built the teiva": "Noach (right)" }.
When the student has finished the whole activity, send once: window.parent.postMessage({ type: "sols-done" }, "*");

PART 3: PAGES
Show one question or step per page, with my own Next and Back buttons, so the teacher can use Follow me:
- If SolsLab.page exists, call SolsLab.page(n, total) at the start and every time the page changes.
- If SolsLab.onGoToPage exists: SolsLab.onGoToPage(function (n) { ... }) must show page n.
- If SolsLab.onLock exists: SolsLab.onLock(function (locked) { ... }) must turn my Next, Back and page buttons off while locked. Answering keeps working.

PART 4: LIVE COMPETITION
- Every time the student gets something right, call this once, at that moment: if (window.SolsLab && SolsLab.score) SolsLab.score(points); points is a whole number from 1 to 1000, for example 10. It is ADDED to his score.
- Only if my activity keeps its own total, use SolsLab.setScore(total) instead, each time the total changes. Never use both.
- When the page loads: if (window.SolsLab && SolsLab.onStart) SolsLab.onStart(function () { ... }); The function must put the activity back to the first question with 0 points, ready to play.
- Never give points twice for the same answer, give no points for wrong answers, and never take points away.
- Do not build a leaderboard, a start button, a countdown or a "time is up" screen: SOLS shows them.

PART 5: FAIR AND EASY TO PLAY
- Never move to the next question by itself, not even in a competition. After an answer, show if it was right and wait until the student presses a big Next button (the Enter key too).
- Everything must fit on one screen without scrolling: the question, all the answers and the Next button. The space can be as small as 960 by 540, because a leaderboard may sit beside the activity. Keep the answer boxes small enough for that; pictures must shrink with the height of the window.
- Use big, clear buttons and text, so it is easy to read on a shared screen.`;

  const FN = 'https://us-central1-b3-games.cloudfunctions.net/classActivities';
  const ACTIVITY = /^ad_[a-z0-9]{8,40}$/;
  const here = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  const plain = text => new Error(text);

  // ---------- What it needs, loaded only when it is used (Class Pointer already has all of it) ----------
  const loading = {};
  function script(path) {
    return loading[path] || (loading[path] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL(path, here).href; s.onload = () => resolve();
      s.onerror = () => { delete loading[path]; s.remove(); reject(plain('part of the page could not load. Check the internet connection')); };
      document.head.appendChild(s);
    }));
  }
  async function files() {
    const fb = root.firebase;
    if (!fb || !fb.auth) throw plain('sign in as a teacher first');
    if (typeof fb.storage !== 'function') await script('../vendor/firebase/12.15.0/firebase-storage-compat.js');
    if (!root.FTTSavedWorkCore) await script('../class-pointer-prototype/saved-work-core.js?v=20261224-both1');
    if (!root.ClassPointerInteractiveCore) await script('../class-pointer-prototype/interactive-core.js?v=20261218-ctl1');
    const user = fb.auth().currentUser;
    if (!user) throw plain('sign in as a teacher first');
    const SWC = root.FTTSavedWorkCore;
    return { SWC, Core: root.ClassPointerInteractiveCore, folder: fb.storage().ref(SWC.teacherPrefix(user.uid)) };
  }
  // His own files (never the small pictures, settings or fast copies).
  const listed = async f => (await f.folder.listAll()).items.filter(ref => !ref.name.endsWith('.png') && !f.SWC.isHidden(ref.name));
  const put = (f, ref, name, html, details) => ref.put(new Blob([f.Core.savedFile(name, html)], { type: 'application/json' }),
    { contentType: 'application/json', customMetadata: { ...details, displayName: f.Core.cleanName(name) || 'Interactive', kind: 'interactive', savedAt: String(Date.now()) } });

  // Why this file cannot be kept for Class Pointer ('' = it can).
  async function problem(html) { return (await files()).Core.sizeProblem(html); }

  async function keepInMyFiles({ name, html, activityId }) {
    const f = await files(), bad = f.Core.sizeProblem(html);
    if (bad) throw plain(bad);
    const max = f.SWC.LIMITS.teacherBoards;
    if ((await listed(f)).length >= max) throw plain('you already have ' + max + ' files in My files');
    const id = f.SWC.newId();
    await put(f, f.folder.child(f.SWC.objectName(id, 'json')), name, html, ACTIVITY.test(activityId) ? { activityId } : {});
    return id;
  }

  // -> how many My files copies got the new file (0: he never kept one).
  async function updateMyFiles({ activityId, html }) {
    if (!ACTIVITY.test(activityId)) return 0;
    const f = await files(), refs = (await listed(f)).filter(ref => ref.name.endsWith('.json'));
    const metas = await Promise.all(refs.map(ref => ref.getMetadata()));
    const mine = refs.map((ref, i) => ({ ref, details: metas[i].customMetadata || {} })).filter(x => x.details.kind === 'interactive' && x.details.activityId === activityId);
    if (!mine.length) return 0;
    const bad = f.Core.sizeProblem(html);
    if (bad) throw plain(bad);
    for (const x of mine) await put(f, x.ref, x.details.displayName, html, x.details);
    return mine.length;
  }

  // ---------- Class Activities (its server function checks the teacher, the class and the file) ----------
  async function call(body) {
    const user = root.firebase && root.firebase.auth && root.firebase.auth().currentUser;
    if (!user) throw plain('sign in as a teacher first');
    let r;
    try { r = await fetch(FN, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() }, body: JSON.stringify(body) }); }
    catch (e) { throw plain('no internet connection'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw plain(d.error || 'Class Activities could not be reached');
    return d;
  }
  // An activity that uses SolsLab.score gets the score helper put inside it, as on the Class Activities page.
  async function withScores(html) {
    if (!root.B3LiveScores) await script('live-scores.js?v=20261223-reports1');
    if (root.B3LiveScores.addHelper(html, '') === html) return html;
    const r = await fetch(new URL('live-scores-helper.js?v=20261222-live1', here).href);
    if (!r.ok) throw plain('the score helper could not load');
    return root.B3LiveScores.addHelper(html, await r.text());
  }
  // fileId: its My files entry, which then remembers the activity. -> { id, hidden, linked }
  async function addToActivities({ name, html, classId, fileId }) {
    const title = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Interactive';
    const { id } = await call({ action: 'upload', name: title, classIds: [classId], html: await withScores(html) });
    const hidden = await call({ action: 'update', id, hidden: true }).then(() => true, () => false);
    let linked = false;
    if (fileId) linked = await files().then(f => f.folder.child(f.SWC.objectName(fileId, 'json')).updateMetadata({ customMetadata: { activityId: id } })).then(() => true, () => false);
    return { id, hidden, linked };
  }
  async function inActivities(id) {
    return ACTIVITY.test(id) && ((await call({ action: 'mine' })).activities || []).some(a => a.id === id);
  }

  return { PROMPT, problem, keepInMyFiles, updateMyFiles, addToActivities, inActivities };
});
