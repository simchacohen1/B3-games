/*
 * The flame board: the class's Chayus Meters as flames climbing ten steps, at the top of the teacher's Davening page.
 *
 *  - Only the boys whose meter is on (or paused) are shown. Everyone else stays in the teacher's list at the bottom.
 *  - "Who is davening now" is the same live status sync.js already reads (daveningLive). Nothing new is sent by a boy.
 *  - The step he reached today is what the server saved for him (chayus-meter/history.js, read only), asked for every
 *    30 seconds, as often as a boy's meter saves. A level that could not be read is said plainly, never shown as level 0.
 *  - The order is by name, never by level: this is not a race.
 *  - "Show big" fills the screen, for sharing it with the class.
 */
(function (root) {
  'use strict';
  const REFRESH_MS = 30 * 1000;
  const STEPS = 10;

  // One card per boy whose meter is on, by name. Pure.
  //   i = { roster: {id: name}, live: {id: entry}, history (the server's answer or null), day, now, describe, levelInfo }
  function rows(i) {
    const roster = i.roster || {}, live = i.live || {}, students = i.history && i.history.students;
    return Object.keys(live).map(id => {
      const d = i.describe(live[id], i.now);
      if (!d || d.kind === 'off') return null;
      const row = { id, name: roster[id] || id, kind: d.kind, known: !!students, level: 0, levelName: '', climbed: 0 };
      if (students) {
        const entry = students[id] && students[id].days && students[id].days[i.day];
        const info = i.levelInfo(Number(entry && entry.countedSeconds) || 0);
        row.level = info.level;
        row.levelName = info.name;
        row.climbed = Math.min(STEPS, info.level + (info.level < STEPS ? info.progressToNext : 0));
      }
      return row;
    }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  // How the flames are laid out: even rows, never one boy alone on the last row while the first is full. Pure.
  function layout(n, isBig) {
    const perRow = isBig ? 12 : 9, count = Math.max(0, n | 0);
    const lines = Math.max(1, Math.ceil(count / perRow));
    return { lines, cols: Math.max(1, Math.ceil(count / lines)) };
  }
  function stateWords(kind) {
    return kind === 'voice' ? 'davening now' : kind === 'quiet' ? 'quiet right now' : kind === 'paused' ? 'paused' : 'starting up';
  }

  const pure = { rows, layout, stateWords, REFRESH_MS, STEPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  if (typeof document === 'undefined') return;
  if (root.DaveningFlames) return;

  const CSS = `
.flame-board{width:min(980px,100%);margin:0 auto 20px;padding:18px 24px;border-radius:28px;background:linear-gradient(160deg,#14233f,#26365f);color:#fff;box-shadow:0 12px 36px rgba(20,30,60,.18);box-sizing:border-box}
.presentation .flame-board{display:none}
.flame-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.flame-head h2{margin:0;font-size:24px;font-weight:900}
.flame-count{margin:2px 0 0;font-weight:700;color:#c9d6f2}
.flame-big{border:0;border-radius:13px;padding:11px 16px;font:inherit;font-weight:900;background:#ffb938;color:#3b2500;cursor:pointer}
.flame-big:focus-visible{outline:3px solid #fff;outline-offset:3px}
.flame-warn{margin:8px 0 0;font-weight:800;color:#ffd98a}
.flame-warn[hidden]{display:none}
.flame-cols{--step:15px;--fire:50px;display:grid;grid-template-columns:repeat(var(--cols,1),minmax(0,150px));justify-content:center;gap:18px 8px;margin-top:14px}
.flame-cols:empty{display:none}
.flame-col{min-width:0;text-align:center}
.flame-climb{position:relative;height:calc(var(--step) * 10 + var(--fire) * 1.16);width:46px;margin:0 auto 8px}
.flame-steps{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column-reverse}
.flame-steps i{display:block;height:calc(var(--step) - 3px);margin-top:3px;border-radius:5px;background:linear-gradient(90deg,hsl(calc(18 + var(--n) * 3.2) 100% 58%) var(--fill,0%),rgba(255,255,255,.14) var(--fill,0%))}
.flame-fire{position:absolute;left:50%;bottom:calc(var(--step) * var(--climbed));width:var(--fire);height:calc(var(--fire) * 1.16);margin-left:calc(var(--fire) / -2);transition:bottom 1.2s ease,opacity .5s ease,filter .5s ease;opacity:.5}
.flame-fire svg{width:100%;height:100%;display:block;overflow:visible;transform-origin:50% 100%}
.flame-col[data-kind="voice"] .flame-fire{opacity:1;filter:drop-shadow(0 0 12px rgba(255,170,60,.95))}
.flame-col[data-kind="voice"] .flame-fire svg{animation:flameBoardFlicker 1.3s ease-in-out infinite}
.flame-col[data-kind="paused"] .flame-fire,.flame-col[data-kind="calibrating"] .flame-fire{filter:grayscale(1)}
.flame-name{font-size:16px;font-weight:900;line-height:1.2;overflow-wrap:anywhere}
.flame-level{font-size:14px;font-weight:800;color:#ffd98a;margin-top:3px}
.flame-title{font-size:13px;font-weight:700;color:#c9d6f2}
.flame-board.is-big{position:fixed;inset:0;z-index:9000;width:auto;margin:0;border-radius:0;padding:3vh 3vw;overflow:auto;display:flex;flex-direction:column}
.is-big .flame-head h2{font-size:clamp(26px,4vh,46px)}.is-big .flame-count{font-size:clamp(16px,2.3vh,24px)}
.is-big .flame-cols{--step:4.4vh;--fire:clamp(50px,11vh,120px);grid-template-columns:repeat(var(--cols,1),minmax(0,220px));flex:1;align-content:center;gap:2.5vh 1vw}
.is-big[data-lines="2"] .flame-cols{--step:1.75vh;--fire:clamp(38px,6.6vh,74px)}
.is-big[data-lines="3"] .flame-cols,.is-big[data-lines="4"] .flame-cols{--step:max(9px,1vh);--fire:clamp(30px,4.6vh,52px)}
body.flames-big{overflow:hidden}
.is-big .flame-climb{width:clamp(46px,5vw,84px)}
.is-big .flame-name{font-size:clamp(15px,min(2.4vh,1.7vw),30px)}.is-big .flame-level{font-size:clamp(14px,2.1vh,25px)}.is-big .flame-title{font-size:clamp(12px,min(1.7vh,1.2vw),20px)}
@keyframes flameBoardFlicker{0%,100%{transform:scale(1,1) rotate(-1.5deg)}35%{transform:scale(.96,1.07) rotate(1.5deg)}70%{transform:scale(1.04,.97) rotate(-.5deg)}}
@media(max-width:760px){.flame-board{padding:16px 10px;border-radius:20px}.flame-board .flame-cols,.flame-board.is-big .flame-cols{grid-template-columns:repeat(auto-fit,minmax(88px,1fr));align-content:start}}
@media(prefers-reduced-motion:reduce){.flame-fire,.flame-fire svg{animation:none!important;transition:none!important}}
`;
  const FIRE = '<svg viewBox="38 24 44 62" aria-hidden="true"><path fill="#ff8a3d" d="M60 26c4 13 20 21 20 39a20 20 0 0 1-40 0c0-10 6-16 11-23 1 7 4 10 7 10 3-8 1-17 2-26z"/><path fill="#ffd257" d="M60 46c3 8 12 12 12 22a12 12 0 0 1-24 0c0-8 8-13 12-22z"/><path fill="#fff3c4" d="M60 61c2 5 6 7 6 12a6 6 0 0 1-12 0c0-5 4-7 6-12z"/></svg>';

  // o = { host (main), describe, now, levelInfo, readHistory(classId) -> Promise, dayOf(ms) }
  function mount(o) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const board = el('section', 'flame-board'); board.id = 'flameBoard'; board.setAttribute('aria-label', 'Class flames');
    const head = el('div', 'flame-head'), words = el('div'), title = el('h2', '', '🔥 Class flames');
    const count = el('p', 'flame-count'), big = el('button', 'flame-big', '⛶ Show big'), warn = el('p', 'flame-warn'), cols = el('div', 'flame-cols');
    big.type = 'button'; warn.hidden = true; warn.setAttribute('role', 'status');
    words.append(title, count); head.append(words, big); board.append(head, warn, cols);
    o.host.prepend(board);

    let classId = '', roster = {}, live = {}, history = null, failed = false, asking = '', last = [];
    const cards = {};

    function card(id) {
      if (cards[id]) return cards[id];
      const c = el('div', 'flame-col'); c.dataset.student = id;
      const climb = el('div', 'flame-climb'), steps = el('div', 'flame-steps'), fire = el('div', 'flame-fire');
      climb.setAttribute('role', 'img'); fire.innerHTML = FIRE;
      for (let n = 1; n <= STEPS; n++) { const s = el('i'); s.style.setProperty('--n', n); steps.append(s); }
      climb.append(steps, fire);
      const name = el('div', 'flame-name'), level = el('div', 'flame-level'), what = el('div', 'flame-title');
      c.append(climb, name, level, what);
      return (cards[id] = { c, climb, steps, name, level, what });
    }
    // Cards are kept and only changed, so a flame climbs smoothly instead of being drawn again every few seconds.
    function paint() {
      last = rows({ roster, live, history, day: o.dayOf(o.now()), now: o.now(), describe: o.describe, levelInfo: o.levelInfo });
      Object.keys(cards).forEach(id => { if (!last.some(r => r.id === id)) { cards[id].c.remove(); delete cards[id]; } });
      last.forEach((r, at) => {
        const k = card(r.id);
        k.c.dataset.kind = r.kind;
        k.climb.style.setProperty('--climbed', r.climbed.toFixed(3));
        Array.from(k.steps.children).forEach((s, n) => s.style.setProperty('--fill', Math.round(Math.max(0, Math.min(1, r.climbed - n)) * 100) + '%'));
        k.name.textContent = r.name;
        k.level.textContent = r.known ? 'Level ' + r.level : 'Level …';
        k.what.textContent = r.levelName;
        k.climb.setAttribute('aria-label', r.name + ': ' + (r.known ? 'level ' + r.level + ' of ' + STEPS : 'level not known yet') + ', ' + stateWords(r.kind));
        if (cols.children[at] !== k.c) cols.insertBefore(k.c, cols.children[at] || null);
      });
      const shape = layout(last.length, board.classList.contains('is-big'));
      board.dataset.lines = shape.lines; cols.style.setProperty('--cols', shape.cols);
      const now = last.filter(r => r.kind === 'voice').length;
      count.textContent = last.length ? last.length + (last.length === 1 ? ' boy has his meter on' : ' boys have their meter on') + ' · ' + now + ' davening now'
        : 'No meters on yet. A boy’s flame appears here when he turns on his meter.';
      warn.hidden = !(failed && last.length);
      warn.textContent = history ? 'The levels could not be updated just now. Trying again…' : 'Today’s levels could not be loaded. Trying again…';
    }
    // Today's saved levels. Asked only while someone's meter is on and this tab is in view. An answer for a class that is no longer shown is dropped.
    async function refresh() {
      if (!classId || asking === classId || !last.length || document.hidden) return;
      const mine = classId; asking = mine;
      try { const h = await o.readHistory(mine); if (mine === classId) { history = h; failed = false; } }
      catch (e) { if (mine === classId) failed = true; }
      if (asking === mine) asking = '';
      if (mine === classId) paint();
    }

    function setBig(on) {
      board.classList.toggle('is-big', on);
      document.body.classList.toggle('flames-big', on);
      paint();
      big.textContent = on ? '✕ Close' : '⛶ Show big';
      if (on && board.requestFullscreen) board.requestFullscreen().catch(() => { /* it still fills the page */ });
      if (!on && document.fullscreenElement === board) document.exitFullscreen().catch(() => {});
    }
    big.onclick = () => setBig(!board.classList.contains('is-big'));
    big.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); }); // the page uses Space for the player
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && board.classList.contains('is-big')) setBig(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && board.classList.contains('is-big')) setBig(false); });
    document.addEventListener('visibilitychange', refresh);
    setInterval(refresh, REFRESH_MS);
    paint();

    return {
      update(next) {
        if (next.classId !== classId) { classId = next.classId; history = null; failed = false; last = []; }
        roster = next.roster; live = next.live;
        const before = last.map(r => r.id);
        paint();
        if (last.some(r => !before.includes(r.id))) refresh(); // a boy just turned his meter on: get his level now
      }
    };
  }
  root.DaveningFlames = Object.assign({ mount }, pure);
})(typeof window === 'undefined' ? globalThis : window);
