#!/usr/bin/env node
// How much the Class Pointer join server (classPointerShareAuth, action joinIssue) reads from the database per join,
// on STAGING ONLY, with a temporary fictional class made by scripts/staging-stability-boys.mjs (PR #1453, 20 Dec 2026).
//
//   node scripts/staging-measure-cp-join-reads.mjs seed  --boys <boys.json> [--kb 316]
//       Gives the temporary class a class-record size like a real class (default ~316 KB, like ET on 18 Dec 2026): made-up
//       saved words for its fictional boys, plus a lesson record so the boys can join. Refuses any class without the
//       tempTestClass marker (never TEST-ALEF, TEST-BEIS, ET, WT).
//   node scripts/staging-measure-cp-join-reads.mjs joins --boys <boys.json> [--rounds 10]
//       Every boy asks for a join ticket `rounds` times. Prints how many answers were a success.
//   node scripts/staging-measure-cp-join-reads.mjs size  --boys <boys.json>
//       What each version reads per join, worked out from the data: the whole class record (before) or the small fields (after).
//   node scripts/staging-measure-cp-join-reads.mjs profile <raw-profile.ndjson> --boys <boys.json> [--joins N]
//       Adds up a `firebase database:profile --raw` file: bytes the server sent for reads of this class's paths.
// The boys' passcodes are read from the --boys file (outside the repo) and are never printed.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { LIGHT_CLASS_FIELDS, HEAVY_CLASS_FIELDS } = createRequire(import.meta.url)('../backend/functions/class-light-read.cjs');

const PROJECT = 'fun-torah-tools-staging';
const DB = `https://${PROJECT}-default-rtdb.firebaseio.com`;
const FN = `https://us-central1-${PROJECT}.cloudfunctions.net/classPointerShareAuth`;
const WS = 'b3-2026';
const PROTECTED = new Set(['TEST-ALEF', 'TEST-BEIS', 'ET', 'WT']);
if (/b3-games/.test(DB + FN)) throw new Error('staging only');

const fail = m => { console.error('ERROR: ' + m); process.exit(1); };
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const cmd = args[0];
const boysFile = opt('boys', '');
if (!boysFile || !fs.existsSync(boysFile)) fail('give --boys <file made by staging-stability-boys.mjs>');
const data = JSON.parse(fs.readFileSync(boysFile, 'utf8'));
const CLASS = String(data.classId || '');
if (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || PROTECTED.has(CLASS)) fail('temporary TEST- class only');
const classPath = `b3Games/workspaces/${WS}/classes/${CLASS}`;
const ROOM = 'class-pointer-' + crypto.createHash('sha256').update('measure:' + CLASS).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');

let TOKEN = '';
const token = () => TOKEN ||= (process.env.ACCESS_TOKEN || execSync('gcloud auth application-default print-access-token', { encoding: 'utf8' }).trim());
const url = (p, q = '') => `${DB}/${p.split('/').filter(Boolean).map(encodeURIComponent).join('/')}.json?access_token=${encodeURIComponent(token())}${q}`;
const read = async p => { const r = await fetch(url(p)); if (!r.ok) throw new Error(`GET ${p} ${r.status}`); return r.json(); };
const patch = async (p, body) => { const r = await fetch(url(p), { method: 'PATCH', body: JSON.stringify(body) }); if (!r.ok) throw new Error(`PATCH ${p} ${r.status}`); };
const bytes = v => v === null || v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v));

async function guardMarker() {
  const marker = await read(classPath + '/tempTestClass');
  if (!marker) fail(CLASS + ' has no tempTestClass marker: refusing');
}

