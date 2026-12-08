'use strict';
// HIGH RISK rules PR (anonymous reads -> signed-in only). Read-only checks, never writes anything.
//   node scripts/rules-auth-reads-check.cjs                 offline: BEFORE vs AFTER differ ONLY in the 11 reads below
//   node scripts/rules-auth-reads-check.cjs --live [file]   also downloads the LIVE rules now (GET, read only; token from
//                                                           the firebase CLI login) and proves live == BEFORE. With a file
//                                                           argument it saves the download there (use this for the backup).
// Exit 0 = safe to deploy rules-deploy/database.rules.deploy.json. Anything else = STOP.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const https = require('node:https');

const DIR = path.join(__dirname, '..', 'rules-deploy');
const BEFORE = path.join(DIR, 'live-rules-2026-12-08.BEFORE.json');
const AFTER = path.join(DIR, 'database.rules.deploy.json');
const CLOSED = [
  'b3Games/workspaces', 'b3Games/admins', 'b3Games/teachers',
  'posukPractice/students', 'posukPractice/settings', 'posukPractice/allowedStudents', 'posukPractice/translationChunks',
  'posukPractice/generatedQuestions', 'posukPractice/classroomTranslations', 'posukPractice/shorashimLearning', 'posukPractice/chazara',
];
// #1255 (arcade closed by default): new nodes only, added under multiplayerCenter/workspaces/$workspaceId.
const ARCADE_ADDED = [
  '/multiplayerCenter/workspaces/$workspaceId/gameGroups',
  '/multiplayerCenter/workspaces/$workspaceId/schoolDefaults',
  '/multiplayerCenter/workspaces/$workspaceId/classes/$classId/itemAccess',
  '/multiplayerCenter/workspaces/$workspaceId/classes/$classId/gameTime',
];
// #1253 (usage log lesson-end record): two rules changed, three optional fields added.
const USAGE = '/b3UsageLog/$workspaceId/$classId/$eventId';
const USAGE_CHANGED = [USAGE + '/.write', USAGE + '/.validate'];
const USAGE_ADDED = [USAGE + '/st', USAGE + '/n', USAGE + '/f'];
// Keeps the Shorashim open/closed switch readable before sign-in (the page reads it at load): two single leaves, nothing else under shorashimLearning.
const SHORASHIM_SWITCH_ADDED = [
  '/posukPractice/shorashimLearning/settings',
  '/posukPractice/shorashimLearning/classes',
];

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
module.exports = { SHORASHIM_SWITCH_ADDED, USAGE_CHANGED, USAGE_ADDED, ARCADE_ADDED, CLOSED, diff, rules, BEFORE, AFTER };

function checkOffline() {
  const d = diff(rules(BEFORE), rules(AFTER), '', []);
  const expected = [...CLOSED.map((c) => '/' + c + '/.read'), ...ARCADE_ADDED, ...USAGE_CHANGED, ...USAGE_ADDED, ...SHORASHIM_SWITCH_ADDED].sort();
  const got = d.map((x) => x.path).sort();
  const okShape = d.every((x) => USAGE_CHANGED.includes(x.path) ? (typeof x.before === 'string' && typeof x.after === 'string') : [...ARCADE_ADDED, ...USAGE_ADDED, ...SHORASHIM_SWITCH_ADDED].includes(x.path) ? (x.before === undefined && x.after === 'ADDED') : (x.before === true && x.after === 'auth != null'));
  if (JSON.stringify(got) !== JSON.stringify(expected) || !okShape) {
    console.error('STOP: AFTER differs from BEFORE in more than the approved changes (11 reads, 4 arcade nodes, usage-log lesson-end):\n' + JSON.stringify(d, null, 1));
    process.exit(1);
  }
  console.log('OK: AFTER differs from BEFORE only in the 11 ".read": true -> "auth != null" lines the 4 new arcade nodes (#1255) and the usage-log lesson-end change (#1253):\n  ' + got.join('\n  '));
}

function download() {
  const token = require(os.homedir() + '/.config/configstore/firebase-tools.json').tokens.access_token;
  return new Promise((resolve, reject) => {
    https.get('https://b3-games-default-rtdb.firebaseio.com/.settings/rules.json', { headers: { Authorization: 'Bearer ' + token } }, (r) => {
      let b = ''; r.on('data', (c) => (b += c));
      r.on('end', () => (r.statusCode === 200 ? resolve(b) : reject(new Error('GET live rules failed: HTTP ' + r.statusCode + ' (run "firebase login:list" or "firebase projects:list" to refresh the login, then retry)'))));
    }).on('error', reject);
  });
}

if (require.main === module) {
  checkOffline();
  const i = process.argv.indexOf('--live');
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
