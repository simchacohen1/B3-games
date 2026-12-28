/* Shorashim live games: Matching (issue 1603). 12 cards: 6 Hebrew words and their 6 meanings, mixed. He taps a Hebrew card and then its meaning, or the other way round.
   A pair stays green; a wrong try costs a moment and he tries again. The Hebrew card has only the word; the picture and the 🔊 are on the English one. */
(function () {
  'use strict';
  const WRONG_MS = 1000, esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  function play(box, pairs, o) {
    const found = new Set(o.got || []), cards = o.mix(pairs.map(p => ({ p, he: true })).concat(pairs.map(p => ({ p, he: false })))); let sel = null, wait = false, over = false, timer = 0;
    box.innerHTML = '<div class="mg"><div class="lqtop"><span class="count">' + (o.clock ? '<b id="liveClock">⏱ ' + esc(o.clock) + '</b>' : '') + '</span><p class="feedback" id="liveNote" role="status" aria-live="polite">Tap a Hebrew word and its meaning.</p><span class="count" id="liveScore">' + o.score() + ' of ' + o.total + ' pairs</span></div>'
      + '<div class="mggrid choices" id="liveChoices">' + cards.map(c => (c.he ? '<div class="cw"><button type="button" class="choice he" data-side="he" data-id="' + esc(c.p.id) + '" dir="rtl" lang="he">' + esc(c.p.he).replace(/\//g, '/<wbr>') + '</button></div>' : o.choice(c.p))).join('') + '</div><p class="rule mgboard">' + (o.boards > 1 ? 'Board ' + o.board + ' of ' + o.boards : '') + '</p></div>';
    const grid = box.querySelector('.mggrid'), all = [...grid.querySelectorAll('.choice')], note = box.querySelector('#liveNote'), side = b => (b.dataset.side === 'he' ? 'he' : 'en'); o.plain(grid);
    const done = b => { b.classList.remove('sel'); b.classList.add('done'); b.disabled = true; }; all.filter(b => found.has(b.dataset.id)).forEach(done);
    const pick = b => { if (sel) sel.classList.remove('sel'); sel = b; if (b) b.classList.add('sel'); };
    all.forEach(b => { b.onclick = () => {
      if (over || wait || b.disabled) return; if (sel === b) return pick(null); if (!sel || side(sel) === side(b)) { pick(b); note.textContent = side(b) === 'he' ? 'Now tap its meaning.' : 'Now tap the Hebrew word.'; return; }
      const a = sel; pick(null);
      if (a.dataset.id !== b.dataset.id) { wait = true; [a, b].forEach(x => x.classList.add('wrong')); note.textContent = '✗ Not a pair. Try again.'; timer = setTimeout(() => { wait = false; [a, b].forEach(x => x.classList.remove('wrong')); }, WRONG_MS); return; }
      done(a); done(b); found.add(b.dataset.id); note.textContent = '✓ A pair!'; o.onPair(b.dataset.id); box.querySelector('#liveScore').textContent = o.score() + ' of ' + o.total + ' pairs';
      if (found.size >= pairs.length) { over = true; timer = setTimeout(o.next, 800); }
    }; });
    return () => { over = true; clearTimeout(timer); };
  }
  window.ShorashimLiveMatch = { play };
})();
