// SOLS Cards (#1658) in real browsers, on this computer only: the real pages, the real proposed rules in the database emulator, made-up people.
// Only the sign-in scripts are stand-ins. Every address outside this computer is blocked, and any try fails the check.
//   node tests/sols-cards-browser-check.mjs <emulator port> <screenshot folder>     (through scripts/pw-lock.cjs; needs the emulator and Playwright)
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const require = createRequire(import.meta.url), {chromium} = require("@playwright/test"), {blockLiveNetwork} = require("./helpers/block-live-network.cjs");
const PORT = Number(process.argv[2]), SHOTS = process.argv[3], ROOT = fileURLToPath(new URL("..", import.meta.url)), NS = "demo-sols-cards-ui", W = "b3Games/workspaces/b3-2026";
fs.mkdirSync(SHOTS, {recursive: true});
const rest = async (p, method, body) => { const r = await fetch(`http://127.0.0.1:${PORT}/${p}.json?ns=${NS}`, {method, headers: {Authorization: "Bearer owner"}, body: body === undefined ? undefined : JSON.stringify(body)}); assert.ok(r.ok, p + " " + r.status); return r.json(); };
const site = JSON.parse(fs.readFileSync(path.join(ROOT, "firebase-rules.json"), "utf8"));
site.rules.solsCards = JSON.parse(fs.readFileSync(path.join(ROOT, "security/proposed/sols-cards.rules.json"), "utf8")).rules.solsCards;
await rest(".settings/rules", "PUT", site);
const cls = {n5: true};
await rest("b3Games", "PUT", {workspaces: {"b3-2026": {schools: {north: {name: "Test School"}, south: {name: "Other School"}}, classes: {n5: {active: true, name: "B5 Test", schoolId: "north", members: {boy1: {active: true, name: "Test Boy One"}, boy2: {active: true, name: "Test Boy Two"}}}, n6: {active: true, name: "B6 Test", schoolId: "north", members: {boy3: {active: true, name: "Test Boy Three"}}}, s5: {active: true, name: "South B5", schoolId: "south"}},
  teachers: {t1: {active: true, accountType: "teacher", displayName: "Test Teacher", classIds: cls, inviteId: "i1"}, lost: {active: true, accountType: "teacher", displayName: "Lost", classIds: cls, inviteId: "i2"}, t2: {active: true, accountType: "teacher", displayName: "Second Teacher", classIds: {n6: true}, inviteId: "i3"}, t3: {active: true, accountType: "teacher", displayName: "South Teacher", classIds: {s5: true}, inviteId: "i4"}, head: {active: true, accountType: "principal", displayName: "Principal", classIds: cls, inviteId: "i5"}},
  teacherInvites: {i1: {active: true, claimedUid: "t1", classIds: cls, schoolId: "north", email: "t1@example.test"}, i2: {active: true, claimedUid: "lost", classIds: cls, email: "lost@example.test"}, i3: {active: true, claimedUid: "t2", email: "t2@example.test", classIds: {n6: true}, schoolId: "north"}, i4: {active: true, claimedUid: "t3", email: "t3@example.test", classIds: {s5: true}, schoolId: "south"}, i5: {active: true, claimedUid: "head", email: "head@example.test", classIds: cls, schoolId: "north"}}}}});
await rest("solsCards", "DELETE");

