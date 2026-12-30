// SOLS Cards: the rules of the tool, with no page and no database, so they can be tested on their own. By a SOLS teacher (#1658).
//   paste import · Hebrew helpers · dictionary · multiple choice · matching · SOLS Live

// ───────── Hebrew ─────────
export const hasHebrew = s => /[\u05D0-\u05EA]/.test(String(s || ""));
/** Takes out trop (cantillation) but keeps nikud. */
export const stripTrop = s => String(s || "").replace(/[\u0591-\u05AF\u05BD\u05BF\u05C0\u05C3-\u05C6]/g, "");
/** Takes out nikud and trop. The maqaf (־) stays. */
export const stripNikud = s => String(s || "").replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, "");
const FINALS = {"ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ"};
/** How a word is looked up: no nikud, no punctuation, one space, small letters. */
export function wordKey(s) {
  return stripNikud(String(s || "").normalize("NFC").replace(/[\uFB1D-\uFB4F]/g, c => c.normalize("NFKD")))
    .replace(/[\u05BE\-–—]/g, " ").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
}
const letters = s => wordKey(s).replace(/\s/g, "").replace(/[ךםןףץ]/g, c => FINALS[c]);

/** Text → tokens [{text, word, clean}] keeping the spaces, so a passage can be shown exactly and each word tapped. */
export function tokenize(text) {
  return (String(text || "").match(/\s+|[^\s\u05BE]+\u05BE?|\u05BE/g) || []).map(t => {
    const clean = stripTrop(t).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}'’״׳"]+$/gu, "").replace(/["'’]+$/g, "");
    return {text: t, word: /[\p{L}\p{N}]/u.test(t), clean};
  });
}
/** The phrase made by tokens a to b. */
export function phrase(tokens, a, b) {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const raw = tokens.slice(from, to + 1).map(t => t.text).join("").replace(/\s+/g, " ").trim();
  return stripTrop(raw).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}'’״׳]+$/gu, "");
}

// ───────── Import: whatever is pasted or loaded becomes plain, short text ─────────
export const MAX_CARDS = 300, MAX_TEXT = 500, MAX_PASTE = 200000;
/** One line of plain text: no control characters and no hidden direction marks that could make it read differently from what it is. */
export const cleanText = (s, max = MAX_TEXT) => String(typeof s === "string" || typeof s === "number" ? s : "").replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ").replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").trim().slice(0, max);
/** Cards from anywhere → the only shape that is saved: {id, term, def, auto?}, at most 300, every id safe and used once. */
export function cleanCards(cards) {
  const seen = new Set(), out = [];
  for (const c of Array.isArray(cards) ? cards : []) {
    const term = cleanText(c?.term), def = cleanText(c?.def);
    if (!term && !def) continue;
    if (out.length === MAX_CARDS) break;
    let id = /^[A-Za-z0-9_-]{1,40}$/.test(c.id) ? String(c.id) : "c" + out.length;
    while (seen.has(id)) id = ("x" + seen.size + "_" + id).slice(0, 40);
    seen.add(id); out.push({id, term, def, ...(c.auto === "list" || c.auto === "root" ? {auto: c.auto} : {})});
  }
  return out;
}

// ───────── Paste import ─────────
const SPLITS = {
  tab: /\t+/,
  dash: /\s+[-–—]+\s+|\s*[–—]\s*/,
  equals: /\s*=\s*/,
  colon: /\s*:\s+/,
  semicolon: /\s*;\s*/,
  comma: /\s*,\s*/
};
export const SPLIT_NAMES = {auto: "Work it out for me", tab: "Tab (Quizlet, Sheets, Excel, Word tables)", dash: "Dash  –", equals: "Equals  =", colon: "Colon  :", semicolon: "Semicolon  ;", comma: "Comma  ,", lines: "Every other line", none: "Terms only"};