if (cmd === 'seed') {
  await guardMarker();
  const kb = Number(opt('kb', '316'));
  // Made-up saved words (studentVocabulary/<boy>/<word> like real ones) until the class record is about `kb` KB.
  const vocab = {};
  const ids = data.boys.map(b => b.id);
  let i = 0;
  const current = bytes(await read(classPath));
  while (bytes(vocab) + current < kb * 1024) {
    const boy = ids[i % ids.length];
    (vocab[boy] ||= {})['w' + String(i).padStart(5, '0')] = { word: 'מילה' + i, meaning: 'made-up test word number ' + i, savedAt: 1766000000000 + i, level: i % 5 };
    i += 1;
  }
  const now = Date.now();
  await patch(classPath, { studentVocabulary: vocab, classPointerSessions: { [ROOM]: { roomId: ROOM, createdAt: now, lastSeen: now, teacherUid: 'measure-fictional-teacher', studentScreenSharing: false } } });
  console.log(`seeded ${CLASS}: class record now ${Math.round(bytes(await read(classPath)) / 1024)} KB (${i} made-up words), lesson room ready`);
} else if (cmd === 'joins') {
  const rounds = Number(opt('rounds', '10'));
  let ok = 0, other = [];
  for (let r = 0; r < rounds; r++) {
    for (const boy of data.boys) {
      const res = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://fun-torah-tools-staging.web.app' },
        body: JSON.stringify({ action: 'joinIssue', room: ROOM, classId: CLASS, studentId: boy.id, pin: boy.passcode, peerId: 'measure' + crypto.randomBytes(6).toString('hex') }) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 200 && body.ok && /^[a-f0-9]{64}$/.test(body.token || '')) ok += 1; else other.push(res.status + ' ' + (body.error || ''));
    }
  }
  console.log(`joins: ${ok} of ${rounds * data.boys.length} succeeded` + (other.length ? '; others: ' + JSON.stringify(other.slice(0, 5)) : ''));
  if (other.length) process.exit(1);
} else if (cmd === 'size') {
  const cls = await read(classPath);
  const session = cls?.classPointerSessions?.[ROOM] ?? null;
  const before = bytes(cls) + bytes(session);
  const after = LIGHT_CLASS_FIELDS.filter(f => !HEAVY_CLASS_FIELDS.includes(f)).reduce((s, f) => s + bytes(cls?.[f]), 0) + bytes(session);
  console.log(JSON.stringify({ classId: CLASS, wholeClassKB: +(bytes(cls) / 1024).toFixed(1), beforePerJoinKB: +(before / 1024).toFixed(1), afterPerJoinKB: +(after / 1024).toFixed(1),
    heavyKB: Object.fromEntries(HEAVY_CLASS_FIELDS.map(f => [f, +(bytes(cls?.[f]) / 1024).toFixed(1)])) }));
} else if (cmd === 'profile') {
  const file = args[1];
  if (!file || !fs.existsSync(file)) fail('give the raw profile file');
  const joins = Number(opt('joins', '0'));
  let readBytes = 0, reads = 0; const byPath = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let row; try { row = JSON.parse(line); } catch { continue; }
    const name = row.name || '';
    if (!/(^|\.)(get|once|listen|realtime-read|rest-read)/i.test(name) && !/read/i.test(name)) continue;
    const paths = [].concat(row.path || [], row.pathString || []).map(p => Array.isArray(p) ? '/' + p.join('/') : String(p));
    const hit = paths.find(p => p.includes('/classes/' + CLASS));
    if (!hit) continue;
    const b = Number(row.bytes || 0); readBytes += b; reads += 1;
    const key = hit.replace(/.*\/classes\/[^/]+/, '') || '(whole class)';
    byPath[key] = (byPath[key] || 0) + b;
  }
  console.log(JSON.stringify({ classId: CLASS, reads, readKB: +(readBytes / 1024).toFixed(1), perJoinKB: joins ? +(readBytes / 1024 / joins).toFixed(1) : null,
    byPathKB: Object.fromEntries(Object.entries(byPath).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, +(v / 1024).toFixed(1)])) }));
} else {
  fail('use seed, joins, size or profile');
}
