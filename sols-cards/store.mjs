// Everything SOLS Cards keeps in Firebase Realtime Database, under its OWN node, and nothing else. By a SOLS teacher; made safe for the site in #1658.
//   solsCards/<ws>/teacherSets/<teacher>/{list,cards}/<set>   the teacher's own copy: only he can open it
//   solsCards/<ws>/classSets/<class>/{list,cards}/<set>       a set he gave to a class: that class's boys and teachers
//   solsCards/<ws>/schoolSets/<school>/{list,cards}/<set>     a set he shared: teachers of that one school
//   solsCards/<ws>/scores/<class>/<boy>/<set>/<choice|match>  {best, last, plays, at}: practice only, never points
//   solsCards/<ws>/live/<class>                               the running game (see live.mjs)
// "Who may open it" is decided by WHERE a copy is, so knowing a set's id opens nothing. All copies change in one write.
// The rules: scripts/build-sols-cards-rules.cjs. makeStore takes the Firebase compat database, so the tests run this file against them.
import {summaryOf, cleanCards, cleanText} from "./core.mjs";
export const SAFE = /^[A-Za-z0-9_-]{1,100}$/;
const safe = s => { if (!SAFE.test(String(s))) throw new Error("bad id: " + s); return s; };
export const STALE_MS = 10 * 60 * 1000; // no sign of the teacher's page for this long: the game is over
const only = (o, keep) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => v && keep(k)));