export function guessSplit(lines) {
  const share = name => lines.filter(l => { const p = l.split(SPLITS[name]); return p.length >= 2 && p[0].trim() && p.slice(1).join("").trim(); }).length / lines.length;
  for (const name of ["tab", "equals", "dash", "colon", "semicolon", "comma"]) if (share(name) >= (name === "comma" ? 0.8 : 0.6)) return name;
  // A term on one line and its meaning on the next: the script changes on every line.
  if (lines.length >= 4 && lines.length % 2 === 0 && lines.every((l, i) => hasHebrew(l) === hasHebrew(lines[i % 2])) && hasHebrew(lines[0]) !== hasHebrew(lines[1])) return "lines";
  return "none";
}
/** Pasted text → {split, cards:[{term, def}]}. */
export function parsePaste(text, split = "auto") {
  const lines = String(text || "").slice(0, MAX_PASTE).replace(/\r/g, "").split("\n").map(l => l.replace(/^ +| +$/g, "")).filter(l => l.trim());
  if (!lines.length) return {split: "none", cards: []};
  const clean = lines.map(l => l.replace(/^\s*(?:\d{1,3}[.)]|[•●▪*])\s+/, ""));
  const how = split === "auto" ? guessSplit(clean) : split;
  let cards;
  if (how === "none") cards = clean.map(l => ({term: l.trim(), def: ""}));
  else if (how === "lines") cards = clean.reduce((a, l, i) => { if (i % 2) a[a.length - 1].def = l.trim(); else a.push({term: l.trim(), def: ""}); return a; }, []);
  else cards = clean.map(l => {
    const m = SPLITS[how].exec(l);
    // Only the first separator splits, so "seek, ask" stays whole. Extra spreadsheet columns are joined.
    return m ? {term: l.slice(0, m.index).trim(), def: l.slice(m.index + m[0].length).replace(/\t+/g, " ").trim()} : {term: l.trim(), def: ""};
  });
  return {split: how, cards: cards.filter(c => c.term || c.def).map(c => ({term: cleanText(stripTrop(c.term)), def: cleanText(stripTrop(c.def))}))};
}
export const toText = cards => cards.map(c => `${c.term}\t${c.def}`).join("\n");

// ───────── Dictionary: fills in translations with no AI ─────────
const PREFIXES = "והבכלמש", VERB_PREFIX = "יתנאמוהבלכש", ENDINGS = ["תיהם", "ותיו", "יהם", "ותי", "תיו", "תים", "תמ", "ימ", "ות", "תי", "נו", "יו", "הו", "ו", "ה", "ת", "י", "כ", "מ", "נ"];
/** Entries: [{term, def, kind:"word"|"root", from}]. An earlier entry wins over a later one. */
export function makeDictionary(entries) {
  const words = new Map(), roots = new Map();
  for (const e of entries) {
    if (!e || !e.term || !e.def) continue;
    if (e.kind === "root") { const k = letters(e.term); if (k.length >= 2 && !roots.has(k)) roots.set(k, e); }
    else { const k = wordKey(e.term); if (k && !words.has(k)) words.set(k, e); }
  }
  /** → {def, sure, from} or null. sure = the same word is in the lists; otherwise it is only the root's meaning. */
  function look(term) {
    const k = wordKey(term);
    if (!k) return null;
    const hit = words.get(k);
    if (hit) return {def: hit.def, sure: true, from: hit.from || "word list"};
    if (!hasHebrew(k) || k.includes(" ")) return null;
    const l = letters(k), direct = roots.get(l);
    if (direct) return {def: direct.def, sure: false, from: "root " + direct.term};
    const seen = new Set(), queue = [l];
    let best = null;
    for (let depth = 0; depth < 3 && queue.length; depth++) {
      const next = [];
      for (const w of queue.splice(0)) {
        const cut = [];
        if ((PREFIXES + VERB_PREFIX).includes(w[0])) cut.push(w.slice(1));
        for (const e of ENDINGS) if (w.endsWith(e)) cut.push(w.slice(0, -e.length));
        for (const c of cut) {
          if (c.length < 3 || seen.has(c)) continue;
          seen.add(c); next.push(c);
          const r = roots.get(c);
          if (r && !best) best = {def: r.def, sure: false, from: "root " + r.term};
        }
      }
      if (best) return best;
      queue.push(...next);
    }
    return null;
  }
  return {look, size: words.size + roots.size};
}

