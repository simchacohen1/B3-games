// SOLS Cards: every screen of the tool, by a SOLS teacher. It knows nothing about sign-in or the database; a "host" gives it those (host.mjs).
//   mountCards(element, host) → {go(view, ...args), refresh(), stop()}
// Text from people is always put on the page as text, never as HTML.
import * as C from "./core.mjs";
import {LiveRoom} from "./live.mjs";

let uid = 0;
const newId = () => "c" + Date.now().toString(36) + (uid++).toString(36);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else if (["value", "checked", "disabled", "selected", "open", "hidden"].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false).map(x => (x instanceof Node ? x : String(x))));
  return el;
}
/** A word in its own direction, in the Hebrew face when it is Hebrew. */
const word = (s, tag = "span", props = {}) => h(tag, {dir: "auto", ...props, lang: C.hasHebrew(s) ? "he" : "en", class: (props.class || "") + (C.hasHebrew(s) ? " he" : "")}, s);
const btn = (text, onclick, cls = "", props = {}) => h("button", {type: "button", class: "btn " + cls, onclick, ...props}, text);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const secs = ms => (ms / 1000).toFixed(1) + " seconds";
const AUTO = {list: "From the word lists", root: "Please check"};

export function mountCards(root, host) {
  const me = host.me, teacher = me.role === "teacher";
  root.classList.add("sc");
  root.replaceChildren();
  const bar = h("header", {class: "bar"}), head = h("div", {class: "head", hidden: true}), main = h("main", {}), toastBox = h("div", {class: "toast", role: "status", "aria-live": "polite", hidden: true});
  root.append(h("div", {class: "frame"}, bar, head, toastBox, main)); // the head (back, title, save) and a notice have their own rows: they stay in sight and never cover anything
  let library = [], dictionary = C.makeDictionary([]), cleanup = [], stopAll = [], room = null, where = "library", stopped = false;
  const lib = {tab: teacher ? "mine" : "class", grade: "", q: "", subject: "", sort: "new"};
  const liveNow = {}; // class id → what the boys see
  let joinedClass = null;

  let toastTimer;
  function toast(text, action, act) {
    toastBox.replaceChildren(text, ...(action ? [btn(action, () => { toastBox.hidden = true; act(); }, "small")] : []));
    toastBox.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.hidden = true; }, action ? 7000 : 3500);
  }
  const fail = (what, error) => { console.error(what, error); toast(`${what} Please try again.`); };
  /** top: what stays in sight above the page (back, title, save) while the page itself scrolls. */
  function show(name, top, ...kids) {
    cleanup.splice(0).forEach(f => f()); host.hush?.();
    head.className = "head " + (top?.cls || ""); head.hidden = !top; head.replaceChildren(...(top?.row || []).flat().filter(Boolean));
    where = name; main.className = "view-" + name; main.replaceChildren(...kids.flat().filter(Boolean)); drawBar();
    main.scrollTop = 0;
  }
  const own = s => teacher && s.ownerUid === me.id;

  // ── Help with the English, for a boy who cannot read it yet. The voice speaks only when it is pressed. A picture shows only when it was approved for this very word. ──
  let pictureOf = () => null, picturesAsked = false;
  const askPictures = () => { if (picturesAsked) return; picturesAsked = true; Promise.resolve(host.pictures?.()).then(f => { if (f) pictureOf = f; }).catch(e => { picturesAsked = false; console.error("pictures", e); }); };
  const say = text => (host.say && C.canSay(text) ? h("button", {type: "button", class: "say", "aria-label": "Hear: " + text, title: "Hear it in English", onclick: e => { e.stopPropagation(); Promise.resolve(host.say(text)).then(how => { if (how === "none") toast("The voice is not available right now."); }).catch(x => fail("The voice is not available right now.", x)); }}, "🔊") : "");
  /** One picture. A file that does not load takes the others of the same question away too, so what is left never points at the answer. */
  const picture = (p, group) => (!p ? "" : p.emoji ? h("span", {class: "pic", "aria-hidden": "true"}, p.emoji) : h("img", {class: "pic", alt: "", src: p.src, referrerpolicy: "no-referrer", onerror: e => { (group?.() || [e.target]).forEach(x => x.remove()); }}));
  const size = s => (String(s).length > 60 ? " long" : String(s).length > 22 ? " mid-long" : "");

  function drawBar() {
    const open = Object.entries(liveNow).find(([, v]) => v && v.status !== "done" && (!teacher || v.by === me.id));
    const liveBtn = open && where !== "live" && where !== "play" && btn(teacher ? "Back to your live game" : "Join SOLS Live", () => (teacher ? resumeLive(open[0]) : join(open[0])), "live-now");
    bar.replaceChildren(h("button", {type: "button", class: "brand", onclick: () => leave(() => libraryView())}, "SOLS Cards"),
      h("span", {class: "who"}, me.name), h("span", {class: "grow"}), liveBtn || "", teacher && where !== "edit" ? btn("Make a new set", () => editor(), "white") : "");
  }
  let dirty = false;
  function leave(go) { if (where === "edit" && dirty) { toast("Your set is not saved.", "Leave anyway", () => { dirty = false; go(); }); return; } go(); }

  async function refresh() { try { library = await host.library(); } catch (e) { fail("The library could not be loaded.", e); } }

  // ═════════ Library ═════════
  const inTab = (s, tab) => { const p = s.places || {}; return tab === "mine" ? s.ownerUid === me.id : tab === "school" ? !!p.school && (!lib.grade || !!p.grades?.[lib.grade]) : me.classes.some(c => p.classes?.[c.id]); };
  function libraryView() {
    const tabs = teacher ? [["mine", "My sets"], ["class", "My classes"], ...(host.school ? [["school", "Teachers' library"]] : [])] : [["class", "My class"]];
    const list = h("div", {class: "sets"}), tabRow = h("div", {class: "tabs", role: "tablist"}), gradeRow = h("div", {class: "chips"}), subjectRow = h("div", {class: "chips"});
    const search = h("input", {type: "search", id: "sc-search", placeholder: "Search by name, teacher or any word", "aria-label": "Search sets", value: lib.q, oninput: e => { lib.q = e.target.value; draw(); }});
    const chip = (text, on, go) => h("button", {type: "button", class: "chip", "aria-pressed": String(on), onclick: go}, text);
    function draw() {
      tabRow.replaceChildren(...tabs.map(([id, text]) => h("button", {type: "button", role: "tab", "aria-selected": String(lib.tab === id), onclick: () => { lib.tab = id; lib.subject = ""; draw(); }}, text, h("span", {class: "n"}, library.filter(s => (id === "school" ? !!s.places?.school : inTab(s, id))).length))));
      gradeRow.hidden = lib.tab !== "school";
      gradeRow.replaceChildren(chip("All grades", !lib.grade, () => { lib.grade = ""; draw(); }), ...host.grades.map(g => chip(g, g === lib.grade, () => { lib.grade = lib.grade === g ? "" : g; lib.subject = ""; draw(); })));
      const here = library.filter(s => inTab(s, lib.tab)), subjects = C.SUBJECTS.filter(x => here.some(s => s.subject === x));
      subjectRow.hidden = subjects.length < 2;
      subjectRow.replaceChildren(chip("All subjects", !lib.subject, () => { lib.subject = ""; draw(); }), ...subjects.map(x => chip(x, lib.subject === x, () => { lib.subject = lib.subject === x ? "" : x; draw(); })));
      const found = C.searchSets(here, lib);
      list.replaceChildren(...(found.length ? found.map(tile) : [h("div", {class: "empty"}, h("p", {}, lib.q || lib.subject ? "No sets match. Try another word, or clear the search." : lib.tab === "mine" ? "You have no sets yet. Paste a list or pick words from a text, and your first set is ready in a minute." : lib.tab === "class" && !teacher ? "Your teacher has not given your class a set yet." : "Nothing here yet."),
        lib.tab === "mine" && !lib.q ? btn("Make a new set", () => editor(), "main") : "")]));
    }
    draw();
    show("library", null, h("div", {class: "finder"}, search, h("select", {id: "sc-sort", "aria-label": "Sort", onchange: e => { lib.sort = e.target.value; draw(); }}, h("option", {value: "new", selected: lib.sort === "new"}, "Newest first"), h("option", {value: "name", selected: lib.sort === "name"}, "By name"))), tabRow, gradeRow, subjectRow, list);
    refresh().then(() => { if (where === "library") draw(); });
  }
  const subjectClass = s => "sub-" + (C.SUBJECTS.indexOf(s) + 1 || C.SUBJECTS.length);
  function tile(s) {
    return h("button", {type: "button", class: "set " + subjectClass(s.subject), onclick: () => setView(s.id)},
      h("span", {class: "face", "aria-hidden": "true"}, (s.sample || []).slice(0, 3).map(x => word(x))),
      h("span", {class: "info"}, word(s.title, "b"), h("span", {class: "meta"}, `${plural(s.count, "card")} · ${s.subject}${s.ownerUid === me.id ? "" : " · " + s.ownerName}`), own(s) ? h("span", {class: "meta"}, placesText(s.places)) : ""));
  }
  function placesText(p = {}) {
    const all = [...me.classes.filter(c => p.classes?.[c.id]).map(c => c.name), ...(p.school ? ["the Teachers' library"] : [])];
    return all.length ? "In " + all.join(", ") : "Only you can see it";
  }

  // ═════════ One set ═════════
  async function setView(id) {
    let set;
    try { set = await host.getSet(id); } catch (e) { return fail("This set could not be opened.", e); }
    if (!set) { toast("This set is no longer here."); return libraryView(); }
    askPictures();
    const ready = C.playable(set.cards).length;
    const play = (name, note, go, min) => h("button", {type: "button", class: "play", disabled: ready < min, onclick: go}, h("b", {}, name), h("span", {}, ready < min ? `Needs ${min} finished cards` : note));
    show("set", {cls: subjectClass(set.subject), row: [back("Library", libraryView), h("div", {class: "title"}, word(set.title, "h1"), h("p", {}, `${plural(set.cards.length, "card")} · ${set.subject} · by ${set.ownerUid === me.id ? "you" : set.ownerName}`))]},
      h("div", {class: "cols"}, h("section", {},
        h("div", {class: "plays"}, play("Flashcards", "Flip and learn", () => flashcards(set), 1), play("Multiple choice", "Pick the right answer", () => choice(set), 2), play("Matching", "Beat the clock", () => matching(set), 3),
          teacher ? play("SOLS Live", "Teams race together", () => liveSetup(set), C.LIVE_MIN_CARDS) : ""),
        teacher ? h("div", {class: "tools"}, own(set) ? btn("Edit", () => editor(set)) : "", btn(own(set) ? "Make a copy" : "Copy to my sets", () => copySet(set)),
          btn("Copy as text", async () => { try { await navigator.clipboard.writeText(C.toText(set.cards)); toast("Copied. It pastes into Quizlet, Sheets or Word."); } catch { toast("The browser did not allow copying."); } }),
          own(set) ? btn("Delete", () => removeSet(set), "bad") : "") : "",
        h("h2", {}, "Words"), h("ul", {class: "words"}, set.cards.map(c => h("li", {}, word(c.term), c.def ? word(c.def) : h("span", {class: "badge"}, "No translation yet"))))),
        own(set) ? sharePanel(set) : "", teacher && host.results ? resultsPanel(set) : ""));
  }
  const back = (text, go) => h("button", {type: "button", class: "back", onclick: go}, "‹ " + text);
  function sharePanel(set) {
    const p = set.places ||= {};
    const tick = (text, on, change) => h("label", {class: "tick"}, h("input", {type: "checkbox", checked: on, onchange: async e => {
      const box = e.target, was = structuredClone(p);
      change(box.checked); box.disabled = true;
      try { await host.savePlaces(set, was); note.textContent = placesText(p) + "."; toast(box.checked ? `Shared with ${text}.` : `Taken out of ${text}.`); }
      catch (error) { box.checked = !box.checked; for (const k of Object.keys(p)) delete p[k]; Object.assign(p, was); drawGrades(); fail("Sharing was not saved.", error); }
      box.disabled = false;
    }}), text);
    const flip = (group, id) => on => { p[group] ||= {}; if (on) p[group][id] = true; else delete p[group][id]; };
    const grades = h("fieldset", {class: "give tags"}), drawGrades = () => { grades.hidden = !p.school; grades.replaceChildren(...(p.school ? [h("legend", {}, "Grade tags"), h("p", {class: "note"}, "Good for: only helps teachers search the library. A tag gives nobody access."), h("div", {class: "ticks"}, host.grades.map(g => tick(g, !!p.grades?.[g], flip("grades", g))))] : [])); };
    const note = h("p", {class: "note"}, placesText(p) + ".");
    drawGrades();
    return h("section", {class: "share"}, h("h2", {}, "Who can use this set"), note,
      me.classes.length ? h("fieldset", {class: "give"}, h("legend", {}, "My classes"), h("p", {class: "note"}, "The boys of a class you tick can open this set and play it."), h("div", {class: "ticks"}, me.classes.map(c => tick(c.name, !!p.classes?.[c.id], flip("classes", c.id))))) : "",
      host.school ? h("fieldset", {class: "give"}, h("legend", {}, "Teachers' library"), h("p", {class: "note"}, "Other teachers of your school can find it and copy it. Boys never see this library."), h("div", {class: "ticks"}, tick("Teachers of my school", !!p.school, on => { if (on) p.school = host.school; else { delete p.school; delete p.grades; } drawGrades(); }))) : "", host.school ? grades : "",
      h("p", {class: "note"}, "Only you can change your set, and your changes show everywhere."));
  }
  function resultsPanel(set) {
    const box = h("div", {}), pick = h("select", {id: "sc-results-class", "aria-label": "Class", onchange: () => load()}, me.classes.map(c => h("option", {value: c.id}, c.name)));
    async function load() {
      box.replaceChildren(h("p", {class: "note"}, "Loading…"));
      try {
        const rows = await host.results(pick.value, set.id);
        box.replaceChildren(rows.some(r => r.choice || r.match) ? h("table", {}, h("thead", {}, h("tr", {}, ["Student", "Multiple choice", "Matching"].map(x => h("th", {}, x)))),
          h("tbody", {}, rows.map(r => h("tr", {}, h("td", {}, r.name), h("td", {}, r.choice ? r.choice.best + "%" : "–"), h("td", {}, r.match ? (r.match.best / 1000).toFixed(1) + "s" : "–"))))) : h("p", {class: "note"}, "No one in this class has played this set yet."));
      } catch (e) { console.error(e); box.replaceChildren(h("p", {class: "note"}, "The scores could not be loaded.")); }
    }
    if (me.classes.length) load();
    return me.classes.length ? h("section", {class: "results"}, h("h2", {}, "Practice results"), pick, box, h("p", {class: "note"}, "From the boys' own screens. For practice, not for marks.")) : "";
  }
  async function copySet(set) {
    try {
      const id = await host.saveSet({title: (own(set) ? "Copy of " : "") + set.title, subject: set.subject, cards: set.cards.map(c => ({...c, id: newId()})), places: {}});
      await refresh(); toast("Copied to My sets. You can change this one."); setView(id);
    } catch (e) { fail("The copy was not made.", e); }
  }
  function removeSet(set) {
    toast(`Delete "${set.title}" for everyone?`, "Delete it", async () => {
      try { await host.deleteSet(set); await refresh(); libraryView(); toast("Deleted."); } catch (e) { fail("The set was not deleted.", e); }
    });
  }

  // ═════════ Making and changing a set ═════════
  const DRAFT = "solsCards_draft_" + me.id;
  const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
  const keepDraft = d => { try { d ? localStorage.setItem(DRAFT, JSON.stringify(d)) : localStorage.removeItem(DRAFT); } catch { /* no storage here */ } };

  function editor(from) {
    const saved = !from && readDraft();
    const set = from ? structuredClone(from) : saved || {title: "", subject: "Chumash", cards: [], places: {}, text: ""};
    dirty = !!saved && set.cards.length > 0;
    const choices = new Map(), twins = new Map(); // card id → the meanings to choose from; card id → cards with the same letters and other vowels
    let addOpen = !set.cards.length || !!set.text;
    const rows = new Map(), list = h("ol", {class: "rows"}), count = h("span", {class: "count"}), checks = h("div", {class: "checks"});
    let draftTimer;
    const changed = () => { dirty = true; clearTimeout(draftTimer); if (!set.id) draftTimer = setTimeout(() => { if (dirty) keepDraft(set); }, 500); tally(); };
    cleanup.push(() => clearTimeout(draftTimer));

    function tally() {
      const open = set.cards.filter(c => c.auto === "root").length, blank = set.cards.filter(c => c.term.trim() && !c.def.trim()).length;
      count.textContent = plural(set.cards.length, "card");
      const like = byLetters();
      for (const c of set.cards) {
        const t = [...new Set((like.get(C.wordKey(c.term)) || []).filter(o => C.compareWords(o.term, c.term) === "other").map(o => o.term))].join(", ");
        if ((twins.get(c.id) || "") !== t) { twins.set(c.id, t); paint(c); }
      }
      if (!set.cards.length) addOpen = true;
      drawAdd();
      checks.replaceChildren(...[blank ? btn(`Fill in ${plural(blank, "translation")}`, () => fill(set.cards, true), "small") : "",
        open ? h("span", {}, `${plural(open, "translation")} to check`) : "", open ? btn("All checked", () => { set.cards.forEach(c => { if (c.auto) { delete c.auto; paint(c); } }); changed(); }, "small") : ""].filter(Boolean));
    }
    const byLetters = () => { const m = new Map(); for (const c of set.cards) { const k = C.wordKey(c.term); if (k) { if (m.has(k)) m.get(k).push(c); else m.set(k, [c]); } } return m; };
    function paint(card) {
      const r = rows.get(card.id);
      if (!r) return;
      if (r.term.value !== card.term) r.term.value = card.term;
      if (r.def.value !== card.def) r.def.value = card.def;
      for (const [f, v] of [[r.term, card.term], [r.def, card.def]]) f.classList.toggle("he", C.hasHebrew(v));
      r.li.classList.toggle("check", card.auto === "root");
      const missing = card.term.trim() && !card.def.trim(), senses = missing && choices.get(card.id), other = twins.get(card.id);
      r.li.classList.toggle("missing", !!missing);
      r.tag.replaceChildren(...[missing ? h("span", {class: "badge"}, senses ? "Choose a meaning" : "No translation yet") : "",
        !missing && card.auto ? h("span", {class: card.auto === "root" ? "badge" : ""}, AUTO[card.auto]) : "", !missing && card.auto === "root" ? btn("Right", () => { delete card.auto; paint(card); changed(); }, "small", {"aria-label": `The translation of ${card.term} is right`}) : "",
        other ? h("span", {class: "twin", title: "Same letters, other vowels. Both cards stay, and both are in the games."}, "≈ ", word(other)) : ""].filter(Boolean));
      r.senses.hidden = !senses;
      r.senses.replaceChildren(...(senses ? senses.map(x => h("button", {type: "button", class: "btn small", onclick: () => { card.def = x.def; delete card.auto; choices.delete(card.id); paint(card); changed(); r.def.focus(); }}, senses.some(o => C.compareWords(o.term, x.term) !== "same") ? [word(x.term), " "] : "", x.def)) : []));
    }
    function row(card) {
      const term = h("input", {dir: "auto", id: "t-" + card.id, "aria-label": "Word", placeholder: "Word", value: card.term, oninput: e => { card.term = e.target.value; choices.delete(card.id); paint(card); term.classList.toggle("he", C.hasHebrew(card.term)); changed(); }, onchange: () => { if (card.term.trim() && !card.def.trim()) fill([card]); }});
      const def = h("input", {dir: "auto", id: "d-" + card.id, "aria-label": "Translation", placeholder: "Translation", value: card.def, oninput: e => { card.def = e.target.value; delete card.auto; paint(card); changed(); },
        onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); const i = set.cards.indexOf(card); if (i === set.cards.length - 1) add([{term: "", def: ""}], true); else rows.get(set.cards[i + 1].id).term.focus(); } }});
      const tag = h("span", {class: "tag"}), senses = h("div", {class: "senses", role: "group", "aria-label": "Choose a meaning", hidden: true});
      const li = h("li", {}, term, def, tag, h("button", {type: "button", class: "x", "aria-label": "Remove card", title: "Remove card", onclick: () => remove(card)}, "×"), senses);
      rows.set(card.id, {li, term, def, tag, senses}); paint(card);
      return li;
    }
    function remove(card, quiet) {
      const i = set.cards.indexOf(card);
      if (i < 0) return;
      set.cards.splice(i, 1); rows.get(card.id)?.li.remove(); rows.delete(card.id); changed(); drawText?.();
      if (!quiet) toast("Card removed.", "Undo", () => { set.cards.splice(i, 0, card); list.insertBefore(row(card), list.children[i] || null); changed(); drawText?.(); });
    }
    function add(cards, focus) {
      const made = cards.map(c => ({id: newId(), term: c.term, def: c.def, ...(c.auto ? {auto: c.auto} : {})}));
      set.cards.push(...made); list.append(...made.map(row)); changed();
      if (focus && made[0]) rows.get(made[0].id).term.focus();
      return made;
    }
    /** Fills empty translations from the school's own word lists. More than one meaning: the teacher chooses on the row. Found only by its letters or its root: marked to check. No AI and nothing is sent anywhere. */
    function fill(cards, loud) {
      const todo = cards.filter(c => c.term.trim() && !c.def.trim());
      for (const c of todo) { const hit = dictionary.look(c.term); if (hit?.senses) choices.set(c.id, hit.senses); else if (hit) { c.def = hit.def; c.auto = hit.sure ? "list" : "root"; } paint(c); }
      const blank = todo.filter(c => !c.def.trim()), choose = blank.filter(c => choices.has(c.id)).length, left = blank.length - choose;
      if (todo.length) changed();
      const tell = [choose ? `${plural(choose, "word")} ${choose === 1 ? "has" : "have"} more than one meaning: choose on the card.` : "", left ? `${plural(left, "word")} ${left === 1 ? "is" : "are"} not in the word lists: please type the translation.` : ""].filter(Boolean).join(" ");
      if (tell && !stopped) toast(tell);
      else if (loud && !todo.length) toast("Every word has a translation.");
    }

    // ── Three ways to add words ──
    let tab = set.text ? "text" : "paste", drawText = null;
    const ways = h("div", {class: "tabs", role: "tablist"}), pane = h("div", {class: "pane"});
    const hide = btn("Hide this", () => { addOpen = false; drawAdd(); list.querySelector("input")?.focus(); }, "small"), more = btn("Add more words", () => { addOpen = true; drawAdd(); main.scrollTop = 0; pane.querySelector("textarea,button")?.focus(); }, "small", {"aria-expanded": "false"});
    const addBox = h("section", {class: "add"}, h("div", {class: "line addtop"}, ways, h("span", {class: "grow"}), hide), pane);
    function drawAdd() { addBox.hidden = !addOpen; more.hidden = addOpen; hide.hidden = !set.cards.length; }
    function way(id) {
      tab = id; drawText = null;
      ways.replaceChildren(...[["paste", "Paste a list"], ["text", "Pick words from a text"], ["type", "Type them in"]].map(([k, t]) => h("button", {type: "button", role: "tab", "aria-selected": String(k === tab), onclick: () => way(k)}, t)));
      pane.replaceChildren(...({paste: pastePane, text: textPane, type: typePane}[tab])());
    }
    function pastePane() {
      let got = {cards: []}, swap = false;
      const area = h("textarea", {id: "sc-paste", dir: "auto", rows: 6, placeholder: "אָמַר - say\nבָּנָה - build\nהָלַךְ - go", "aria-label": "Paste your list", oninput: () => look()});
      const split = h("select", {id: "sc-split", onchange: () => look()}, Object.entries(C.SPLIT_NAMES).map(([k, t]) => h("option", {value: k}, t)));
      const preview = h("div", {class: "preview"}), go = btn("Add cards", () => { const made = add(got.cards); area.value = ""; look(); addOpen = false; fill(made); drawAdd(); }, "main");
      function look() {
        got = C.parsePaste(area.value, split.value);
        if (swap) got.cards = got.cards.map(c => ({term: c.def, def: c.term}));
        go.disabled = !got.cards.length; go.textContent = got.cards.length ? `Add ${plural(got.cards.length, "card")}` : "Add cards";
        preview.replaceChildren(...(got.cards.length ? [h("ul", {class: "words"}, got.cards.slice(0, 4).map(c => h("li", {}, word(c.term || "–"), c.def ? word(c.def) : h("span", {class: "none"}, "from the word lists, if it is there")))), got.cards.length > 4 ? h("p", {class: "note"}, `and ${got.cards.length - 4} more`) : ""] : [h("p", {class: "note"}, "One word on each line. Add the translation after a tab, dash, comma or equals sign, or leave it out: words from the Shoroshim and Shas Milim lists are filled in. A Quizlet export or two columns from a spreadsheet paste right in.")]).filter(Boolean));
      }
      look();
      return [h("div", {class: "two"}, area, preview), h("div", {class: "line"}, h("label", {}, "Between word and translation ", split), btn("Swap sides", () => { swap = !swap; look(); }), h("span", {class: "grow"}), go)];
    }
    function textPane() {
      const area = h("textarea", {id: "sc-text", dir: "auto", rows: 5, value: set.text || "", placeholder: "Paste a passage here: a few pesukim, a Rashi, a Mishnah…", "aria-label": "The text"});
      const words = h("div", {class: "passage", dir: "auto"}), hint = h("p", {class: "note"}), legend = h("p", {class: "note legend", hidden: true}, h("span", {class: "key"}, "Dotted"), " Same letters as a card, other vowels. Tap to add it as its own card.");
      let phrases = false, first = null, tokens = [];
      const isIn = (clean, like = byLetters()) => C.findCard(like.get(C.wordKey(clean)) || [], clean);
      drawText = () => {
        tokens = C.tokenize(set.text);
        const like = byLetters(); let others = 0;
        const covered = new Set(); // words inside a phrase that was picked
        const phrased = set.cards.filter(c => C.wordKey(c.term).includes(" ")), idx = tokens.map((t, i) => (t.word ? i : -1)).filter(i => i >= 0), keys = idx.map(i => C.wordKey(tokens[i].clean));
        for (const c of phrased) { const k = C.wordKey(c.term), n = k.split(" ").length; for (let i = 0; i + n <= idx.length; i++) if (keys.slice(i, i + n).join(" ") === k && C.compareWords(c.term, idx.slice(i, i + n).map(j => tokens[j].clean).join(" ")) !== "other") idx.slice(i, i + n).forEach(j => covered.add(j)); }
        words.replaceChildren(...tokens.map((t, i) => {
          if (!t.word) return t.text;
          const at = isIn(t.clean, like), on = !!at.card || covered.has(i), other = !on && at.other;
          if (other) others++;
          return h("button", {type: "button", class: "w" + (first === i ? " first" : "") + (other ? " other" : ""), "aria-pressed": String(on), ...(other ? {title: "Same letters as a card, other vowels. Tap to add it as its own card."} : {}), onclick: e => pick(i, e.shiftKey)}, t.text.replace(/[\u0591-\u05AF]/g, ""));
        }));
        legend.hidden = !others;
        hint.textContent = !tokens.length ? "" : phrases ? (first === null ? "Tap the first word of the phrase." : "Now tap the last word of the phrase.") : "Tap a word to make a card. Tap it again to take it out.";
      };
      function pick(i, shift) {
        if (phrases || (shift && first !== null)) {
          if (first === null) { first = i; return drawText(); }
          const text = C.phrase(tokens, first, i); first = null;
          if (!isIn(text).card) fillSoon(add([{term: text, def: ""}]));
          return drawText();
        }
        const clean = tokens[i].clean, there = isIn(clean).card;
        first = null;
        if (there) remove(there, !there.def); else { fillSoon(add([{term: clean, def: ""}])); first = i; }
        drawText(); if (!phrases) { first = there ? null : i; words.querySelectorAll(".first").forEach(b => b.classList.remove("first")); }
      }
      let timer, soon = [];
      const fillSoon = made => { soon.push(...made); clearTimeout(timer); timer = setTimeout(() => fill(soon.splice(0).filter(c => set.cards.includes(c))), 600); };
      const mode = h("div", {class: "seg"}), drawMode = () => mode.replaceChildren(...[[false, "Single words"], [true, "Phrases"]].map(([v, t]) => h("button", {type: "button", "aria-pressed": String(phrases === v), onclick: () => { phrases = v; first = null; drawMode(); drawText(); }}, t)));
      const read = () => { set.text = area.value.trim().slice(0, 6000); first = null; changed(); box.hidden = !set.text; area.hidden = !!set.text; use.hidden = !!set.text; drawText(); };
      const use = btn("Show the words", read, "main"), box = h("div", {}, h("div", {class: "line"}, mode, hint, h("span", {class: "grow"}), btn("Add every new word", () => {
        const like = byLetters(), fresh = [], left = new Set();
        for (const t of tokens) {
          const k = t.word && t.clean && C.wordKey(t.clean), at = k && isIn(t.clean, like);
          if (!k || at.card) continue;
          if (at.other) { left.add(C.exactKey(t.clean)); continue; } // maybe the same word in another form, maybe another word: the teacher decides
          const c = {term: t.clean, def: ""}; fresh.push(c); like.set(k, [c]);
        }
        fill(add(fresh)); drawText();
        if (left.size) toast(`${plural(left.size, "dotted word")} left out: the same letters as a card, with other vowels. Tap ${left.size === 1 ? "it" : "one"} to add it too.`);
      }), btn("Change the text", () => { box.hidden = true; area.hidden = use.hidden = false; area.focus(); })), legend, words);
      area.addEventListener("paste", () => setTimeout(() => { if (area.value.trim()) read(); }));
      drawMode(); box.hidden = !set.text; area.hidden = use.hidden = !!set.text; drawText();
      return [area, use, box];
    }
    const typePane = () => [h("p", {class: "note"}, "Type a word and press Tab. A word from the school's lists is filled in, and you can change it. Press Enter for the next card."), btn("Add a card", () => add([{term: "", def: ""}], true), "main")];

    const title = h("input", {id: "sc-title", class: "name", dir: "auto", placeholder: "Name of the set, such as Lech Lecha, Perek 12", "aria-label": "Name of the set", value: set.title, oninput: e => { set.title = e.target.value; changed(); }});
    const subject = h("select", {id: "sc-subject", "aria-label": "Subject", onchange: e => { set.subject = e.target.value; changed(); }}, C.SUBJECTS.map(s => h("option", {value: s, selected: s === set.subject}, s)));
    const save = btn("Save the set", async () => {
      const cards = set.cards.filter(c => c.term.trim() || c.def.trim()).map(c => ({...c, term: c.term.trim(), def: c.def.trim()}));
      if (!set.title.trim()) { title.focus(); return toast("Give the set a name first."); }
      if (!cards.length) return toast("Add a few words first.");
      if (cards.length > C.MAX_CARDS) return toast("A set can have up to 300 cards. Please split this one.");
      save.disabled = true; save.textContent = "Saving…";
      try { const id = await host.saveSet({...set, title: set.title.trim(), cards, text: undefined}); if (!set.id) keepDraft(null); dirty = false; await refresh(); await setView(id); toast(set.id ? "Saved." : "Saved. Now choose who can use it."); }
      catch (e) { fail("The set was not saved.", e); }
      save.disabled = false; save.textContent = "Save the set";
    }, "main");
    list.append(...set.cards.map(row));
    way(tab);
    show("edit", {cls: "namebar", row: [back(from ? "Back without saving" : "Library", () => leave(() => (from ? setView(from.id) : libraryView()))), title, subject, save]},
      saved ? h("p", {class: "note"}, "This is the set you started and did not save. ", btn("Start over", () => { keepDraft(null); dirty = false; editor(); }, "small")) : "",
      addBox, h("div", {class: "line listhead"}, count, more, h("span", {class: "grow"}), checks), list, btn("Add a card", () => add([{term: "", def: ""}], true)));
    tally();
  }

  // ═════════ Games ═════════
  const sides = (dir, go) => h("div", {class: "seg"}, [["term", "Word first"], ["def", "Translation first"]].map(([v, t]) => h("button", {type: "button", "aria-pressed": String(v === dir), onclick: () => go(v)}, t)));
  const keys = map => { const f = e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || (host.embedded && !root.contains(e.target))) return; const go = map[e.key]; if (go) { e.preventDefault(); go(); } }; document.addEventListener("keydown", f); cleanup.push(() => document.removeEventListener("keydown", f)); };
  const score = (set, game, value) => { if (!teacher) Promise.resolve(host.saveScore?.(set.id, game, value)).catch(e => fail("Your score was not saved.", e)); };

  function flashcards(set, dir = "term") {
    let deck = set.cards.filter(c => c.term && c.def), i = 0, flipped = false;
    const card = h("button", {type: "button", class: "flash", onclick: () => { flipped = !flipped; draw(); }}), voice = h("span", {class: "voice"}), at = h("span", {class: "count"}), prev = btn("Back", () => step(-1)), next = btn("Next", () => step(1), "main");
    const step = n => { i = Math.max(0, Math.min(deck.length - 1, i + n)); flipped = false; draw(); };
    function draw() {
      const c = deck[i], a = dir === "term" ? c.term : c.def, b = dir === "term" ? c.def : c.term;
      card.classList.toggle("flipped", flipped); host.hush?.();
      const now = flipped ? b : a, pic = now === c.def && C.canSay(now) ? picture(pictureOf(c)) : "";
      voice.replaceChildren(say(now)); card.replaceChildren(...[pic, word(now, "span", {class: size(now)})].filter(Boolean), h("small", {}, flipped ? "Tap to turn back" : "Tap to turn over"));
      at.textContent = `${i + 1} of ${deck.length}`; prev.disabled = i === 0; next.disabled = i === deck.length - 1;
    }
    show("game", {row: [back(set.title, () => setView(set.id)), h("h1", {}, "Flashcards"), h("span", {class: "grow"}), sides(dir, v => flashcards(set, v)), btn("Mix them up", () => { deck = C.shuffle(deck); i = 0; flipped = false; draw(); })]}, card, h("div", {class: "line mid"}, prev, at, next, voice));
    keys({ArrowRight: () => step(1), ArrowLeft: () => step(-1), " ": () => card.click()});
    draw();
  }

  function choice(set, dir = "term", only = null) {
    const cardOf = new Map(C.playable(set.cards, dir).map(x => [x.answer, set.cards.find(c => c.id === x.id)]));
    const qs = C.makeQuestions(set.cards, only ? 300 : 20, dir, Math.random, only);
    if (!qs.length) return toast("There are not enough finished cards.");
    let i = 0, right = 0, busy = false, timer;
    const missed = [], fill = h("i"), box = h("div", {class: "quiz"});
    const next = () => { clearTimeout(timer); if (++i < qs.length) draw(); else done(); };
    function draw() {
      busy = false; host.hush?.(); fill.style.width = (i / qs.length) * 100 + "%";
      const q = qs[i], pics = dir === "term" ? C.allPictures(q.options, o => pictureOf(cardOf.get(o))) : null, askPic = dir === "def" ? pictureOf(cardOf.get(q.answer)) : null, more = h("div", {class: "after", role: "status"});
      const opts = q.options.map((o, n) => h("button", {type: "button", class: "opt", onclick: () => pick(o)}, h("kbd", {}, n + 1), pics ? picture(pics[n], () => box.querySelectorAll(".opts .pic")) : "", word(o, "span", {class: size(o)})));
      function pick(o) {
        if (busy) return;
        busy = true;
        const ok = o === q.answer;
        opts.forEach((b, n) => { b.disabled = true; if (q.options[n] === q.answer) b.classList.add("ok"); else if (q.options[n] === o) b.classList.add("no"); });
        if (ok) { right++; more.textContent = "Right!"; timer = setTimeout(next, 800); }
        else { missed.push(q); more.append("Not quite. The right answer is ", word(q.answer, "b"), " ", btn("Next", next, "main")); more.querySelector("button").focus(); }
      }
      box.replaceChildren(h("p", {class: "count"}, `Question ${i + 1} of ${qs.length}`), h("div", {class: "askbox"}, picture(askPic), word(q.ask, "div", {class: "ask" + size(q.ask)}), say(q.ask)), h("div", {class: "opts"}, opts.map((b, n) => h("div", {class: "with"}, b, say(q.options[n])))), more);
      box.pick = n => opts[n]?.click();
    }
    function done() {
      fill.style.width = "100%";
      const pct = Math.round((right / qs.length) * 100);
      if (!only) score(set, "choice", pct);
      box.pick = null;
      box.replaceChildren(h("div", {class: "end"}, h("p", {class: "big"}, `${right} of ${qs.length}`), h("p", {}, pct === 100 ? "Every one right. Yasher koach!" : pct >= 80 ? "Very nice! Just a few to review." : "Good practice. Go over these and try again."),
        h("div", {class: "line mid"}, missed.length ? btn(`Practice the ${missed.length === 1 ? "one" : missed.length} you missed`, () => choice(set, dir, missed.map(q => q.id)), "main") : "", btn("Play again", () => choice(set, dir), missed.length ? "" : "main"), btn("Back to the set", () => setView(set.id))),
        missed.length ? h("ul", {class: "words"}, missed.map(q => h("li", {}, word(q.ask), word(q.answer)))) : ""));
    }
    show("game", {row: [back(set.title, () => setView(set.id)), h("h1", {}, only ? "The ones you missed" : "Multiple choice"), h("span", {class: "grow"}), sides(dir, v => choice(set, v, only))]}, h("div", {class: "meter"}, fill), box);
    cleanup.push(() => clearTimeout(timer));
    keys(Object.fromEntries([0, 1, 2, 3].map(n => [String(n + 1), () => box.pick?.(n)])));
    draw();
  }

  function matching(set) {
    const tiles = C.makeBoard(set.cards, 6), board = h("div", {class: "board"}), clock = h("span", {class: "count"}), els = {};
    let sel = null, left = tiles.length / 2, began = performance.now(), extra = 0, over = false;
    const time = () => performance.now() - began + extra;
    const tick = setInterval(() => { if (!over) clock.textContent = secs(time()); }, 100);
    function tap(t) {
      const el = els[t.key];
      if (over || el.classList.contains("gone")) return;
      if (sel === t) { el.classList.remove("on"); el.setAttribute("aria-pressed", "false"); sel = null; return; }
      if (!sel) { sel = t; el.classList.add("on"); el.setAttribute("aria-pressed", "true"); return; }
      const other = els[sel.key];
      other.classList.remove("on"); other.setAttribute("aria-pressed", "false");
      if (sel.id === t.id) { for (const x of [el, other]) { x.classList.add("gone"); x.disabled = true; } if (!--left) finish(); }
      else { extra += 1000; for (const x of [el, other]) { x.classList.add("no"); setTimeout(() => x.classList.remove("no"), 450); } }
      sel = null;
    }
    function finish() {
      over = true; clearInterval(tick);
      const ms = Math.round(time()); score(set, "match", ms); clock.textContent = "";
      board.replaceWith(h("div", {class: "end"}, h("p", {class: "big"}, secs(ms)), h("p", {}, extra ? `That includes ${extra / 1000} for wrong matches.` : "No wrong matches!"), h("div", {class: "line mid"}, btn("Play again", () => matching(set), "main"), btn("Back to the set", () => setView(set.id)))));
    }
    board.append(...tiles.map(t => { const english = t.key.endsWith("-b"); els[t.key] = h("button", {type: "button", class: "mt", "aria-pressed": "false", onclick: () => tap(t)}, english ? picture(pictureOf(set.cards.find(c => c.id === t.id))) : "", word(t.text, "span", {class: size(t.text)})); return h("div", {class: "with"}, els[t.key], say(t.text)); }));
    show("game", {row: [back(set.title, () => setView(set.id)), h("h1", {}, "Matching"), h("span", {class: "note"}, "Tap a word, then its translation. A wrong match adds a second."), h("span", {class: "grow"}), clock]}, board);
    cleanup.push(() => clearInterval(tick));
  }

  // ═════════ SOLS Live: the teacher ═════════
  const liveOpts = {mode: "teams", size: 4, target: 12, penalty: "reset", dir: "term"};
  const seg = (name, key, choices, redraw) => h("div", {class: "setting"}, h("span", {}, name), h("div", {class: "seg"}, choices.map(([v, t]) => h("button", {type: "button", "aria-pressed": String(liveOpts[key] === v), onclick: () => { liveOpts[key] = v; redraw(); }}, t))));
  function liveSetup(set) {
    if (!me.classes.length) return toast("You need a class to play SOLS Live.");
    let cls = me.classes[0].id;
    const box = h("div", {class: "panel"});
    function draw() {
      box.replaceChildren(...[h("div", {class: "setting"}, h("label", {for: "sc-live-class"}, "Class"), h("select", {id: "sc-live-class", onchange: e => { cls = e.target.value; }}, me.classes.map(c => h("option", {value: c.id, selected: c.id === cls}, c.name)))),
        seg("Play", "mode", [["teams", "In teams"], ["solo", "Each on his own"]], draw), liveOpts.mode === "teams" ? seg("Team size", "size", [[2, "2"], [3, "3"], [4, "4"]], draw) : "",
        seg("First to", "target", [[6, "6"], [8, "8"], [12, "12"]], draw), seg("A wrong answer", "penalty", [["reset", "Back to zero"], ["one", "Lose one"], ["none", "Costs nothing"]], draw),
        seg("Question shows", "dir", [["term", "The word"], ["def", "The translation"]], draw), btn("Open the game", open, "main big")].filter(Boolean));
    }
    async function open() {
      if (C.playable(set.cards, liveOpts.dir).length < C.LIVE_MIN_CARDS) return toast(`SOLS Live needs at least ${C.LIVE_MIN_CARDS} different finished cards.`);
      if (liveNow[cls] && liveNow[cls].status !== "done" && liveNow[cls].by !== me.id) return toast(`${liveNow[cls].byName} is running a game in this class now.`);
      try { room?.stop(); room = new LiveRoom(host, cls, await host.names(cls)); await room.open(set, {...liveOpts}); liveTeacher(); } catch (e) { fail("The game could not be opened.", e); }
    }
    draw();
    show("live", {row: [back(set.title, () => setView(set.id)), h("h1", {}, "SOLS Live")]}, h("p", {class: "lead"}, liveOpts.mode === "teams" ? "Every teammate sees the same question but different answers. Only one of them has the right one, so they have to work together." : ""), box);
  }
  async function resumeLive(classId) {
    try { if (room?.classId !== classId) { room?.stop(); room = new LiveRoom(host, classId, await host.names(classId)); await room.resume(); } liveTeacher(); } catch (e) { fail("The game could not be opened again.", e); }
  }
  function liveTeacher() {
    const box = h("div", {}), cls = me.classes.find(c => c.id === room.classId);
    const people = () => room.here();
    const end = btn("End the game", () => toast("End the game for everyone?", "End it", async () => { const id = room.setId; try { await room.close(); } catch (e) { return fail("The game did not close.", e); } room = null; id ? setView(id) : libraryView(); }), "bad");
    function draw() {
      if (!room) return;
      const g = room.game;
      if (!g) {
        const here = people();
        box.replaceChildren(h("div", {class: "lobby"}, h("div", {class: "invite"}, h("p", {}, "Students: open SOLS Cards and press"), h("p", {class: "big"}, "Join SOLS Live"), h("p", {}, `${cls?.name || ""} · ${room.title}`)),
          h("div", {}, h("div", {class: "line"}, h("h2", {}, `${plural(here.length, "student")} here`), h("span", {class: "grow"}), room.opts.mode === "teams" && here.length > 1 ? btn(room.teams ? "Mix the teams" : "Show the teams", () => { room.makeTeams(); }) : "", btn("Start", () => { if (here.length) room.start().catch(e => fail("The game did not start.", e)); }, "main", {disabled: !here.length})),
            room.teams ? h("div", {class: "teams"}, room.teams.map((t, i) => h("div", {class: "team", style: `--team:${C.TEAM_LOOKS[i % 8].color}`}, h("b", {}, C.TEAM_LOOKS[i % 8].name), t.map(p => h("span", {}, p.name)))))
              : h("ul", {class: "people"}, here.map(({id, name}) => h("li", {}, name, h("button", {type: "button", class: "x", "aria-label": "Remove " + name, title: "Remove from this game", onclick: () => room.kick(id).catch(e => fail("He was not removed.", e))}, "×")))),
            room.teams ? h("p", {class: "note"}, "Teammates need to talk. If you are on Zoom, make breakout rooms with these teams before you start.") : here.length ? "" : h("p", {class: "note"}, "Names show up here as they join."))));
      } else if (g.status === "play") {
        const teams = Object.values(g.teams).sort((a, b) => b.score - a.score);
        box.replaceChildren(h("div", {class: "race"}, teams.map(t => h("div", {class: "lane", style: `--team:${t.color}`}, h("div", {class: "line"}, h("b", {}, t.name), g.opts.mode === "teams" ? h("span", {class: "note"}, Object.values(t.members).join(", ") || "Everyone left") : "", h("span", {class: "grow"}), h("b", {}, `${t.score} of ${g.opts.target}`)),
          h("div", {class: "track"}, h("i", {style: `width:${(t.score / g.opts.target) * 100}%`})), t.last ? h("p", {class: "last " + (t.last.ok ? "ok" : "no")}, t.last.ok ? `${t.last.by} got ` : `${t.last.by} missed `, word(t.last.ask)) : h("p", {class: "last"}, "Working on the first one")))));
      } else {
        const win = g.teams[g.winner], missed = Object.entries(g.missed).sort((a, b) => b[1] - a[1]).slice(0, 8);
        box.replaceChildren(h("div", {class: "winner", style: `--team:${win.color}`}, h("p", {}, g.opts.mode === "teams" ? "The winning team" : "The winner"), h("p", {class: "big"}, win.name), g.opts.mode === "teams" ? h("p", {}, Object.values(win.members).join(", ")) : ""),
          h("div", {class: "line mid"}, btn("Play again", () => room.again().catch(e => fail("The game did not open again.", e)), "main")),
          missed.length ? h("section", {}, h("h2", {}, "Words to go over"), h("ul", {class: "words"}, missed.map(([id, n]) => { const c = g.pool.find(x => x.id === id); return h("li", {}, word(c.ask), word(c.answer), h("span", {class: "note"}, `missed ${n === 1 ? "once" : n + " times"}`)); }))) : h("p", {class: "note mid"}, "No one missed a word."));
      }
    }
    show("live", {row: [h("h1", {}, "SOLS Live"), h("span", {class: "note"}, "Keep this page open while you play. It runs the game."), h("span", {class: "grow"}), end]}, box);
    room.onChange = draw; cleanup.push(() => { if (room) room.onChange = null; });
    room.onTaken = () => { room = null; libraryView(); toast("Your game is running in another tab."); };
    draw();
  }

  // ═════════ SOLS Live: a student ═════════
  async function join(classId) {
    joinedClass = classId;
    try { await host.live.join(classId); } catch (e) { joinedClass = null; return fail("You could not join this game. Ask your teacher.", e); }
    livePlayer();
    offHand = host.live.watchHand(classId, v => { hand = v; playerDraw?.(); });
  }
  let playerDraw = null, sent = null, sentTimer, hand = null, offHand = null;
  const leaveGame = () => { offHand?.(); offHand = hand = sent = joinedClass = playerDraw = null; clearTimeout(sentTimer); };
  function livePlayer() {
    const box = h("div", {});
    let was = null;
    function draw() {
      const v = liveNow[joinedClass];
      if (!v) { leaveGame(); libraryView(); return toast("The teacher ended the game."); }
      const mineNow = hand && (v.status === "lobby" || hand.game === v.startedAt), tid = mineNow ? hand.team : null, t = tid && v.teams?.[tid], away = v.hostHere === false;
      const key = JSON.stringify([v.status, t, v.winner, sent, hand, away]);
      if (key === was) return;
      was = key;
      if (v.status === "lobby") {
        box.replaceChildren(h("div", {class: "wait"}, h("p", {class: "big"}, "You're in!"), t ? h("div", {class: "team", style: `--team:${t.color}`}, h("b", {}, "Your team: " + t.name), (t.names || []).map(n => h("span", {}, n))) : h("p", {}, "Waiting for your teacher to start."), h("p", {class: "note"}, v.title)));
      } else if (v.status === "play") {
        if (!t) return void box.replaceChildren(h("div", {class: "wait"}, h("p", {class: "big"}, "Hold on…"), h("p", {}, "You will be put on a team in a moment.")));
        if (sent && (sent.round !== hand.round || sent.game !== hand.game)) { sent = null; clearTimeout(sentTimer); }
        const tiles = hand.round === t.round ? Object.values(hand.tiles || {}) : [], last = t.last;
        box.replaceChildren(h("div", {class: "player", style: `--team:${t.color}`},
          h("div", {class: "line"}, h("b", {}, v.mode === "teams" ? t.name : "You"), v.mode === "teams" ? h("span", {class: "note"}, (t.names || []).join(", ")) : "", h("span", {class: "grow"}), h("b", {}, `${t.score} of ${v.target}`)),
          h("div", {class: "pips", role: "img", "aria-label": `${t.score} of ${v.target}`}, Array.from({length: v.target}, (_, i) => h("i", {class: i < t.score ? "on" : ""}))),
          h("p", {class: "last " + (last ? (last.ok ? "ok" : "no") : "")}, last ? (last.ok ? [`${last.by} got it!`] : [`${last.by} missed it: `, word(last.ask), " is ", word(last.answer, "b"), v.penalty === "reset" ? ". Back to zero!" : "."]) : v.mode === "teams" ? "Does anyone have the answer? Ask your team!" : "Pick the right answer."),
          h("div", {class: "askbox"}, word(t.ask || "", "div", {class: "ask" + size(t.ask || "")}), say(t.ask)), h("div", {class: "opts"}, tiles.map((x, n) => h("div", {class: "with"}, h("button", {type: "button", class: "opt" + (sent?.pick === n ? " sent" : ""), disabled: !!sent || away, onclick: () => tap(n, hand.round, hand.game)}, word(x, "span", {class: size(x)})), say(x)))),
          h("p", {class: "note mid", role: "status"}, away ? "Your teacher's screen lost its connection. The game goes on when it is back." : sent?.slow ? "Waiting for the teacher's screen…" : v.mode === "teams" ? "The answer may be on a teammate's screen." : "")));
      } else {
        const win = v.teams[v.winner] || {name: "", color: "#2563eb"}, mine = tid === v.winner;
        box.replaceChildren(h("div", {class: "winner", style: `--team:${win.color}`}, h("p", {}, mine ? "You did it!" : "The game is over"), h("p", {class: "big"}, mine && v.mode === "teams" ? win.name + " win!" : mine ? "You win!" : win.name + (v.mode === "teams" ? " win" : " wins")), t && !mine ? h("p", {}, `You got to ${t.score}. Great work!`) : ""),
          h("p", {class: "note mid"}, "Stay here to play again."), h("div", {class: "line mid"}, btn("Leave", () => { Promise.resolve(host.live.leave(joinedClass)).catch(e => console.error("leave", e)); leaveGame(); libraryView(); })));
      }
    }
    async function tap(pick, round, game) { // one answer a round: it stays sent until the teacher's page moves on
      if (sent) return;
      sent = {pick, round, game}; draw();
      sentTimer = setTimeout(() => { if (sent) { sent = {...sent, slow: true}; draw(); } }, 3000);
      try { await host.live.answer(joinedClass, {round, pick, game}); } catch (e) { clearTimeout(sentTimer); sent = null; draw(); fail("Your answer did not go through.", e); }
    }
    playerDraw = draw;
    show("play", null, box);
    draw();
  }

  // ═════════ Start ═════════
  for (const c of me.classes) stopAll.push(host.live.watch(c.id, v => { liveNow[c.id] = v; if (playerDraw && c.id === joinedClass) playerDraw(); else drawBar(); }));
  Promise.resolve(host.words?.() || []).then(list => { dictionary = C.makeDictionary(list); }).catch(e => console.error("word lists", e));
  libraryView();
  if (host.startSet) refresh().then(() => setView(host.startSet));
  return {refresh: async () => { await refresh(); if (where === "library") libraryView(); }, open: setView, edit: editor, stop() { stopped = true; cleanup.splice(0).forEach(f => f()); stopAll.forEach(f => f()); offHand?.(); room?.stop(); clearTimeout(toastTimer); clearTimeout(sentTimer); root.replaceChildren(); }};
}
