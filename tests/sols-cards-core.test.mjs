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

// ── Vowels (Dot's direction, 30 Dec 2026): exact vowels first; letters only when one meaning is possible; different vowels stay different cards ──
test("exact spelling: only another way to store the same letters and vowels is equal; shin and sin, dagesh and every vowel count", () => {
  const same = (a, b) => assert.equal(C.exactKey(a), C.exactKey(b), a + " " + b), not = (a, b) => assert.notEqual(C.exactKey(a), C.exactKey(b), a + " " + b);
  same("\uFB2A\u05B8\u05DD", "\u05E9\u05C1\u05B8\u05DD"); same("\u05E9\u05B8\u05C1\u05DD", "\u05E9\u05C1\u05B8\u05DD"); // one sign or two, and the marks in either order
  same("\uFB31\u05B5\u05DF", "\u05D1\u05BC\u05B5\u05DF"); same("כׇּל", "כָּל"); same("בְּרֵאשִׁ֖ית", "בְּרֵאשִׁית"); same("לֶךְ־לְךָ", "לֶךְ לְךָ");
  not("שָׁם", "שָׂם"); not("זָכָר", "זָכַר"); not("לֶךְ", "לְךָ"); not("סֵפֶר", "סַפֵּר"); not("זכר", "זָכָר");
});
test("a card and a word of a text: same, other vowels, or nothing to do with each other", () => {
  assert.equal(C.compareWords("זָכָר", "זָכָר"), "same"); assert.equal(C.compareWords("זכר", "זָכָר"), "plain"); assert.equal(C.compareWords("זָכָר", "זָכַר"), "other"); assert.equal(C.compareWords("זָכָר", "אָדָם"), "");
  const c = (id, term) => ({id, term, def: ""}), male = c("1", "זָכָר"), remembered = c("2", "זָכַר"), plain = c("3", "זכר");
  assert.deepEqual(C.findCard([male], "זָכָר"), {card: male, other: false}); assert.deepEqual(C.findCard([male], "זָכַר"), {card: null, other: true});
  assert.deepEqual(C.findCard([male, remembered], "זָכַר"), {card: remembered, other: false}); assert.deepEqual(C.findCard([plain], "זָכַר"), {card: plain, other: false}); // typed without vowels: the same card, as before
  assert.deepEqual(C.findCard([male, remembered], "זכר"), {card: null, other: true}); // no vowels in the text and two cards: never take one of them out by a guess
  assert.deepEqual(C.findCard([male], "אָדָם"), {card: null, other: false});
});
test("filling in: the exact vowels win; letters only when just one meaning is possible, and then to check; otherwise the teacher chooses", () => {
  const male = {term: "זָכָר", def: "Male", from: "A"}, rem = {term: "זָכַר", def: "Remembered", from: "A"}, d = C.makeDictionary([male, rem, {term: "אָדָם", def: "Man"}, {term: "אִידָךְ", def: "the other one", from: "A"}, {term: "אִידָךְ", def: "another", from: "B"}, {term: "אֲבָל", def: "But"}, {term: "אֲבָל", def: "but"}, {term: "שָׁם", def: "There"}, {term: "שָׂם", def: "He put"}]);
  assert.deepEqual([d.look("זָכַר").def, d.look("זָכַר").sure], ["Remembered", true]); assert.deepEqual([d.look("זָכָר").def, d.look("זָכָר").sure], ["Male", true]); assert.equal(d.look("שָׂם").def, "He put");
  assert.deepEqual(d.look("זכר").senses, [{term: "זָכָר", def: "Male"}, {term: "זָכַר", def: "Remembered"}]); assert.equal(d.look("זכר").def, undefined); // no vowels typed
  assert.deepEqual(d.look("זֵכֶר").senses.map(x => x.def), ["Male", "Remembered"]); // vowels that are in no list
  assert.deepEqual(d.look("אִידָךְ").senses.map(x => x.def), ["the other one", "another"]); // the two lists explain it differently
  assert.deepEqual([d.look("אֲבָל").def, d.look("אֲבָל").sure], ["But", true]); // the same meaning twice is one meaning
  assert.deepEqual([d.look("אדם").def, d.look("אדם").sure], ["Man", true]); assert.deepEqual([d.look("אָדֹם").def, d.look("אָדֹם").sure], ["Man", false]); // red, not man: only offered, to check
});
test("two roots with the same letters: the teacher chooses", () => {
  const d = C.makeDictionary([{term: "ע.ר.ב", def: "mix", kind: "root"}, {term: "ע.ר.ב", def: "guarantee", kind: "root"}, {term: "א.מ.ר", def: "say", kind: "root"}]);
  assert.deepEqual(d.look("ערב").senses.map(x => x.def), ["mix", "guarantee"]); assert.deepEqual([d.look("אמר").def, d.look("אמר").sure], ["say", false]);
});
test("games keep both of two words with other vowels, and still never ask the same word twice", () => {
  const c = (id, term, def) => ({id, term, def}), go = c("1", "לֶךְ", "go"), you = c("2", "לְךָ", "for you"), ask = (cards, dir) => C.playable(cards, dir).map(x => x.id).sort().join();
  assert.equal(ask([go, you]), "1,2"); assert.equal(ask([go, you], "def"), "1,2"); assert.equal(ask([go, c("3", "לֶךְ", "walk")]), "1"); assert.equal(ask([c("4", "לך", "go away"), go, you]), "1,2"); // the one without vowels could be either
  assert.equal(ask([go, c("5", "לך", "walk")]), "1"); assert.equal(ask([go, c("6", "הלך", "GO")]), "1");
  const q = C.makeQuestions([go, you, c("7", "אָב", "father"), c("8", "אֵם", "mother")], 9, "term", rng); assert.equal(q.length, 4); assert.equal(q.find(x => x.id === "2").answer, "for you");
  assert.equal(new Set(C.makeBoard([go, you], 6, rng).map(t => t.id)).size, 2);
});
test("no word of the school's own lists is lost: each is found, with its own meaning or as a choice", async () => {
  const fs = await import("node:fs"), J = f => JSON.parse(fs.readFileSync(new URL("../sols-shoroshim/" + f, import.meta.url), "utf8")), flat = w => (w || []).flatMap(x => x.words || []);
  const all = [...Object.values(J("sols-shas-milim.json").lists).flatMap(l => flat(l.weeks)), ...flat(J("sols-shoroshim.json").weeks)].map(w => ({term: w.hebrew, def: w.english, ...(/^\S+\.\S+\.\S+$/.test(w.hebrew) ? {kind: "root"} : {})}));
  const d = C.makeDictionary(all); let one = 0, choose = 0;
  for (const w of all) { const hit = d.look(w.term); assert.ok(hit, w.term); if (w.kind) continue; if (hit.senses) { choose++; assert.ok(hit.senses.some(s => C.wordKey(s.def) === C.wordKey(w.def)), w.term); } else { one++; if (hit.sure) assert.equal(C.wordKey(hit.def), C.wordKey(w.def), w.term); } }
  assert.ok(one > 700 && choose > 50, one + " " + choose);
});

