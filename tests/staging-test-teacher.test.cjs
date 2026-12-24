'use strict';
// A staging spec can ask for the second fictional teacher ("ci:teacher=teacher.beis"); all others keep teacher.alef.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
test('the run passes the chosen fictional teacher on, teacher.alef by default', () => {
  const run = read('scripts/staging-ci-run.cjs');
  assert.match(run, /ci:teacher=\(teacher\\\.\(\?:alef\|beis\)\)/);
  assert.match(run, /arg\('teachers', MARKED\[0\] \|\| 'teacher\.alef'\)/);
  assert.match(run, /'--teacher', TEACHERS\[0\]/);
  assert.match(read('scripts/staging-stability-boys.mjs'), /teacher: 'teacher\.alef'/);
});
test('only the two fictional teachers are accepted', () => {
  const r = spawnSync(process.execPath, ['scripts/staging-stability-boys.mjs', 'create', '--teacher', 'someone.else'], { cwd: root, encoding: 'utf8', env: { ...process.env, ACCESS_TOKEN: 'none' } });
  assert.equal(r.status, 1); assert.match(r.stderr, /--teacher must be teacher\.alef or teacher\.beis/);
});
