'use strict';
// HIGH RISK rules PR (Class Activities saved progress). Read-only checks, never writes anything.
//   node scripts/rules-class-activity-progress-check.cjs                 offline: BEFORE and the deploy file differ ONLY by the new classActivityProgress node
//   node scripts/rules-class-activity-progress-check.cjs --live [file]   also downloads the LIVE rules now (GET only; token from the firebase CLI login)
//                                                                        and proves live == BEFORE. With a file argument it saves the download there (the backup).
//   node scripts/rules-class-activity-progress-check.cjs --after         AFTER deploying: downloads the live rules and proves live == the deploy file.
// Exit 0 = safe to deploy rules-deploy-class-activity-progress/database.rules.deploy.json. Anything else = STOP.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const https = require('node:https');

const DIR = path.join(__dirname, '..', 'rules-deploy-class-activity-progress');
const BEFORE = path.join(DIR, 'live-rules-2026-12-08.BEFORE.json');
const AFTER = path.join(DIR, 'database.rules.deploy.json');
const ADDED = '/classActivityProgress';

function diff(a, b, p, out) {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { if (a !== b) out.push({ path: p, before: a, after: b }); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(k in a)) out.push({ path: p + '/' + k, before: undefined, after: 'ADDED' });
    else if (!(k in b)) out.push({ path: p + '/' + k, before: 'REMOVED', after: undefined });
    else diff(a[k], b[k], p + '/' + k, out);
  }
  return out;
}
const rules = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).rules;
module.exports = { ADDED, diff, rules, BEFORE, AFTER };

function checkOffline() {
  const d = diff(rules(BEFORE), rules(AFTER), '', []);
  if (d.length !== 1 || d[0].path !== ADDED || d[0].before !== undefined || d[0].after !== 'ADDED') {
    console.error('STOP: the deploy file differs from BEFORE in more than the one new node:\n' + JSON.stringify(d, null, 1));
    process.exit(1);
  }
  console.log('OK: the deploy file equals BEFORE plus only the new node ' + ADDED + '.');
}

function download() {
  const token = require(os.homedir() + '/.config/configstore/firebase-tools.json').tokens.access_token;
  return new Promise((resolve, reject) => {
    https.get('https://b3-games-default-rtdb.firebaseio.com/.settings/rules.json', { headers: { Authorization: 'Bearer ' + token } }, (r) => {
      let b = ''; r.on('data', (c) => (b += c));
      r.on('end', () => (r.statusCode === 200 ? resolve(b) : reject(new Error('GET live rules failed: HTTP ' + r.statusCode + ' (run "firebase projects:list" to refresh the login, then retry)'))));
    }).on('error', reject);
  });
}

if (require.main === module) {
  checkOffline();
  if (process.argv.includes('--after')) {
    download().then((text) => {
      const d = diff(rules(AFTER), JSON.parse(text).rules, '', []);
      if (d.length) { console.error('STOP: the LIVE rules are not the deploy file. Differences: ' + JSON.stringify(d, null, 1)); process.exit(2); }
      console.log('OK: the live rules are now exactly the deploy file (live before + the classActivityProgress node).');
    }).catch((e) => { console.error(e.message); process.exit(3); });
  }
  const i = process.argv.includes('--after') ? -1 : process.argv.indexOf('--live');
  if (i >= 0) {
    download().then((text) => {
      const out = process.argv[i + 1];
      if (out) { fs.writeFileSync(out, text); console.log('Saved live rules backup to ' + out); }
      const d = diff(rules(BEFORE), JSON.parse(text).rules, '', []);
      if (d.length) { console.error('STOP: the LIVE rules changed since this PR was prepared. Differences (before=PR base, after=live now):\n' + JSON.stringify(d, null, 1)); process.exit(2); }
      console.log('OK: the live rules right now are exactly the BEFORE file this PR is built on.');
    }).catch((e) => { console.error(e.message); process.exit(3); });
  }
}