// ── Approved pictures: only when the card IS the word the picture was approved for ──
test("a picture needs the same Hebrew and the same English, one picture only, and an approved one", () => {
  const e = (id, he, en) => ({id, he, en}), url = {a: "u:lion", b: "u:male", c: "u:to", d: "u:not", x: "u:one", y: "u:two"}, bank = [e("a", "אַרְיֵה", "Lion"), e("b", "זָכָר", "Male"), e("n", "כֶּלֶב", "Dog"), e("x", "עַיִן", "Eye"), e("y", "עַיִן", "Eye"), e("c", "אֶל", "To"), e("d", "אַל", "To")];
  const pic = C.makePictures(bank, Object.fromEntries(Object.entries(url).map(([k, u]) => [k, {url: u}])), u => ({src: u}));
  assert.deepEqual(pic({term: "אַרְיֵה", def: "lion"}), {src: "u:lion"}); assert.deepEqual(pic({term: "אריה", def: "Lion"}), {src: "u:lion"});
  for (const [term, def, why] of [["אַרְיֵה", "a big cat", "another meaning"], ["זָכַר", "male", "other vowels"], ["כֶּלֶב", "dog", "none approved"], ["עַיִן", "eye", "two pictures"], ["אֶל", "to", "the English has two pictures"], ["", "lion", "no Hebrew"], ["אַרְיֵה", "", "no English"]]) assert.equal(pic({term, def}), null, why);
  assert.equal(C.makePictures(bank, {a: {url: "bad"}}, () => null)({term: "אַרְיֵה", def: "lion"}), null);
});
test("pictures on answers are all or none, and never the same one twice", () => {
  const pic = x => ({l: {emoji: "1"}, m: {emoji: "2"}, z: {emoji: "1"}}[x] || null);
  assert.deepEqual(C.allPictures(["l", "m"], pic), [{emoji: "1"}, {emoji: "2"}]); assert.equal(C.allPictures(["l", "q"], pic), null); assert.equal(C.allPictures(["l", "z"], pic), null); assert.equal(C.allPictures(["l"], pic), null);
});
test("only English is offered to the voice", () => { assert.equal(C.canSay("lion"), true); for (const s of ["אַרְיֵה", "lion אריה", "", "…", "x".repeat(301)]) assert.equal(C.canSay(s), false); });
