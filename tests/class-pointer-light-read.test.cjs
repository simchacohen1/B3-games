'use strict';
// Regression for the 18 Dec 2026 download spike: the Class Pointer join/share function downloaded the whole class
// record (ET ~316 KB, mostly the boys' saved words) on every join. It must read only the small class fields
// (backend/functions/class-light-read.cjs) plus the one session it needs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'backend/functions/class-pointer-share-auth.js'), 'utf8');

test('Class Pointer join/share never reads a whole class record', () => {
  assert.ok(!/db\.ref\(base\)\.once\('value'\)/.test(src), 'reads the whole class record: use class-light-read.cjs');
  assert.match(src, /require\('\.\/class-light-read\.cjs'\)/);
  assert.match(src, /readLightClass\(/);
  assert.match(src, /classPointerSessions\/'\+room\)\.once\('value'\)/, 'reads only the one session it needs');
});

test('the light reader skips the saved words, resources and audit', async () => {
  const { readLightClass, HEAVY_CLASS_FIELDS } = require('../backend/functions/class-light-read.cjs');
  const asked = [];
  const row = await readLightClass(async p => { asked.push(p); return p.endsWith('/active') ? true : null; }, 'b3-2026', 'et');
  assert.equal(row.active, true);
  for (const heavy of HEAVY_CLASS_FIELDS) assert.ok(!asked.some(p => p.endsWith('/' + heavy)), heavy + ' was read');
  assert.ok(!asked.includes('b3Games/workspaces/b3-2026/classes/et'), 'whole class was read');
});
