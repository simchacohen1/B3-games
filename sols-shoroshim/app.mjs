// The SOLS Shoroshim / SOLS Shas Milim screen: the weekly list for a boy's grade, This Week or All Weeks So Far, any
// week, the other grades, Quizlet links, and Matching and Multiple Choice on the words shown.
//
// mountSols(element, host) draws it. Everything that belongs to the school system comes in through `host`:
//   host.lists        {shoroshim, shasMilim}   the two JSON files in this folder
//   host.classId      "B4 ET", "B8", … or null  the boy's class (gives his grade)
//   host.signedIn     true/false                games are only for a signed-in boy
//   host.currentWeek  1–30                      the school's current week
//   host.gamesOpen()  → true/false              false during his class time or when a teacher switched games off
//   host.onScore(r)   called when a game ends   r = {gameId, game, list, grade, week, mode, size, score, seconds, correct?, total?}
// Call the returned update(changes) when any of these change. preview.mjs is a stand-in host with fictional controls.

import {gradeOfClass, listTypeFor, otherGrades, weekCount, activeWeek, wordsFor, quizletFor, canPlay} from "./lists.mjs";
import {pairChoices, buildCards, isMatch, matchingScore, QUESTION_OPTIONS, buildQuestions, answerPoints,
  multipleChoiceResult, clock} from "./games.mjs";

const GAMES = [
  {id: "matching", label: "Matching", emoji: "🃏"},
  {id: "multiple-choice", label: "Multiple Choice", emoji: "🧠"}
];
const esc = value => String(value).replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
const safeLink = url => { try { const u = new URL(url); return u.protocol === "https:" ? u.href : null; } catch { return null; } };

