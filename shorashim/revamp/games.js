/* Shorashim revamp: the games, drawn into a box. Tap or drag only, no typing.
   Every game gets (box, data, o) and returns a stop() function. o = { say(text, cls), onDone(result), B (the shoresh bank, for the shoresh games) }.
   result = { ok } for a scored game (ok = no mistakes), or { effort: true, points? } for the practice games (flashcard, tracing, memory flip): points and practice credit, never right or wrong.
   Sound: no game plays a sound by itself; English words only have a 🔊 button he presses. Hebrew words never need one. */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const NIKUD = /[֑-ׇ]/g;
  const timers = () => { const t = { ids: [], raf: 0, on: true }; t.set = (f, ms) => { const id = setTimeout(() => { if (t.on) f(); }, ms); t.ids.push(id); return id; }; t.stop = () => { t.on = false; t.ids.forEach(clearTimeout); cancelAnimationFrame(t.raf); }; return t; };
  const prompt = (q, o) => q.prompt.he ? `<div class="gprompt he" dir="rtl" lang="he">${esc(q.prompt.he)}</div>` : `<div class="gprompt"><span class="en">${esc(q.prompt.en)}</span><button type="button" class="btn ghost speak" data-say="${esc(q.prompt.en)}" aria-label="Hear ${esc(q.prompt.en)}">🔊 Hear it</button></div>`;

  /* ----- Memory flip: 6 numbered cards face down. For fun only: a wrong flip means he forgot where the card was, not the word,
     so it ends with points (more for fewer wrong flips) and practice credit, never a right or wrong. ----- */
  function memory(box, q, o) {
    let open = [], matched = new Set(), busy = false, mistakes = 0, done = false; const T = timers();
    const paint = () => {
      box.innerHTML = '<div class="mgrid">' + q.cards.map(c => {
        const p = q.pairs.find(x => x.id === c.id), up = matched.has(c.n) || open.includes(c.n);
        const face = c.side === 'he' ? `<button type="button" class="mc up he${matched.has(c.n) ? ' ok' : ''}" dir="rtl" lang="he" disabled>${esc(p.he)}</button>`
          : `<button type="button" class="mc up${matched.has(c.n) ? ' ok' : ''}" disabled>${esc(p.en)}</button>` + o.say(p.en, 'tiny');
        return `<div class="mcell${up ? ' faceup' : ''}">` + (up ? face : `<button type="button" class="mc down" data-n="${c.n}" aria-label="Card ${c.n}"><span class="mnum">${c.n}</span></button>`) + '</div>';
      }).join('') + '</div>';
      box.querySelectorAll('.mc.down').forEach(b => b.onclick = () => flip(Number(b.dataset.n)));
    };
    const flip = n => {
      if (busy || done || open.includes(n) || matched.has(n)) return;
      open.push(n); paint();
      if (open.length < 2) return;
      const [a, b] = open.map(k => q.cards.find(c => c.n === k));
      if (a.id === b.id && a.side !== b.side) {
        open.forEach(k => matched.add(k)); open = []; paint();
        if (matched.size === q.cards.length) { done = true; T.set(() => o.onDone({ effort: true, points: mistakes <= 2 ? 6 : 4 }), 700); }
      } else { mistakes++; busy = true; T.set(() => { open = []; busy = false; paint(); }, 1100); }
    };
    paint();
    return T.stop;
  }

  /* ----- True or false: "does this Hebrew word mean this?" ----- */
  function truefalse(box, q, o) {
    let i = 0, wrong = 0, locked = false; const T = timers();
    const show = () => {
      const r = q.rounds[i];
      box.innerHTML = `<div class="tfround"><p class="tfcount">${i + 1} of ${q.rounds.length}</p>`
        + `<div class="tfpair"><span class="he" dir="rtl" lang="he">${esc(r.he)}</span><span class="tfeq">means</span><span class="en">${esc(r.en)}</span>${o.say(r.en, 'big')}</div>`
        + '<div class="row"><button type="button" class="btn tfyes" data-a="1">✓ Yes</button><button type="button" class="btn tfno" data-a="0">✗ No</button></div><p class="tfmsg" aria-live="polite"></p></div>';
      locked = false; box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => answer(b.dataset.a === '1'));
    };
    const answer = said => {
      if (locked) return; locked = true;
      const r = q.rounds[i], ok = said === r.yes; if (!ok) wrong++;
      box.querySelectorAll('[data-a]').forEach(b => { b.disabled = true; if ((b.dataset.a === '1') === r.yes) b.classList.add('right'); else if ((b.dataset.a === '1') === said) b.classList.add('wrong'); });
      box.querySelector('.tfmsg').textContent = ok ? '✓ Right!' : (r.yes ? '✗ Not quite. Yes, it does mean that.' : '✗ Not quite. No, it does not mean that.');
      T.set(() => { i++; if (i < q.rounds.length) show(); else o.onDone({ ok: wrong === 0 }); }, 1100);
    };
    show();
    return T.stop;
  }

  /* ----- Word race: answer before the robot finishes (either direction). A right answer is right even when the robot wins. ----- */
  function race(box, q, o) {
    const he = q.type === 'meaning_to_heb', T = timers(); let mistakes = 0, done = false; const t0 = Date.now(), LIMIT = 9000;
    box.innerHTML = `${prompt(q, o)}<div class="racetrack"><div class="lane"><span class="racer you" id="rcYou">🏎️</span></div><div class="lane"><span class="racer bot" id="rcBot">🤖</span></div></div>`
      + '<div class="choices rc">' + q.choices.map(c => `<div class="cw${he ? '' : ' hasSay'}"><button type="button" class="choice${he ? ' he' : ''}" data-id="${esc(c.id)}"${he ? ' dir="rtl" lang="he"' : ''}>${esc(c.label)}</button>${he ? '' : o.say(c.label)}</div>`).join('') + '</div><p class="tfmsg" aria-live="polite"></p>';
    const bot = box.querySelector('#rcBot'), you = box.querySelector('#rcYou'), msg = box.querySelector('.tfmsg');
    const frame = () => { if (done) return; const p = Math.min(1, (Date.now() - t0) / LIMIT); bot.style.left = (1 + p * 86) + '%'; if (p < 1) T.raf = requestAnimationFrame(frame); else msg.textContent = 'The robot is at the finish, but you can still answer.'; };
    frame();
    box.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      if (done) return;
      if (b.dataset.id === q.answer) {
        done = true; const won = Date.now() - t0 < LIMIT; you.style.left = '87%'; b.classList.add('right');
        box.querySelectorAll('.choice').forEach(x => { x.disabled = true; });
        msg.textContent = won ? '🏁 You won the race!' : '✓ Right! The robot was faster this time.';
        T.set(() => o.onDone({ ok: mistakes === 0, bonus: won ? 5 : 0 }), 1100);
      } else { mistakes++; b.classList.add('wrong'); b.disabled = true; msg.textContent = '✗ Not that one. Try another.'; }
    });
    return () => { done = true; T.stop(); };
  }

  /* Whack-a-word: a tap this soon after a sign comes up is ignored (neither right nor wrong): it was still moving */
  const WHACK_GRACE = 450;
  const tapTooSoon = (movedAt, now) => !!movedAt && now - movedAt >= 0 && now - movedAt < WHACK_GRACE;

  /* moving or popping Hebrew words (English meaning shown above with Hear it): shared answer handling */
  function hebTargets(box, q, o, cls, layout) {
    const T = timers(); let mistakes = 0, done = false;
    box.innerHTML = `${prompt(q, o)}<div class="arena ${cls}" id="arena">` + q.choices.map(c => `<button type="button" class="target he" data-id="${esc(c.id)}" dir="rtl" lang="he">${esc(c.label)}</button>`).join('') + '</div><p class="tfmsg" aria-live="polite"></p>';
    const arena = box.querySelector('#arena'), msg = box.querySelector('.tfmsg'), items = Array.from(arena.querySelectorAll('.target'));
    items.forEach(b => b.onclick = () => {
      if (done || b.disabled) return;
      if (b.dataset.id === q.answer) { done = true; b.classList.add('right'); items.forEach(x => { x.disabled = true; }); msg.textContent = '✓ Got it!'; T.set(() => o.onDone({ ok: mistakes === 0 }), 900); }
      else { mistakes++; b.classList.add('wrong'); b.disabled = true; msg.textContent = '✗ Not that one. Try another.'; }
    });
    layout(arena, items, T, () => done);
    return () => { done = true; T.stop(); };
  }

  /* ----- Target shoot: the Hebrew words drift around the arena; tap the right one ----- */
  function shoot(box, q, o) {
    return hebTargets(box, q, o, 'shoot', (arena, items, T, isDone) => {
      const W = () => arena.clientWidth, H = () => arena.clientHeight;
      const st = items.map(b => ({ b, x: 20 + Math.random() * (W() - 200), y: 10 + Math.random() * (H() - 90), vx: (Math.random() < .5 ? -1 : 1) * (1.1 + Math.random() * .9), vy: (Math.random() < .5 ? -1 : 1) * (.7 + Math.random() * .7) }));
      const step = () => {
        if (isDone()) return;
        st.forEach(t => { const w = t.b.offsetWidth, h = t.b.offsetHeight; t.x += t.vx; t.y += t.vy; if (t.x < 4 || t.x + w > W() - 4) t.vx *= -1; if (t.y < 4 || t.y + h > H() - 4) t.vy *= -1; t.x = Math.max(4, Math.min(W() - w - 4, t.x)); t.y = Math.max(4, Math.min(H() - h - 4, t.y)); t.b.style.transform = `translate(${t.x}px,${t.y}px)`; });
        T.raf = requestAnimationFrame(step);
      };
      step();
    });
  }

  /* ----- Whack-a-word: a grassy field of holes; each Hebrew word (with nekudos) is a wooden sign that pops up and down in ITS OWN hole.
     The English word to whack is on the banner (with 🔊). Which hole a word is in is shuffled only between questions (a new game each question),
     never while he plays. Fair taps: a sign can be whacked only once it is fully up (WHACK_GRACE after it rose) and before it starts going down,
     so a tap as a sign moves is ignored, neither right nor wrong. Score = his points; hearts = wrong whacks left (a wrong whack is still a
     miss for this question, like every meaning game); the timer bar only gives a speed bonus, running out is never a miss. ----- */
  const WHACK = Object.freeze({ holes: 6, up: 2600, down: 900, jitter: 500, time: 15000, bonus: 5, bonk: 340 });
  /* a short wooden "bonk" when the mallet lands on a sign (made here, no sound file; only ever after his own tap) */
  let bonkCtx = null;
  function bonk(loud) {
    try {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      bonkCtx = bonkCtx || new AC(); const c = bonkCtx, t = c.currentTime, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(loud ? 320 : 240, t); osc.frequency.exponentialRampToValueAtTime(70, t + 0.16);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud ? 0.5 : 0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(g); g.connect(c.destination); osc.start(t); osc.stop(t + 0.22);
    } catch (x) { /* no sound is fine */ }
  }
  /* how big the Hebrew is on a sign: as big as fits the board (short words biggest) */
  const signSize = he => { const n = String(he).replace(NIKUD, '').replace(/\s/g, '').length; return n <= 2 ? 1 : n <= 3 ? 0.92 : n <= 5 ? 0.78 : n <= 7 ? 0.62 : 0.5; };
  function whack(box, q, o) {
    const T = timers(); let mistakes = 0, done = false, lives = 3; const t0 = Date.now();
    const words = q.choices.slice(0, WHACK.holes);
    if (!words.some(c => c.id === q.answer)) words[0] = q.choices.find(c => c.id === q.answer);
    const spots = shuffle(Array.from({ length: WHACK.holes }, (_, i) => i)), at = new Array(WHACK.holes).fill(null);
    words.forEach((c, i) => { at[spots[i]] = c; });   // shuffled once, for this question only
    const pts = typeof o.points === 'function' ? Number(o.points()) || 0 : 0;
    const hearts = () => Array.from({ length: 3 }, (_, i) => `<i class="${i < lives ? 'on' : 'off'}">${i < lives ? '❤️' : '🤍'}</i>`).join('');
    box.innerHTML = '<div class="wk"><div class="arena whack wkfield" id="arena">' + at.map((c, i) => `<div class="hole r${i < 3 ? 1 : 2} c${(i % 3) + 1}" data-h="${i}" data-overlap-ok="a sign pops in and out of its own hole"><span class="slot">` + (c ? `<span class="pop"><button type="button" class="target he sign" data-id="${esc(c.id)}" dir="rtl" lang="he" tabindex="-1" style="--k:${signSize(c.label)}">${esc(c.label)}</button></span>` : '') + '</span><span class="lip"></span></div>').join('')
      + `<div class="wktop"><div class="wkscore" aria-label="Score">🏆<span>Score<b>${pts.toLocaleString('en-US')}</b></span></div>`
      + `<div class="wkbanner gprompt">${o.say(q.prompt.en, 'wksay')}<span class="wklabel">Whack the word:</span><span class="en">${esc(String(q.prompt.en).toUpperCase())}</span></div>`
      + `<div class="wkside"><div class="wklives" aria-label="Wrong whacks left">${hearts()}</div><div class="wktime" aria-label="Time for a bonus"><span>⏱</span><div class="wkbar"><i id="wkBar"></i></div></div></div></div>`
      + '<span class="mallet rest" aria-hidden="true"></span></div>'
      + '<p class="tfmsg" aria-live="polite"></p></div>';
    const arena = box.querySelector('#arena'), msg = box.querySelector('.tfmsg'), bar = box.querySelector('#wkBar'), mallet = arena.querySelector('.mallet');
    const holes = Array.from(arena.querySelectorAll('.hole')).filter(h => h.querySelector('.sign'));   // the empty holes stay empty
    const state = new Map(holes.map(h => [h, { up: false, upAt: 0 }]));
    const rise = h => { if (done) return; const s = state.get(h), b = h.querySelector('.sign'); if (b.disabled) return; s.up = true; s.upAt = Date.now(); h.classList.add('up'); b.tabIndex = 0; T.set(() => sink(h), WHACK.up + Math.random() * WHACK.jitter); };
    const sink = h => { if (done) return; const s = state.get(h), b = h.querySelector('.sign'); s.up = false; h.classList.remove('up'); b.tabIndex = -1; if (!b.disabled) T.set(() => rise(h), WHACK.down + Math.random() * WHACK.jitter); };
    shuffle(holes).forEach((h, i) => T.set(() => rise(h), 150 + i * 320));   // they come up one after another, then each keeps its own rhythm
    const tick = () => { if (done) return; const left = Math.max(0, 1 - (Date.now() - t0) / WHACK.time); bar.style.width = (left * 100) + '%'; if (left > 0) T.raf = requestAnimationFrame(tick); else { bar.parentNode.classList.add('over'); if (!msg.textContent) msg.textContent = 'No bonus this time, but take your time.'; } };
    tick();
    // the mallet follows the mouse (or jumps to a finger) over the field and swings down on every tap
    const aim = e => { const f = arena.getBoundingClientRect(); mallet.classList.remove('rest'); mallet.style.left = (e.clientX - f.left) + 'px'; mallet.style.top = (e.clientY - f.top) + 'px'; };
    const swing = () => { mallet.classList.remove('hit'); void mallet.offsetWidth; mallet.classList.add('hit'); };
    arena.addEventListener('pointermove', aim);
    arena.addEventListener('pointerdown', e => { aim(e); swing(); });
    arena.addEventListener('pointerleave', () => { mallet.classList.add('rest'); mallet.style.left = ''; mallet.style.top = ''; });
    // a real whack: the sign squashes and drops into its hole (a right one with a little star burst)
    const knock = (h, right) => {
      const s = state.get(h); s.up = false; h.classList.add('bonk'); h.querySelector('.sign').tabIndex = -1; bonk(right);
      if (right) { const st = document.createElement('span'); st.className = 'wkstars'; st.setAttribute('aria-hidden', 'true'); st.setAttribute('data-overlap-ok', 'a quick star burst over the whacked sign');
        st.style.left = (parseFloat(getComputedStyle(h).left) + h.offsetWidth / 2) + 'px'; st.style.top = (h.offsetTop + h.offsetHeight * 0.1) + 'px';
        st.innerHTML = Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45}deg">★</i>`).join(''); arena.appendChild(st); }
      T.set(() => { h.classList.remove('up', 'bonk'); }, WHACK.bonk);
    };
    // the whole sign, and some room around it, counts as a hit (the hole's .hit area), so he does not have to find an exact spot
    holes.forEach(h => {
      const b = h.querySelector('.sign');
      h.addEventListener('click', () => {
        const s = state.get(h);
        if (done || b.disabled || !s.up || tapTooSoon(s.upAt, Date.now())) return;   // only a sign that is fully up: a tap as it moves is ignored
        if (!mallet.classList.contains('hit')) swing();   // a keyboard whack swings the mallet too
        if (b.dataset.id === q.answer) {
          done = true; b.classList.add('right'); h.classList.add('hit'); holes.forEach(x => { x.querySelector('.sign').disabled = true; });
          const won = Date.now() - t0 < WHACK.time;
          msg.textContent = won ? '🔨 Whacked it! Speed bonus!' : '🔨 Whacked it!';
          knock(h, true);
          T.set(() => o.onDone({ ok: mistakes === 0, bonus: won && mistakes === 0 ? WHACK.bonus : 0 }), 900);
        } else {
          mistakes++; lives = Math.max(0, lives - 1); b.classList.add('wrong'); b.disabled = true;
          box.querySelector('.wklives').innerHTML = hearts();
          msg.textContent = '✗ Not that one. Try another.';
          knock(h, false);   // a wrong sign is knocked down too, and stays down
        }
      });
    });
    return () => { done = true; T.stop(); };
  }

  /* ----- Catch the falling word: three Hebrew words fall; tap the right one. A word that lands stays on the ground and can still be tapped:
     being slow is not a miss, only tapping a wrong word is. ----- */
  function catchGame(box, q, o) {
    const T = timers(); let mistakes = 0, done = false; const t0 = Date.now();
    box.innerHTML = `${prompt(q, o)}<div class="arena fall" id="arena">` + q.choices.slice(0, 3).map((c, i) => `<button type="button" class="target he" data-id="${esc(c.id)}" dir="rtl" lang="he" style="left:${4 + i * 33}%">${esc(c.label)}</button>`).join('') + '</div><p class="tfmsg" aria-live="polite"></p>';
    const arena = box.querySelector('#arena'), msg = box.querySelector('.tfmsg'), items = Array.from(arena.querySelectorAll('.target'));
    // make sure the right word is among the three
    if (!items.some(b => b.dataset.id === q.answer)) { const c = q.choices.find(x => x.id === q.answer); items[0].dataset.id = c.id; items[0].textContent = c.label; }
    const dur = items.map((_, i) => 8000 + i * 1600 + Math.random() * 800);
    const frame = () => {
      if (done) return; const H = arena.clientHeight; let falling = 0;
      items.forEach((b, i) => { if (b.disabled) return; const p = Math.min(1, (Date.now() - t0) / dur[i]); b.style.transform = `translateY(${p * (H - b.offsetHeight - 6)}px)`; if (p < 1) falling++; else b.classList.add('landed'); });
      if (!falling) { if (!msg.textContent) msg.textContent = 'They landed. You can still tap the right one.'; return; }   // nothing moves any more: wait for his tap
      T.raf = requestAnimationFrame(frame);
    };
    frame();
    items.forEach(b => b.onclick = () => {
      if (done || b.disabled) return;
      if (b.dataset.id === q.answer) { done = true; b.classList.add('right'); items.forEach(x => { x.disabled = true; }); msg.textContent = '✓ Caught it!'; T.set(() => o.onDone({ ok: mistakes === 0 }), 900); }
      else { mistakes++; b.classList.add('wrong'); b.disabled = true; msg.textContent = '✗ Not that one. Keep looking.'; }
    });
    return () => { done = true; T.stop(); };
  }

  /* ----- Find the shoresh: a real word is shown, pick its shoresh ----- */
  function findshoresh(box, fq, o) {
    let done = false, mistakes = 0; const T = timers(), B = o.B;
    box.innerHTML = `<p class="qsub">Which shoresh is inside this word?</p><div class="gprompt he" id="fsWord" dir="rtl" lang="he">${esc(fq.form.he)}</div>`
      + '<div class="choices">' + fq.choices.map((c, i) => `<div class="cw hasSay"><button type="button" class="choice" data-i="${i}"><span class="he" dir="rtl" lang="he">${esc(c.disp)}</span> <small>${esc(c.gloss)}</small></button>${o.say(c.gloss)}</div>`).join('') + '</div><p class="tfmsg" aria-live="polite"></p>';
    const msg = box.querySelector('.tfmsg');
    box.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      if (done || b.disabled) return; const c = fq.choices[Number(b.dataset.i)];
      if (c.correct) {
        done = true; b.classList.add('right'); box.querySelectorAll('.choice').forEach(x => { x.disabled = true; });
        box.querySelector('#fsWord').innerHTML = B.highlightHTML(fq.form, esc, 'sh-root'); msg.textContent = '✓ Yes! The shoresh letters are marked: ' + fq.form.gloss;
        T.set(() => o.onDone({ ok: mistakes === 0 }), 1800);
      } else { mistakes++; b.classList.add('wrong'); b.disabled = true; msg.textContent = '✗ Not that one. Try another.'; }
    });
    return () => { done = true; T.stop(); };
  }

  /* ----- Spot the words: tap every word that has the shoresh, then Check ----- */
  function spotwords(box, sr, o) {
    const sel = new Set(), T = timers(), B = o.B; let checked = false;
    box.innerHTML = `<p class="qsub">Tap every word that has the shoresh <b class="he" dir="rtl" lang="he">${esc(sr.root.disp)}</b> (${esc(sr.root.gloss)}) ${o.say(sr.root.gloss, 'tiny')}</p>`
      + '<div class="choices spot">' + sr.tiles.map((t, i) => `<button type="button" class="choice he" data-i="${i}" dir="rtl" lang="he">${esc(t.he.replace(/[\[\]]/g, ''))}</button>`).join('') + '</div><div class="row"><button type="button" class="btn primary" id="spotCheck">Check</button></div><p class="tfmsg" aria-live="polite"></p>';
    box.querySelectorAll('.choice').forEach(b => b.onclick = () => { if (checked) return; const i = Number(b.dataset.i); if (sel.has(i)) sel.delete(i); else sel.add(i); b.classList.toggle('sel', sel.has(i)); b.setAttribute('aria-pressed', sel.has(i)); });
    box.querySelector('#spotCheck').onclick = () => {
      if (checked) return; checked = true; const sc = B.scoreSpot(sr.tiles, Array.from(sel));
      box.querySelectorAll('.choice').forEach((b, i) => { b.disabled = true; b.classList.remove('sel'); const t = sr.tiles[i]; b.classList.add(t.has ? 'right' : (sel.has(i) ? 'wrong' : '')); if (t.has) b.innerHTML = B.highlightHTML(t, esc, 'sh-root'); });
      box.querySelector('.tfmsg').textContent = sc.perfect ? '✓ All of them right!' : '✗ ' + sc.points + ' of ' + sc.total + ' right. The words with the shoresh are marked ✓.';
      box.querySelector('#spotCheck').disabled = true; T.set(() => o.onDone({ ok: sc.perfect }), 2200);
    };
    return T.stop;
  }

  /* ----- Tracing: the same as the live tool. The word is drawn in Ktav Yad (ksav) script, every letter has orange stroke-order arrows,
     and each letter is checked off on its own (scribbling is refused). The word is also shown above WITH its nekudos (the gray guide is the letters only). ----- */
  const TRACE_FONT = '"Gveret Levin","Playpen Sans Hebrew","Ktav Yad CLM","Segoe Script","Comic Sans MS",cursive';
  function trace(box, d, o) {
    const W = 900, H = 300, SCALE = 0.5, BRUSH = 30, GAP = 0.16, REF = 300, T = timers(), TS = root.ShorashimTraceStrokes, M = root.ShorashimMastery;
    let dead = false, finished = false;
    // each letter with its marks: the dagesh in בּ כּ פּ תּ and the shin / sin dot are written last, as on the board
    const parts = []; Array.from(String(d.he).split('/')[0].normalize('NFC')).forEach(ch => { if (/[א-ת]/.test(ch)) parts.push({ l: ch, marks: '' }); else if (parts.length && /[\u05BC\u05C1\u05C2]/.test(ch)) parts[parts.length - 1].marks += ch; });
    const letters = parts.map(p => p.l);
    box.innerHTML = '<p class="qsub">Trace every letter. Follow the numbers and the arrows.</p>'
      + `<div class="trword he" dir="rtl" lang="he">${esc(d.he)}</div>`
      + `<div class="tracewrap"><canvas id="trBase" width="${W}" height="${H}"></canvas><canvas id="trInk" width="${W}" height="${H}"></canvas></div>`
      + `<div class="row"><span class="en">${esc(d.en)}</span>${o.say(d.en, 'big')}<button type="button" class="btn ghost" id="trClear">Clear</button></div><p class="tfmsg" id="trMsg" aria-live="polite">Start on the first letter (right side) and follow the arrows.</p>`;
    const stop = () => { dead = true; T.stop(); if (root.__shorashimTrace) root.__shorashimTrace = null; };
    const msg = (t, k) => { const m = box.querySelector('#trMsg'); if (m) { m.textContent = t; m.className = 'tfmsg ' + (k || ''); } };
    if (!TS || !M || !letters.length) { msg('✓ Nice!'); T.set(() => o.onDone({ effort: true }), 800); return stop; }
    const setup = () => {
      if (dead) return;
      const base = box.querySelector('#trBase'), ink = box.querySelector('#trInk'); if (!base || !ink) return;
      const bctx = base.getContext('2d'), ictx = ink.getContext('2d');
      bctx.font = `${REF}px ${TRACE_FONT}`; bctx.textBaseline = 'alphabetic'; bctx.direction = 'ltr';
      const inkOf = l => { const m = bctx.measureText(l); return { w: m.width, asc: m.actualBoundingBoxAscent != null ? m.actualBoundingBoxAscent : REF * 0.85, desc: m.actualBoundingBoxDescent != null ? m.actualBoundingBoxDescent : REF * 0.25 }; };
      const refInk = letters.map(inkOf);
      const refWord = { width: refInk.reduce((a, m) => a + m.w, 0) + (letters.length - 1) * REF * GAP, ascent: Math.max(...refInk.map(m => m.asc)), descent: Math.max(0, ...refInk.map(m => m.desc)) };
      const fit = TS.fitWord(refWord, REF, W, H, 46, 50), size = fit.size, baseline = fit.baseline, font = `${size}px ${TRACE_FONT}`;
      bctx.font = font;
      const widths = letters.map(l => bctx.measureText(l).width), gap = size * GAP, total = widths.reduce((a, b) => a + b, 0) + (letters.length - 1) * gap;
      let x = (W + total) / 2;   // Hebrew reads right to left: the first letter sits at the right
      const pos = letters.map((l, i) => {
        x -= widths[i]; const m = bctx.measureText(l);
        const p = { l, x, w: widths[i], box: { left: x - (m.actualBoundingBoxLeft || 0), right: x + (m.actualBoundingBoxRight != null ? m.actualBoundingBoxRight : widths[i]), top: baseline - (m.actualBoundingBoxAscent != null ? m.actualBoundingBoxAscent : size * 0.85), bottom: baseline + (m.actualBoundingBoxDescent != null ? m.actualBoundingBoxDescent : size * 0.25) } };
        x -= gap; return p;
      });
      const arrows = pos.map(p => TS.arrowsFor(p.l, p.box, 44));
      const guides = pos.map((p, i) => TS.guideFor ? TS.guideFor(p.l, p.box, { marks: parts[i].marks, offset: Math.max(14, size * 0.1) }) : { strokes: [], dots: [] });
      const smallW = Math.round(W * SCALE), smallH = Math.round(H * SCALE), sm = document.createElement('canvas'); sm.width = smallW; sm.height = smallH;
      const sctx = sm.getContext('2d', { willReadFrequently: true });
      const maskOf = draw => { sctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); sctx.clearRect(0, 0, W, H); draw(sctx); const px = sctx.getImageData(0, 0, smallW, smallH).data, out = new Uint8Array(smallW * smallH); for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3] > 40 ? 1 : 0; return out; };
      const setFont = c => { c.font = font; c.textBaseline = 'alphabetic'; c.direction = 'ltr'; };
      const dotDisc = (c, dt, grow) => { c.beginPath(); c.arc(dt.x, dt.y, dt.r + (grow || 0), 0, Math.PI * 2); c.fill(); };
      const letterMasks = pos.map((p, i) => maskOf(c => { setFont(c); c.fillStyle = '#000'; c.fillText(p.l, p.x, baseline); guides[i].dots.forEach(dt => dotDisc(c, dt)); }));
      const tolerance = maskOf(c => { setFont(c); c.fillStyle = '#000'; c.strokeStyle = '#000'; c.lineJoin = 'round'; c.lineWidth = BRUSH * 0.9; pos.forEach((p, i) => { c.fillText(p.l, p.x, baseline); c.strokeText(p.l, p.x, baseline); guides[i].dots.forEach(dt => dotDisc(c, dt, BRUSH * 0.6)); }); });
      let done = pos.map(() => false);
      // which stroke he is on: the first stroke (in board order) of the first unfinished letter that his ink has not covered yet
      const R0 = Math.round(BRUSH * 0.6 * SCALE);
      const inked = (um, q, rad) => { const x0 = Math.round(q.x * SCALE), y0 = Math.round(q.y * SCALE), R1 = rad == null ? R0 : rad, st = Math.max(1, Math.min(3, R1)); for (let dy = -R1; dy <= R1; dy += st) for (let dx = -R1; dx <= R1; dx += st) { const x = x0 + dx, y = y0 + dy; if (x >= 0 && y >= 0 && x < smallW && y < smallH && um[y * smallW + x]) return true; } return false; };
      const covered = (um, pth) => { let n = 0, k = 0; for (let j = 0; j < pth.length; j += 2) { k++; if (inked(um, pth[j])) n++; } return k ? n / k : 1; };
      let strokeDone = guides.map(g => g.strokes.map(() => false)), dotDone = guides.map(g => g.dots.map(() => false));
      const markStrokes = um => guides.forEach((g, i) => { if (done[i]) return; g.strokes.forEach((st, k) => { if (!strokeDone[i][k] && covered(um, st.path) >= 0.75) strokeDone[i][k] = true; }); g.dots.forEach((dt, k) => { if (!dotDone[i][k] && inked(um, dt, Math.max(1, Math.round(dt.r * 0.5 * SCALE)))) dotDone[i][k] = true; }); });   // a dot must be tapped itself, not just passed near
      const current = () => { for (let i = 0; i < pos.length; i++) { if (done[i]) continue; const k = strokeDone[i].indexOf(false); if (k >= 0) return { i, k, dot: false }; const j = dotDone[i].indexOf(false); if (j >= 0) return { i, k: j, dot: true }; return { i, k: -1 }; } return null; };
      const badge = (b, n, on) => { bctx.beginPath(); bctx.arc(b.x, b.y, 12, 0, Math.PI * 2); bctx.fillStyle = on ? '#ea580c' : '#fff'; bctx.fill(); bctx.lineWidth = 2.5; bctx.strokeStyle = on ? '#c2410c' : '#64748b'; bctx.stroke(); bctx.fillStyle = on ? '#fff' : '#334155'; bctx.font = 'bold 16px sans-serif'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.fillText(String(n), b.x, b.y + 1); };
      const guideArrow = (st, look) => {
        const a = st.arrow, h = st.head; bctx.save(); bctx.strokeStyle = bctx.fillStyle = look.c; bctx.lineWidth = look.w; bctx.lineCap = 'round'; bctx.lineJoin = 'round'; bctx.setLineDash([]);
        bctx.beginPath(); bctx.moveTo(a[0].x, a[0].y); a.forEach(q => bctx.lineTo(q.x, q.y)); bctx.stroke();
        const L = 6 + look.w * 2; bctx.beginPath(); bctx.moveTo(h.x + h.ux * L, h.y + h.uy * L); bctx.lineTo(h.x - h.uy * L * 0.75, h.y + h.ux * L * 0.75); bctx.lineTo(h.x + h.uy * L * 0.75, h.y - h.ux * L * 0.75); bctx.closePath(); bctx.fill(); bctx.restore();
      };
      const paintBase = () => {
        bctx.clearRect(0, 0, W, H); setFont(bctx); bctx.lineJoin = 'round'; const cur = current();
        pos.forEach((p, i) => { bctx.fillStyle = done[i] ? '#bbf7d0' : '#d1d5db'; bctx.fillText(p.l, p.x, baseline); bctx.lineWidth = 2; bctx.strokeStyle = done[i] ? '#16a34a' : '#9ca3af'; bctx.setLineDash([]); bctx.strokeText(p.l, p.x, baseline);
          guides[i].dots.forEach((dt, k) => { bctx.fillStyle = done[i] || dotDone[i][k] ? '#16a34a' : '#9ca3af'; dotDisc(bctx, dt); }); });
        // the stroke he is on glows under his ink
        if (cur && !cur.dot && cur.k >= 0) { const pth = guides[cur.i].strokes[cur.k].path; bctx.save(); bctx.strokeStyle = 'rgba(250,204,21,.6)'; bctx.lineWidth = Math.max(14, size * 0.09); bctx.lineCap = 'round'; bctx.lineJoin = 'round'; bctx.beginPath(); bctx.moveTo(pth[0].x, pth[0].y); pth.forEach(q => bctx.lineTo(q.x, q.y)); bctx.stroke(); bctx.restore(); }
        if (cur && cur.dot) { const dt = guides[cur.i].dots[cur.k]; bctx.save(); bctx.strokeStyle = 'rgba(250,204,21,.85)'; bctx.lineWidth = 6; bctx.beginPath(); bctx.arc(dt.x, dt.y, dt.r + 7, 0, Math.PI * 2); bctx.stroke(); bctx.restore(); }
        pos.forEach((p, i) => { if (done[i]) return; const g = guides[i];
          g.strokes.forEach((st, k) => { const on = cur && cur.i === i && !cur.dot && cur.k === k, fin = strokeDone[i][k]; guideArrow(st, on ? { c: '#ea580c', w: 5 } : fin ? { c: '#86efac', w: 3 } : { c: '#64748b', w: 3 }); badge(st.badge, st.n, on); });
          g.dots.forEach((dt, k) => badge(dt.badge, dt.n, cur && cur.i === i && cur.dot && cur.k === k)); });
      };
      paintBase();
      const userMask = () => maskOf(c => c.drawImage(ink, 0, 0));
      const evaluate = () => {
        const um = userMask(), tp = M.traceProgress(letterMasks, um, tolerance); markStrokes(um);
        tp.done.forEach((dn, i) => { if (dn && !tp.scribbled && dotDone[i].every(Boolean)) done[i] = true; });   // a finished letter (and its dots) stays finished
        paintBase();
        const n = done.filter(Boolean).length;
        if (tp.scribbled && n < done.length) { msg('Stay on the letters. Tap Clear and trace slowly.', 'wrong'); return; }
        if (done.every(Boolean) && !finished) { finished = true; msg('✓ Traced every letter!', 'right'); T.set(() => o.onDone({ effort: true, points: 5 }), 1100); }   // practice: points, never mastery
        else if (!finished) msg(`${n} of ${done.length} letters traced.`);
      };
      let drawing = false, last = null;
      const pt = e => { const r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
      ictx.lineCap = 'round'; ictx.lineJoin = 'round'; ictx.lineWidth = BRUSH; ictx.strokeStyle = 'rgba(37,99,235,.55)';
      ink.onpointerdown = e => { if (finished) return; e.preventDefault(); drawing = true; last = pt(e); try { ink.setPointerCapture(e.pointerId); } catch (x) { /* synthetic events */ } ictx.beginPath(); ictx.moveTo(last.x, last.y); ictx.lineTo(last.x + 0.01, last.y); ictx.stroke(); };
      let lastLook = 0;
      ink.onpointermove = e => { if (!drawing) return; e.preventDefault(); const p = pt(e); ictx.beginPath(); ictx.moveTo(last.x, last.y); ictx.lineTo(p.x, p.y); ictx.stroke(); last = p;
        const now = Date.now(); if (now - lastLook > 150) { lastLook = now; markStrokes(userMask()); paintBase(); } };   // the highlight moves on to the next stroke as he goes
      ink.onpointerup = ink.onpointercancel = () => { if (!drawing) return; drawing = false; evaluate(); };
      box.querySelector('#trClear').onclick = () => { ictx.clearRect(0, 0, W, H); if (!finished) { done = pos.map(() => false); strokeDone = guides.map(g => g.strokes.map(() => false)); dotDone = guides.map(g => g.dots.map(() => false)); paintBase(); msg('Start on the first letter (right side) and follow the arrows.'); } };
      root.__shorashimTrace = { size, baseline, boxes: pos.map(p => p.box), arrows, guides, current, strokeDone: () => strokeDone.map(x => x.slice()), dotDone: () => dotDone.map(x => x.slice()), width: W, height: H, scale: SCALE, smallW, letterMasks, letters: pos.map(p => p.l), isDone: () => done.slice(), finished: () => finished };   // for the browser tests
    };
    Promise.race([document.fonts && document.fonts.load ? document.fonts.load(`200px ${TRACE_FONT}`, letters.join('')) : Promise.resolve(), new Promise(r => setTimeout(r, 1800))]).catch(() => undefined).then(setup);
    return stop;
  }

  /* ----- Flashcard: the front shows the Hebrew (decorate it, with a picture spot); tap to turn it and see the meaning. Used for a new word and as a quiet game. ----- */
  const COLORS = ['#4f46e5', '#dc2626', '#16a34a', '#f59e0b', '#0ea5e9'], STICKERS = ['⭐', '❤️', '🌈', '🔥', '🎈'];
  /* the Hebrew fonts of the live tool's card design (installed fonts; the boy's choice is kept on this device) */
  const FONTS = [{ name: 'Default', css: '' }, { name: 'David', css: 'David,"David CLM","Times New Roman",serif' }, { name: 'Gisha', css: 'Gisha,"Segoe UI",sans-serif' }, { name: 'FrankRuehl', css: 'FrankRuehl,"Frank Ruehl CLM","Times New Roman",serif' }, { name: 'Aharoni', css: 'Aharoni,"Arial Hebrew",sans-serif' }];
  function flash(box, d, o) {
    const W = 560, H = 250; let flipped = false, color = COLORS[0], sticker = '', drawing = false, last = null;
    box.innerHTML = `<div class="fcard" id="fcard"><div class="face front" id="fcFront"><span class="he" dir="rtl" lang="he">${esc(d.he)}</span><div class="picspot hidden" id="fcPic"></div><canvas id="fcInk" width="${W}" height="${H}"></canvas></div>`
      + `<div class="face back hidden" id="fcBack"><span class="en">${esc(d.en)}</span>${o.say(d.en, 'big')}</div></div>`
      + '<div class="decobar" id="decoBar">' + COLORS.map((c, i) => `<button type="button" class="dot${i === 0 ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="Pen colour ${i + 1}"></button>`).join('') + STICKERS.map(s => `<button type="button" class="stk" data-s="${s}" aria-label="Sticker ${s}">${s}</button>`).join('') + '<select id="fcFont" class="fontsel" aria-label="Hebrew font">' + FONTS.map(f => `<option value="${esc(f.css)}">${esc(f.name)}</option>`).join('') + '</select><button type="button" class="btn ghost small" id="decoClear">Clear</button></div>'
      + '<div class="row"><button type="button" class="btn ghost" id="fcFlip">Turn the card</button>' + (d.buttons || []).map((b, i) => `<button type="button" class="btn ${b.cls || 'primary'}" data-bi="${i}">${esc(b.label)}</button>`).join('') + '</div>';
    const fsel = box.querySelector('#fcFont'), heEl = box.querySelector('#fcFront .he');
    try { fsel.value = localStorage.getItem('shorashimCardFont') || ''; } catch (e) { /* no storage */ }
    if (fsel.value === '' && fsel.selectedIndex < 0) fsel.selectedIndex = 0;
    heEl.style.fontFamily = fsel.value;
    fsel.onchange = () => { heEl.style.fontFamily = fsel.value; try { localStorage.setItem('shorashimCardFont', fsel.value); } catch (e) { /* no storage */ } };
    const ink = box.querySelector('#fcInk'), ix = ink.getContext('2d'), front = box.querySelector('#fcFront'), back = box.querySelector('#fcBack');
    ix.lineCap = 'round'; ix.lineJoin = 'round'; ix.lineWidth = 6;
    if (d.deco) { const img = new Image(); img.onload = () => ix.drawImage(img, 0, 0); img.src = d.deco; }
    if (d.pic && /^https:\/\//.test(d.pic)) { const pb = box.querySelector('#fcPic'); pb.classList.remove('hidden'); const im = document.createElement('img'); im.alt = ''; im.src = d.pic; pb.appendChild(im); }   // only an owner-approved picture ever gets here
    const pos = e => { const r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    const save = () => { if (d.onDeco) { try { d.onDeco(ink.toDataURL('image/png')); } catch (e) { /* too big or blocked */ } } };
    ink.onpointerdown = e => { const p = pos(e); if (sticker) { ix.font = '44px sans-serif'; ix.textAlign = 'center'; ix.textBaseline = 'middle'; ix.fillText(sticker, p.x, p.y); save(); return; } drawing = true; last = p; ink.setPointerCapture && ink.setPointerCapture(e.pointerId); e.preventDefault(); };
    ink.onpointermove = e => { if (!drawing) return; const p = pos(e); ix.strokeStyle = color; ix.beginPath(); ix.moveTo(last.x, last.y); ix.lineTo(p.x, p.y); ix.stroke(); last = p; };
    ink.onpointerup = ink.onpointercancel = () => { if (drawing) { drawing = false; save(); } };
    box.querySelectorAll('.dot').forEach(b => b.onclick = () => { color = b.dataset.c; sticker = ''; box.querySelectorAll('.dot,.stk').forEach(x => x.classList.remove('on')); b.classList.add('on'); });
    box.querySelectorAll('.stk').forEach(b => b.onclick = () => { sticker = sticker === b.dataset.s ? '' : b.dataset.s; box.querySelectorAll('.dot,.stk').forEach(x => x.classList.remove('on')); if (sticker) b.classList.add('on'); });
    box.querySelector('#decoClear').onclick = () => { ix.clearRect(0, 0, W, H); save(); };
    box.querySelector('#fcFlip').onclick = () => { flipped = !flipped; front.classList.toggle('hidden', flipped); back.classList.toggle('hidden', !flipped); box.querySelector('#decoBar').classList.toggle('hidden', flipped); box.querySelector('#fcFlip').textContent = flipped ? 'Turn it back' : 'Turn the card'; };
    box.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { const bt = d.buttons[Number(b.dataset.bi)]; o.onDone(bt.res || { effort: true }); });
    return () => {};
  }

  root.ShorashimGames = { WHACK_GRACE, WHACK, tapTooSoon, memory, truefalse, race, shoot, whack, catch: catchGame, findshoresh, spotwords, trace, flash };
})(typeof window !== 'undefined' ? window : globalThis);
