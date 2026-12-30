// SOLS Cards game logic (#1658). The teacher who wrote the tool wrote these tests; the answer format and the import checks were changed for the site.
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../sols-cards/core.mjs";
let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const cards = Array.from({length: 14}, (_, i) => ({id: "c" + i, term: "מילה" + i, def: "word " + i}));

test("paste: Quizlet tab export, dashes, equals, commas inside the meaning", () => {
  assert.deepEqual(C.parsePaste("אָמַר\tsay\nבָּנָה\tbuild").cards, [{term: "אָמַר", def: "say"}, {term: "בָּנָה", def: "build"}]);
  assert.deepEqual(C.parsePaste("1. בקש - ask, seek\n2. בנה - build").cards, [{term: "בקש", def: "ask, seek"}, {term: "בנה", def: "build"}]);
  assert.equal(C.parsePaste("a = b\nc = d").split, "equals");
  assert.equal(C.parsePaste("שמש, sun\nירח, moon").split, "comma");
});
test("paste: every other line, terms only, hyphenated words are not split", () => {
  assert.deepEqual(C.parsePaste("שמש\nsun\nירח\nmoon").cards[1], {term: "ירח", def: "moon"});
  assert.equal(C.parsePaste("שמש\nירח\nכוכב").split, "none");
  assert.deepEqual(C.parsePaste("חתן\tson-in-law").cards, [{term: "חתן", def: "son-in-law"}]);
  assert.equal(C.parsePaste("\n \n").cards.length, 0);
});
test("trop goes, nikud stays", () => {
  assert.equal(C.stripTrop("בְּרֵאשִׁ֖ית"), "בְּרֵאשִׁית");
  assert.equal(C.wordKey("בְּרֵאשִׁ֖ית,"), "בראשית");
});
test("a passage is kept exactly; words come out clean", () => {
  const text = "וַיֹּ֥אמֶר ה' אֶל־אַבְרָ֖ם, לֶךְ־לְךָ׃", t = C.tokenize(text);
  assert.equal(t.map(x => x.text).join(""), text);
  const w = t.filter(x => x.word).map(x => x.clean);
  assert.deepEqual(w, ["וַיֹּאמֶר", "ה", "אֶל", "אַבְרָם", "לֶךְ", "לְךָ"]);
  const i = t.findIndex(x => x.clean === "לֶךְ");
  assert.equal(C.phrase(t, i, i + 1), "לֶךְ־לְךָ");
});
test("dictionary: exact word is sure, a root is only a hint, unknown is null", () => {
  const d = C.makeDictionary([{term: "אַדְרַבָּא", def: "just the opposite"}, {term: "א.מ.ר", def: "say", kind: "root"}, {term: "ה.ל.כ", def: "go", kind: "root"}]);
  assert.deepEqual([d.look("אדרבא").def, d.look("אדרבא").sure], ["just the opposite", true]);
  assert.deepEqual([d.look("וַיֹּאמֶר").def, d.look("וַיֹּאמֶר").sure], ["say", false]);
  assert.equal(d.look("הָלְכוּ").def, "go");
  assert.equal(d.look("הָלַךְ").def, "go");
  assert.equal(d.look("שולחן"), null);
});
test("multiple choice: one right answer, no repeats", () => {
  const dup = [...cards, {id: "x", term: "אחר", def: "word 1"}, {id: "y", term: "", def: "z"}];
  const qs = C.makeQuestions(dup, 20, "term", rng);
  assert.equal(qs.length, 14);
  for (const q of qs) { assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4); assert.equal(q.options.filter(o => o === q.answer).length, 1); }
  assert.equal(C.makeQuestions(cards.slice(0, 2), 5, "def", rng)[0].options.length, 2);
});
test("matching: pairs", () => { const b = C.makeBoard(cards, 6, rng); assert.equal(b.length, 12); assert.equal(new Set(b.map(t => t.id)).size, 6); });