// ───────── Games ─────────
export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const same = s => wordKey(s) || String(s || "").trim();
/** Cards ready to play: both sides filled, no two with the same question or the same answer. */
export function playable(cards, dir = "term") {
  const asks = new Set(), answers = new Set(), out = [];
  for (const c of cards || []) {
    if (!c || !String(c.term || "").trim() || !String(c.def || "").trim()) continue;
    const ask = dir === "term" ? c.term : c.def, answer = dir === "term" ? c.def : c.term;
    if (asks.has(same(ask)) || answers.has(same(answer))) continue;
    asks.add(same(ask)); answers.add(same(answer));
    out.push({id: c.id, ask, answer});
  }
  return out;
}
/** Multiple choice: [{id, ask, answer, options}] with up to 4 options, one of them right. */
export function makeQuestions(cards, count = 10, dir = "term", rng = Math.random, only = null) {
  const pool = playable(cards, dir), asked = only ? pool.filter(c => only.includes(c.id)) : pool;
  return shuffle(asked, rng).slice(0, count).map(c => ({...c, options: shuffle([c.answer, ...shuffle(pool.filter(o => o.id !== c.id), rng).slice(0, 3).map(o => o.answer)], rng)}));
}
/** Matching board: 2 tiles for each pair, mixed. */
export function makeBoard(cards, pairs = 6, rng = Math.random) {
  const chosen = shuffle(playable(cards), rng).slice(0, pairs);
  return shuffle(chosen.flatMap(c => [{key: c.id + "-a", id: c.id, text: c.ask}, {key: c.id + "-b", id: c.id, text: c.answer}]), rng);
}

// ───────── SOLS Live ─────────
// The teacher's page runs the game. A question goes to a team; its answers are spread over the teammates' screens and only one
// of them has the right one. First team to the target wins. The boys' pages never receive which answer is right, and a boy gets only his own answers.
export const LIVE_MIN_CARDS = 6;
export const TEAM_LOOKS = [
  {name: "Lions", color: "#c2410c"}, {name: "Deer", color: "#15803d"}, {name: "Eagles", color: "#1d4ed8"}, {name: "Leopards", color: "#a21caf"},
  {name: "Wolves", color: "#475569"}, {name: "Bears", color: "#854d0e"}, {name: "Doves", color: "#0e7490"}, {name: "Falcons", color: "#be123c"}];

export function splitTeams(players, size, rng = Math.random) {
  const mixed = shuffle(players, rng), n = Math.max(1, size <= 1 ? mixed.length : Math.round(mixed.length / size));
  const teams = Array.from({length: n}, () => []);
  mixed.forEach((p, i) => teams[i % n].push(p));
  return teams.filter(t => t.length);
}

