/* Shorashim revamp: the games, drawn into a box. Tap or drag only, no typing.
   Every game gets (box, data, o) and returns a stop() function. o = { say(text, cls), onDone(result), B (the shoresh bank, for the shoresh games) }.
   result = { ok } for a scored game (ok = no mistakes), or { effort: true } for the quiet ones (flashcard, tracing).
   Sound: no game plays a sound by itself; English words only have a 🔊 button he presses. Hebrew words never need one. */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const NIKUD = /[֑-ׇ]/g;
  const timers = () => { const t = { ids: [], raf: 0, on: true }; t.set = (f, ms) => { const id = setTimeout(() => { if (t.on) f(); }, ms); t.ids.push(id); return id; }; t.stop = () => { t.on = false; t.ids.forEach(clearTimeout); cancelAnimationFrame(t.raf); }; return t; };
  const prompt = (q, o) => q.prompt.he ? `<div class="gprompt he" dir="rtl" lang="he">${esc(q.prompt.he)}</div>` : `<div class="gprompt"><span class="en">${esc(q.prompt.en)}</span><button type="button" class="btn ghost speak" data-say="${esc(q.prompt.en)}" aria-label="Hear ${esc(q.prompt.en)}">🔊 Hear it</button></div>`;

  /* ----- Memory flip: 6 numbered cards face down ----- */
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
        if (matched.size === q.cards.length) { done = true; T.set(() => o.onDone({ ok: mistakes <= 1 }), 700); }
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
    const frame = () => { if (done) return; const p = Math.min(1, (Date.now() - t0) / LIMIT); bot.style.left = (p * 88) + '%'; if (p < 1) T.raf = requestAnimationFrame(frame); else msg.textContent = 'The robot is at the finish, but you can still answer.'; };
    frame();
    box.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      if (done) return;
      if (b.dataset.id === q.answer) {
        done = true; const won = Date.now() - t0 < LIMIT; you.style.left = '88%'; b.classList.add('right');
        box.querySelectorAll('.choice').forEach(x => { x.disabled = true; });
        msg.textContent = won ? '🏁 You won the race!' : '✓ Right! The robot was faster this time.';
        T.set(() => o.onDone({ ok: mistakes === 0, bonus: won ? 5 : 0 }), 1100);
      } else { mistakes++; b.classList.add('wrong'); b.disabled = true; msg.textContent = '✗ Not that one. Try another.'; }
    });
    return () => { done = true; T.stop(); };
  }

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

  /* ----- Whack-a-word: the words pop up in different holes, tap the right one ----- */
  function whack(box, q, o) {
    return hebTargets(box, q, o, 'whack', (arena, items, T, isDone) => {
      const cells = 6, place = () => { if (isDone()) return; const spots = shuffle([0, 1, 2, 3, 4, 5]); items.forEach((b, i) => { b.style.gridColumn = (spots[i] % 3) + 1; b.style.gridRow = Math.floor(spots[i] / 3) + 1; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }); T.set(place, 2200); };
      arena.style.setProperty('--cells', cells); place();
    });
  }

  /* ----- Catch the falling word: three Hebrew words fall; tap the right one before it lands ----- */
  function catchGame(box, q, o) {
    const T = timers(); let mistakes = 0, done = false; const t0 = Date.now();
    box.innerHTML = `${prompt(q, o)}<div class="arena fall" id="arena">` + q.choices.slice(0, 3).map((c, i) => `<button type="button" class="target he" data-id="${esc(c.id)}" dir="rtl" lang="he" style="left:${4 + i * 33}%">${esc(c.label)}</button>`).join('') + '</div><p class="tfmsg" aria-live="polite"></p>';
    const arena = box.querySelector('#arena'), msg = box.querySelector('.tfmsg'), items = Array.from(arena.querySelectorAll('.target'));
    // make sure the right word is among the three
    if (!items.some(b => b.dataset.id === q.answer)) { const c = q.choices.find(x => x.id === q.answer); items[0].dataset.id = c.id; items[0].textContent = c.label; }
    const dur = items.map((_, i) => 8000 + i * 1600 + Math.random() * 800);
    const frame = () => {
      if (done) return; const H = arena.clientHeight; let landed = null;
      items.forEach((b, i) => { if (b.disabled) return; const p = Math.min(1, (Date.now() - t0) / dur[i]); b.style.transform = `translateY(${p * (H - b.offsetHeight - 6)}px)`; if (p >= 1 && b.dataset.id === q.answer) landed = b; });
      if (landed) { done = true; landed.classList.add('right'); items.forEach(x => { x.disabled = true; }); msg.textContent = '✗ It landed. That one was right.'; T.set(() => o.onDone({ ok: false }), 1300); return; }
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

  /* ----- Tracing: follow the word with a finger or the mouse (nothing is typed) ----- */
  function trace(box, d, o) {
    const W = 640, H = 230, T = timers(); let drawing = false, last = null, finished = false;
    box.innerHTML = `<p class="qsub">Trace every letter with your finger or the mouse.</p><div class="tracewrap"><canvas id="trBase" width="${W}" height="${H}"></canvas><canvas id="trInk" width="${W}" height="${H}"></canvas></div>`
      + `<div class="row"><span class="en">${esc(d.en)}</span>${o.say(d.en, 'big')}<button type="button" class="btn ghost" id="trClear">Clear</button></div><p class="tfmsg" aria-live="polite">Start on the right and follow the gray letters.</p>`;
    const base = box.querySelector('#trBase'), ink = box.querySelector('#trInk'), bx = base.getContext('2d'), ix = ink.getContext('2d'), msg = box.querySelector('.tfmsg');
    const word = String(d.he).replace(NIKUD, '');
    let size = 150; bx.font = `${size}px "Gveret Levin","Playpen Sans Hebrew","Ktav Yad CLM","Segoe Script","Comic Sans MS",sans-serif`; bx.direction = 'rtl';
    while (bx.measureText(word).width > W - 60 && size > 50) { size -= 10; bx.font = bx.font.replace(/^\d+px/, size + 'px'); }
    bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.fillStyle = '#cbd5e1'; bx.fillText(word, W / 2, H / 2);
    const guide = bx.getImageData(0, 0, W, H).data; let guideTotal = 0; for (let i = 3; i < guide.length; i += 16) if (guide[i] > 60) guideTotal++;
    ix.lineCap = 'round'; ix.lineJoin = 'round'; ix.lineWidth = 22; ix.strokeStyle = '#4f46e5';
    const pos = e => { const r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    const coverage = () => { const d2 = ix.getImageData(0, 0, W, H).data; let hit = 0; for (let i = 3; i < guide.length; i += 16) if (guide[i] > 60 && d2[i] > 60) hit++; return guideTotal ? hit / guideTotal : 1; };
    ink.onpointerdown = e => { drawing = true; last = pos(e); ink.setPointerCapture && ink.setPointerCapture(e.pointerId); e.preventDefault(); };
    ink.onpointermove = e => { if (!drawing || finished) return; const p = pos(e); ix.beginPath(); ix.moveTo(last.x, last.y); ix.lineTo(p.x, p.y); ix.stroke(); last = p; };
    const up = () => { if (!drawing) return; drawing = false; if (!finished && coverage() >= 0.6) { finished = true; msg.textContent = '✓ Nice tracing!'; T.set(() => o.onDone({ effort: true }), 1000); } };
    ink.onpointerup = up; ink.onpointercancel = up;
    box.querySelector('#trClear').onclick = () => { if (!finished) ix.clearRect(0, 0, W, H); };
    box.querySelector('#trBase').dataset.guide = guideTotal;
    return T.stop;
  }

  /* ----- Flashcard: the front shows the Hebrew (decorate it, with a picture spot); tap to turn it and see the meaning. Used for a new word and as a quiet game. ----- */
  const COLORS = ['#4f46e5', '#dc2626', '#16a34a', '#f59e0b', '#0ea5e9'], STICKERS = ['⭐', '❤️', '🌈', '🔥', '🎈'];
  function flash(box, d, o) {
    const W = 560, H = 250; let flipped = false, color = COLORS[0], sticker = '', drawing = false, last = null;
    box.innerHTML = `<div class="fcard" id="fcard"><div class="face front" id="fcFront"><span class="he" dir="rtl" lang="he">${esc(d.he)}</span><div class="picspot hidden" id="fcPic"></div><canvas id="fcInk" width="${W}" height="${H}"></canvas></div>`
      + `<div class="face back hidden" id="fcBack"><span class="en">${esc(d.en)}</span>${o.say(d.en, 'big')}</div></div>`
      + '<div class="decobar" id="decoBar">' + COLORS.map((c, i) => `<button type="button" class="dot${i === 0 ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="Pen colour ${i + 1}"></button>`).join('') + STICKERS.map(s => `<button type="button" class="stk" data-s="${s}" aria-label="Sticker ${s}">${s}</button>`).join('') + '<button type="button" class="btn ghost small" id="decoClear">Clear</button></div>'
      + '<div class="row"><button type="button" class="btn ghost" id="fcFlip">Turn the card</button>' + (d.buttons || []).map((b, i) => `<button type="button" class="btn ${b.cls || 'primary'}" data-bi="${i}">${esc(b.label)}</button>`).join('') + '</div>';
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

  root.ShorashimGames = { memory, truefalse, race, shoot, whack, catch: catchGame, findshoresh, spotwords, trace, flash };
})(typeof window !== 'undefined' ? window : globalThis);
