/* Effort stars (pages side): the same stars for every minute of real practice.
   The server (studentRewardsAutoAward "effort-report", effort-stars-core.cjs) decides and pays. This file only
   - counts active time: the tab is in front of him AND he really did something lately (a click, a key, writing, his voice);
   - sends it in small batches, each with its own id, so a retry never counts twice;
   - shows today's stars ([data-effort-today]), the Perseverance celebration and the short hello message.
   Switched off (or no student): nothing shows and nothing changes on the page. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.EffortStars = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const MAX_BATCH = 110, SEND_AT = 30, SAME_SPOT_MAX = 5;

  /* Pure: how much time counts and what goes into the next batch. */
  function createClock(opts) {
    const now = opts.now || (() => Date.now()), idleMs = opts.idleMs || 60000, needAnswers = !!opts.answers;
    let last = -Infinity, mark = now(), ms = 0, visible = true, answers = [], level = 0;
    function settle() {
      const t = now(), end = visible ? Math.min(t, last + idleMs) : mark;
      if (end > mark) ms += end - mark;
      mark = t;
    }
    return {
      touch() { settle(); last = now(); },
      setVisible(v) { settle(); visible = !!v; if (!visible) last = -Infinity; },   // coming back needs a new action
      answer(w, ok, tookMs) { this.touch(); answers.push({ w: String(w || ''), ok: !!ok, ms: Math.max(0, Math.round(tookMs || 0)) }); },
      setLevel(n) { level = Number(n) || 0; },
      seconds() { settle(); return ms / 1000; },
      /* The next batch, or null when it is too early. Question tools wait for an answer: time without one earns nothing. */
      take(force) {
        settle();
        const s = ms / 1000;
        if (needAnswers && !answers.length) { ms = Math.min(ms, MAX_BATCH * 1000); return null; }
        if (s < (force ? 1 : SEND_AT)) return null;
        const seconds = Math.min(MAX_BATCH, Math.round(s * 10) / 10), batch = { seconds };
        ms = 0;
        if (needAnswers) { batch.answers = answers.splice(0, 120); if (level) batch.level = level; }
        return batch;
      },
    };
  }

  const state = { on: false, tool: '', today: 0, listeners: [], clock: null, getUser: null, queue: [], sending: null, token: '', ready: Promise.resolve(false) };
  const doc = () => root.document;
  const newId = () => 'b' + Array.from(root.crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('');

  function endpoint() {
    const app = root.firebase && root.firebase.apps && root.firebase.apps[0];
    const id = (app && app.options && app.options.projectId) || (root.B3_FIREBASE_CONFIG && root.B3_FIREBASE_CONFIG.projectId);
    return id ? 'https://us-central1-' + id + '.cloudfunctions.net/studentRewardsAutoAward' : '';
  }
  async function user() {
    if (state.getUser) return state.getUser();
    const auth = root.firebase && root.firebase.auth && root.firebase.auth();
    if (!auth) return null;
    if (auth.currentUser) return auth.currentUser;
    return new Promise(resolve => {
      const off = auth.onAuthStateChanged(u => { if (u) { off(); resolve(u); } });
      setTimeout(() => { off(); resolve(auth.currentUser || null); }, 10000);
    });
  }
  async function call(body, keepalive) {
    const url = endpoint();
    if (!url) return { ok: false };
    if (!(keepalive && state.token)) { const u = await user(); if (!u) return { ok: false }; state.token = await u.getIdToken(); }
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(url, { method: 'POST', keepalive: !!keepalive, signal: stop.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.token }, body: JSON.stringify(Object.assign({ tool: state.tool }, body)) });
      const j = await r.json().catch(() => ({}));
      return r.ok ? j : { ok: false, refused: r.status >= 400 && r.status < 500 && ![401, 408, 429].includes(r.status) };
    } catch (_) { return { ok: false }; } finally { clearTimeout(timer); }
  }

  /* The page is locked, closed or still being checked (game-gate.js, student-lock.js): nothing counts and nothing pops up. */
  function covered() {
    const d = doc(), lock = d.getElementById('b3StudentLockCover');
    return !!d.getElementById('b3-gate-overlay') || !!d.getElementById('b3-gate-hide-style') || !!(lock && !lock.hidden);
  }
  const uncovered = () => new Promise(resolve => { const look = () => (covered() ? setTimeout(look, 1000) : resolve()); look(); });

  function paint() {
    const d = doc(); if (!d || !d.body) return;
    d.body.classList.toggle('effort-on', state.on);
    if (!state.on) return;
    d.querySelectorAll('[data-effort-label]').forEach(x => { if (x.textContent !== x.dataset.effortLabel) x.textContent = x.dataset.effortLabel; });
    d.querySelectorAll('[data-effort-today]').forEach(x => { x.hidden = false; const t = '⭐ ' + state.today + (x.dataset.effortToday ? ' ' + x.dataset.effortToday : ''); if (x.textContent !== t) x.textContent = t; });
    state.listeners.forEach(f => { try { f(state.today); } catch (_) { /* the page's own drawing */ } });
  }

  /* One batch after another. A batch that did not arrive stays first in line and goes again with the SAME id. */
  function send(keepalive) {
    if (state.sending) return state.sending;
    state.sending = (async () => {
      while (state.queue.length) {
        const batch = state.queue[0], r = await call(Object.assign({ action: 'effort-report' }, batch), keepalive);
        if (!r || r.ok !== true) { if (r && r.refused) { state.queue.shift(); continue; } break; }
        state.queue.shift();
        if (r.on !== true) { state.on = false; paint(); break; }
        state.today = Number(r.todayStars) || 0; paint();
        (r.bonuses || []).forEach(b => celebrate(b.stars, b.reason));
      }
    })().finally(() => { state.sending = null; });
    return state.sending;
  }
  function flush(force, keepalive) {
    if (!state.on || !state.clock) return Promise.resolve();
    const batch = state.queue.length > 3 ? null : state.clock.take(force);
    if (batch) state.queue.push(Object.assign({ batchId: newId() }, batch));
    return state.queue.length ? send(keepalive) : Promise.resolve();
  }

  /* A click counts on a real control only, and the same spot over and over stops counting: tapping at random is not practice. */
  function watchHands(clock, d) {
    let spot = null, times = 0;
    const real = ev => {
      if (covered()) return;
      const t = ev.target && ev.target.closest && ev.target.closest('button,a,input,select,textarea,audio,label,canvas,[role="button"],[onclick],[tabindex],.word');
      if (!t) return;
      if (t.tagName === 'CANVAS') return clock.touch();
      times = t === spot ? times + 1 : 1; spot = t;
      if (times <= SAME_SPOT_MAX) clock.touch();
    };
    let key = '', held = 0;
    d.addEventListener('pointerdown', real, { capture: true, passive: true });
    d.addEventListener('keydown', ev => { held = ev.key === key ? held + 1 : 1; key = ev.key; if (!ev.repeat && held <= SAME_SPOT_MAX && !covered()) clock.touch(); }, { capture: true, passive: true });
    d.addEventListener('play', () => { if (!covered()) clock.touch(); }, true);
  }
  /* While the page records him, his voice keeps the clock going. A silent recording does not. */
  function watchVoice(clock) {
    const media = root.navigator && root.navigator.mediaDevices, AC = root.AudioContext || root.webkitAudioContext;
    if (!media || !media.getUserMedia || !AC || media.__effortVoice) return;
    const open = media.getUserMedia.bind(media);
    media.__effortVoice = true;
    media.getUserMedia = async function (want) {
      const stream = await open(want);
      try {
        if (want && want.audio) {
          const ac = new AC(), an = ac.createAnalyser(), data = new Uint8Array(1024); an.fftSize = 1024;
          ac.createMediaStreamSource(stream).connect(an);
          let loud = 0;
          const timer = setInterval(() => {
            if (!stream.getAudioTracks().some(t => t.readyState === 'live')) { clearInterval(timer); ac.close().catch(() => {}); return; }
            an.getByteTimeDomainData(data);
            let sum = 0; for (const v of data) sum += (v - 128) * (v - 128);
            loud = Math.sqrt(sum / data.length) / 128 > 0.015 ? loud + 1 : 0;
            if (loud >= 2 && !covered()) clock.touch();
          }, 250);
        }
      } catch (_) { /* recording goes on without it */ }
      return stream;
    };
  }

  function box(html, ms) {
    const d = doc(), old = d.getElementById('effortBox'); if (old) old.remove();
    const el = d.createElement('div');
    el.id = 'effortBox'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.dataset.overlapOk = 'a message he closes himself';
    el.innerHTML = '<style>#effortBox{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(20,30,60,.6);font-family:inherit}'
      + '#effortBox .eb{background:#fffdf4;color:#24344a;border:5px solid #f2b705;border-radius:24px;padding:26px 30px;max-width:440px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.35);animation:ebpop .45s cubic-bezier(.2,1.5,.5,1)}'
      + '#effortBox h2{margin:0 0 10px;font-size:1.7rem;line-height:1.2;color:#24344a}#effortBox p{margin:0 0 12px;font-size:1.08rem;line-height:1.45}#effortBox .big{font-size:3rem;font-weight:900;color:#b77900;margin:4px 0 8px}'
      + '#effortBox ul{list-style:none;margin:0 0 14px;padding:0;text-align:left;font-size:1.05rem;line-height:1.7}#effortBox button{border:0;border-radius:14px;background:#24344a;color:#fff;font:inherit;font-weight:800;font-size:1.1rem;padding:11px 28px;cursor:pointer}'
      + '@keyframes ebpop{from{transform:scale(.6);opacity:0}}@media (prefers-reduced-motion:reduce){#effortBox .eb{animation:none}}</style><div class="eb">' + html + '</div>';
    d.body.appendChild(el);
    let done; const closed = new Promise(r => { done = r; });
    const close = () => { if (el.isConnected) el.remove(); done(); };
    const b = el.querySelector('button'); b.onclick = close; b.focus({ preventScroll: true });
    el.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') close(); });
    if (ms) setTimeout(close, ms);
    return closed;
  }
  let boxes = Promise.resolve();
  function celebrate(stars, reason) {
    const why = String(reason || '').replace(/^Perseverance:\s*/, '').replace(/[<>&]/g, '');
    boxes = boxes.then(uncovered).then(() => box('<h2>💪 Perseverance!</h2><div class="big">+' + Number(stars) + ' ⭐</div><p>' + why.charAt(0).toUpperCase() + why.slice(1) + '. Keep going!</p><button type="button">Yay!</button>', 8000));
    return boxes;
  }
  function intro() {
    boxes = boxes.then(uncovered).then(() => box('<h2>⭐ New stars!</h2><p>Stars are now for <b>trying hard</b>, not for being fast.</p><ul><li>⏱️ Every minute you practice = <b>5 ⭐</b></li><li>💪 Don\'t give up on a hard word = <b>bonus ⭐</b></li><li>🏝️ Spend your stars on My Island and prizes</li></ul><p>Your old points are safe: 1 point is now 10 ⭐.</p><button type="button">Got it!</button>'))
      .then(() => { call({ action: 'effort-intro-seen' }); });
    return boxes;
  }

  /* start({ tool, answers, idleMs, hands, voice, getUser }) -> Promise<true when the new stars are on for this boy> */
  function start(opts) {
    if (state.tool || !opts || !opts.tool || root.__B3_TEACHER_DEMO__ === true || (root.B3Guest && root.B3Guest.isGuest && root.B3Guest.isGuest())) return state.ready;
    state.tool = opts.tool; state.getUser = opts.getUser || null;
    const d = doc(), clock = state.clock = createClock(opts);
    if (opts.voice) watchVoice(clock);
    state.ready = (async () => {
      let r = await call({ action: 'effort-status' });
      if (!r || (r.ok !== true && !r.refused)) { await new Promise(x => setTimeout(x, 4000)); r = await call({ action: 'effort-status' }); }
      if (!r || r.on !== true) return false;
      state.on = true; state.today = Number(r.todayStars) || 0; paint();
      if (opts.hands !== false) watchHands(clock, d);
      clock.setVisible(!d.hidden);
      d.addEventListener('visibilitychange', () => { if (d.hidden) flush(true, true); clock.setVisible(!d.hidden); });
      root.addEventListener('pagehide', () => flush(true, true));
      setInterval(() => { clock.setVisible(!d.hidden && !covered()); flush(false); }, 5000);
      if (r.showIntro) intro();
      return true;
    })().catch(() => false);
    return state.ready;
  }
  return {
    start, flush, celebrate, createClock, paint,
    isOn: () => state.on, today: () => state.today, onChange: f => state.listeners.push(f),
    touch: () => { if (state.clock) state.clock.touch(); },
    answer: (w, ok, ms) => { if (state.on && state.clock) state.clock.answer(w, ok, ms); },
    setLevel: n => { if (state.clock) state.clock.setLevel(n); },
  };
});
