/* Shorashim: the teacher's screen for a live game with his class (owner 2026-12-28, issue 1603). He picks the words, opens the lobby, starts, watches, ends and plays again.
   He never answers a question and is never on the board. The words he picks here are for this game only: the class's own Shorashim words stay as they are. */
(function () {
  'use strict';
  const C = window.ShorashimLiveCore, L = window.ShorashimLists, S = window.ShorashimStore, Src = window.ShorashimSource;
  const $ = id => document.getElementById(id), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const now = () => Date.now(), stamp = () => firebase.database.ServerValue.TIMESTAMP;
  const st = { db: null, me: null, P: null, room: null, code: '', ref: null, cb: null, words: null, pictures: {}, beat: 0, told: '', busy: false, offset: 0, tick: 0, late: 0 };
  const status = (t, err) => { $('status').textContent = t || ''; $('status').classList.toggle('err', !!err); };
  const fail = e => { console.error(e); $('lmsg').textContent = (e && e.message) || 'Could not open this page.'; $('l-msg').classList.remove('hidden'); $('l-body').classList.add('hidden'); };

  /* ---------- the words ---------- */
  async function loadWords() {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error('Could not load the words. Please refresh the page.'); return r.json(); };
    const [vocab, lists, perakim, settings, custom] = await Promise.all([get('bank.json?v=20261215-vocab3'), get('lists.json?v=20261215-vocab3'), get('perakim.json?v=20261221-perakim'), S.readSettings(st.db, st.me.workspaceId, st.me.classId), S.readAllLists(st.db, st.me.workspaceId, st.me.classId)]);
    [Src.LOG_ID, L.WEEK_ID].forEach(k => { delete custom[k]; });
    st.words = { vocab, builtin: lists.lists || [], perakim, custom, key: String(settings.listKey || Src.PATH) };
    st.pictures = await S.readPictures(st.db).catch(() => ({}));
  }
  const listFor = key => L.activeFor({ settings: { listKey: key }, vocabBank: st.words.vocab, builtin: st.words.builtin, custom: st.words.custom[key], perakim: st.words.perakim });
  function paintWords() {
    const w = st.words, o = (k, t) => '<option value="' + esc(k) + '">' + esc(t) + '</option>', now = listFor(w.key);
    const own = Object.keys(w.custom).filter(k => k !== w.key && w.custom[k] && w.custom[k].name && !Src.perekOf(k));
    $('lWords').innerHTML = (now.error ? '' : o(w.key, now.name + ' (the class now)')) + (w.key === Src.PATH ? '' : o(Src.PATH, 'Regular path'))
      + (own.length ? '<optgroup label="My lists">' + own.map(k => o(k, w.custom[k].name)).join('') + '</optgroup>' : '')
      + '<optgroup label="Bereishis">' + Object.keys(w.perakim.perakim).filter(n => Src.perekKey(n) !== w.key).map(n => o(Src.perekKey(n), 'Perek ' + n)).join('') + '</optgroup>';
    $('lWords').onchange = wordsNote; wordsNote();
  }
  /* "words 1 to 30" of the list: a part of it for this game */
  function wordsNote() { const a = listFor($('lWords').value), n = a.bank ? a.bank.entries.length : 0; $('lFrom').value = n ? 1 : ''; $('lTo').value = n || ''; $('lFrom').max = $('lTo').max = n; $('lNote').textContent = a.error || n + ' words. Use all of them or only a part.'; $('lOpen').disabled = !n; }
  function chosen() {
    const a = listFor($('lWords').value); if (a.error) throw new Error(a.error);
    const all = a.bank.entries, f = Number($('lFrom').value), t = Number($('lTo').value);
    if (!Number.isInteger(f) || !Number.isInteger(t) || f < 1 || t < f || t > all.length) throw new Error('Type two word numbers from 1 to ' + all.length + ', the smaller one first.');
    return { name: a.name + (f === 1 && t === all.length ? '' : ', words ' + f + ' to ' + t), entries: all.slice(f - 1, t) };
  }
  function build() {
    const w = chosen(), pics = {}; w.entries.forEach(e => { const u = [e.id].concat(e.same || []).map(id => window.ShorashimPics.approvedOf(st.pictures, id)).find(Boolean); if (u) pics[e.id] = u; });
    const mode = C.modeOf($('lMode').value), qs = mode === 'match' ? C.boards(w.entries, Number($('lCount').value), pics) : mode === 'space' ? C.manyQuestions(w.entries, C.SPACE_MAX, pics) : C.questions(w.entries, Number($('lCount').value), pics);
    if (mode === 'match' ? !qs.length : qs.length < 4) throw new Error('These words are too few for a game. Choose more words.');
    return { mode, label: w.name, questions: qs, total: mode === 'match' ? qs.length * C.PAIRS : qs.length, seconds: C.MODES[mode].clock ? 60 * Number($('lTime').value) : 0 };
  }

  /* what he chose stays with his game, so after a refresh "Play again" does not quietly use other words */
  const FIELDS = ['lMode', 'lWords', 'lFrom', 'lTo', 'lCount', 'lTime'];
  function keep() { try { sessionStorage.setItem('shorashim-live', JSON.stringify({ code: st.code, v: FIELDS.map(id => ($(id) ? $(id).value : '')) })); } catch (e) { /* no storage: he chooses again */ } }
  function recall() {
    let k = null; try { k = JSON.parse(sessionStorage.getItem('shorashim-live') || 'null'); } catch (e) { return; } if (!k || k.code !== st.code || !Array.isArray(k.v)) return;
    FIELDS.forEach((id, i) => { const x = $(id), v = String(k.v[i] || ''); if (!x || !v || (x.options && !Array.from(x.options).some(o => o.value === v))) return; x.value = v; if (x.options && x.onchange) x.onchange(); });
  }

  /* ---------- the room ---------- */
  const roomRef = code => st.db.ref(st.P.rooms + '/' + code), inviteRef = code => st.db.ref(st.P.center + '/' + C.inviteId(code));
  function invite() {
    const r = st.room; if (!r || r.state === 'ended') return Promise.resolve();
    return inviteRef(st.code).set({ host: st.me.participantId, hostName: st.me.participantName, hostRole: 'teacher', gameKey: 'shorashim', gameName: 'Shorashim with your teacher', gameUrl: '../shorashim/revamp/live.html', roomCode: st.code,
      state: r.state, playerCount: C.here(r).length, createdAt: r.createdAt || now(), updatedAt: stamp() }).catch(e => { console.warn('live invite', e); status('The boys may not see the invitation. Check your connection.', true); });
  }
  /* the invitation follows the game itself: sent as soon as the game is really there, and again when it starts or a boy comes or goes */
  function tell() { const r = st.room, is = [st.code, r.round, r.state, C.here(r).length].join(' '); if (r.state === 'ended') { st.told = ''; return; } if (is === st.told) return; st.told = is; invite(); }
  function watch(code) {
    unwatch(); st.code = code; st.ref = roomRef(code);
    st.cb = st.ref.on('value', s => { const r = s.val(); st.room = r; if (!r) { unwatch(); paint(); return; } paint(); tell(); if (r.state === 'playing' && C.allDone(r)) end(); }, e => { console.error(e); status('The connection to the game was lost. Refresh the page to go on.', true); });
    st.beat = setInterval(invite, 4 * 60e3);
  }
  const left = () => C.leftMs(st.room, now(), st.offset);
  /* the clock on his screen; when it is over the game ends, a moment later so every last answer is in */
  function ticking() {
    const r = st.room, on = r && r.state === 'playing' && r.seconds > 0; if (!on) { clearInterval(st.tick); st.tick = 0; return; }
    if (!st.tick) st.tick = setInterval(ticking, 250); const ms = left(); if ($('lClock')) $('lClock').textContent = '⏱ ' + C.clock(ms);
    if (!ms) { clearInterval(st.tick); st.tick = 0; if (!st.late) st.late = setTimeout(() => { st.late = 0; if (st.room && st.room.state === 'playing' && !left()) end().catch(e => { console.error(e); status('The game did not end by itself. Press End.', true); }); }, 2500); }
  }
  function unwatch() { clearInterval(st.tick); clearTimeout(st.late); st.tick = st.late = 0; if (st.ref && st.cb) st.ref.off('value', st.cb); clearInterval(st.beat); st.ref = st.cb = null; st.beat = 0; st.told = ''; }
  const act = f => async () => { if (st.busy) return; st.busy = true; status(''); try { await f(); } catch (e) { console.error(e); status(/permission/i.test(String(e && (e.code || e.message))) ? 'You cannot open a game for this class.' : (e && e.message) || 'That did not work. Try again.', true); } finally { st.busy = false; } };

  async function openLobby() {
    const g = build(); let code = '';
    for (let i = 0; i < 8 && !code; i++) { const c = C.newCode(); if (!(await roomRef(c).child('state').once('value')).exists()) code = c; }
    if (!code) throw new Error('Could not open a game. Try again.');
    await roomRef(code).set(Object.assign({ host: st.me.participantId, hostName: st.me.participantName, hostRole: 'teacher', state: 'lobby', round: 1, createdAt: stamp() }, g));
    watch(code); keep();
  }
  async function start() { if (!C.here(st.room).length) throw new Error('No boys have joined yet.'); await st.ref.update({ state: 'playing', startedAt: stamp() }); }
  async function end() { const code = st.code; if (!st.ref || !st.room || st.room.state === 'ended') return; await st.ref.update({ state: 'ended', endedAt: stamp() }); await inviteRef(code).remove().catch(() => {}); }
  /* the same boys, new questions; words chosen on the left are used */
  async function again() {
    const g = build(), r = st.room; await st.ref.set(Object.assign({ host: st.me.participantId, hostName: st.me.participantName, hostRole: 'teacher', state: 'lobby', round: (Number(r.round) || 1) + 1, createdAt: stamp(), players: C.again(r) }, g)); keep();
  }
  async function close() { const code = st.code; unwatch(); st.room = null; st.code = ''; await Promise.all([roomRef(code).remove(), inviteRef(code).remove()]).catch(e => { console.error(e); status('The game may still be open. Refresh the page and close it again.', true); }); paint(); }

  /* ---------- the screen ---------- */
  function board(r) {
    const pairs = C.modeOf(r.mode) === 'match', a = C.ranked(r), medal = ['🥇', '🥈', '🥉'], ended = r.state === 'ended';
    return '<ol class="lboard' + (a.length > 12 ? ' two' : '') + '">' + a.map(p => '<li data-id="' + esc(p.id) + '" class="' + (p.left && !p.finishedAt ? 'gone' : '') + '"><b class="pl">' + (ended ? medal[p.place - 1] || p.place : p.place) + '</b><span class="nm">' + esc(p.name) + '</span>' + (r.seconds && !pairs ? '' : '<span class="lbar"><i style="width:' + Math.min(100, Math.round(100 * p.q / (r.total || 1))) + '%"></i></span>') + '<span class="sc">' + p.score + (pairs ? ' pairs' : ' right') + '</span><span class="fl">' + (p.left && !p.finishedAt ? 'left' : r.seconds && !pairs ? 'of ' + p.q : p.finishedAt ? '✓' : p.q + '/' + r.total) + '</span></li>').join('') + '</ol>';
  }
  function paint() {
    const r = st.room, state = r ? r.state : '', box = $('lGame'), n = r ? C.here(r).length : 0; document.body.dataset.live = state || 'setup';
    $('lSet').disabled = state === 'lobby' || state === 'playing'; $('lOpen').classList.toggle('hidden', !!r);
    if (!r) { box.innerHTML = '<div class="lempty"><span class="lbig">🎮</span><p class="big-note">Choose the game and the words and open the lobby. The boys join from Shorashim.</p></div>'; return; }
    const m = C.MODES[C.modeOf(r.mode)], kids = C.here(r).map(p => '<span class="lchip" data-id="' + esc(p.id) + '">' + esc(p.name) + '</span>').join('');
    const head = '<div class="lhead"><h2>' + (state === 'lobby' ? 'Waiting for the boys' : state === 'playing' ? m.on : 'Final scores') + '</h2><span class="rule">' + m.icon + ' ' + m.name + ': ' + esc(r.label || '') + (r.seconds ? ', ' + r.seconds / 60 + ' minutes' : '') + (m.pairs ? ', ' + r.total + ' pairs' : r.seconds ? '' : ', ' + r.total + ' words') + '</span>' + (state === 'playing' && r.seconds ? '<b class="lclock" id="lClock">⏱ ' + C.clock(left()) + '</b>' : '') + '</div>';
    const btn = (id, t, cls, off) => '<button type="button" class="btn ' + cls + '" id="' + id + '"' + (off ? ' disabled' : '') + '>' + t + '</button>';
    box.innerHTML = head + (state === 'lobby' ? '<p class="rule">Boys on the Shorashim page see “Join your teacher’s game” at the top.</p><p class="lcount" role="status">' + n + (n === 1 ? ' boy' : ' boys') + ' here</p><div class="lchips">' + kids + '</div>' : '<p class="lcount" role="status">' + (r.seconds && state === 'playing' ? n + (n === 1 ? ' boy is' : ' boys are') + ' playing' + (m.pairs ? ', ' + C.players(r).filter(p => p.finishedAt).length + ' finished' : '') : C.players(r).filter(p => p.finishedAt).length + ' of ' + n + ' finished') + '</p>' + board(r))
      + '<div class="row lbtns">' + (state === 'lobby' ? btn('lStart', '▶ Start', 'primary', !n) + btn('lClose', 'Cancel the game', 'ghost') : state === 'playing' ? btn('lEnd', '■ End the game now', 'primary') : btn('lAgain', 'Play again', 'primary') + btn('lClose', 'Close the game', 'ghost')) + '</div>';
    [['lStart', start], ['lEnd', end], ['lAgain', again], ['lClose', close]].forEach(([id, f]) => { if ($(id)) $(id).onclick = act(f); });
    ticking();
  }
  async function classes() {
    const ids = Object.keys(st.me.teacherClasses || {}); $('className').textContent = st.me.className; $('lClass').closest('label').classList.toggle('hidden', ids.length < 2); if (ids.length < 2) return;
    const names = await Promise.all(ids.map(id => (id === st.me.classId ? st.me.className : st.db.ref('b3Games/workspaces/' + st.me.workspaceId + '/classes/' + id + '/name').once('value').then(s => s.val() || id, () => id))));
    $('lClass').innerHTML = ids.map((id, i) => '<option value="' + esc(id) + '">' + esc(names[i]) + '</option>').join(''); $('lClass').value = st.me.classId;
    $('lClass').onchange = () => { const u = new URL(location.href); u.search = '?class=' + encodeURIComponent($('lClass').value); location.href = u.href; };
  }
  async function main() {
    if (!firebase.apps.length) firebase.initializeApp(window.B3_FIREBASE_CONFIG);
    const user = firebase.auth().currentUser || await new Promise(res => { const off = firebase.auth().onAuthStateChanged(u => { off(); res(u); }); });
    if (!user) throw new Error('Sign in with your teacher account first.');
    st.db = firebase.database(); const asked = new URLSearchParams(location.search).get('class') || '';
    st.me = await window.B3MultiplayerIdentity.resolve(st.db, user, asked, ''); if (st.me.role !== 'teacher') throw new Error('Only a teacher can run a live game.');
    st.P = C.paths(st.me.workspaceId, st.me.classId);
    await loadWords(); classes().catch(e => console.warn(e));
    $('lTime').innerHTML = C.MINUTES.map(n => '<option value="' + n + '">' + n + ' minutes</option>').join(''); $('lTime').value = '3';
    $('lMode').innerHTML = Object.keys(C.MODES).map(k => '<option value="' + k + '">' + C.MODES[k].icon + ' ' + C.MODES[k].name + '</option>').join('');
    const rows = () => { const m = C.MODES[$('lMode').value]; $('lCount').innerHTML = (m.pairs ? C.PAIR_COUNTS : C.COUNTS).map(n => '<option value="' + n + '">' + n + (m.pairs ? ' pairs' : ' words') + '</option>').join(''); $('lCountRow').classList.toggle('hidden', !!m.clock && !m.pairs); $('lTimeRow').classList.toggle('hidden', !m.clock); }; $('lMode').onchange = rows; rows();
    st.db.ref('.info/serverTimeOffset').on('value', s => { st.offset = Number(s.val()) || 0; });
    paintWords(); $('lOpen').onclick = act(openLobby); $('lBack').href = 'teacher.html?class=' + encodeURIComponent(st.me.classId);
    // his game from before a refresh goes on; an old one is cleared away
    const mine = Object.entries((await st.db.ref(st.P.rooms).once('value')).val() || {}).filter(([k, r]) => C.CODE.test(k) && r && r.host === st.me.participantId).sort((a, b) => Number(b[1].createdAt) - Number(a[1].createdAt));
    const live = mine.find(([, r]) => r.state !== 'ended' && now() - Number(r.createdAt) < C.KEEP_MS);
    mine.forEach(([k]) => { if (!live || k !== live[0]) { roomRef(k).remove().catch(() => {}); inviteRef(k).remove().catch(() => {}); } });
    $('l-msg').classList.add('hidden'); $('l-body').classList.remove('hidden'); paint();
    if (live) { watch(live[0]); recall(); }
  }
  main().catch(fail);
})();
