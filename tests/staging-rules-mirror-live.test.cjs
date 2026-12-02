'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const PROD_OWNER = 'simcha5770@gmail.com';
const STAGING_OWNER = 'owner@funtorahtools-staging.test';

// Staging must behave like live: its rules file is the live rules file (firebase-rules.json) with only the owner e-mail swapped.
// Regenerate with: node -e "require('./staging/prepare-rules.cjs').prepareRules('firebase-rules.json','staging/database.rules.json')"
test('the staging database rules are the live rules with only the owner e-mail swapped', () => {
  const live = JSON.parse(fs.readFileSync(path.join(root, 'firebase-rules.json'), 'utf8')).rules;
  const staging = JSON.parse(fs.readFileSync(path.join(root, 'staging', 'database.rules.json'), 'utf8')).rules;
  const expected = JSON.parse(JSON.stringify(live).replaceAll(PROD_OWNER, STAGING_OWNER));
  assert.deepEqual(staging, expected);
});

test('the staging rules file names no production owner or project', () => {
  const text = fs.readFileSync(path.join(root, 'staging', 'database.rules.json'), 'utf8');
  assert.ok(!text.includes(PROD_OWNER));
  assert.ok(!/b3-games/i.test(text));
});

test('the Davening live-meter node is in the staging rules', () => {
  const ws = JSON.parse(fs.readFileSync(path.join(root, 'staging', 'database.rules.json'), 'utf8')).rules.b3Games.workspaces.$workspaceId;
  assert.ok(ws.daveningLive && ws.daveningLive.$classId.$studentId['.write']);
});
