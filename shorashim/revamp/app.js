/* Shorashim revamp, student page (Level 1 pilot). One screen, he never chooses. A placement test the first time, then questions one at a time for as long as he wants (no daily limit).
   Saves per word after every answer, so closing the tab loses nothing. Reads/writes only shorashimPath/... (own node). */
(function () {
  'use strict';
  const E = window.ShorashimEngine, Q = window.ShorashimQuiz, S = window.ShorashimStore, L = window.ShorashimLists;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const VIEWS = ['v-load', 'v-blocked', 'v-pintro', 'v-home', 'v-intro', 'v-q', 'v-pdone', 'v-done'];
  const show = v => VIEWS.forEach(id => $(id).classList.toggle('hidden', id !== v));
  const status = (t, err) => { const s = $('status'); s.textContent = t || ''; s.classList.toggle('err', !!err); if (t && !err) setTimeout(() => { if (s.textContent === t) s.textContent = ''; }, 2500); };
  const block = msg => { $('blockedMsg').textContent = msg; show('v-blocked'); };

  const st = { bank: null, store: null, readOnly: false, day: '', words: {}, profile: null, teacher: null, summary: null, hist: [], sinceMaint: 0, sinceGame: 0, answered: 0, right: 0, points: 0, masteredNow: 0, startedAt: 0, seconds: 0, locked: false, events: [], tot: { planned: 0, done: 0, right: 0, seconds: 0, points: 0 }, lastTick: 0, secSaved: 0, pointsTotal: 0, mode: 'learn', pl: null, plQ: null };

  function speak(text) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .9; window.speechSynthesis.speak(u);
    } catch (e) { /* no voice: the page still works */ }
  }
  /* Every English word on the page has its own 🔊 that reads it aloud on tap (for boys who cannot read it yet). */
  const say = (text, cls) => `<button type="button" class="say${cls ? ' ' + cls : ''}" data-say="${esc(text)}" aria-label="Hear ${esc(text)}">🔊</button>`;
  document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('.say'); if (b && b.dataset.say) speak(b.dataset.say); });
  const ent = (() => { let m = null; return id => { if (!m) m = new Map(st.bank.entries.map(e => [e.id, e])); return m.get(id); }; })();

  /* ---------- home ---------- */
  function renderHome() {
    const lvl = st.profile.level, L = st.bank.levels[lvl - 1];
    $('lvlTag').textContent = 'Level ' + lvl;
    $('levelTitle').textContent = st.list && st.list.name ? st.list.name : 'Level ' + lvl + ' words';
    const ids = L.ids;
    const stat = id => E.statusOf(st.words[id]);
    const mastered = ids.filter(id => stat(id) === 'mastered').length;
    $('levelCount').textContent = mastered + ' of ' + ids.length + ' mastered';
    $('levelBar').style.width = Math.round(100 * mastered / ids.length) + '%';
    $('tiles').innerHTML = ids.map(id => {
      const e = ent(id), s = stat(id), cls = s === 'mastered' ? 'm' : (s === 'new' ? 'new' : (s === 'needs' ? 'n' : 'l'));
      return `<div class="tile ${cls}"><span class="he" dir="rtl" lang="he">${esc(e.he)}</span><span class="en">${s === 'new' ? '&nbsp;' : esc(e.en) + say(e.en, 'tiny')}</span></div>`;
    }).join('');
    const sm = E.summary(st.bank, st.words, st.profile);
    $('counts').innerHTML = `<span class="chip m">${sm.mastered} mastered</span><span class="chip l">${sm.learning} learning</span>` + (sm.needsWork ? `<span class="chip n">${sm.needsWork} need work</span>` : '');
    $('levelRule').textContent = 'You started at Level ' + (st.profile.start || 1) + '. A word is mastered when you get it right several times, spread out.';
    const next = pick();
    $('planText').textContent = Q.homeText({ reviews: E.reviewsDue(st.words, st.day), hasNew: !!next && next.reason === 'new' || hasFresh(), allDone: !next });
    $('startBtn').disabled = !next;
    show('v-home');
  }
  const hasFresh = () => { for (let n = st.profile.start || 1; n <= st.bank.levels.length; n++) for (const id of st.bank.levels[n - 1].ids) if (!st.words[id]) return true; return false; };

  /* ---------- a session: no plan, no limit ---------- */
  const pick = () => E.pickNext({ bank: st.bank, words: st.words, profile: st.profile, day: st.day, rand: Math.random, hist: st.hist, sinceMaint: st.sinceMaint, sinceGame: st.sinceGame });

  function begin() {
    st.mode = 'learn'; st.hist = []; st.sinceMaint = 0; st.sinceGame = 0; st.answered = 0; st.right = 0; st.points = 0; st.masteredNow = 0; st.events = [];
    st.startedAt = Date.now(); st.lastTick = Date.now();
    $('nextBtn').classList.remove('hidden'); $('unsureBtn').classList.add('hidden'); $('stopBtn').classList.remove('hidden');
    next();
  }

  function next() {
    const item = pick();
    if (!item) return finish();
    st.item = item;
    const lvl = st.profile.level, ids = st.bank.levels[lvl - 1].ids;
    const mastered = ids.filter(id => E.statusOf(st.words[id]) === 'mastered').length;
    $('qBar').style.width = Math.round(100 * mastered / ids.length) + '%';
    $('qCount').textContent = 'Level ' + lvl + ': ' + mastered + ' of ' + ids.length + ' mastered';
    if (!st.words[item.id] && item.reason === 'new') return intro(item); // a brand-new word is shown once before it is asked
    ask(item);
  }

  function intro(item) {
    const e = ent(item.id);
    $('introHe').textContent = e.he; $('introEn').textContent = e.en;
    $('introSpeak').onclick = () => speak(e.en);
    $('introGo').onclick = () => { item.shown = true; ask(item); };
    show('v-intro'); speak(e.en);
  }

  /* One question on screen. item = { id, activity }; in the placement test the same screen has a "Not sure" button and no feedback. */
  function ask(item) {
    const q = Q.build({ bank: st.bank, words: st.mode === 'place' ? {} : st.words, id: item.id, activity: item.activity, rand: Math.random });
    st.q = q; st.item = item; st.locked = false;
    $('qText').textContent = q.type === 'match' ? 'Quick game: match each Hebrew word to its meaning.' : q.text;
    $('feedback').innerHTML = ''; $('feedback').className = 'feedback';
    $('nextBtn').disabled = true; $('unsureBtn').disabled = false;
    const pr = $('qPrompt'); pr.innerHTML = '';
    $('choices').classList.toggle('hidden', q.type === 'match'); $('matchBoard').classList.toggle('hidden', q.type !== 'match');
    if (q.type === 'match') renderMatch(q);
    else {
      if (q.prompt.he) pr.innerHTML = `<span class="he" dir="rtl" lang="he">${esc(q.prompt.he)}</span>`;
      else if (q.prompt.en) pr.innerHTML = `<span class="en">${esc(q.prompt.en)}</span>` + say(q.prompt.en, 'big');
      else { pr.innerHTML = `<span class="en">${esc(q.prompt.speak)}</span><button type="button" class="btn ghost speak" id="again">🔊 Hear it</button>`; $('again').onclick = () => speak(q.prompt.speak); speak(q.prompt.speak); }   // the English word is shown above the Hebrew choices, with Hear it beside it
      const heb = q.type !== 'heb_to_meaning';
      $('choices').innerHTML = q.choices.map(c => `<div class="cw${heb ? '' : ' hasSay'}"><button type="button" class="choice${heb ? ' he' : ''}" data-id="${esc(c.id)}" ${heb ? 'dir="rtl" lang="he"' : ''}>${esc(c.label)}</button>${heb ? '' : say(c.label)}</div>`).join('');
      $('choices').querySelectorAll('.choice').forEach(b => b.onclick = () => choose(b.dataset.id));
    }
    show('v-q');
  }

  function choose(id) {
    if (st.locked) return; st.locked = true;
    const ok = id === st.q.answer;
    $('unsureBtn').disabled = true;
    $('choices').querySelectorAll('.choice').forEach(b => {
      b.disabled = true;
      if (st.mode === 'place') { if (b.dataset.id === id) b.classList.add('sel'); return; }   // a test does not show the right answer
      if (b.dataset.id === st.q.answer) b.classList.add('right'); else if (b.dataset.id === id) b.classList.add('wrong');
    });
    answered(ok);
  }
  function unsure() { if (st.locked) return; st.locked = true; $('unsureBtn').disabled = true; $('choices').querySelectorAll('.choice').forEach(b => { b.disabled = true; }); answered(false); }

  function renderMatch(q) {
    const get = id => q.pairs.find(p => p.id === id);
    $('matchHe').innerHTML = q.hebOrder.map(id => `<button type="button" class="choice he" data-k="${esc(id)}" dir="rtl" lang="he">${esc(get(id).he)}</button>`).join('');
    $('matchEn').innerHTML = q.enOrder.map(id => `<div class="cw hasSay"><button type="button" class="choice" data-k="${esc(id)}">${esc(get(id).en)}</button>${say(get(id).en)}</div>`).join('');
    let sel = null, left = q.pairs.length, wrong = false;
    const all = () => $('matchBoard').querySelectorAll('.choice');
    all().forEach(b => b.onclick = () => {
      if (b.classList.contains('done')) return;
      const isHe = b.closest('#matchHe') !== null;
      if (!sel || sel.closest('.col') === b.closest('.col')) { if (sel) sel.classList.remove('sel'); sel = b; b.classList.add('sel'); return; }
      const a = isHe ? b : sel, e = isHe ? sel : b;
      sel.classList.remove('sel');
      if (a.dataset.k === e.dataset.k) { a.classList.add('done'); e.classList.add('done'); left--; }
      else { if (a.dataset.k === q.target || e.dataset.k === q.target) wrong = true; [a, e].forEach(x => x.classList.add('wrong')); setTimeout(() => [a, e].forEach(x => x.classList.remove('wrong')), 500); }
      sel = null;
      if (!left) { st.locked = true; answered(!wrong); }
    });
  }

  const answered = ok => (st.mode === 'place' ? placeAnswered(ok) : record(ok));

  /* One answer in a session: the engine decides, then it is saved right away (per word). */
  function record(ok) {
    const item = st.item, before = st.words[item.id];
    // the first question right after a word is introduced is never "spaced out", so it does not count toward mastery
    const gap = (!before && item.reason === 'new') ? 0 : E.gapSince(st.hist, item.id);
    const w = E.applyAnswer(before || null, { activity: item.activity === 'match' ? 'match' : (st.q.type || item.activity), correct: ok, day: st.day, gap });
    st.words[item.id] = w;
    st.hist.push({ id: item.id, ok });
    st.sinceMaint = (item.reason === 'review' || item.reason === 'filler') ? 0 : st.sinceMaint + 1;
    st.sinceGame = item.game ? 0 : st.sinceGame + 1;
    const pts = E.questionPoints(ok, 1, item.reason);
    st.answered++; st.tot.planned++; st.tot.done++; st.points += pts; st.tot.points += pts;
    if (ok) { st.right++; st.tot.right++; }
    const nowMastered = E.statusOf(before) !== 'mastered' && w.s === 'mastered';
    if (nowMastered) st.masteredNow++;
    tick();
    const e = ent(item.id), hebChoices = (st.q.type || item.activity) !== 'heb_to_meaning' && item.activity !== 'match';
    // a wrong answer on a question whose tiles are Hebrew shows the Hebrew he should have tapped (with nekudos) and its meaning
    const fbText = ok ? (nowMastered ? '⭐ Mastered! ' : '') + Q.pickFrom(Q.RIGHT) : Q.pickFrom(Q.WRONG) + (hebChoices ? '' : ' It is ' + e.en + '.');
    $('feedback').innerHTML = esc(fbText) + (!ok && hebChoices ? ' <span class="fbhe" dir="rtl" lang="he">' + esc(e.he) + '</span> = <span class="fben">' + esc(e.en) + '</span>' : '') + (st.mode === 'place' ? '' : ' ' + say(e.en, 'tiny'));
    $('feedback').className = 'feedback ' + (ok ? 'right' : 'wrong');
    $('nextBtn').disabled = false; $('nextBtn').focus();
    if (!st.readOnly) st.store.saveWord(item.id, w).catch(() => status('Could not save. Check your connection.', true));
    if (!st.readOnly) saveDaily();
    if (st.answered % 10 === 0) saveProfile();
  }

  function elapsed() { return Math.min(86400, Math.round((Date.now() - st.startedAt) / 1000)); }
  /* time counts only between answers shorter than 2 minutes (a boy who walks away does not add hours) */
  function tick() { const n = Date.now(), d = Math.min(120, Math.round((n - st.lastTick) / 1000)); st.lastTick = n; st.tot.seconds = Math.min(86400, st.tot.seconds + d); }

  function saveDaily() {
    const t = st.tot;
    st.store.saveDaily(st.day, { planned: Math.min(1000, t.planned), done: Math.min(1000, t.done), right: Math.min(1000, t.right), seconds: t.seconds, points: Math.min(100000, t.points) }).catch(() => {});
  }
  function saveProfile() {
    const up = E.updateProfile(st.bank, st.words, st.profile);
    st.profile = Object.assign({}, up.profile, { lastActive: Date.now(), totalActiveSeconds: Math.min(999999999, (st.profile.totalActiveSeconds || 0) + Math.max(0, st.tot.seconds - st.secSaved)) });
    st.secSaved = st.tot.seconds;
    st.events = st.events.concat(up.events);
    if (st.readOnly) return;
    const sm = E.summary(st.bank, st.words, st.profile);
    // a start level is only ever saved with its source (the test or the teacher); a default one in memory is never written
    const toSave = Object.assign({}, st.profile); if (toSave.startBy !== 'test' && toSave.startBy !== 'teacher') { delete toSave.start; delete toSave.startBy; delete toSave.placedAt; }
    st.store.saveProfile(toSave).catch(() => status('Could not save.', true));
    st.store.saveSummary({ mastered: sm.mastered, learning: sm.learning, needsWork: sm.needsWork, level: sm.level, lastActive: st.profile.lastActive, totalActiveSeconds: st.profile.totalActiveSeconds }).catch(() => {});
  }

  function finish() {
    st.pointsTotal = Math.min(99999999, (st.pointsTotal || 0) + st.points);
    tick(); saveProfile();
    if (!st.readOnly) { st.store.savePoints({ total: st.pointsTotal }).catch(() => {}); saveDaily(); }
    st.summary = Object.assign({}, st.summary, { sessions: ((st.summary && st.summary.sessions) || 0) + 1, totalMinutes: ((st.summary && st.summary.totalMinutes) || 0) + elapsed() / 60 });
    $('qBar').style.width = '100%';
    $('doneText').textContent = st.answered ? `${st.right} of ${st.answered} right, ${st.masteredNow} ${st.masteredNow === 1 ? 'word' : 'words'} mastered, ${st.points} points.` : 'See you next time!';
    $('doneEvents').innerHTML = st.events.map(ev => ev.type === 'levelUp' ? `<li>🏅 Level ${ev.level} complete!</li>` : '').join('');
    $('moreBtn').classList.toggle('hidden', !pick());
    show('v-done');
  }

  /* ---------- placement test (first time, or when the teacher asks for a retake) ---------- */
  function placeBegin() {
    st.mode = 'place'; st.pl = E.placementStart(st.bank); st.startedAt = Date.now(); st.lastTick = Date.now();
    $('nextBtn').classList.add('hidden'); $('unsureBtn').classList.remove('hidden'); $('stopBtn').classList.add('hidden');
    placeNext();
  }
  function placeNext() {
    const q = E.placementNext(st.pl, st.bank, Math.random);
    if (!q) { st.pl.done = true; return placeFinish(); }
    st.plQ = q;
    $('qBar').style.width = Math.min(95, Math.round(100 * st.pl.asked.length / 24)) + '%';
    $('qCount').textContent = 'Quick word check';
    ask({ id: q.id, activity: q.activity, reason: 'place' });
  }
  function placeAnswered(ok) {
    st.pl = E.placementAnswer(st.pl, st.plQ, ok);
    setTimeout(() => (st.pl.done ? placeFinish() : placeNext()), 350);
  }
  function placeFinish() {
    const known = E.placementKnown(st.pl), fresh = {};
    known.forEach(id => { if (!st.words[id]) { fresh[id] = E.placedWord(st.day, 'heb_to_meaning'); st.words[id] = fresh[id]; } });
    st.profile = Object.assign({}, st.profile, { completed: [], start: st.pl.start, startBy: 'test', placedAt: Math.max(Date.now(), (Number(st.teacher && st.teacher.retakeAt) || 0) + 1) });  // never older than the retake he was asked for (clocks differ)
    st.tot.seconds = Math.min(86400, st.tot.seconds + Math.min(1800, elapsed()));
    if (!st.readOnly && Object.keys(fresh).length) st.store.saveWords(fresh).catch(() => status('Could not save. Check your connection.', true));
    st.mode = 'learn'; st.startedAt = Date.now();
    saveProfile();
    $('pdoneText').textContent = 'You start at Level ' + st.profile.level + '.';
    $('pdoneSub').textContent = known.length ? 'You already knew ' + known.length + (known.length === 1 ? ' word' : ' words') + '. They will come back once in review, just to be sure.' : 'We will learn the words one step at a time.';
    show('v-pdone');
  }

  /* ---------- start ---------- */
  async function start() {
    const studentId = String(sessionStorage.getItem('b3Games_studentId') || '').trim();
    $('who').textContent = String(sessionStorage.getItem('b3Games_studentName') || '');
    $('startBtn').onclick = () => begin();
    $('nextBtn').onclick = () => next();
    $('stopBtn').onclick = () => finish();
    $('unsureBtn').onclick = () => unsure();
    $('moreBtn').onclick = () => begin();
    $('finishBtn').onclick = () => renderHome();
    $('pstartBtn').onclick = () => placeBegin();
    $('pgoBtn').onclick = () => renderHome();
    try {
      const vocab = await (await fetch('bank.json?v=20261206-2')).json();
      st.day = S.schoolDay();
      if (!window.firebase || !window.B3_FIREBASE_CONFIG) throw new Error('Firebase not loaded');
      if (!firebase.apps.length) firebase.initializeApp(window.B3_FIREBASE_CONFIG);
      const account = window.B3TeacherAccountReady ? await window.B3TeacherAccountReady : null;
      if (!studentId) {
        if (account && account.user && account.authorized) return block('Students use this page. Teachers: open the teacher page for this class.');
        return block('Sign in on Fun Torah Tools first, then open Shorashim.');
      }
      if (firebase.auth && !firebase.auth().currentUser) await new Promise(res => { const off = firebase.auth().onAuthStateChanged(u => { if (u) { off(); res(); } }); setTimeout(() => { off(); res(); }, 4000); });
      const db = firebase.database();
      const info = await window.FunTorahStudentClass.resolve(db, studentId);
      if (!info.classId) return block('Ask your teacher to add you to a class.');
      const settings = await S.readSettings(db, info.workspaceId, info.classId);
      if (!settings.enabled) return block('Your teacher has not turned on Shorashim for your class yet.');
      // the list the teacher chose for this class: every question, the placement test and the games use only its words
      const key = String(settings.listKey || 'vocab1');
      const builtin = key === 'vocab1' || /^c-/.test(key) ? [] : ((await (await fetch('lists.json?v=20261207-lists')).json()).lists || []);
      const custom = /^c-/.test(key) ? await S.readList(db, info.workspaceId, info.classId, key).catch(() => null) : null;
      const act = L.activeFor({ settings, vocabBank: vocab, builtin, custom });
      if (act.error) return block(act.error + ' Ask your teacher.');
      st.list = act; const bank = st.bank = act.bank;
      st.store = S.forStudent(db, info.workspaceId, info.classId, studentId);
      const data = await st.store.load();
      st.words = {}; Object.keys(data.words || {}).forEach(id => { const n = E.normalizeWord(data.words[id]); if (n && ent(id)) st.words[id] = n; });
      const res = E.resolvePlacement(data.profile || {}, data.teacher || {}, bank.levels.length);
      st.profile = E.updateProfile(bank, st.words, res.profile).profile;
      st.teacher = data.teacher || {};
      st.summary = data.summary || {}; st.pointsTotal = (data.points && data.points.total) || 0;
      const td = (data.daily || {})[st.day];
      if (td) st.tot = { planned: td.planned || 0, done: td.done || 0, right: td.right || 0, seconds: td.seconds || 0, points: td.points || 0 };
      st.startedAt = Date.now(); st.lastTick = Date.now(); st.secSaved = st.tot.seconds;
      if (res.changed) saveProfile();   // the level the teacher set is now his
      if (res.needTest) { show('v-pintro'); return; }
      renderHome();
    } catch (e) {
      console.error(e);
      block('Could not load your words. Please refresh the page.');
    }
  }
  start();
})();