export function mountSols(root, host) {
  const ui = {mode: "week", chosenWeek: null, openGrade: null, game: null};
  let timer = null;

  const myGrade = () => gradeOfClass(host.classId);
  const myList = () => (listTypeFor(myGrade()) === "sols-shas-milim" ? host.lists.shasMilim : host.lists.shoroshim);
  const listOf = grade => (listTypeFor(grade) === "sols-shas-milim" ? host.lists.shasMilim : host.lists.shoroshim);
  const current = () => Math.max(1, Number(host.currentWeek) || 1);
  const week = () => activeWeek(myList(), myGrade() || "B2", current(), ui.chosenWeek);

  // ── The list screen ──

  function gradeBlock(grade) {
    const list = listOf(grade), w = week();
    const words = wordsFor(list, grade, w, ui.mode);
    const q = quizletFor(list, grade, w);
    const links = [[q.single, "📘 Quizlet — This Week", ""], [q.cumulative, "📚 Quizlet — All Weeks So Far", " alt"]]
      .map(([url, label, cls]) => (safeLink(url) ? `<a class="sols-quizlet${cls}" href="${esc(safeLink(url))}" target="_blank" rel="noopener noreferrer">${label}</a>` : ""))
      .join("");
    let games = "";
    if (!host.signedIn) games = `<p class="sols-note">Sign in to play games</p>`;
    else if (!host.gamesOpen()) games = `<p class="sols-note locked">🔒 Games are disabled right now</p>`;
    else if (canPlay(words)) {
      games = `<p class="sols-label">Choose a game</p><div class="sols-games">${GAMES.map(g =>
        `<button type="button" class="sols-game" data-act="play" data-game="${g.id}" data-grade="${grade}"><span aria-hidden="true">${g.emoji}</span>${g.label}</button>`).join("")}</div>`;
    }
    return `<div class="sols-grade" data-g="${grade}">
      <div class="sols-count"><span class="sols-chip g-${grade}">${words.length} words</span>
        <span>${ui.mode === "cumulative" ? `Weeks 1–${w}` : `Week ${w} only`}</span></div>
      <div class="sols-words">${words.map(x => `<div class="sols-word"><span class="he" lang="he" dir="rtl">${esc(x.hebrew)}</span><span class="en">${esc(x.english)}</span></div>`).join("")}</div>
      ${links ? `<div class="sols-links">${links}</div>` : ""}
      ${games}
    </div>`;
  }

  function listScreen() {
    const grade = myGrade(), type = listTypeFor(grade), list = myList(), w = week(), now = current();
    const shas = type === "sols-shas-milim";
    const weeks = Array.from({length: weekCount(list, grade || "B2")}, (_, i) => i + 1);
    const weekButtons = weeks.map(n => {
      const cls = [n === w && "on", n === now && "now", n > now && "future"].filter(Boolean).join(" ");
      const title = n === now ? "Current week" : n > now ? `Week ${n} — coming soon` : `Week ${n}`;
      return `<button type="button" class="sols-week ${cls}" data-act="week" data-week="${n}" title="${title}"${n === w ? ' aria-current="true"' : ""}>${n}${n > now ? "<small>future</small>" : ""}</button>`;
    }).join("");
    const others = otherGrades(grade).map(g => {
      const open = ui.openGrade === g;
      return `<div class="sols-other${open ? " open" : ""}">
        <button type="button" class="sols-other-head" data-act="other" data-grade="${g}" aria-expanded="${open}"><span class="sols-chip g-${g}">${g}</span><span aria-hidden="true">${open ? "▴" : "▾"}</span></button>
        ${open ? gradeBlock(g) : ""}</div>`;
    }).join("");
    return `<section class="sols-card" aria-labelledby="sols-title">
      <header class="sols-head"><div class="sols-icon" aria-hidden="true">ש</div><div>
        <div class="sols-titles"><h2 id="sols-title" lang="he" dir="rtl">${shas ? "שס מילים" : "שורשים"}</h2>
          <span class="sols-badge">${shas ? "SOLS Shas Milim" : "SOLS Shoroshim"}</span>
          ${grade ? `<span class="sols-badge g-${grade}">${grade}</span>` : ""}</div>
        <p>Weekly vocabulary practice — ${grade ? `${grade} words` : "all grades"}</p></div></header>
      <div class="sols-modes" role="group" aria-label="Which words">
        <button type="button" data-act="mode" data-mode="week" aria-pressed="${ui.mode === "week"}">📅 This Week</button>
        <button type="button" data-act="mode" data-mode="cumulative" aria-pressed="${ui.mode === "cumulative"}">📚 All Weeks So Far</button>
      </div>
      <p class="sols-label">Select week</p>
      <div class="sols-weeks">${weekButtons}</div>
      ${grade && type ? `<div class="sols-mine"><div class="sols-mine-head"><span class="sols-chip g-${grade}">${grade}</span><strong>Your Grade — Week ${w}</strong></div>${gradeBlock(grade)}</div>`
        : `<p class="sols-note">Select your class to see grade-specific content and games.</p>`}
      <p class="sols-label">Other grades</p>
      <div class="sols-others">${others}</div>
    </section>`;
  }

  // ── Games ──

  function startGame(id, grade) {
    const list = listOf(grade);
    ui.game = {id, grade, list: list.type, week: week(), mode: ui.mode, words: wordsFor(list, grade, week(), ui.mode), size: null};
  }

  function begin(size) {
    const g = ui.game;
    g.size = size; g.started = Date.now(); g.done = false;
    if (g.id === "matching") Object.assign(g, {cards: buildCards(g.words, size), picked: null, wrong: [], matched: new Set()});
    else Object.assign(g, {questions: buildQuestions(g.words, size), at: 0, chosen: null, answers: [], streak: 0, score: 0});
    clearInterval(timer);
    timer = setInterval(() => {
      const el = root.querySelector("[data-clock]");
      if (el && ui.game && !ui.game.done) el.textContent = elapsedText();
    }, 100);
  }

  const tenths = () => Math.floor((Date.now() - ui.game.started) / 100);
  const elapsedText = () => (ui.game.id === "matching" ? clock(tenths()) : clock(Math.floor(tenths() / 10), false));

  function finish(extra) {
    const g = ui.game;
    g.done = true; g.seconds = tenths() / 10;
    clearInterval(timer);
    const gameId = `${g.list}-${g.grade}-${g.mode === "cumulative" ? "cum" : "w"}${g.week}-${g.id}-${g.size}`;
    g.result = {gameId, game: g.id, list: g.list, grade: g.grade, week: g.week, mode: g.mode, size: g.size, seconds: g.seconds, ...extra};
    try { host.onScore?.(g.result); } catch (error) { console.error("onScore", error); }
  }

  function gameTop(middle, right = "") {
    return `<div class="sols-gamebar"><button type="button" class="sols-back" data-act="exit">← Back</button>
      <div class="sols-gamemid">${middle}</div><div class="sols-gameright">${right}</div></div>`;
  }

  function setupScreen() {
    const g = ui.game, matching = g.id === "matching";
    const options = matching ? pairChoices(g.words.length) : QUESTION_OPTIONS;
    return `<section class="sols-card sols-setup">${gameTop("")}
      <div class="sols-big" aria-hidden="true">${matching ? "🃏" : "🧠"}</div>
      <h2>${matching ? "Matching" : "Multiple Choice"}</h2>
      <p>${matching ? "Find all the matching pairs as fast as you can!" : "Answer questions and build your streak for bonus points!"}</p>
      <p class="sols-sub">${g.grade} · ${g.mode === "cumulative" ? `Weeks 1–${g.week}` : `Week ${g.week}`} · ${g.words.length} words</p>
      <p class="sols-label">Choose number of ${matching ? "pairs" : "questions"}:</p>
      <div class="sols-sizes">${options.map(n => `<button type="button" data-act="size" data-size="${n}"><b>${n}</b><span>${matching ? "pairs" : "questions"}</span></button>`).join("")}</div>
    </section>`;
  }

  function matchingScreen() {
    const g = ui.game;
    if (g.done) {
      return doneScreen("🎉", "Nice work!", `You matched all ${g.size} pairs!`,
        [[clock(Math.round(g.seconds * 10)), "Time"], [g.result.score, "Score"]]);
    }
    const cards = g.cards.map(c => {
      if (g.matched.has(c.id)) return `<div class="sols-tile gone" aria-hidden="true"></div>`;
      const cls = [c.lang, g.picked?.id === c.id && "picked", g.wrong.includes(c.id) && "wrong"].filter(Boolean).join(" ");
      const lang = c.lang === "hebrew" ? ' lang="he" dir="rtl"' : "";
      return `<button type="button" class="sols-tile ${cls}" data-act="card" data-card="${esc(c.id)}"${lang}${g.picked?.id === c.id ? ' aria-pressed="true"' : ""}>${esc(c.text)}</button>`;
    }).join("");
    return `<section class="sols-card sols-play">${gameTop(`<span class="sols-clock" data-clock>${elapsedText()}</span><span>${g.matched.size / 2}/${g.size} matched</span>`)}
      <div class="sols-board n${g.size}">${cards}</div></section>`;
  }

  function choiceScreen() {
    const g = ui.game;
    if (g.done) {
      const r = g.result, good = r.correct >= r.total * 0.8 ? "🏆" : r.correct >= r.total * 0.5 ? "👍" : "💪";
      return doneScreen(good, "Round complete!", "",
        [[r.score, "Score"], [`${r.correct}/${r.total}`, "Correct"], [clock(Math.floor(g.seconds), false), "Time"], [r.bestStreak, "Best streak"]]);
    }
    const q = g.questions[g.at];
    const choices = q.choices.map((c, i) => {
      let cls = "";
      if (g.chosen !== null) cls = c === q.answer ? "right" : i === g.chosen ? "wrong" : "dim";
      return `<button type="button" class="sols-choice ${cls}" data-act="answer" data-i="${i}"${g.chosen !== null ? " disabled" : ""}><span class="sols-letter">${"ABCD"[i]}</span><span>${esc(c)}</span></button>`;
    }).join("");
    return `<section class="sols-card sols-play">${gameTop(`<span class="sols-clock" data-clock>${elapsedText()}</span><span>${g.at + 1} / ${g.size}</span>`, `<span class="sols-streak">🔥 ${g.streak}</span>`)}
      <div class="sols-bar"><i style="width:${(g.at / g.size) * 100}%"></i></div>
      <p class="sols-points"><b>${g.score} pts</b>${g.streak >= 2 ? ` <span>🔥 ${g.streak} streak — +${(g.streak - 1) * 25} bonus!</span>` : ""}</p>
      <p class="sols-label center">What does this mean?</p>
      <div class="sols-question" lang="he" dir="rtl">${esc(q.hebrew)}</div>
      <div class="sols-choices">${choices}</div>
      <p class="sols-live" role="status">${g.chosen === null ? "" : q.choices[g.chosen] === q.answer ? "Right!" : `The answer is ${esc(q.answer)}`}</p>
    </section>`;
  }

  function doneScreen(emoji, title, line, stats) {
    return `<section class="sols-card sols-setup"><div class="sols-big" aria-hidden="true">${emoji}</div><h2>${title}</h2>${line ? `<p>${line}</p>` : ""}
      <div class="sols-stats">${stats.map(([v, l]) => `<div><b>${esc(v)}</b><span>${l}</span></div>`).join("")}</div>
      <div class="sols-end"><button type="button" class="primary" data-act="again">Play Again</button><button type="button" data-act="exit">Back to the list</button></div></section>`;
  }

  // ── Drawing and clicks ──

  function render() {
    const g = ui.game;
    root.innerHTML = !g ? listScreen() : !g.size ? setupScreen() : g.id === "matching" ? matchingScreen() : choiceScreen();
  }

  function focusAfter(selector) {
    render();
    root.querySelector(selector)?.focus();
  }

  root.addEventListener("click", event => {
    const b = event.target.closest("[data-act]");
    if (!b || !root.contains(b)) return;
    const act = b.dataset.act, g = ui.game;
    if (act === "mode") { ui.mode = b.dataset.mode; return focusAfter(`[data-mode="${ui.mode}"]`); }
    if (act === "week") {
      const n = Number(b.dataset.week);
      ui.chosenWeek = n === current() ? null : n;
      return focusAfter(`[data-week="${n}"]`);
    }
    if (act === "other") { ui.openGrade = ui.openGrade === b.dataset.grade ? null : b.dataset.grade; return focusAfter(`[data-act="other"][data-grade="${b.dataset.grade}"]`); }
    if (act === "play") {
      if (!host.signedIn || !host.gamesOpen()) return render();
      startGame(b.dataset.game, b.dataset.grade);
      return focusAfter("[data-act=size]");
    }
    if (act === "exit") { clearInterval(timer); ui.game = null; return focusAfter(".sols-modes button"); }
    if (act === "again") { g.size = null; return focusAfter("[data-act=size]"); }
    if (act === "size") { begin(Number(b.dataset.size)); return focusAfter(g.id === "matching" ? ".sols-tile" : ".sols-choice"); }
    if (act === "card") return pickCard(b.dataset.card);
    if (act === "answer") return answer(Number(b.dataset.i));
  });

  function pickCard(id) {
    const g = ui.game, card = g.cards.find(c => c.id === id);
    if (!card || g.done || g.matched.has(id) || g.wrong.length) return;
    if (!g.picked) { g.picked = card; return focusAfter(`[data-card="${CSS.escape(id)}"]`); }
    if (g.picked.id === id) { g.picked = null; return focusAfter(`[data-card="${CSS.escape(id)}"]`); }
    if (g.picked.lang === card.lang) { g.picked = card; return focusAfter(`[data-card="${CSS.escape(id)}"]`); }
    if (isMatch(g.picked, card)) {
      g.matched.add(card.id); g.matched.add(g.picked.id); g.picked = null;
      if (g.matched.size >= g.size * 2) finish({score: matchingScore(tenths() / 10)});
      return focusAfter(g.done ? "[data-act=again]" : ".sols-tile:not(.gone)");
    }
    g.wrong = [g.picked.id, card.id];
    render();
    setTimeout(() => {
      if (ui.game !== g) return;
      g.wrong = []; g.picked = null;
      focusAfter(`[data-card="${CSS.escape(id)}"]`);
    }, 600);
  }

  function answer(i) {
    const g = ui.game, q = g.questions[g.at];
    if (g.done || g.chosen !== null) return;
    const right = q.choices[i] === q.answer;
    g.chosen = i;
    g.score += answerPoints(right, g.streak);
    g.streak = right ? g.streak + 1 : 0;
    g.answers.push(right);
    render();
    setTimeout(() => {
      if (ui.game !== g) return;
      if (g.at + 1 >= g.size) {
        const r = multipleChoiceResult(g.answers);
        finish(r);
        return focusAfter("[data-act=again]");
      }
      g.at += 1; g.chosen = null;
      focusAfter(".sols-choice");
    }, 900);
  }

  render();
  return {
    update(changes = {}) {
      Object.assign(host, changes);
      // A game already started is finished (as in school-games); signing out ends it.
      if (ui.game && !host.signedIn) { clearInterval(timer); ui.game = null; }
      if (ui.game?.size && !ui.game.done) return; // don't redraw the board under a boy who is playing
      render();
    },
    destroy() { clearInterval(timer); root.replaceChildren(); }
  };
}
