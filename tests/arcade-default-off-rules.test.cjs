'use strict';
// HIGH RISK piece of "Arcade games closed by default": the three new class fields in the database rules, and the server check.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const policy = require('../backend/functions/arcade-open-policy.cjs');

const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8'));
const classNode = rules.rules.multiplayerCenter.workspaces.$workspaceId.classes.$classId;

test('rules: the three new fields have exactly the same teacher-only write rule as gamesLocked, and a type check', () => {
  const same = classNode.gamesLocked['.write'];
  assert.ok(same.includes('teacherIds'), 'the teacher-of-this-class rule is the one copied');
  for (const [leaf, validate] of [['gamesOpenUntil', /isNumber\(\)/], ['gamesClosedUntil', /isNumber\(\)/], ['gamesDefaultOn', /isBoolean\(\)/]]) {
    assert.equal(classNode[leaf]['.write'], same, leaf + ' write rule');
    assert.match(classNode[leaf]['.validate'], validate, leaf + ' validate');
  }
  assert.match(classNode.gamesLocked['.validate'], /isBoolean/, 'the old lock is unchanged');
  // a boy can never write them: the rule needs a teacher record
  assert.ok(!/b3StudentId/.test(same), 'no student branch in the lock write rule');
});

test('server copies of the open/closed rule are identical, and equal to the page copy when present', () => {
  const a = fs.readFileSync('backend/functions/arcade-open-policy.cjs', 'utf8');
  const b = fs.readFileSync('backend/functions-staging/arcade-open-policy.cjs', 'utf8');
  assert.equal(a, b);
  if (fs.existsSync('arcade-open-policy.js')) assert.equal(fs.readFileSync('arcade-open-policy.js', 'utf8'), a);
});

test('server: closed by default, opened by a timer or the class default, hard lock wins', () => {
  const now = Date.parse('2026-12-08T17:00:00Z');
  assert.equal(policy.evaluate({}, now).open, false);
  assert.equal(policy.evaluate({ gamesOpenUntil: now + 60000 }, now).open, true);
  assert.equal(policy.evaluate({ gamesOpenUntil: now - 1 }, now).open, false);
  assert.equal(policy.evaluate({ gamesDefaultOn: true }, now).open, true);
  assert.equal(policy.evaluate({ gamesLocked: true, gamesDefaultOn: true }, now).reason, 'locked');
});

test('both copies of the Arcade function use the open/closed rule, keep the older locks, and honour a Locks-panel unlock', () => {
  for (const f of ['backend/functions/multiplayer-games.js', 'backend/functions-staging/multiplayer-games.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /require\('\.\/arcade-open-policy\.cjs'\)/);
    for (const leaf of ['gamesLocked', 'gamesOpenUntil', 'gamesClosedUntil', 'gamesDefaultOn']) assert.ok(src.includes('/' + leaf), f + ' ' + leaf);
    assert.match(src, /arcade\.reason === 'locked' \|\| lock\.locked/);
    assert.match(src, /lock\.state\?\.kind !== 'override-open'/);
    assert.match(src, /featureLockedForClass\(store, classId, 'multiplayer-center', Date\.now\(\), workspaceId\)/);
  }
});
