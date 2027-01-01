/* Yiddish Story 3 reader (issue 1591). The story is private: text, times, pictures and recording come from the Yiddish server, for a boy only
   the steps his teacher opened, for the class's teacher all of them. Nothing of it is in this repository or kept in the browser.
   Colors: earlier = the class's Story 1 words, every Story 2 word and earlier steps; now = this step's words; later words stay plain. Only the
   places the story itself marks are colored (some words look the same and mean something else). They never depend on a boy's progress.
   Pure functions plus the page; tests: tests/yiddish-story3-reader.test.cjs. */
(function (root) {
  'use strict';
  // 'earlier', 'now' or '' for a marked word in the step on the screen.
  function kind(id, step, {words3, words2, story1Words}) {
    const w = words3.find(x => x.id === id);
    if (w) return w.step === step ? 'now' : w.step < step ? 'earlier' : '';
    return words2.some(x => x.id === id) || (story1Words || []).includes(id) ? 'earlier' : '';
  }
  // The letters of a printed word without the marks around them: ['„', 'word', '."'].
  function split(text) { const m = /^([^\u05D0-\u05EA\uFB1D-\uFB4F]*)(.*?)([^\u05D0-\u05EA\u0591-\u05C7\uFB1D-\uFB4F]*)$/s.exec(text); return [m[1], m[2], m[3]]; }
  // Which phrase and which word are being spoken: {p, phrase, word}; word -1 = this word has no time of its own.
  function spoken(paras, t) {
    let hit = null;
    for (const x of paras) for (let i = 0; i < x.ph.length; i++) if (x.ph[i][0] <= t + 0.05) hit = {p: x.p, phrase: i, end: x.ph[i][1], para: x};
    if (!hit) return null;
    const [, , from, to] = hit.para.ph[hit.phrase], on = t < hit.end; let word = -1;
    if (on) for (let k = from; k < to; k++) { const w = hit.para.t[k]; if (w && w[0] <= t && t < w[1]) word = k; }
    return {p: hit.p, phrase: on ? hit.phrase : -1, word};
  }
  const api = {kind, split, spoken};
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id), audio = $('audio'), box = $('text'), API = window.YiddishAPI;
  const words1 = window.YIDDISH_CONTENT?.words || [], words2 = window.YIDDISH_STORY_2_CONTENT?.words || [];
  const KEY = 'yiddish-story3-reader', LAST = 'yiddish-story3-last-part';
  const query = new URLSearchParams(location.search), stored = (s, k) => { try { return s.getItem(k); } catch (e) { return null; } };
  let S = null, story1Words = null, openSteps = 0, step = 0, pos = 0, activePara = -1, onWord = null, onPhrase = null, moving = false, ready = false, piece = -1, want = null, load = null, freshAt = 0;
  let state = {font: 28, width: 55}; try { state = {...state, ...JSON.parse(localStorage.getItem(KEY) || '{}')}; } catch (e) {}

  // The recording is one piece for each step. Every time in the story counts from the start of the whole recording.
  const from = () => S && piece >= 0 ? S.steps[piece].start : 0, clock = () => want ? want.t : audio.currentTime + from();
  function seek(t, play = false) {
    if (!S) return;
    if (!ready || piece !== step) { want = {t, play}; if (piece !== step) { piece = step; ready = false; audio.src = S.audio[step] || ''; } return; }
    audio.currentTime = Math.max(0, t - from()); if (play) audio.play().catch(() => {});
  }

  /* ---------- open and closed ---------- */
  const shown = on => { document.querySelector('main').hidden = !on; document.querySelector('.lesson-bar').hidden = !on; document.querySelector('.player').hidden = !on; $('lockedNote').hidden = on; };
  function closeStory(text) {
    audio.pause(); shown(false); openSteps = 0;
    // A closed story is taken off the page, not only covered.
    S = null; ready = false; piece = -1; want = null; box.replaceChildren(); $('stage').replaceChildren(); $('thumbs').replaceChildren(); audio.removeAttribute('src');
    const back = document.createElement('a'); back.href = '../index.html'; back.textContent = '← Back to Yiddish'; $('lockedNote').replaceChildren(text, ' ', back);
  }
  function openStory(answer, steps) {
    const first = !S, at = clock(), playing = !audio.paused || !!want?.play; S = answer.content; openSteps = steps; freshAt = Date.now();
    story1Words = Array.isArray(answer.story1Words) ? answer.story1Words : words1.map(w => w.id);
    $('title').textContent = S.title || 'Story 3'; document.title = (S.title || 'Story 3') + ' · Yiddish · SOLS'; $('titleYi').textContent = S.titleYi || ''; $('titleYi').hidden = !S.titleYi;
    $('vocabEarlier').textContent = 'Previously introduced' + (Array.isArray(answer.story1Words) ? '' : ' (standard word list)');
    $('lessonSelect').replaceChildren(...S.steps.map((s, i) => { const o = document.createElement('option'); o.value = String(i); o.disabled = i >= steps; o.textContent = (o.disabled ? '🔒 ' : '') + 'Step ' + (i + 1); return o; }));
    drawText(); ready = false; piece = -1; want = null; shown(true);
    if (first) { const asked = query.has('part') ? Number(query.get('part')) : Number(stored(localStorage, LAST)); chooseStep(Number.isInteger(asked) ? asked : 0); }
    else { const keep = step < steps; chooseStep(step); if (keep) seek(at, playing); }
  }

  /* ---------- text ---------- */
  function drawText() {
    activePara = -1; onWord = onPhrase = null;
    box.replaceChildren(...S.paras.map(x => {
      const e = document.createElement('p'); e.className = 'para'; e.id = 'p' + x.p; e.lang = 'yi'; e.dataset.p = x.p; e.hidden = true;
      x.ph.forEach(([s, , from, to], i) => {
        const ph = document.createElement('span'); ph.className = 'ph'; ph.dataset.s = s; ph.dataset.i = i;
        for (let k = from; k < to; k++) {
          const w = document.createElement('span'); w.className = 'w'; w.dataset.k = k;
          const [a, mid, z] = split(x.w[k]);
          if (x.m[k] && mid) { const v = document.createElement('span'); v.dataset.id = x.m[k]; v.textContent = mid; w.append(a, v, z); } else w.textContent = x.w[k];
          ph.append(w); if (k < to - 1) ph.append(' ');
        }
        e.append(ph); if (i < x.ph.length - 1) e.append(' ');
      });
      e.onclick = ev => {
        const w = ev.target.closest('.w'), ph = ev.target.closest('.ph'), own = w && x.t[Number(w.dataset.k)];
        setActive(x.p, false); seek(own ? own[0] : ph ? Number(ph.dataset.s) : x.ph[0][0], true);
      };
      return e;
    }));
  }
  function paint() {
    const meaning = new Map([...words1, ...words2, ...S.words].map(w => [w.id, w.en]));
    box.querySelectorAll('[data-id]').forEach(v => { const k = kind(v.dataset.id, step, {words3: S.words, words2, story1Words}); v.className = k ? 'vw ' + k : ''; if (k) v.title = meaning.get(v.dataset.id) || ''; else v.removeAttribute('title'); });
  }
  function chooseStep(n) {
    step = Math.max(0, Math.min(openSteps - 1, n)); moving = true; audio.pause();
    const s = S.steps[step];
    box.querySelectorAll('.para').forEach(e => { e.hidden = Number(e.dataset.p) < s.first || Number(e.dataset.p) > s.last; }); box.scrollTop = 0;
    light(null); activePara = -1; setActive(s.first, false); paint();
    $('lessonSelect').value = String(step); $('lessonPrev').disabled = step === 0; $('lessonNext').disabled = step >= openSteps - 1;
    $('lessonCount').textContent = 'Step ' + (step + 1) + ' of ' + S.steps.length + (s.title ? ' · ' + s.title : ''); $('lessonEnd').textContent = '';
    seek(s.start);
    pos = 0; S.pictures.forEach((p, i) => { if (p.at <= s.start + 0.05) pos = i; }); drawPicture();
    try { localStorage.setItem(LAST, String(step)); } catch (e) {}
    moving = false;
  }
  function setActive(p, scroll) {
    if (p === activePara) return; activePara = p; box.querySelectorAll('.para.active').forEach(x => x.classList.remove('active'));
    const e = $('p' + p); if (!e) return; e.classList.add('active'); if (scroll && $('follow').checked) box.scrollTop = e.offsetTop - box.offsetTop - 10;
  }
  function light(at) {
    const e = at && $('p' + at.p), ph = e && at.phrase >= 0 ? e.querySelector('.ph[data-i="' + at.phrase + '"]') : null, w = ph && at.word >= 0 ? ph.querySelector('.w[data-k="' + at.word + '"]') : null;
    const soft = w ? null : ph;
    if (w !== onWord) { onWord?.classList.remove('on'); w?.classList.add('on'); onWord = w; }
    if (soft !== onPhrase) { onPhrase?.classList.remove('on'); soft?.classList.add('on'); onPhrase = soft; }
    // A long paragraph: keep the phrase being spoken in the box.
    if (ph && ph !== light.last && $('follow').checked && !audio.paused) { const r = ph.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.bottom > b.bottom - 10 || r.top < b.top) box.scrollTop += r.top - b.top - 40; } light.last = ph;
  }

  /* ---------- recording ---------- */
  function tick() {
    if (moving || !S || !ready) return;
    const s = S.steps[step], t = clock();
    if (audio.ended) { $('lessonEnd').textContent = step >= S.steps.length - 1 ? 'You finished the story!' : step >= openSteps - 1 ? 'Step complete!' : 'Step complete! Choose Next part to continue.'; return; }
    const at = spoken(S.paras, t); if (at) { setActive(at.p, true); light(at); }
    let j = 0; S.pictures.forEach((p, i) => { if (p.at <= t + 0.05) j = i; }); if (j !== pos) { pos = j; drawPicture(); }
  }
  let raf = 0; const loop = () => { tick(); if (!audio.paused) raf = requestAnimationFrame(loop); };
  audio.addEventListener('loadedmetadata', () => { if (!S || piece !== step) return; ready = true; $('notice').textContent = ''; const w = want; want = null; if (w) seek(w.t, w.play); });
  audio.addEventListener('play', () => { $('lessonEnd').textContent = ''; cancelAnimationFrame(raf); loop(); }); audio.addEventListener('seeked', tick); audio.addEventListener('timeupdate', tick); audio.addEventListener('ended', tick);
  // The private addresses work only for a while: ask for new ones, but not again and again.
  audio.addEventListener('error', () => { if (!S || !audio.getAttribute('src')) return; if (load && Date.now() - freshAt > 60000) load(true); else $('notice').textContent = 'The recording is not ready yet.'; });
  $('speed').onchange = e => { audio.defaultPlaybackRate = audio.playbackRate = +e.target.value; }; $('rewind').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 10); };
  $('full').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch (e) {} };

  /* ---------- pictures ---------- */
  const mine = i => S.pictures[i] && S.pictures[i].at >= S.steps[step].start - 0.05 && S.pictures[i].at < S.steps[step].end;
  function drawPicture() {
    const p = S.pictures[pos], img = document.createElement('img'); if (!p) { $('stage').replaceChildren(); $('caption').textContent = ''; $('thumbs').replaceChildren(); return; }
    img.src = p.src; img.alt = p.caption || ''; img.onerror = () => { if (load && Date.now() - freshAt > 60000) load(true); }; $('stage').replaceChildren(img); if (S.pictures[pos + 1]) new Image().src = S.pictures[pos + 1].src;
    $('caption').textContent = p.caption || ''; $('count').textContent = (pos + 1) + ' / ' + S.pictures.length; $('prev').disabled = pos === 0; $('next').disabled = pos === S.pictures.length - 1;
    // Only this step's pictures as buttons: no long row to scroll.
    $('thumbs').replaceChildren(...S.pictures.map((q, i) => { if (!mine(i) && i !== pos) return ''; const b = document.createElement('button'); b.textContent = i + 1; b.title = q.caption || ''; b.className = i === pos ? 'chosen' : ''; b.onclick = () => goPicture(i); return b; }).filter(Boolean));
  }
  function goPicture(i) {
    if (!S || !S.pictures[i]) return; const at = S.pictures[i].at, k = S.steps.findIndex(s => at >= s.start && at < s.end);
    if (k !== step) chooseStep(k); pos = i; drawPicture(); seek(at);
  }
  $('prev').onclick = () => goPicture(pos - 1); $('next').onclick = () => goPicture(pos + 1);
  document.addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA|AUDIO/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') { goPicture(pos + 1); e.preventDefault(); } if (e.key === 'ArrowLeft') { goPicture(pos - 1); e.preventDefault(); } });

  /* ---------- controls ---------- */
  function sizes() { document.documentElement.style.setProperty('--font', state.font + 'px'); document.documentElement.style.setProperty('--pictureWidth', state.width + '%'); $('fontLabel').textContent = state.font + ' px'; $('width').value = state.width; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  $('smaller').onclick = () => { state.font = Math.max(18, state.font - 2); sizes(); }; $('bigger').onclick = () => { state.font = Math.min(72, state.font + 2); sizes(); };
  $('width').oninput = e => { state.width = +e.target.value; sizes(); }; $('top').onclick = () => { box.scrollTop = 0; };
  $('lessonSelect').onchange = e => chooseStep(Number(e.target.value)); $('lessonPrev').onclick = () => chooseStep(step - 1); $('lessonNext').onclick = () => chooseStep(step + 1); sizes();

  /* ---------- who is reading ---------- */
  const NOT_YET = 'Your teacher has not opened Story 3 yet.';
  async function boy() {
    let asking = false;
    load = async (again = false) => {
      if (asking) return; asking = true;
      try {
        const st = await API.call('status', {story: 3});
        if (st.noStory) return closeStory('Your teacher has not added a Yiddish story for your class yet.');
        const n = Number(st.config?.unlockedSteps?.[st.student?.classId]) || 0;
        if (st.story !== 3 || st.locked || n < 1) return closeStory(st.notReady ? 'Story 3 is not ready yet.' : NOT_YET);
        if (S && n === openSteps && !again) return;
        const c = await API.call('storyContent', {story: 3}); openStory(c, c.openSteps);
      } catch (e) { if (!S || e.status === 401 || e.status === 403) closeStory(e.message || 'Could not connect. Please try again.'); }
      finally { asking = false; }
    };
    await load(); setInterval(() => { if (!document.hidden) load(); }, 15000);
  }
  function teacher() {
    // A teacher's sign-in can be confirmed late (seen on staging, 28 Dec 2026), so listen again for about a minute.
    let account = null, tries = 0;
    load = async () => {
      try {
        const classId = query.get('class') || (account.access?.classIds || [])[0], c = await API.call('teacherStoryContent', {story: 3, classId, idToken: await account.user.getIdToken()});
        if (c.story !== 3) throw Error('Story 3 is not ready yet.'); openStory(c, c.content.steps.length);
      } catch (e) { if (!S) closeStory(e.message || 'Could not connect. Please try again.'); }
    };
    const take = a => { if (account || !a?.user || !a.authorized) return; account = a; load(); };
    window.B3TeacherAccountReady?.then(take);
    const listen = () => { if (account) return; if (++tries > 10) return closeStory('Open Yiddish first, then choose your story.'); window.B3SiteSettings?.onAuthStateChanged((user, authorized, access) => take({user, authorized, access})); setTimeout(listen, 1000 * tries); }; listen();
  }
  if (window.B3Guest && window.B3Guest.isGuest()) closeStory('Story 3 is for signed-in boys.');
  else if (stored(sessionStorage, 'yiddishSession')) boy(); else teacher();
})(typeof window !== 'undefined' ? window : globalThis);