const players = n => Array.from({length: n}, (_, i) => ({id: "s" + i, name: "Boy " + i}));
const start = (n, size, extra = {}, set = cards) => C.newGame({title: "T", cards: set, teams: C.splitTeams(players(n), size, rng), opts: {mode: size <= 1 ? "solo" : "teams", size, target: 12, dir: "term", penalty: "reset", ...extra}, rng});
const check = game => { for (const t of Object.values(game.teams)) { const all = Object.values(t.hands).flat(); assert.equal(new Set(all).size, all.length, "no answer twice"); if (Object.keys(t.members).length) assert.equal(all.filter(c => c === t.now).length, 1, "exactly one teammate has it"); for (const h of Object.values(t.hands)) assert.ok(h.length <= 4); } };
const holder = t => Object.keys(t.hands).find(p => t.hands[p].includes(t.now));
const right = (g, t) => ({round: t.round, pick: String(t.hands[holder(t)].indexOf(t.now))});

test("teams are even", () => { assert.deepEqual(C.splitTeams(players(11), 4, rng).map(t => t.length).sort(), [3, 4, 4]); assert.equal(C.splitTeams(players(5), 1, rng).length, 5); });
test("live: a full game, exactly one holder every round, first to 12 wins", () => {
  for (const [n, size, count] of [[12, 4, 14], [3, 3, 6], [7, 2, 8], [5, 1, 14], [4, 4, 6]]) {
    const g = start(n, size, {}, cards.slice(0, count)); check(g);
    const t = g.teams.t1;
    for (let i = 0; i < 12; i++) { assert.equal(g.status, "play"); assert.ok(C.applyAnswer(g, holder(t), right(g, t), 0, rng)); if (i < 11) check(g); }
    assert.equal(g.status, "done"); assert.equal(g.winner, "t1"); assert.equal(C.publicView(g).view.teams.t1.ask, null);
  }
});
test("live: wrong answer resets, or takes one, or nothing; the word is counted as missed", () => {
  for (const [penalty, left] of [["reset", 0], ["one", 2], ["none", 3]]) {
    const g = start(4, 4, {penalty}), t = g.teams.t1;
    for (let i = 0; i < 3; i++) C.applyAnswer(g, holder(t), right(g, t), 0, rng);
    const p = Object.keys(t.hands)[0], bad = t.hands[p].findIndex(c => c !== t.now), now = t.now;
    C.applyAnswer(g, p, {round: t.round, pick: String(bad)}, 0, rng);
    assert.equal(t.score, left); assert.equal(g.missed[now], 1); check(g);
  }
});
test("live: late, foreign and made-up answers do nothing", () => {
  const g = start(8, 4), t = g.teams.t1, h = holder(t), a = right(g, t);
  assert.ok(C.applyAnswer(g, h, a, 0, rng));
  assert.equal(C.applyAnswer(g, h, a, 0, rng), false);
  const other = Object.keys(t.members).find(p => p !== holder(t));
  for (const pick of ["9", "-1", "x", "", null, undefined, "__proto__", "1.5"]) assert.equal(C.applyAnswer(g, other, {round: t.round, pick}, 0, rng), false);
  assert.equal(C.applyAnswer(g, "nobody", right(g, t), 0, rng), false);
  assert.equal(t.score, 1);
});
test("live: leaving, coming back, joining late", () => {
  const g = start(6, 3), t = g.teams.t1, gone = holder(t);
  C.removePlayer(g, gone, rng); check(g); assert.equal(C.teamOf(g, gone), null);
  C.addPlayer(g, {id: gone, name: "Back"}, rng); check(g); assert.equal(C.teamOf(g, gone), "t1");
  C.addPlayer(g, {id: "new", name: "New"}, rng); check(g); assert.ok(g.teams[C.teamOf(g, "new")].hands.new.length >= 1);
  for (const p of Object.keys(t.members)) C.removePlayer(g, p, rng);
  assert.equal(t.now, null); C.publicView(g);
  C.addPlayer(g, {id: gone, name: "Back"}, rng); check(g);
});
test("live: the class sees names and scores, never ids, answers or which one is right; a boy gets only his own answers", () => {
  const g = start(8, 4), {view, hands} = C.publicView(g), s = JSON.stringify(view);
  assert.ok(!/"now"|"queue"|"pool"|"hands"|"used"|"tiles"|"members"|"s\d"|word \d/.test(s)); assert.ok(view.teams.t1.ask);
  for (const [id, h] of Object.entries(hands)) { assert.deepEqual(Object.keys(h).sort(), ["game", "round", "team", "tiles"]); assert.deepEqual(h.tiles, g.teams[h.team].hands[id].map(c => g.pool.find(p => p.id === c).answer)); }
  assert.ok(!/"s\d"/.test(JSON.stringify(C.lobbyView({title: "T", opts: g.opts, teams: C.splitTeams(players(4), 2, rng)}).view)));
});
test("import: only plain short text with safe ids is kept", () => {
  assert.equal(C.cleanText("a\u202Eb\u0000c\nd\u200B"), "ab c d"); assert.equal(C.cleanText({}), ""); assert.equal(C.cleanText("x".repeat(900)).length, 500);
  const c = C.cleanCards([{id: "../x", term: "<img onerror=1>", def: "y", evil: 1, auto: "ai"}, {id: "k", term: "a", def: "b", auto: "list"}, {id: "k", term: "c", def: ""}, null, {term: " ", def: ""}, {id: "__proto__", term: "p", def: "q"}]);
  assert.deepEqual(c[0], {id: "c0", term: "<img onerror=1>", def: "y"}); assert.equal(c.length, 4); assert.equal(new Set(c.map(x => x.id)).size, 4); assert.equal(c[1].auto, "list");
  assert.equal(C.cleanCards(Array.from({length: 400}, (_, i) => ({id: "a" + i, term: "t", def: "d"}))).length, 300);
  assert.deepEqual([C.cleanCards("nope"), C.cleanCards(null)], [[], []]);
});
test("live: too few cards is refused", () => assert.throws(() => start(4, 4, {}, cards.slice(0, 5)), /at least 6/));
test("search finds a set by a word in it, with or without nikud", () => {
  const s = [{title: "A", sample: ["וַיֹּאמֶר"], updatedAt: 1}, {title: "B", sample: [], updatedAt: 2}];
  assert.deepEqual(C.searchSets(s, {q: "ויאמר"}).map(x => x.title), ["A"]); assert.deepEqual(C.searchSets(s).map(x => x.title), ["B", "A"]);
  assert.equal(C.gradeOfClass("B5 ET Morning"), "B5"); assert.equal(C.gradeOfClass("b3 wt"), "B3"); assert.equal(C.gradeOfClass("Staff"), null);
});

