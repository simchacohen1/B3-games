// Connects SOLS Cards to sols.tools: the normal sign-in, the person's real classes and school, and the database.
// Nothing here decides who may do what: the database rules do. A missing school or class is a clear "no", never a guess.
import {mountCards} from "./app.mjs";
import {gradeOfClass, makePictures} from "./core.mjs";
import {makeStore, SAFE} from "./store.mjs";

const WS = window.B3_WORKSPACE_ID || window.B3SiteSettings?.workspaceId || "b3-2026", BASE = `b3Games/workspaces/${WS}`;
const GRADES = ["B2", "B3", "B4", "B5", "B6", "B7", "B8"];
const el = document.getElementById("cards"), page = document.documentElement.dataset.cards; // "teacher" or "student"
class Stop extends Error {} // a message meant for the person
const stop = text => { const p = document.createElement("p"); p.className = "sc-stop"; p.setAttribute("role", "status"); p.textContent = text; el.replaceChildren(p); };
const val = (db, path) => db.ref(path).once("value").then(s => s.val());
const maybe = (db, path) => val(db, path).catch(() => null);

async function classInfo(db, id) {
  const [name, school, active] = await Promise.all(["name", "schoolId", "active"].map(k => maybe(db, `${BASE}/classes/${id}/${k}`)));
  const label = String(name || (id === "et" || id === "wt" ? "B3 " + id.toUpperCase() : id.replace(/[_-]+/g, " ")));
  return {id, name: label, grade: gradeOfClass(label), school, active: active !== false};
}

async function teacher(db) {
  const {user, access} = await new Promise((resolve, reject) => {
    const no = () => reject(new Stop("Please sign in to your teacher account first."));
    if (typeof window.B3SiteSettings?.onAuthStateChanged !== "function") return reject(new Stop("Open this page from Teacher Home."));
    window.B3SiteSettings.onAuthStateChanged((u, ok, a) => { if (u && ok && ["teacher", "admin"].includes(a?.role)) resolve({user: u, access: a}); else no(); });
    setTimeout(no, 12000);
  });
  const admin = access.role === "admin", record = await maybe(db, `${BASE}/teachers/${user.uid}`);
  if (!admin && record?.accountType === "principal") throw new Stop("SOLS Cards is for teachers. A principal's account cannot make sets.");
  const invite = record?.inviteId && SAFE.test(record.inviteId) ? await maybe(db, `${BASE}/teacherInvites/${record.inviteId}`) : null;
  const good = invite && invite.active !== false && invite.claimedUid === user.uid && SAFE.test(String(invite.schoolId || ""));
  if (!admin && !good) throw new Stop("Your account has no school yet, so SOLS Cards cannot open. Please ask the site owner to choose your school.");
  const school = good ? invite.schoolId : null;
  const ids = admin ? Object.keys(await val(db, `${BASE}/classes`) || {}) : (access.classIds || []).filter(id => invite.classIds?.[id] === true);
  const classes = (await Promise.all(ids.filter(id => SAFE.test(id)).map(id => classInfo(db, id))))
    .filter(c => c.active && SAFE.test(String(c.school || "")) && (admin || c.school === school)).sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
  const picked = window.B3SiteClass?.get?.(); // the class picked for the whole site comes first
  classes.sort((a, b) => (b.id === picked) - (a.id === picked));
  return {me: {id: user.uid, name: String(record?.displayName || user.displayName || "Teacher").slice(0, 80), role: "teacher", classes}, school};
}

async function student(db) {
  const id = String(sessionStorage.getItem("b3Games_studentId") || "").trim();
  if (!SAFE.test(id)) throw new Stop("Sign in on SOLS Tools first, then open this page.");
  const user = firebase.auth().currentUser || await new Promise(resolve => { const off = firebase.auth().onAuthStateChanged(u => { if (u) { off(); resolve(u); } }); setTimeout(() => { off(); resolve(null); }, 5000); });
  const claims = user ? (await user.getIdTokenResult()).claims : {};
  const {classId} = await window.FunTorahStudentClass.resolve(db, id);
  if (!classId) throw new Stop("Ask your teacher to add you to a class.");
  // His sign-in names one boy and one class. If the page thinks otherwise, nothing opens.
  if (claims.b3StudentRole !== "student" || claims.b3StudentId !== id || claims.b3ClassId !== classId) throw new Stop("Please go back to SOLS Tools and sign in again.");
  return {me: {id, name: sessionStorage.getItem("b3Games_studentName") || "", role: "student", classes: [await classInfo(db, classId)]}, school: null};
}

/** The school's own lists, only read: SOLS Shoroshim and Shas Milim stay as they are. */
async function words() {
  const [roots, shas] = await Promise.all(["sols-shoroshim", "sols-shas-milim"].map(f => fetch(`../sols-shoroshim/${f}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}))));
  const flat = weeks => (weeks || []).flatMap(w => w.words || []);
  return [...Object.values(shas.lists || {}).flatMap(l => flat(l.weeks)).map(w => ({term: w.hebrew, def: w.english, from: "Shas Milim"})),
    ...flat(roots.weeks).map(w => ({term: w.hebrew, def: w.english, from: "Shoroshim", kind: w.hebrew.includes(".") ? "root" : "word"}))];
}

/** The pictures the owner approved in Shorashim, only read. A word without one shows none. */
async function pictures(db) {
  const P = window.ShorashimPics;
  if (!P) return null;
  const [bank, approved] = await Promise.all([fetch("../shorashim/revamp/bank.json").then(r => (r.ok ? r.json() : {})), maybe(db, "shorashimPictures/approved")]);
  return makePictures(bank.entries, approved, P.parse);
}
/** The site's own English voice (shared/natural-voice.js, as in Shorashim). It is asked only when someone presses the speaker. */
const voice = () => { const V = window.SolsVoice; return V ? {say: text => V.speak(text), hush: () => V.stop()} : {}; };

async function start() {
  if (!firebase.apps.length) firebase.initializeApp(window.B3_FIREBASE_CONFIG);
  const db = firebase.database(), {me, school} = await (page === "teacher" ? teacher(db) : student(db));
  const store = makeStore({db, stamp: firebase.database.ServerValue.TIMESTAMP, ws: WS, me, schoolId: school});
  const names = async classId => Object.fromEntries(Object.entries(await val(db, `${BASE}/classes/${classId}/members`) || {}).filter(([id, m]) => SAFE.test(id) && m && m.active === true).map(([id, m]) => [id, String(m.name || id).slice(0, 60)]));
  mountCards(el, {
    me, school, grades: GRADES, words, ...voice(), pictures: () => pictures(db), live: store.live, names, startSet: new URLSearchParams(location.search).get("set"),
    library: store.library, getSet: store.getSet, saveSet: s => store.saveSet(s), savePlaces: store.saveSet, deleteSet: store.deleteSet,
    saveScore: (set, game, value) => store.saveScore(me.classes[0].id, set, game, value),
    results: async (classId, setId) => store.results(classId, setId, Object.entries(await names(classId)).map(([id, name]) => ({id, name})).sort((a, b) => a.name.localeCompare(b.name)))
  });
}
start().catch(e => { if (!(e instanceof Stop)) console.error(e); stop(e instanceof Stop ? e.message : "SOLS Cards could not be loaded. Please refresh the page."); });
