/* Shorashim revamp, student page (Level 1 pilot). One screen, he never chooses: Start builds the day, one question at a time.
   Saves per word after every answer, so closing the tab loses nothing. Reads/writes only shorashimPath/... (own node). */
(function () {
  'use strict';
  const E = window.ShorashimEngine, Q = window.ShorashimQuiz, S = window.ShorashimStore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const VIEWS = ['v-load', 'v-blocked', 'v-home', 'v-intro', 'v-q', 'v-done'];
  const show = v => VIEWS.forEach(id => $(id).classList.toggle('hidden', id !== v));
  const status = (t, err) => { const s = $('status'); s.textContent = t || ''; s.classList.toggle('err', !!err); if (t && !err) setTimeout(() => { if (s.textContent === t) s.textContent = ''; }, 2500); };
  const block = msg => { $('blockedMsg').textContent = msg; show('v-blocked'); };

  const st = { bank: null, store: null, readOnly: false, day: '', words: {}, profile: null, summary: null, plan: null, queue: [], idx: 0, answered: 0, right: 0, points: 0, startedAt: 0, seconds: 0, locked: false, events: [], tot: { planned: 0, done: 0, right: 0, seconds: 0, points: 0 }, lastTick: 0, pointsTotal: 0 };

  function speak(text) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .9; window.speechSynthesis.speak(u);
    } catch (e) { /* no voice: the page still works */ }
  }
  const ent = (() => { let m = null; return id => { if (!m) m = new Map(st.bank.entries.map(e => [e.id, e])); return m.get(id); }; })();

  /* ---------- home ---------- */
  function renderHome() {
    const lvl = st.profile.level, L = st.bank.levels[lvl - 1];
    $('lvlTag').textContent = 'Level ' + lvl;
    $('levelTitle').textContent = 'Level ' + lvl + ' words';
    const ids = L.ids;
    const stat = id => E.statusOf(st.words[id]);
    const mastered = ids.filter(id => stat(id) === 'mastered').length;
    $('levelCount').textContent = mastered + ' of ' + ids.length + ' mastered';
    $('levelBar').style.width = Math.round(100 * mastered / ids.length) + '%';
    $('tiles').innerHTML = ids.map(id => {
      const e = ent(id), s = stat(id), cls = s === 'mastered' ? 'm' : (s === 'new' ? 'new' : (s === 'needs' ? 'n' : 'l'));
      return `<div class="tile ${cls}"><span class="he" dir="rtl" lang="he">${esc(e.he)}</span><span class="en">${s === 'new' ? '&nbsp;' : esc(e.en)}</span></div>`;
    }).join('');
    const sm = E.summary(st.bank, st.words, st.profile);
    $('counts').innerHTML = `<span class="chip m">${sm.mastered} mastered</span><span class="chip l">${sm.learning} learning</span>` + (sm.needsWork ? `<span class="chip n">${sm.needsWork} need work</span>` : '');
    $('levelRule').textContent = `Next level opens at ${E.needToOpen(ids.length)} of ${ids.length} mastered.`;
    const plan = makePlan(false);
    $('planText').textContent = Q.planSummaryText(plan);
    $('startBtn').disabled = !plan.items.length;
    show('v-home');
  }

  function makePlan(noNew) {
    const last = st.profile.lastActive ? S.schoolDay(new Date(st.profile.lastActive)) : '';
    const mins = st.profile.totalActiveSeconds && st.summary && st.summary.sessions ? st.summary.totalMinutes / st.summary.sessions : 8;
    return E.buildPlan({ bank: st.bank, words: st.words, profile: st.profile, day: st.day, minutes: mins || 8, lastActiveDay: last, noNew: noNew });
  }

  /* ---------- a session ---------- */
  function begin(noNew) {
    const plan = makePlan(noNew);
    if (!plan.items.length) { renderHome(); return; }
    st.plan = plan; st.queue = plan.items.slice(); st.idx = 0; st.answered = 0; st.right = 0; st.points = 0; st.events = []; st.startedAt = Date.now(); st.lastTick = Date.now(); st.tot.planned += plan.items.length;
    next();
  }

  function next() {
    if (st.idx >= st.queue.length) return finish();
    const item = st.queue[st.idx];
    const w = st.words[item.id];
    $('qBar').style.width = Math.round(100 * st.idx / st.queue.length) + '%';
    $('qCount').textContent = (st.idx + 1) + ' of ' + st.queue.length;
    if (!w && item.reason === 'new') return intro(item); // a brand-new word is shown once before it is asked
    ask(item);
  }

  function intro(item) {
    const e = ent(item.id);
    $('introHe').textContent = e.he; $('introEn').textContent = e.en;
    $('introSpeak').onclick = () => speak(e.en);
    $('introGo').onclick = () => { item.shown = true; ask(item); };
    show('v-intro'); speak(e.en);
  }

  function ask(item) {
    const q = Q.build({ bank: st.bank, words: st.words, id: item.id, activity: item.activity, rand: Math.random });
    st.q = q; st.item = item; st.locked = false; st.mistake = false;
    $('qText').textContent = q.type === 'match' ? 'Match each Hebrew word to its meaning.' : q.text;
    $('feedback').textContent = ''; $('feedback').className = 'feedback';
    $('nextBtn').disabled = true;
    const pr = $('qPrompt'); pr.innerHTML = '';
    $('choices').classList.toggle('hidden', q.type === 'match'); $('matchBoard').classList.toggle('hidden', q.type !== 'match');
    if (q.type === 'match') renderMatch(q);
    else {
      if (q.prompt.he) pr.innerHTML = `<span class="he" dir="rtl" lang="he">${esc(q.prompt.he)}</span>`;
      else if (q.prompt.en) pr.innerHTML = `<span class="en">${esc(q.prompt.en)}</span>`;
      else { pr.innerHTML = '<button type="button" class="btn ghost speak" id="again">🔊 Hear it</button>'; $('again').onclick = () => speak(q.prompt.speak); speak(q.prompt.speak); }
      const heb = q.type !== 'heb_to_meaning';
      $('choices').innerHTML = q.choices.map(c => `<button type="button" class="choice${heb ? ' he' : ''}" data-id="${esc(c.id)}" ${heb ? 'dir="rtl" lang="he"' : ''}>${esc(c.label)}</button>`).join('');
      $('choices').querySelectorAll('.choice').forEach(b => b.onclick = () => choose(b.dataset.id));
    }
    show('v-q');
  }

  function choose(id) {
    if (st.locked) return; st.locked = true;
    const ok = id === st.q.answer;
    $('choices').querySelectorAll('.choice').forEach(b => {
      b.disabled = true;
      if (b.dataset.id === st.q.answer) b.classList.add('right'); else if (b.dataset.id === id) b.classList.add('wrong');
    });
    record(ok);
  }

  function renderMatch(q) {
    const get = id => q.pairs.find(p => p.id === id);
    $('matchHe').innerHTML = q.hebOrder.map(id => `<button type="button" class="choice he" data-k="${esc(id)}" dir="rtl" lang="he">${esc(get(id).he)}</button>`).join('');
    $('matchEn').innerHTML = q.enOrder.map(id => `<button type="button" class="choice" data-k="${esc(id)}">${esc(get(id).en)}</button>`).join('');
    let sel = null, left = q.pairs.length, wrong = false;
    const all = () => $('matchBoard').querySelectorAll('.choice');
    all().forEach(b => b.onclick = () => {
      if (b.classList.contains('done')) return;
      const isHe = b.parentElement.id === 'matchHe';
      if (!sel || sel.parentElement === b.parentElement) { if (sel) sel.classList.remove('sel'); sel = b; b.classList.add('sel'); return; }
      const a = isHe ? b : sel, e = isHe ? sel : b;
      sel.classList.remove('sel');
      if (a.dataset.k === e.dataset.k) { a.classList.add('done'); e.classList.add('done'); left--; }
      else { if (a.dataset.k === q.target || e.dataset.k === q.target) wrong = true; [a, e].forEach(x => x.classList.add('wrong')); setTimeout(() => [a, e].forEach(x => x.classList.remove('wrong')), 500); }
      sel = null;
      if (!left) { st.locked = true; record(!wrong); }
    });
  }

  /* One answer: engine decides, then it is saved right away (per word). */
  function record(ok) {
    const item = st.item, before = st.words[item.id];
    const w = E.applyAnswer(before || null, { activity: item.activity === 'match' ? 'match' : (st.q.type || item.activity), correct: ok, day: st.day, tries: 1 });
    st.words[item.id] = w;
    st.answered++; st.tot.done++; if (ok) { st.right++; st.tot.right++; st.points += E.questionPoints(true, 1); st.tot.points += E.questionPoints(true, 1); }
    tick();
    $('feedback').textContent = ok ? Q.pickFrom(Q.RIGHT) : Q.pickFrom(Q.WRONG) + ' It is ' + ent(item.id).en + '.';
    $('feedback').className = 'feedback ' + (ok ? 'right' : 'wrong');
    if (!ok) st.queue = E.requeueAfterWrong(st.queue, st.idx, ent(item.id), w, Math.random);
    $('nextBtn').disabled = false; $('nextBtn').focus();
    if (!st.readOnly) st.store.saveWord(item.id, w).catch(() => status('Could not save. Check your connection.', true));
    if (!st.readOnly) saveDaily();
  }

  function elapsed() { return Math.min(86400, Math.round((Date.now() - st.startedAt) / 1000)); }
  /* time counts only between answers shorter than 2 minutes (a boy who walks away does not add hours) */
  function tick() { const n = Date.now(), d = Math.min(120, Math.round((n - st.lastTick) / 1000)); st.lastTick = n; st.tot.seconds = Math.min(86400, st.tot.seconds + d); }

  function saveDaily() {
    const t = st.tot;
    st.store.saveDaily(st.day, { planned: Math.min(1000, t.planned), done: Math.min(1000, t.done), right: Math.min(1000, t.right), seconds: t.seconds, points: Math.min(100000, t.points) }).catch(() => {});
  }

  function finish() {
    const up = E.updateProfile(st.bank, st.words, st.profile);
    st.profile = Object.assign({}, up.profile, { lastActive: Date.now(), totalActiveSeconds: Math.min(999999999, (st.profile.totalActiveSeconds || 0) + Math.min(st.tot.seconds, elapsed())) });
    st.events = up.events;
    const dp = E.dayPoints({ questionPoints: st.points, finishedPlan: true, streakDays: 0 });
    st.pointsTotal = Math.min(99999999, (st.pointsTotal || 0) + dp.total); st.tot.points = Math.min(100000, st.tot.points + dp.effort);
    const sm = E.summary(st.bank, st.words, st.profile);
    if (!st.readOnly) {
      st.store.saveProfile(st.profile).catch(() => status('Could not save.', true));
      st.store.saveSummary({ mastered: sm.mastered, learning: sm.learning, needsWork: sm.needsWork, level: sm.level, lastActive: st.profile.lastActive, totalActiveSeconds: st.profile.totalActiveSeconds }).catch(() => {});
      st.store.savePoints({ total: st.pointsTotal }).catch(() => {});
      saveDaily();
    }
    st.summary = Object.assign({}, st.summary, { sessions: ((st.summary && st.summary.sessions) || 0) + 1, totalMinutes: ((st.summary && st.summary.totalMinutes) || 0) + elapsed() / 60 });
    $('qBar').style.width = '100%';
    $('doneText').textContent = `${st.right} of ${st.answered} right, ${dp.total} points.`;
    $('doneEvents').innerHTML = st.events.map(ev => ev.type === 'levelUp' ? `<li>🏅 Level ${ev.level} complete!</li>` : `<li>🔓 Level ${ev.level} is open!</li>`).join('');
    const more = makePlan(true);
    $('moreBtn').classList.toggle('hidden', !more.items.length);
    show('v-done');
  }

  /* ---------- start ---------- */
  async function start() {
    const studentId = String(sessionStorage.getItem('b3Games_studentId') || '').trim();
    $('who').textContent = String(sessionStorage.getItem('b3Games_studentName') || '');
    $('startBtn').onclick = () => begin(false);
    $('nextBtn').onclick = () => { st.idx++; next(); };
    $('moreBtn').onclick = () => begin(true);
    $('finishBtn').onclick = () => renderHome();
    try {
      const bank = await (await fetch('bank.json?v=20261206-1')).json();
      st.bank = bank; st.day = S.schoolDay();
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
      st.store = S.forStudent(db, info.workspaceId, info.classId, studentId);
      const data = await st.store.load();
      st.words = {}; Object.keys(data.words || {}).forEach(id => { const n = E.normalizeWord(data.words[id]); if (n && ent(id)) st.words[id] = n; });
      st.profile = E.updateProfile(bank, st.words, data.profile || {}).profile;
      st.summary = data.summary || {}; st.pointsTotal = (data.points && data.points.total) || 0;
      const td = (data.daily || {})[st.day];
      if (td) st.tot = { planned: td.planned || 0, done: td.done || 0, right: td.right || 0, seconds: td.seconds || 0, points: td.points || 0 };
      renderHome();
    } catch (e) {
      console.error(e);
      block('Could not load your words. Please refresh the page.');
    }
  }
  start();
})();