function deal(game, team, rng) {
  const ids = Object.keys(team.members);
  if (!ids.length) { team.now = null; team.hands = {}; return; }
  if (!team.queue.length) team.queue = shuffle(game.pool.map(c => c.id).filter(id => id !== team.now), rng);
  team.now = team.queue.shift();
  team.round += 1;
  const held = new Map(); // card → player, kept where possible so a boy gets to know his answers
  for (const id of ids) for (const card of (team.hands[id] || [])) if (!held.has(card)) held.set(card, id);
  const total = Math.min(game.pool.length, 4 * ids.length), hands = Object.fromEntries(ids.map(id => [id, []]));
  for (const [card, id] of held) if (card !== team.used && hands[id].length < 4) hands[id].push(card);
  const inHand = () => ids.flatMap(id => hands[id]);
  const fill = card => { const id = shuffle(ids, rng).sort((a, b) => hands[a].length - hands[b].length)[0]; hands[id].push(card); };
  while (inHand().length > total) { const id = [...ids].sort((a, b) => hands[b].length - hands[a].length)[0]; hands[id].splice(hands[id].findIndex(c => c !== team.now), 1); }
  // A boy without a fair share (he just joined) takes from the fullest hand.
  const spare = shuffle(game.pool.map(c => c.id).filter(id => id !== team.now && !inHand().includes(id)), rng);
  if (!inHand().includes(team.now)) {
    if (inHand().length >= total) { const id = shuffle(ids.filter(i => hands[i].length), rng)[0]; hands[id].splice(Math.floor(rng() * hands[id].length), 1, team.now); }
    else fill(team.now);
  }
  while (inHand().length < total && spare.length) fill(spare.pop());
  for (;;) {
    const by = [...ids].sort((a, b) => hands[a].length - hands[b].length), low = by[0], high = by[by.length - 1];
    if (hands[high].length - hands[low].length < 2) break;
    hands[low].push(hands[high].pop());
  }
  team.used = null;
  team.hands = Object.fromEntries(ids.map(id => [id, shuffle(hands[id], rng)]));
}

/** opts: {mode:"teams"|"solo", size, target, dir, penalty:"reset"|"one"|"none"} */
export function newGame({title, cards, teams, opts, now = 0, rng = Math.random}) {
  const pool = playable(cards, opts.dir);
  if (pool.length < LIVE_MIN_CARDS) throw new Error(`SOLS Live needs at least ${LIVE_MIN_CARDS} finished cards.`);
  const game = {title, opts, pool, startedAt: now, status: "play", winner: null, missed: {}, teams: {}};
  teams.forEach((players, i) => {
    const look = TEAM_LOOKS[i % TEAM_LOOKS.length], solo = opts.mode === "solo";
    const team = {name: solo ? players[0].name : look.name + (i >= TEAM_LOOKS.length ? " 2" : ""), color: look.color, score: 0, round: 0, last: null, now: null, used: null, queue: [], hands: {},
      members: Object.fromEntries(players.map(p => [p.id, p.name]))};
    deal(game, team, rng);
    game.teams["t" + (i + 1)] = team;
  });
  return game;
}
export const teamOf = (game, playerId) => Object.keys(game?.teams || {}).find(t => game.teams[t].members[playerId]) || null;

