// My Island database rules (HIGH RISK, deployed by the owner). Static check of all three rules files.
// Nobody may write myIsland from a browser: every island change and every purchase goes through the server
// (myIslandAction, which also takes the Student Rewards points). Boys may read only their own island and purchases.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FILES = [
  ['firebase-rules.json', 'simcha5770@gmail.com'],
  ['firebase-rules.hardened.json', 'simcha5770@gmail.com'],
  ['staging/database.rules.json', 'owner@funtorahtools-staging.test']
];
function writes(node, at, out) {
  for (const [k, v] of Object.entries(node || {})) {
    if (k === '.write') out.push([at, v]);
    else if (v && typeof v === 'object') writes(v, at + '/' + k, out);
  }
  return out;
}

for (const [file, owner] of FILES) {
  test(`${file}: myIsland is server-only for writes, own-island reads for boys`, () => {
    const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).rules;
    const mi = rules.myIsland;
    assert.ok(mi, 'myIsland block exists');
    for (const [at, w] of writes(mi, 'myIsland', [])) assert.equal(w, false, `${at} must not be writable from a browser`);
    assert.equal(mi.catalog['.read'], 'auth != null');
    for (const part of ['islands', 'purchases']) {
      assert.equal(mi[part].$studentId['.read'], 'auth != null && auth.token.studentRewardsStudentId == $studentId', part);
      assert.equal(mi[part]['.read'], undefined, `${part}: no list-all read for boys`);
    }
    assert.match(mi['.read'], new RegExp(owner.replace(/[.]/g, '\\.')), 'owner can read everything');
    assert.match(mi['.read'], /b3Games\/admins/);
    // Student Rewards points stay owner/admin-write only (My Island spends them only through the server).
    assert.doesNotMatch(rules.studentRewards.students.$studentId['.write'], /studentRewardsStudentId/);
  });
}