export function makeStore({db, stamp, ws, me, schoolId = null, now = Date.now}) {
  const root = "solsCards/" + safe(ws), read = p => db.ref(p).once("value").then(s => s.val());
  if (schoolId) safe(schoolId);
  const watch = (path, cb) => { const ref = db.ref(path), f = ref.on("value", s => cb(s.val()), e => { console.error(path, e); cb(null); }); return () => ref.off("value", f); };
  const MINE = `${root}/teacherSets/${me.id}`, inClass = c => `${root}/classSets/${safe(c)}`, inSchool = s => `${root}/schoolSets/${safe(s)}`;
  const L = c => `${root}/live/${safe(c)}`;
  const placesOf = p => [...Object.keys(p?.classes || {}).map(inClass), ...(p?.school ? [inSchool(p.school)] : [])];
  const teaches = id => me.classes.some(c => c.id === id);
  const found = new Map(); // set id → where this person may open it
  let hold = null;

  async function saveSet(set, was) {
    const id = set.id || db.ref(MINE + "/list").push().key, items = cleanCards(set.cards);
    if (!items.length) throw new Error("no cards");
    // Only places he teaches now. A class or school he has left loses its copy instead of blocking every later save.
    const p = set.places || {}, school = schoolId && p.school === schoolId ? schoolId : null;
    const places = {classes: only(p.classes, teaches), ...(school ? {school, grades: only(p.grades, g => /^B[2-8]$/.test(g))} : {})};
    const full = {title: cleanText(set.title, 200), subject: cleanText(set.subject || "General", 40), ownerUid: me.id, ownerName: me.name, cards: items, updatedAt: stamp};
    const record = summaryOf(full), cards = {ownerUid: me.id, items}, write = {};
    for (const at of [...placesOf(was), ...placesOf(p)]) { write[`${at}/list/${safe(id)}`] = null; write[`${at}/cards/${id}`] = null; }
    const put = (at, more) => { write[`${at}/list/${id}`] = {...record, ...more}; write[`${at}/cards/${id}`] = cards; };
    put(MINE, {places});
    for (const c of Object.keys(places.classes)) put(inClass(c));
    if (school) put(inSchool(school), {grades: places.grades});
    await db.ref().update(write);
    found.set(id, MINE);
    return id;
  }

  return {
    async library() {
      const teacher = me.role === "teacher", all = new Map();
      const from = [...(teacher ? [[MINE, {}]] : []), ...me.classes.map(c => [inClass(c.id), {classes: {[c.id]: true}}]), ...(teacher && schoolId ? [[inSchool(schoolId), {school: schoolId}]] : [])];
      const lists = await Promise.allSettled(from.map(([at]) => read(at + "/list")));
      if (lists.every(l => l.status === "rejected")) throw lists[0]?.reason || new Error("no library");
      found.clear();
      lists.forEach((list, i) => {
        if (list.status === "rejected") return console.error("library", list.reason);
        const [at, where] = from[i];
        for (const [id, s] of Object.entries(list.value || {})) {
          const seen = all.get(id);
          if (!seen) { found.set(id, at); all.set(id, {...s, id, sample: Object.values(s.sample || {}), places: s.places || (where.school ? {school: where.school, grades: s.grades || {}} : where)}); }
          else if (at !== MINE && seen.ownerUid !== me.id) seen.places = {...seen.places, ...where, ...(where.school ? {grades: s.grades || {}} : {}), classes: {...seen.places.classes, ...where.classes}};
        }
      });
      return [...all.values()];
    },
    /** Opens a set only from a place this person can list. An id on its own (a link, a guess) opens nothing. */
    async getSet(id) {
      const at = found.get(id);
      if (!at) return null;
      const [s, c] = await Promise.all([read(`${at}/list/${safe(id)}`), read(`${at}/cards/${id}`)]);
      return s && c ? {...s, id, cards: Object.values(c.items || {}), places: s.places || {}} : null;
    },
    saveSet,
    async deleteSet(set) { await db.ref().update(Object.fromEntries([MINE, ...placesOf(set.places)].flatMap(at => [[`${at}/list/${safe(set.id)}`, null], [`${at}/cards/${set.id}`, null]]))); },
    async saveScore(classId, setId, game, value) {
      const better = game === "match" ? Math.min : Math.max;
      const done = await db.ref(`${root}/scores/${safe(classId)}/${me.id}/${safe(setId)}/${game}`).transaction(b => ({best: b ? better(b.best, value) : value, last: value, plays: (b?.plays || 0) + 1, at: stamp}), undefined, false);
      if (!done.committed) throw new Error("not saved");
    },
    async results(classId, setId, students) {
      const all = await read(`${root}/scores/${safe(classId)}`) || {};
      return students.map(s => ({name: s.name, ...(all[s.id]?.[setId] || {})}));
    },
    live: {
      // ── both ──
      watch: (c, cb) => watch(L(c) + "/view", v => cb(v && now() - (v.at || 0) < STALE_MS ? v : null)),
      // ── the teacher's page ──
      open: (c, {host, private: game, view}) => db.ref(L(c)).set({host: {...host, at: stamp}, private: game, view: {...view, hostHere: true, at: stamp}}),
      write: (c, {private: game, view, hands}) => db.ref(L(c)).update({private: game, view: {...view, hostHere: true, at: stamp}, hands: hands || null, "host/at": stamp}),
      takeTab: (c, tab) => db.ref(L(c)).update({"host/tab": tab, "host/at": stamp, "view/hostHere": true, "view/at": stamp}),
      beat: c => db.ref(L(c)).update({"host/at": stamp, "view/hostHere": true, "view/at": stamp}),
      read: c => read(L(c) + "/private"),
      watchHost: (c, cb) => watch(L(c) + "/host", cb),
      close: c => db.ref(L(c)).remove(),
      clearAnswers: c => db.ref(L(c) + "/answers").remove(),
      watchPlayers: (c, cb) => watch(L(c) + "/players", cb),
      watchAnswers: (c, cb) => watch(L(c) + "/answers", cb),
      kick: (c, id) => db.ref(L(c)).update({[`kicked/${safe(id)}`]: true, [`players/${id}`]: null, [`hands/${id}`]: null}),
      /** Tells the boys when the teacher's page drops off, and when it is back. */
      hostPresence(c) {
        const here = db.ref(L(c) + "/view/hostHere"), info = db.ref(".info/connected");
        const f = info.on("value", s => { if (s.val()) { here.onDisconnect().set(false); here.set(true).catch(() => {}); } });
        return () => { info.off("value", f); here.onDisconnect().cancel(); };
      },
      // ── a boy's page ──
      watchHand: (c, cb) => watch(`${L(c)}/hands/${me.id}`, cb),
      async join(c) {
        const ref = db.ref(`${L(c)}/players/${me.id}`), here = {here: true, at: stamp};
        hold?.();
        await ref.set(here);
        // Losing the connection marks him away; coming back marks him here again.
        const info = db.ref(".info/connected"), f = info.on("value", s => { if (s.val()) { ref.onDisconnect().set({here: false, at: stamp}); ref.set(here).catch(() => {}); } });
        hold = () => { info.off("value", f); ref.onDisconnect().cancel(); hold = null; };
      },
      leave: c => { hold?.(); return db.ref(`${L(c)}/players/${me.id}`).remove(); },
      answer: (c, {game, round, pick}) => db.ref(`${L(c)}/answers/${me.id}`).set({game, round, pick: String(pick), at: stamp})
    }
  };
}
