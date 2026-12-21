#!/usr/bin/env node
'use strict';
// Makes backend/functions-staging/class-pointer-share-auth.js, the STAGING COPY of the Class Pointer join/share server
// (classPointerShareAuth), from the live file backend/functions/class-pointer-share-auth.js. Only three things change:
// the header says it is the staging copy, it refuses to start against a live Firebase project, and only the staging site
// and its preview addresses may call it. tests/class-pointer-share-auth-staging-copy.test.cjs checks the copy is up to date.
//
// Why (20 Dec 2026): staging's classPointerShareAuth had no staging source, so a change to it (PR #1453) could not be put
// on staging through the deploy guard (which only allows backend/functions-staging). Deploy it by name only:
//   firebase --config firebase.staging.json deploy --only functions:staging:classPointerShareAuth --project fun-torah-tools-staging
//
//   node scripts/staging-share-auth-copy.cjs          writes the copy
//   node scripts/staging-share-auth-copy.cjs --check  exit 1 when the copy is out of date
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const LIVE = path.join(ROOT, 'backend/functions/class-pointer-share-auth.js');
const COPY = path.join(ROOT, 'backend/functions-staging/class-pointer-share-auth.js');

const HEADER = "// STAGING COPY of backend/functions/class-pointer-share-auth.js (fun-torah-tools-staging only), made by\n" +
  "// scripts/staging-share-auth-copy.cjs: do not edit by hand. Only the staging site and its preview addresses may call it.\n";
const INIT = 'if(!admin.apps.length)admin.initializeApp();\n';
const STAGING = "require('./firebase-resource-targets.cjs').assertNoProductionFirebaseTarget(admin.apps[0]);\n" +
  "const STAGING_ORIGINS=['https://fun-torah-tools-staging.web.app',/^https:\\/\\/fun-torah-tools-staging--[a-z0-9-]+\\.web\\.app$/];\n";
const LIVE_CORS = /^ cors:\[[^\n]*sols\.tools[^\n]*\],\n/m;

function stagingCopy(liveText) {
  const text = String(liveText).replace(/\r/g, '');
  const lines = text.split('\n');
  if (lines[0] !== "'use strict';" || !lines[1].startsWith('//')) throw new Error('unexpected start of the live file');
  let i = 1; while (lines[i].startsWith('//')) i += 1;
  let out = lines[0] + '\n' + HEADER + lines.slice(i).join('\n');
  if (out.split(INIT).length !== 2) throw new Error('expected exactly one admin.initializeApp line');
  out = out.replace(INIT, INIT + STAGING);
  if (!LIVE_CORS.test(out)) throw new Error('live CORS line not found');
  return out.replace(LIVE_CORS, ' cors:STAGING_ORIGINS,\n');
}

module.exports = { stagingCopy, LIVE, COPY };

if (require.main === module) {
  const want = stagingCopy(fs.readFileSync(LIVE, 'utf8'));
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(COPY) ? fs.readFileSync(COPY, 'utf8').replace(/\r/g, '') : '';
    if (have !== want) { console.error('backend/functions-staging/class-pointer-share-auth.js is out of date: run node scripts/staging-share-auth-copy.cjs'); process.exit(1); }
    console.log('staging copy is up to date');
  } else {
    fs.writeFileSync(COPY, want);
    console.log('wrote ' + path.relative(ROOT, COPY));
  }
}
