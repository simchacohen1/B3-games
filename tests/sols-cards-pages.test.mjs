// SOLS Cards (#1658): what the pages may not do, checked on the source.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url), read = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const files = fs.readdirSync(new URL("../sols-cards/", import.meta.url)), all = files.map(f => read("sols-cards/" + f)).join("\n");

test("no AI, no function calls, no outside sites, no guessed school, no HTML from text", () => {
  assert.doesNotMatch(all, /cloudfunctions|https?:\/\/|translateCards|askModel|XMLHttpRequest|sendBeacon|negri_shluchim|DEFAULT_SCHOOL|innerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.deepEqual([...all.matchAll(/fetch\(([^)]*)\)/g)].map(m => m[1]), ["`../sols-shoroshim/${f}.json`", '"../shorashim/revamp/bank.json"']);
});
test("it writes only under its own node and gives no points", () => {
  const store = read("sols-cards/store.mjs");
  assert.match(store, /const root = "solsCards\/" \+ safe\(ws\)/);
  assert.doesNotMatch(all, /solsShoroshim|shorashimPath|studentRewards|myIsland/);
  assert.doesNotMatch(read("sols-cards/app.mjs") + read("sols-cards/live.mjs"), /firebase|\bdb\b|\.ref\(/); // only store.mjs and host.mjs know the database
  assert.doesNotMatch(read("sols-cards/host.mjs"), /ref\([^)]*\)\.(set|update|remove|push|transaction)/);
});
test("the voice and the pictures are the site's own: spoken only on a press, only approved pictures, only read", () => {
  const app = read("sols-cards/app.mjs"), host = read("sols-cards/host.mjs");
  assert.equal(app.match(/host\.say\(/g).length, 1); assert.match(app, /onclick: e => \{ e\.stopPropagation\(\); Promise\.resolve\(host\.say\(text\)\)/); assert.doesNotMatch(all, /autoplay|speechSynthesis|\.warm\(|new Audio/);
  assert.deepEqual([...all.matchAll(/shorashimPictures[^"]*/g)].map(m => m[0]), ["shorashimPictures/approved"]); assert.match(host, /maybe\(db, "shorashimPictures\/approved"\)/);
  const natural = read("shared/natural-voice.js"); assert.match(natural, /It only speaks when a page asks it to/);
});
test("the boys' page is behind the gate and the lock; the teacher's page is behind the teacher guard", () => {
  assert.match(read("sols-cards/index.html"), /game-gate\.js\?v=[^"]+" data-game-id="sols-cards"/); assert.match(read("sols-cards/index.html"), /student-lock\.js\?v=[^"]+" data-feature="sols-cards"/);
  assert.match(read("sols-cards/teacher.html"), /<head><script src="\.\.\/teacher-page-guard\.js/);
});
test("the proposed rules file is what its script makes, and is not in any rules file that is deployed", () => {
  const {rules} = require("../scripts/build-sols-cards-rules.cjs");
  assert.deepEqual(JSON.parse(read("security/proposed/sols-cards.rules.json")), rules);
  for (const f of ["firebase-rules.json", "firebase-rules.hardened.json", "staging/database.rules.json"]) assert.equal(JSON.parse(read(f)).rules.solsCards, undefined, f);
});
