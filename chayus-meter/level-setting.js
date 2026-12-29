/*
 * "Show boys their Chayus level" (a teacher's choice for one class, on the Chayus teacher page).
 * Saved at classes/<class>/access/chayusShowLevels. Only the value false hides; anything else, or nothing saved,
 * shows levels as always. This changes only what the boy SEES: measuring, saved minutes and points are untouched.
 * A signed-in boy follows the class in his own sign-in. Everyone else sees the meter as before.
 */
(function (root) {
  'use strict';
  const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;
  const path = classId => 'b3Games/workspaces/b3-2026/classes/' + classId + '/access/chayusShowLevels';
  if (typeof module !== 'undefined' && module.exports) module.exports = { path };
  if (typeof document === 'undefined' || root.ChayusLevelSetting) return;
  root.ChayusLevelSetting = { path };

  const html = document.documentElement;
  const here = document.currentScript && document.currentScript.src ? document.currentScript.src : '';
  const abs = p => (here ? new URL(p, here).href : p);
  const V = '../vendor/firebase/12.15.0/';
  const KEY = 'chayusShowLevels:';
  const WAIT_MS = 6000;

  // 'wait' keeps the level area out of sight until the class's choice is known, so it never flashes up first.
  function paint(mode) {
    html.classList.toggle('chayus-levels-wait', mode === 'wait');
    html.classList.toggle('chayus-levels-off', mode === 'off');
  }
  const remembered = classId => { try { return localStorage.getItem(KEY + classId) === 'off' ? 'off' : 'on'; } catch (_) { return 'on'; } };
  const remember = (classId, mode) => { try { localStorage.setItem(KEY + classId, mode); } catch (_) { /* optional */ } };

  // Other scripts on the page load the same SDK files: never add a second copy, wait for the first one instead.
  function load(src, ready) {
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const started = Date.now();
      if (![...document.scripts].some(s => s.src === src)) {
        const tag = document.createElement('script');
        tag.src = src;
        document.head.appendChild(tag);
      }
      const timer = setInterval(() => {
        if (ready()) { clearInterval(timer); resolve(); }
        else if (Date.now() - started > 20000) { clearInterval(timer); reject(new Error('load ' + src)); }
      }, 50);
    });
  }

  let classId = '', ref = null, retry = null;
  function follow(next) {
    if (next === classId) return;
    if (ref) ref.off();
    clearTimeout(retry);
    ref = null; classId = next;
    if (!next) return paint('on');
    paint('wait');
    const fallback = setTimeout(() => { if (classId === next && html.classList.contains('chayus-levels-wait')) paint(remembered(next)); }, WAIT_MS);
    const attach = () => {
      if (classId !== next) return;
      ref = root.firebase.database().ref(path(next));
      ref.on('value', snap => {
        clearTimeout(fallback);
        const mode = snap.val() === false ? 'off' : 'on';
        remember(next, mode);
        paint(mode);
      }, () => { paint(remembered(next)); retry = setTimeout(attach, 15000); });
    };
    attach();
  }

  async function start() {
    paint('wait');
    const giveUp = setTimeout(() => { if (!classId) paint('on'); }, WAIT_MS);
    await load(abs(V + 'firebase-app-compat.js'), () => root.firebase && root.firebase.initializeApp);
    await load(abs(V + 'firebase-auth-compat.js'), () => root.firebase.auth);
    await load(abs(V + 'firebase-database-compat.js'), () => root.firebase.database);
    await load(abs('../firebase-config.js'), () => root.B3_FIREBASE_CONFIG);
    if (!root.firebase.apps.length) root.firebase.initializeApp(root.B3_FIREBASE_CONFIG);
    root.firebase.auth().onIdTokenChanged(async user => {
      let claims = {};
      if (user) { try { claims = (await user.getIdTokenResult()).claims || {}; } catch (_) { claims = {}; } }
      clearTimeout(giveUp);
      const next = claims.b3StudentId && SAFE_ID.test(String(claims.b3ClassId || '')) ? String(claims.b3ClassId) : '';
      if (!next) { follow(''); paint('on'); } else follow(next);
    });
  }
  start().catch(() => paint('on'));
})(typeof window === 'undefined' ? globalThis : window);