test("the same word stays the same word: no vowels, trop, dagesh, the end of a pasuk, before another word", () => {
  const one = (...w) => assert.equal(new Set(w.map(C.wordKey)).size, 1, w.join(" "));
  one("בראשית", "בְּרֵאשִׁית", "בְרֵאשִׁ֖ית"); one("אֶרֶץ", "אָרֶץ", "ארץ"); one("שָׁמַיִם", "שָׁמָיִם"); one("מַיִם", "מָיִם"); one("לְךָ", "לָךְ"); one("יְהִי", "יֶהִי"); one("אִשְׁתְּךָ", "אִשְׁתֶּךָ");
  one("כֹּל", "כׇּל", "כָּל"); one("אֵת", "אֶת"); one("בֵּן", "בֶּן"); one("מָקוֹם", "מְקוֹם"); one("בָּשָׂר", "בְּשַׂר"); one("תֹּאכְלוּ", "תֹּאכֵלוּ");
});
test("why vowels alone cannot part two words: the same change of vowels is one word here and two words there", () => {
  const vowels = w => w.normalize("NFD").replace(/[^\u05B0-\u05BB\u05C7]/g, ""), change = (a, b) => [...vowels(a)].map((v, i) => (v === vowels(b)[i] ? "" : v + ">" + vowels(b)[i])).join("");
  for (const [same, two] of [[["שָׁמָיִם", "שָׁמַיִם"], ["זָכָר", "זָכַר"]], [["אֵת", "אֶת"], ["אֵל", "אֶל"]]]) { // sky = sky, but male / remembered; "et" = "et", but G-d / to
    assert.notEqual(change(...same), ""); assert.equal(change(...same), change(...two));
  }
});