const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml"};
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!f.startsWith(path.normalize(ROOT)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end(); r.writeHead(200, {"content-type": TYPES[path.extname(f)] || "application/octet-stream"}).end(fs.readFileSync(f)); });
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}`, outside = [], errors = [];
const browser = await chromium.launch();
async function open(uid, page, claims = {}, at = "n5") { // at = the class the page itself believes in
  const ctx = await browser.newContext({viewport: {width: 1366, height: 768}}), p = await ctx.newPage(), token = {sub: uid, email: uid + "@example.test", email_verified: true, ...claims}, boy = claims.b3StudentId;
  const signIn = `window.B3_FIREBASE_CONFIG={apiKey:"x",projectId:"${NS}",databaseURL:"https://${NS}.firebaseio.com"};firebase.initializeApp(B3_FIREBASE_CONFIG);firebase.database().useEmulator("127.0.0.1",${PORT},{mockUserToken:${JSON.stringify(token)}});
    (()=>{const u={uid:"${uid}",email:"${uid}@example.test",getIdTokenResult:async()=>({claims:${JSON.stringify(claims)}})};Object.defineProperty(firebase,"auth",{value:()=>({currentUser:u,onAuthStateChanged:f=>{setTimeout(()=>f(u));return()=>{}}})});
    window.B3SiteSettings={workspaceId:"b3-2026",onAuthStateChanged:f=>setTimeout(()=>f(u,true,{role:"teacher",classIds:["${at}"]}))};window.FunTorahStudentClass={resolve:async()=>({classId:"${at}"})};${boy ? `sessionStorage.setItem("b3Games_studentId","${boy}");sessionStorage.setItem("b3Games_studentName","${boy}")` : ""}})()`;
  await blockLiveNetwork(p);
  await p.route("**/*", route => { // stricter than the blocker, and it answers first

    const u = new URL(route.request().url());
    if (u.hostname !== "127.0.0.1") { outside.push(u.href); return route.abort(); }
    if (/\/(firebase-config)\.js$/.test(u.pathname)) return route.fulfill({contentType: "text/javascript", body: signIn});
    if (/\/(game-gate|student-lock|guest-mode|teacher-page-guard|site-settings|class-confirm-gate|student-class|domain-redirect|back-nav|activity-share)\.js$/.test(u.pathname)) return route.fulfill({contentType: "text/javascript", body: ""});
    return route.continue();
  });
  ctx.on("page", () => {}); p.on("pageerror", e => errors.push(uid + ": " + e.message)); p.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text())) errors.push(uid + ": " + m.text()); });
  p.setDefaultTimeout(8000); await p.goto(`${URL0}/sols-cards/${page}`); return p;
}
let n = 0;
/** A picture, and: no page scrolling, nothing sideways, no two controls or texts on top of each other, at three window sizes. */
async function look(p, name) {
  for (const [w, h] of [[1366, 768], [1280, 720], [1024, 600]]) {
    await p.setViewportSize({width: w, height: h}); await p.waitForTimeout(80);
    const bad = await p.evaluate(() => {
      const d = document.documentElement, out = [], main = document.querySelector(".sc main");
      if (d.scrollHeight > innerHeight + 1 || d.scrollWidth > innerWidth + 1) out.push("page scrolls"); if (main && main.scrollWidth > main.clientWidth + 1) out.push("sideways");
      const els = [...document.querySelectorAll("button,input:not([type=checkbox]),select,textarea,h1,h2,.toast,.ask,.count")].filter(e => e.checkVisibility()).map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height);
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const [a, r] = els[i], [b, s] = els[j]; if (a.contains(b) || b.contains(a) || (main && main.contains(a) !== main.contains(b) && (r.bottom > main.getBoundingClientRect().bottom || s.bottom > main.getBoundingClientRect().bottom || r.top < main.getBoundingClientRect().top || s.top < main.getBoundingClientRect().top))) continue; if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 2 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 2) out.push(`${a.textContent.slice(0, 20)}|${b.textContent.slice(0, 20)}`); }
      return out;
    });
    assert.deepEqual(bad, [], `${name} at ${w}x${h}`);
  }
  await p.setViewportSize({width: 1366, height: 768}); await p.screenshot({path: path.join(SHOTS, `${String(++n).padStart(2, "0")}-${name}.png`)});
}
const boyClaims = (id, c = "n5") => ({b3StudentRole: "student", b3StudentId: id, b3ClassId: c}), step = s => console.log("ok  " + s);
let t;
try {
  const lost = await open("lost", "teacher.html"); await lost.getByText("Your account has no school yet").waitFor(); step("a teacher with no school gets a clear message"); await lost.close();
  const refused = async (what, text, ...who) => { const p = await open(...who); await p.getByText(text).waitFor(); assert.equal(await p.locator("button,input").count(), 0, what); await p.close(); step(what); };
  await refused("a principal cannot open the teacher page", "A principal's account cannot make sets", "head", "teacher.html");
  await refused("a boy cannot use the teacher page, even if it believes he is a teacher", "Your account has no school yet", "u_boy1", "teacher.html", boyClaims("boy1"));
  await refused("a boy whose page names another class than his sign-in gets nothing", "sign in again", "u_boy3", "index.html", boyClaims("boy3", "n6"));
  t = await open("t1", "teacher.html"); const b1 = await open("u_boy1", "index.html", boyClaims("boy1")), b2 = await open("u_boy2", "index.html", boyClaims("boy2"));
  await b1.getByText("Your teacher has not given your class a set yet.").waitFor(); assert.equal(await b1.getByRole("button", {name: "Make a new set"}).count(), 0);
  await t.getByRole("button", {name: "Make a new set"}).first().click(); await t.getByLabel("Name of the set").fill("Lech Lecha, Perek 12");
  await t.getByLabel("Paste your list").fill("אַדְרַבָּא\nשמש - sun\nירח - moon\nכוכב - star\nמים - water\nאש - fire\nעץ - tree\n<img src=x onerror=alert(1)> - plain text");
  await t.getByRole("button", {name: "Add 8 cards"}).click(); await t.getByText("From the word lists").first().waitFor(); assert.equal(await t.getByLabel("Translation", {exact: true}).first().inputValue(), "just the opposite"); step("pasted list, one word filled in from Shas Milim");
  await look(t, "teacher-makes-a-set"); await t.getByRole("button", {name: "Save the set"}).click(); await t.getByText("Now choose who can use it").waitFor(); assert.equal(await t.locator("img").count(), 0);
  await t.getByLabel("B5 Test").check(); await t.getByText("Shared with B5 Test.").waitFor(); await t.getByLabel("Teachers of my school").check(); await t.getByText("Good for:").waitFor(); await look(t, "teacher-shares-the-set"); step("saved and given to the class");
  await t.locator(".brand").click(); await t.locator(".set").first().waitFor(); await look(t, "teacher-library");
  const setId = Object.keys(await rest("solsCards/b3-2026/teacherSets/t1/list", "GET"))[0], direct = "?set=" + setId; // everybody below knows the id
  const b3 = await open("u_boy3", "index.html" + direct, boyClaims("boy3", "n6"), "n6"); await b3.getByText("Your teacher has not given your class a set yet.").waitFor(); assert.equal(await b3.getByText("Lech Lecha").count(), 0); await look(b3, "boy-of-another-class"); await b3.close(); step("a boy of another class sees no set, even with its id in the address");
  const t2 = await open("t2", "teacher.html", {}, "n6"); await t2.getByRole("tab", {name: /library/}).click(); await t2.getByText("Lech Lecha").first().waitFor(); assert.equal(await t2.getByText("B5 Test").count(), 0); await t2.close(); step("another teacher of the school finds it in the teachers' library, and not the class");
  const t3 = await open("t3", "teacher.html" + direct, {}, "s5"); await t3.getByRole("tab", {name: /library/}).click(); await t3.waitForTimeout(500); assert.equal(await t3.getByText("Lech Lecha").count(), 0); await t3.close(); step("a teacher of another school does not find it, even with its id");
  await b1.reload(); await b1.getByRole("button", {name: /Lech Lecha/}).click(); await look(b1, "boy-opens-the-set"); await b1.getByRole("button", {name: /^Flashcards/}).click(); await b1.locator(".flash").click(); await look(b1, "boy-flashcards");
  await b1.getByRole("button", {name: /‹/}).click(); await b1.getByRole("button", {name: /^Multiple choice/}).click(); await look(b1, "boy-multiple-choice");
  while (!await b1.locator(".end").count()) { const q = await b1.locator(".count").first().textContent(); await b1.locator(".opt").first().click(); const nx = b1.locator(".after button"); if (await nx.count()) await nx.click(); await b1.waitForFunction(q => document.querySelector(".end") || document.querySelector(".quiz .count")?.textContent !== q, q); }
  await look(b1, "boy-finished"); await b1.getByRole("button", {name: "Back to the set"}).click(); await b1.getByRole("button", {name: /^Matching/}).click(); await look(b1, "boy-matching");
  await t.getByRole("button", {name: /Lech Lecha/}).click(); await t.getByText("Test Boy One").waitFor(); await t.locator(".results td", {hasText: "%"}).first().waitFor(); step("practice result reached the teacher"); await look(t, "teacher-sees-results");
  await t.getByRole("button", {name: /^SOLS Live/}).click(); await look(t, "teacher-live-setup"); await t.getByRole("button", {name: "Open the game"}).click();
  for (const b of [b1, b2]) { await b.getByRole("button", {name: "Join SOLS Live"}).click(); await b.getByText("You're in!").waitFor(); }
  await t.getByText("2 students here").waitFor(); await t.getByText("Test Boy Two").waitFor(); await look(t, "teacher-live-lobby"); await t.getByRole("button", {name: "Start"}).click(); await b1.locator(".opt").first().waitFor(); await b2.locator(".opt").first().waitFor(); await look(b1, "boy-live-game");
  const key = {"אַדְרַבָּא": "just the opposite", "שמש": "sun", "ירח": "moon", "כוכב": "star", "מים": "water", "אש": "fire", "עץ": "tree", "<img src=x onerror=alert(1)>": "plain text"}, score = () => b1.locator(".player .line b").last().textContent();
  const turn = async () => { const ask = (await b1.locator(".ask").textContent()).trim(), was = await score(); for (const b of [b1, b2]) { const o = b.locator(".opt").filter({hasText: new RegExp("^" + key[ask] + "$")}); if (await o.count()) { await o.click(); break; } } await b1.waitForFunction(w => document.querySelector(".end,.winner") || [...document.querySelectorAll(".player .line b")].at(-1)?.textContent !== w, was); };
  for (let i = 0; i < 3; i++) await turn(); assert.equal(await score(), "3 of 12"); await look(t, "teacher-live-race"); step("live: two boys on one team, three right");
  await t.reload(); await b1.getByText("lost its connection").waitFor().catch(() => {}); await t.getByRole("button", {name: "Back to your live game"}).click(); await t.getByText("3 of 12").waitFor(); await turn(); assert.equal(await score(), "4 of 12"); step("the teacher refreshed his page and the game went on");
  await b2.reload(); await b2.getByRole("button", {name: "Join SOLS Live"}).click(); await b2.locator(".opt").first().waitFor(); while (!await b1.locator(".winner").count()) await turn(); await look(b1, "boy-live-won"); await look(t, "teacher-live-finished"); step("a boy refreshed and came back; the game was won");
  await t.getByRole("button", {name: "End the game"}).click(); await t.getByRole("button", {name: "End it"}).click(); await b2.getByText("The teacher ended the game.").waitFor(); assert.equal(await rest("solsCards/b3-2026/live", "GET"), null); step("the game was ended and cleared");
  assert.deepEqual(outside, [], "nothing left this computer"); assert.deepEqual(errors, [], "no page errors"); step("no outside address was tried, no page errors, no overlaps at three sizes");
} catch (e) { console.log("FAILED", e.message.slice(0, 1500)); console.log("outside", outside.slice(0, 5), "errors", errors.slice(0, 8)); if (t) await t.screenshot({path: path.join(SHOTS, "failed-teacher.png")}).catch(() => {}); process.exitCode = 1; }
finally { await browser.close(); server.close(); }