/** A boy's tap: pick is the place (0 to 3) of the answer on his own screen. Returns true when it counted. An old round, a finished game or an answer he does not hold is ignored. */
export function applyAnswer(game, playerId, answer, now = 0, rng = Math.random) {
  const id = teamOf(game, playerId), team = id && game.teams[id];
  if (!team || game.status !== "play" || !answer || answer.round !== team.round) return false;
  const card = game.pool.find(c => c.id === team.now), picked = /^[0-3]$/.test(answer.pick) && game.pool.find(p => p.id === (team.hands[playerId] || [])[Number(answer.pick)]);
  if (!picked) return false;
  const ok = picked.id === card.id;
  team.last = {ok, by: team.members[playerId], ask: card.ask, answer: card.answer, round: team.round};
  if (ok) { team.score += 1; team.used = card.id; }
  else {
    game.missed[card.id] = (game.missed[card.id] || 0) + 1;
    team.score = game.opts.penalty === "none" ? team.score : game.opts.penalty === "one" ? Math.max(0, team.score - 1) : 0;
    team.queue.splice(Math.min(3, team.queue.length), 0, card.id); // it comes back soon
  }
  if (team.score >= game.opts.target) { game.status = "done"; game.winner = id; game.endedAt = now; }
  else deal(game, team, rng);
  return true;
}
/** A boy left: his answers go to his teammates, with a new question. */
export function removePlayer(game, playerId, rng = Math.random) {
  const id = teamOf(game, playerId);
  if (!id) return false;
  const team = game.teams[id];
  delete team.members[playerId]; delete team.hands[playerId];
  (game.away ||= {})[playerId] = id;
  if (game.status === "play") { if (team.now) team.queue.push(team.now); deal(game, team, rng); }
  return true;
}
/** A boy came late or came back: his old team, or the smallest one (his own in a solo game). */
export function addPlayer(game, player, rng = Math.random) {
  if (game.status !== "play" || teamOf(game, player.id)) return false;
  let id = game.away?.[player.id];
  if (!id && game.opts.mode === "solo") {
    const n = Object.keys(game.teams).length;
    id = "t" + (n + 1);
    game.teams[id] = {name: player.name, color: TEAM_LOOKS[n % TEAM_LOOKS.length].color, score: 0, round: 0, last: null, now: null, used: null, queue: [], hands: {}, members: {}};
  }
  id ||= Object.keys(game.teams).sort((a, b) => Object.keys(game.teams[a].members).length - Object.keys(game.teams[b].members).length)[0];
  const team = game.teams[id];
  team.members[player.id] = player.name;
  if (game.away) delete game.away[player.id];
  if (team.now) team.queue.push(team.now);
  deal(game, team, rng);
  return true;
}
/** What the boys' pages get. view: the whole class, with names but no ids and no answers. hands: for each boy only his own answers, never which is right. */
export function publicView(game) {
  const text = id => game.pool.find(c => c.id === id), hands = {};
  for (const [id, t] of Object.entries(game.teams)) for (const p of Object.keys(t.members)) hands[p] = {team: id, game: game.startedAt, round: t.round, tiles: game.status === "play" ? (t.hands[p] || []).map(c => text(c).answer) : null};
  return {hands, view: {
    status: game.status, title: game.title, mode: game.opts.mode, target: game.opts.target, penalty: game.opts.penalty, winner: game.winner || null, startedAt: game.startedAt,
    teams: Object.fromEntries(Object.entries(game.teams).map(([id, t]) => [id, {
      name: t.name, color: t.color, names: Object.values(t.members), score: t.score, round: t.round, last: t.last, ask: t.now && game.status === "play" ? text(t.now).ask : null}]))
  }};
}
/** The same two parts before the game starts. */
export function lobbyView({title, opts, teams}) {
  const on = teams && opts.mode === "teams" ? teams : [];
  return {hands: Object.fromEntries(on.flatMap((t, i) => t.map(p => [p.id, {team: "t" + (i + 1), game: 0, round: 0, tiles: null}]))),
    view: {status: "lobby", title, mode: opts.mode, target: opts.target, teams: on.length ? Object.fromEntries(on.map((t, i) => ["t" + (i + 1), {...TEAM_LOOKS[i % TEAM_LOOKS.length], names: t.map(p => p.name)}])) : null}};
}

// ───────── Library ─────────
export const SUBJECTS = ["Chumash", "Rashi", "Shoroshim", "Mishnayos", "Gemara", "Halacha", "Yiddish", "Yomim Tovim", "General"];
export const gradeOfClass = name => { const m = /\b([BG]?)\s?-?(\d)/i.exec(String(name || "")); return m ? (m[1] || "B").toUpperCase() + m[2] : null; };
export function searchSets(sets, {q = "", subject = "", sort = "new"} = {}) {
  const k = wordKey(q), hit = s => !k || wordKey([s.title, s.ownerName, s.subject, ...(s.sample || [])].join(" ")).includes(k);
  const by = {new: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), name: (a, b) => a.title.localeCompare(b.title, undefined, {numeric: true})}[sort];
  return sets.filter(s => (!subject || s.subject === subject) && hit(s)).sort(by);
}
/** The short record a library list shows. The words are kept in it so search finds a set by any word in it. */
export function summaryOf(set) {
  return {title: set.title, subject: set.subject || "General", ownerUid: set.ownerUid, ownerName: set.ownerName, count: set.cards.length, updatedAt: set.updatedAt,
    sample: set.cards.slice(0, 60).map(c => c.term.slice(0, 40))};
}
