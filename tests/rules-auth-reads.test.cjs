'use strict';
// Regression test for the HIGH RISK "anonymous reads -> signed-in only" rules PR: the deploy file must be the live
// rules (BEFORE) plus ONLY the 11 approved read changes. Offline; the live comparison is `node scripts/rules-auth-reads-check.cjs --live`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ARCADE_ADDED, CLOSED, diff, rules, BEFORE, AFTER } = require('../scripts/rules-auth-reads-check.cjs');

test('AFTER differs from BEFORE only by the 11 approved reads and the 4 arcade nodes', () => {
  const d = diff(rules(BEFORE), rules(AFTER), '', []);
  assert.deepEqual(d.map((x) => x.path).sort(), [...CLOSED.map((c) => '/' + c + '/.read'), ...ARCADE_ADDED].sort());
  for (const x of d.filter((y) => !ARCADE_ADDED.includes(y.path))) { assert.equal(x.before, true); assert.equal(x.after, 'auth != null'); }
});

test('no .write rule changed and the control public nodes stay public', () => {
  const after = rules(AFTER);
  assert.equal(after.b3Games.siteSettings['.read'], true);
  assert.equal(after.b3Games.$other['.read'], true);
  assert.equal(after.rashiLetters.settings['.read'], true);
  assert.deepEqual(diff(rules(BEFORE), after, '', []).filter((x) => /\.write/.test(x.path)), []);
});
