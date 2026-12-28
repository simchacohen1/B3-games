/* Shorashim live games: Space words (issue 1603). The Hebrew word is on the screen of his ship; four meanings float on planets, each in its own part of the sky, so they
   never touch. He taps the one that fits and the ship fires a beam at it. All the moving is on his own computer: nothing about it is sent. Our own drawings, no outside art.
   For a boy whose computer asks for less motion the planets stand still. The 🔊 on a planet only says the English. */
(function () {
  'use strict';
  const RIGHT_MS = 650, WRONG_MS = 1700, LAP_MS = 9000;
  const SHIP = '<svg class="spship" viewBox="0 0 60 72" aria-hidden="true"><path d="M30 2c11 11 15 25 15 39H15C15 27 19 13 30 2z" fill="#f4f7ff"/><circle cx="30" cy="25" r="7" fill="#38bdf8"/><path d="M15 33 3 52h12zM45 33l12 19H45z" fill="#f97316"/><path d="M20 43h20l-3 9H23z" fill="#94a3b8"/><path class="spflame" d="M24 53h12l-6 17z" fill="#fde047"/></svg>';
  /* where a planet is in its part of the sky at this time: a slow loop, -1 to 1 each way; every planet has its own start and direction */
  const place = (i, t) => { const a = 2 * Math.PI * (t / LAP_MS + i * 0.27), d = i % 2 ? -1 : 1; return { x: Math.cos(a) * d, y: Math.sin(a * 2) * 0.9 }; };
  function play(box, q, o) {
    const list = o.list(q.choices), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); let done = false, raf = 0, timer = 0;
    box.innerHTML = '<div class="sp"><div class="sptop"><span class="count">' + (o.clock ? '<b id="liveClock">⏱ ' + esc(o.clock) + '</b>' : '') + '</span><div class="prompt spword"><span class="he" dir="rtl" lang="he">' + esc(q.he).replace(/\//g, '/<wbr>') + '</span></div><span class="count" id="liveScore">' + Number(o.score) + ' right</span></div>'
      + '<div class="spsky" id="liveChoices">' + list.map((c, i) => '<div class="spzone"><div class="spplanet p' + (i + 1) + '">' + o.choice(c) + '</div></div>').join('') + '<i class="spbeam" aria-hidden="true"></i></div>'
      + '<div class="spbottom">' + SHIP + '<p class="feedback" id="liveNote" role="status" aria-live="polite">Tap the meaning.</p></div></div>';
    const sky = box.querySelector('.spsky'), planets = [...box.querySelectorAll('.spplanet')], all = [...box.querySelectorAll('.choice')], beam = box.querySelector('.spbeam'), ship = box.querySelector('.spship'); o.plain(sky);
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
    const move = now => { planets.forEach((p, i) => { const z = p.parentElement, w = Math.max(0, (z.clientWidth - p.offsetWidth) / 2), h = Math.max(0, (z.clientHeight - p.offsetHeight) / 2), at = still ? { x: 0, y: 0 } : place(i, now - t0); p.style.transform = 'translate(' + (w + at.x * w).toFixed(1) + 'px,' + (h + at.y * h).toFixed(1) + 'px)'; }); };
    const frame = now => { if (done) return; move(now); raf = requestAnimationFrame(frame); }; move(t0); if (still) window.addEventListener('resize', onSize); else raf = requestAnimationFrame(frame);
    function onSize() { if (!done) move(t0); }
    const fire = p => { const s = sky.getBoundingClientRect(), a = ship.getBoundingClientRect(), b = p.getBoundingClientRect(), x = a.left + a.width / 2 - s.left, dx = b.left + b.width / 2 - s.left - x, dy = b.top + b.height / 2 - s.bottom; beam.style.left = x + 'px'; beam.style.height = Math.hypot(dx, dy) + 'px'; beam.style.transform = 'rotate(' + Math.atan2(dx, -dy) + 'rad)'; beam.classList.add('on'); };
    all.forEach(b => { b.onclick = () => {
      if (done) return; done = true; cancelAnimationFrame(raf); const ok = b.dataset.id === q.answer, p = b.closest('.spplanet'); fire(p); o.onAnswer(ok);
      all.forEach(x => { x.disabled = true; if (x.dataset.id === q.answer) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); }); p.classList.add(ok ? 'hit' : 'miss');
      if (ok) box.querySelector('#liveScore').textContent = Number(o.score) + 1 + ' right'; box.querySelector('#liveNote').textContent = ok ? '✓ Right!' : '✗ Not quite. The green one is right.'; timer = setTimeout(end, ok ? RIGHT_MS : WRONG_MS);
    }; });
    const stop = () => { done = true; cancelAnimationFrame(raf); clearTimeout(timer); window.removeEventListener('resize', onSize); }, end = () => { stop(); o.next(); };
    return stop;
  }
  window.ShorashimLiveSpace = { play, place };
})();
