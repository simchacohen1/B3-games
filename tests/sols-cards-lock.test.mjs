// SOLS Cards (#1658) in the lock and on the home pages: closed by default, opened class by class, and nothing else moved.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url), read = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const P = require("../arcade-open-policy.js"), L = require("../student-lock-core.js"), ID = "sols-cards", NOW = Date.parse("2026-12-30T10:00:00-05:00");
const open = (state, id = ID) => P.evaluate(state, id, NOW).open, soon = NOW + 60000;

test("closed for a class whose teacher did nothing, whatever is missing or broken in its record", () => {
  for (const s of [undefined, null, {}, {itemAccess: null}, {itemAccess: {openUntil: {[ID]: "x"}}}, {itemAccess: {openUntil: {[ID]: NOW - 1}}}, {itemAccess: {defaultOn: {[ID]: "true"}}}, {itemAccess: {preset: {[ID]: true}}}, {school: {}}]) assert.equal(open(s), false, JSON.stringify(s));
});
test("a teacher opens it for one class: another class, and every other tool of that class, stay as they were", () => {
  const classes = {n5: {itemAccess: {openUntil: {[ID]: soon}}}, n6: {}};
  assert.deepEqual([open(classes.n5), open(classes.n6)], [true, false]);
  assert.deepEqual(P.ITEMS.filter(i => open(classes.n5, i.id)).map(i => i.id), [ID]);
  assert.equal(open({itemAccess: {openUntil: {"sols-shoroshim": soon, shorashim: soon}}}), false, "opening the vocabulary tools does not open it");
  assert.equal(P.evaluate(classes.n5, ID, soon + 1).open, false, "the timer ran out");
});
test("closing wins: Lock Games, closed for today, the class's own 'closed'", () => {
  const on = {defaultOn: {[ID]: true}, openUntil: {[ID]: soon}};
  assert.equal(open({gamesLocked: true, itemAccess: on}), false);
  assert.equal(open({itemAccess: {defaultOn: {[ID]: true}, closedUntil: {[ID]: soon}}}), false);
  assert.equal(open({school: {defaultOn: {[ID]: true}}, itemAccess: {defaultOn: {[ID]: false}}}), false);
});
test("outside the class's school day it follows the site's existing free-time rule, and a teacher can close that too", () => {
  assert.equal(open({free: true}), open({free: true}, "sols-shoroshim"));
  assert.equal(open({free: true, itemAccess: {closedUntil: {[ID]: soon}}}), false);
});
test("one entry in each list, the same in the browser and in both server copies", () => {
  assert.deepEqual(P.ITEMS.filter(i => i.id === ID), [{id: ID, name: "SOLS Cards", group: "game", arcadeOnly: true}]);
  assert.deepEqual(L.FEATURES.filter(f => f.id === ID), [{id: ID, label: "SOLS Cards", icon: "🃏", group: "learning"}]);
  for (const dir of ["backend/functions", "backend/functions-staging"]) {
    assert.equal(read(dir + "/arcade-open-policy.cjs"), read("arcade-open-policy.js")); assert.equal(read(dir + "/student-lock-core.js"), read("student-lock-core.js"));
  }
  assert.ok(!Object.values(L.DEFAULT_OPEN_SCHEDULES).some(s => ID in s), "nothing opens it by the clock");
});
test("the tile is on both home pages, next to the vocabulary tools, which are unchanged", () => {
  require("../shared/home-tool-registry.js"); const R = globalThis.B3HomeToolRegistry, tiles = R.groups.flatMap(g => g.tiles);
  assert.deepEqual(tiles.filter(t => t.id === ID), [{id: ID, title: "SOLS Cards", icon: "🃏", href: "sols-cards/index.html", teacherHref: "sols-cards/teacher.html", everyClass: true}]);
  assert.deepEqual(tiles.filter(t => t.id === "sols-shoroshim").map(t => [t.href, t.teacherHref]), [["sols-shoroshim/index.html", "sols-shoroshim/teacher.html"]]);
  assert.ok(R.studentGroups[0].keys.includes(ID)); assert.match(read("shared/teacher-home-layout.js"), /id: 'sols-cards', section: 'learning'/);
  assert.match(read("index.html"), /&&hasTool\(game\.id\)&&\(openNow\(game\.id\)/, "a boy's tile shows only while the tool is open for him");
});
test("one boy's own switch still turns it off for him alone", () => {
  const B = require("../shared/boy-tool-switches.js");
  assert.deepEqual(B.switchesOf(ID, P), [ID]); assert.equal(B.isOff({[ID]: false}, ID, P), true); assert.equal(B.isOff({}, ID, P), false);
});
