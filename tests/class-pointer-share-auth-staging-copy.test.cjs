'use strict';
// Staging's Class Pointer join/share server (classPointerShareAuth) comes from backend/functions-staging, a copy of the live
// file made by scripts/staging-share-auth-copy.cjs, so a change can be tested on staging before it goes live (PR #1453).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stagingCopy, LIVE, COPY } = require('../scripts/staging-share-auth-copy.cjs');

const read = p => fs.readFileSync(p, 'utf8').replace(/\r/g, '');

test('the staging copy is the live file with only the staging changes', () => {
  assert.equal(read(COPY), stagingCopy(read(LIVE)), 'run: node scripts/staging-share-auth-copy.cjs');
});

test('the staging copy only answers staging addresses and refuses a live project', () => {
  const copy = read(COPY);
  assert.match(copy, /cors:STAGING_ORIGINS,/);
  assert.doesNotMatch(copy, /sols\.tools|simchacohen1\.github\.io/);
  assert.match(copy, /assertNoProductionFirebaseTarget\(admin\.apps\[0\]\)/);
  // Everything else is the live code (the join checks, the light class read).
  assert.match(copy, /readLightClass\(/);
  assert.doesNotMatch(copy, /db\.ref\(base\)\.once\('value'\)/, 'no whole-class read');
});

test('staging exports classPointerShareAuth from its own folder', () => {
  const index = read(path.join(__dirname, '../backend/functions-staging/index.js'));
  assert.match(index, /exports\.classPointerShareAuth\s*=\s*require\('\.\/class-pointer-share-auth'\)\.classPointerShareAuth/);
  for (const dep of ['student-passcodes.cjs', 'student-locks-core.cjs', 'student-lock-core.js', 'class-day.cjs', 'class-light-read.cjs', 'firebase-resource-targets.cjs'])
    assert.ok(fs.existsSync(path.join(__dirname, '../backend/functions-staging', dep)), dep + ' is in the staging folder');
});
