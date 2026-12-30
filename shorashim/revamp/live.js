/* Shorashim: a boy in his teacher's live game (owner 2026-12-28, issue 1603). The Hebrew stands alone; the pictures are only beside the English; a 🔊 only speaks and never
   answers, and nothing speaks by itself. The questions are read once; after that he sends only his own score. Nothing is saved to his Shorashim words, stars or level. */
(function () {
  'use strict';
  const C = window.ShorashimLiveCore, Pics = window.ShorashimPics;
  const $ = id => document.getElementById(id), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const st = { db: null, me: null, P: null, g: null, locks: null, invites: null }, RIGHT_MS = 700, WRONG_MS = 1700; let offset = 0;
  const say = t => { const s = C.spoken(t); return s ? '<button type="button" class="say" data-say="' + esc(s) + '" aria-label="Hear ' + esc(s) + '">🔊</button>' : ''; };
  document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-say]'); if (b && window.SolsVoice) window.SolsVoice.speak(b.dataset.say, { buttons: [b] }); });
  const box = html => { $('liveBox').innerHTML = html; }, view = v => { document.body.dataset.live = v; };
  const note = (icon, t, more) => box('<div class="lempty"><span class="lbig">' + icon + '</span><p class="big-note">' + esc(t) + '</p>' + (more || '') + '</div>');
  const stamp = () => firebase.database.ServerValue.TIMESTAMP, roomRef = code => st.db.ref(st.P.rooms + '/' + code);
  const route = code => { const u = new URL(location.href); ['b3Multiplayer', 'b3MultiplayerRoom', 'room'].forEach(k => u.searchParams.delete(k)); if (code) u.searchParams.set('room', code); history.replaceState(null, '', u.href); };

  /* ---------- no game yet: wait for the teacher ---------- */
  function wait(msg) { if (locked()) return lockedNow();
    leave(); route(''); view('wait'); note('⏳', msg || 'Your teacher has no game open right now. When he opens one, it comes up here.');
    if (st.invites) return offer();
    const ref = st.db.ref(st.P.center); st.invites = { rooms: {} };
    ref.on('value', s => { st.invites.rooms = s.val() || {}; offer(); }, e => { console.error(e); if (!st.g) note('🔌', 'Could not look for a game. Refresh the page.'); });
  }
  /* the newest game his teacher has open, if there is one */
  function offer() {
    if (st.g || locked()) return; const a = C.invites(st.invites.rooms, Date.now());
    if (!a.length) { if (document.body.dataset.live === 'offer') { view('wait'); note('⏳', 'Your teacher closed the game. When he opens a new one, it comes up here.'); } return; }
    view('offer'); note('🏁', (a[0].hostName || 'Your teacher') + ' opened a game!', '<button type="button" class="btn primary huge" id="liveJoin">Join</button>'); $('liveJoin').onclick = () => join(a[0].roomCode);
  }
  const locked = () => !!(st.locks && st.locks.isLocked());

  /* ---------- in a game ---------- */
  async function join(code) {
    if (locked()) return lockedNow(); leave(); view('joining'); note('⏳', 'Joining…');
    let head; try { head = await Promise.all(['state', 'host', 'round', 'mode'].map(k => roomRef(code).child(k).once('value'))); } catch (e) { console.error(e); return wait('This game is not for your class.'); }
    if (locked()) return lockedNow();   // the lock came while he was joining: it is told only once, so look again before he is let in
    const [state, host, round, mode] = head.map(s => s.val());
    if (!/^teacher_/.test(String(host || '')) || (state !== 'lobby' && state !== 'playing')) return wait('That game is over. When your teacher opens a new one, it comes up here.');
    const g = st.g = { code, tab: Math.random().toString(36).slice(2, 10), ref: roomRef(code), mine: roomRef(code).child('players/' + st.me.participantId), state, round: Number(round) || 1, mode: mode || 'race', q: 0, score: 0, finishedAt: 0, questions: null, got: '', offs: [], timer: 0, kick: 0, shown: '' };
    try {
      const had = (await g.mine.once('value')).val(), at = C.resume({ round: g.round, players: { me: had } }, 'me'); if (st.g !== g) return; Object.assign(g, at);
      await g.mine.set(Object.assign({ name: st.me.participantName, role: 'student', round: g.round, score: g.score, q: g.q, left: false, tab: g.tab }, g.got ? { got: g.got } : {}, g.finishedAt ? { finishedAt: g.finishedAt } : {}));
    } catch (e) { console.error(e); st.g = null; return wait('You could not join this game. Try again.'); }
    if (st.g !== g) return; route(code);
    const on = (ref, f) => { const cb = ref.on('value', f, e => { console.error(e); if (st.g === g) wait('You left the game.'); }); g.offs.push(() => ref.off('value', cb)); };
    // state and round change together: look at both once they are both here
    const seen = {}; ['state', 'round'].forEach(k => on(g.ref.child(k), s => { seen[k] = s.val(); clearTimeout(g.kick); g.kick = setTimeout(() => { if (st.g === g && 'state' in seen && 'round' in seen) phase(g, seen.state, Number(seen.round) || 1); }, 0); }));
    // one game, one tab: the tab he opened last plays on, so two tabs never write over each other's score
    on(g.mine.child('tab'), s => { const v = s.val(); if (v && v !== g.tab && st.g === g) moved(g); });
    // the old tab of a sleeping computer may still mark him as gone while he plays here
    on(g.mine.child('left'), s => { if (s.val() === true && st.g === g && !g.finishedAt && g.state !== 'ended') g.mine.update({ left: false }).catch(() => {}); });
    // a short drop marked him as gone: he is back
    on(st.db.ref('.info/connected'), s => { if (s.val() !== true || st.g !== g) return; if (!g.finishedAt) g.mine.onDisconnect().update({ left: true }); if (g.state !== 'ended') g.mine.update({ left: false }).catch(() => {}); });
  }
  function leave() {
    const g = st.g; if (!g) return; st.g = null; clearTimeout(g.timer); clearTimeout(g.kick); clearInterval(g.tick); if (g.stop) g.stop(); g.offs.forEach(f => f());
    g.mine.onDisconnect().cancel(); if (!g.finishedAt && g.state !== 'ended') g.mine.update({ left: true }).catch(() => {});
  }
  function moved(g) { g.mine.onDisconnect().cancel(); g.finishedAt = g.finishedAt || 1; leave(); view('moved'); note('🗂️', 'You opened this game in another tab. Go on there.', '<button type="button" class="btn ghost" id="liveHere">Play here instead</button>'); $('liveHere').onclick = () => join(g.code); }
  function phase(g, state, round) {
    if (!state) { g.state = 'ended'; return wait('Your teacher closed the game. When he opens a new one, it comes up here.'); }
    if (round !== g.round) { clearTimeout(g.timer); if (g.stop) g.stop(); g.stop = null; if (g.offBoard) g.offBoard(); Object.assign(g, { round, q: 0, score: 0, finishedAt: 0, questions: null, got: '', shown: '', offBoard: null, last: null }); g.mine.set({ name: st.me.participantName, role: 'student', round, score: 0, q: 0, left: false, tab: g.tab }).catch(e => console.warn('live round', e)); g.mine.onDisconnect().update({ left: true }); }
    g.state = state;
    if (state === 'lobby') { g.shown = 'lobby'; view('lobby'); note('🙌', 'You are in! Wait for your teacher to start.', '<p class="rule" id="liveHow"></p>'); showHow(g); return; }
    if (state === 'ended') { clearTimeout(g.timer); if (g.stop) g.stop(); return results(g, true); }
    if (state === 'playing' && !g.shown.startsWith('play')) begin(g);
  }
  /* the teacher may choose another game for the next round, so it is read each time */
  async function showHow(g) { const m = (await g.ref.child('mode').once('value').catch(() => null)); if (m && st.g === g && $('liveHow')) { const x = C.MODES[C.modeOf(m.val())]; $('liveHow').textContent = x.icon + ' ' + x.name + ': ' + x.how; } }
  const left = g => C.leftMs(g, Date.now(), offset);
  /* the clock runs out for everyone at the same moment */
  function clock(g) {
    clearInterval(g.tick); g.tick = 0; if (!(g.seconds > 0)) return;
    const f = () => { if (st.g !== g || g.state !== 'playing' || g.finishedAt) { clearInterval(g.tick); return; } const ms = left(g); if ($('liveClock')) $('liveClock').textContent = '⏱ ' + C.clock(ms); if (!ms) { clearInterval(g.tick); clearTimeout(g.timer); if (g.stop) g.stop(); g.stop = null; g.over = false; report(g, true); results(g, false); } };
    g.tick = setInterval(f, 200); f();
  }
  async function begin(g) {
    g.shown = 'play'; const round = g.round; view('play'); note('🏁', 'Ready, set, go!');
    try { const [s, m, sec, at] = await Promise.all(['questions', 'mode', 'seconds', 'startedAt'].map(k => g.ref.child(k).once('value'))); if (st.g !== g || g.round !== round || g.state !== 'playing') return; g.questions = C.list(s.val()); g.mode = C.modeOf(m.val()); g.seconds = Number(sec.val()) || 0; g.startedAt = Number(at.val()) || 0; g.total = g.mode === 'match' ? g.questions.length * C.PAIRS : g.questions.length; } catch (e) { console.error(e); return wait('The game could not be loaded. Try again.'); }
    if (g.finishedAt || g.q >= g.total) return results(g, false);
    g.timer = setTimeout(() => { if (st.g !== g || g.state !== 'playing') return; question(g); clock(g); }, 900);
  }
  /* his own line, and only that: the number right and how far he is */
  function report(g, timeUp) {
    const done = timeUp || g.q >= g.total, up = { score: g.score, q: g.q, round: g.round }; if (g.mode === 'match') up.got = g.got; if (done) { up.finishedAt = stamp(); g.finishedAt = 1; g.mine.onDisconnect().cancel(); }
    g.mine.update(up).catch(e => { console.warn('live score', e); if (st.g === g && g.state === 'playing' && $('liveNote')) $('liveNote').textContent = 'Your score is on its way. Check your connection.'; });
  }
  function choice(c) { const pic = c.pic && Pics.parse(c.pic) ? Pics.choicePicHTML(c.pic) : ''; return '<div class="cw hasSay"><button type="button" class="choice' + (pic ? ' withpic' : '') + '" data-id="' + esc(c.id) + '">' + pic + '<span class="ctext">' + esc(c.en).replace(/\//g, '/<wbr>') + '</span></button>' + say(c.en) + '</div>'; }
  /* one picture that does not load takes them all away, so a missing one never tells anything */
  function plain(box) { const off = () => { box.querySelectorAll('.cpic').forEach(x => x.remove()); box.querySelectorAll('.withpic').forEach(x => x.classList.remove('withpic')); }; box.querySelectorAll('.cpic img').forEach(i => { i.addEventListener('error', off, { once: true }); if (i.complete && !i.naturalWidth) off(); }); }
  /* the matching board he is on: the first one with a pair still to find */
  function matching(g) {
    const N = C.PAIRS, got = C.gotOf(g.got, g.total), k = g.questions.findIndex((b, i) => got.slice(i * N, i * N + N).includes(false)); if (k < 0) return results(g, false); const pairs = C.list(g.questions[k].pairs), on = () => st.g === g && g.state === 'playing' && !g.finishedAt;
    g.stop = window.ShorashimLiveMatch.play($('liveBox'), pairs, { choice, plain, mix: a => C.mix(a, Math.random), got: pairs.filter((p, i) => got[k * N + i]).map(p => p.id), board: k + 1, boards: g.questions.length, total: g.total, score: () => g.score, clock: g.seconds ? C.clock(left(g)) : '',
      onPair: id => { const i = pairs.findIndex(p => p.id === id); if (!on() || got[k * N + i]) return; got[k * N + i] = true; g.got = got.map(x => (x ? '1' : '0')).join(''); g.score = g.q = got.filter(Boolean).length; report(g); }, next: () => { g.stop = null; if (st.g === g && g.state === 'playing') { if (g.q >= g.total) results(g, false); else matching(g); } } });
  }
  function question(g) {
    if (g.mode === 'match') return matching(g);
    if (g.mode === 'space') { g.stop = window.ShorashimLiveSpace.play($('liveBox'), g.questions[g.q], { score: g.score, choice, english: say, clock: g.seconds ? C.clock(left(g)) : '', list: C.list, plain, onAnswer: ok => { if (st.g !== g || g.state !== 'playing' || g.finishedAt) return; if (ok) g.score++; g.q++; report(g); }, next: () => { g.stop = null; if (st.g !== g || g.state !== 'playing' || g.finishedAt) return; if (g.q >= g.questions.length) results(g, false); else question(g); } }); return; }
    const q = g.questions[g.q], n = g.questions.length; let done = false; g.shown = 'play';
    box('<div class="lq"><div class="lqtop"><span class="count">Word ' + (g.q + 1) + ' of ' + n + '</span><span class="bar"><i style="width:' + Math.round(100 * g.q / n) + '%"></i></span><span class="count" id="liveScore">' + g.score + ' right</span></div>'
      + '<div class="prompt"><span class="he" dir="rtl" lang="he">' + esc(q.he) + '</span></div><div class="choices" id="liveChoices">' + C.list(q.choices).map(choice).join('') + '</div><p class="feedback" id="liveNote" role="status" aria-live="polite">What does this word mean?</p></div>');
    const all = [...$('liveChoices').querySelectorAll('.choice')]; plain($('liveChoices'));
    all.forEach(b => { b.onclick = () => {
      if (done || st.g !== g || g.state !== 'playing') return; done = true; const ok = b.dataset.id === q.answer;
      all.forEach(x => { x.disabled = true; if (x.dataset.id === q.answer) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
      if (ok) g.score++; g.q++; $('liveScore').textContent = g.score + ' right'; $('liveNote').textContent = ok ? '✓ Right!' : '✗ Not quite. The green one is right.'; report(g);
      g.timer = setTimeout(() => { if (st.g !== g || g.state !== 'playing') return; if (g.q >= n) results(g, false); else question(g); }, ok ? RIGHT_MS : WRONG_MS);
    }; });
  }
  /* the board: only now does his computer follow the others' scores */
  function results(g, over) {
    g.shown = 'play-board'; view(over ? 'ended' : 'finished');
    const paint = players => {
      const r = { players, round: g.round, state: over ? 'ended' : 'playing' }, a = C.ranked(r), me = a.find(p => p.id === st.me.participantId), medal = ['🥇', '🥈', '🥉'];
      box('<div class="lres"><h2>' + (over ? (me ? (me.place <= 3 ? medal[me.place - 1] + ' ' : '') + 'You are number ' + me.place + ' of ' + a.length : 'The game is over') : (g.seconds && !left(g) ? '⏱ Time is up!' : '🏁 You finished!')) + '</h2><p class="big-note">You got ' + (me ? me.score : g.score) + (g.mode === 'match' ? ' pairs.' : ' right.') + (over ? '' : ' Wait for the others.') + '</p><ol class="lboard' + (a.length > 6 ? ' two' : '') + '">'
        + a.map(p => '<li class="' + (p.id === st.me.participantId ? 'me' : '') + '"><b class="pl">' + (over ? medal[p.place - 1] || p.place : p.place) + '</b><span class="nm">' + esc(p.name) + '</span><span class="sc">' + p.score + (g.mode === 'match' ? ' pairs' : ' right') + '</span></li>').join('') + '</ol>' + (over ? '<p class="rule">Stay here if your teacher plays again.</p>' : '') + '</div>');
    };
    g.last = g.last || {}; g.over = over; if (g.offBoard) { paint(g.last); return; }
    const ref = g.ref.child('players'), f = s => { g.last = s.val() || {}; if (st.g === g && g.shown === 'play-board') results(g, g.over); };
    g.offBoard = () => ref.off('value', f); g.offs.push(g.offBoard); ref.on('value', f, () => {});   // set before listening: the first answer can come at once
  }

  function lockedNow() { leave(); view('locked'); note('🔒', 'Games are locked right now. You can join again when your teacher unlocks them.'); }
  async function main() {
    if (!firebase.apps.length) firebase.initializeApp(window.B3_FIREBASE_CONFIG);
    const user = firebase.auth().currentUser || await new Promise(res => { let t = 0; const off = firebase.auth().onAuthStateChanged(u => { if (u) { off(); clearTimeout(t); res(u); } }); t = setTimeout(() => { off(); res(null); }, 6000); });
    if (!user) return note('👋', 'Sign in on Fun Torah Tools first, then open this page.');
    st.db = firebase.database(); st.db.ref('.info/serverTimeOffset').on('value', s => { offset = Number(s.val()) || 0; }); const q = new URLSearchParams(location.search);
    st.me = await window.B3MultiplayerIdentity.resolve(st.db, user, q.get('class') || '', String(sessionStorage.getItem('b3Games_studentId') || ''));
    if (st.me.role !== 'student') { location.replace('live-teacher.html?class=' + encodeURIComponent(st.me.classId)); return; }
    $('who').textContent = st.me.participantName; st.P = C.paths(st.me.workspaceId, st.me.classId);
    st.locks = window.B3Race.watchLocks({ db: st.db, centerPath: st.P.center, role: 'student', onLock: lockedNow, onUnlock: () => wait() });
    const code = String(q.get('room') || q.get('b3MultiplayerRoom') || '');
    if (locked()) return lockedNow();
    if (C.CODE.test(code)) await join(code); if (!st.g && document.body.dataset.live !== 'wait' && document.body.dataset.live !== 'offer') wait();
    window.addEventListener('pagehide', () => { if (st.g && !st.g.finishedAt) st.g.mine.update({ left: true }).catch(() => {}); });
  }
  main().catch(e => { console.error(e); note('🙈', (e && e.message) || 'Could not open the game. Refresh the page.'); });
})();
