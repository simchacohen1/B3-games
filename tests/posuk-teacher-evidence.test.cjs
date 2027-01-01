// Teacher-entered Posuk grades and teacher-attached recordings (issue #1589). All names are fictional.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const core = require('../backend/functions/posuk-teacher-evidence-core.cjs');

function fakeDb(initial){
  const root = structuredClone(initial), writes = [];
  const parts = p => p.split('/').filter(Boolean);
  const read = p => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), root);
  const write = (p, v) => {
    writes.push(p);
    const ks = parts(p); let o = root;
    ks.slice(0, -1).forEach(k => { if(o[k] == null) o[k] = {}; o = o[k]; });
    o[ks.at(-1)] = structuredClone(v);
  };
  const snap = v => ({ val: () => (v === undefined ? null : structuredClone(v)) });
  return { root, writes, ref: p => ({
    async get(){ return snap(read(p)); },
    async set(v){ write(p, v); },
    async update(v){ for(const [k, x] of Object.entries(v)) write(p + '/' + k, x); },
    async transaction(fn){
      await new Promise(setImmediate);
      const cur = read(p), next = fn(cur === undefined ? null : structuredClone(cur));
      if(next === undefined) return { committed: false, snapshot: snap(cur) };
      write(p, next);
      return { committed: true, snapshot: snap(read(p)) };
    }
  }) };
}

const WS = 'b3Games/workspaces/b3-2026';
function setup(){
  const members = ids => Object.fromEntries(ids.map(id => [id, { active: true }]));
  const cls = (name, ids) => ({ name, active: true, toolGrants: { 'posuk-practice-scroll': true }, members: members(ids) });
  // "both" is a boy in two classes; "other" is only in class beis.
  const db = fakeDb({
    b3Games: {
      workspaces: { 'b3-2026': { classes: { alef: cls('Alef', ['boyA', 'both']), beis: cls('Beis', ['other', 'both']) },
        teachers: { teacherAlef: { active: true, classIds: { alef: true } }, teacherBeis: { active: true, classIds: { beis: true } } } } },
      students: Object.fromEntries(['boyA', 'both', 'other'].map(id => [id, { profile: { name: id } }]))
    }
  });
  const stored = new Map();
  const saves = [], hooks = {};
  let failSaves = 0, probe = { seconds: 12, hasAudio: true, hasVideo: false }, clock = Date.parse('2026-12-28T15:00:00Z');
  const service = core.createTeacherEvidence({
    rtdb: db, now: () => clock++,
    probeAudio: async () => { await hooks.probe?.(); if(probe instanceof Error) throw probe; return probe; },
    files: {
      async save(path, data, meta){ await hooks.save?.(); if(failSaves){ failSaves--; throw new Error('network'); } saves.push(meta); stored.set(path, data); },
      async read(path){ await hooks.read?.(); return stored.get(path); }
    }
  });
  return { db, service, stored, saves, hooks, setProbe: p => { probe = p; }, failNextSave: () => { failSaves = 1; }, now: () => clock };
}

const alef = { uid: 'teacherAlef', role: 'teacher' };
const beis = { uid: 'teacherBeis', role: 'teacher' };
const owner = { uid: 'owner1', role: 'admin' };
const pick = { sefer: 'Bereishis', perek: 18, start: 1, end: 3 };
const wav = (fill = 0) => { const b = Buffer.alloc(64, fill); b.write('RIFF', 0); b.write('WAVE', 8); return b; };
const heard = (s, extra = {}) => s.service.addHeard({ actor: alef, classId: 'alef', studentId: 'boyA', requestId: 'r1', ...pick, grade: 8, ...extra });
const upload = (s, extra = {}) => s.service.addUpload({ actor: alef, classId: 'alef', studentId: 'boyA', requestId: 'u1', ...pick, data: wav(), ...extra });

test('a grade heard in class is saved without any recording or submission', async () => {
  const s = setup();
  const { record } = await heard(s, { note: ' read it <b>well</b> ' });
  assert.equal(record.label, 'Heard by teacher');
  assert.deepEqual([record.grade, record.hasAudio, record.sefer, record.perek, record.startPosuk, record.endPosuk], [8, false, 'Bereishis', 18, 1, 3]);
  assert.equal(record.note, 'read it bwell/b');
  assert.equal(record.heardOn, '2026-12-28');
  assert.equal(s.stored.size, 0);
});

test('nothing outside the teacher evidence area is ever written: no points, lock, submission, attempt or homework', async () => {
  const s = setup();
  const a = await heard(s, { grade: 10 });
  const b = await upload(s, { grade: 10 });
  await s.service.edit({ actor: alef, classId: 'alef', studentId: 'boyA', recordId: a.record.id, expectedVersion: 1, grade: 0 });
  await s.service.remove({ actor: alef, classId: 'alef', studentId: 'boyA', recordId: b.record.id, expectedVersion: 1 });
  assert.ok(s.db.writes.length > 0);
  assert.deepEqual(s.db.writes.filter(p => !p.startsWith('posukTeacherEvidence/')), []);
  const source = fs.readFileSync(require.resolve('../backend/functions/posuk-teacher-evidence-core.cjs'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /posukPractice\/|studentRewards|posuk-review-core/);
});

test('every action needs the chosen class, the teacher of it and a boy who is in it', async () => {
  const s = setup();
  await upload(s, { studentId: 'both' });
  const ids = { classId: 'alef', studentId: 'both', recordId: 'u1' };
  for(const call of [
    () => heard(s, { actor: beis }),                                     // not his class
    () => heard(s, { studentId: 'other' }),                             // boy not in this class
    () => heard(s, { classId: '' }),                                    // no class chosen: never the boy's first class
    () => s.service.list({ actor: beis, classId: 'alef', studentId: 'both' }),
    () => s.service.playback({ actor: beis, ...ids }),
    () => s.service.edit({ actor: beis, ...ids, expectedVersion: 1, grade: 3 }),
    () => s.service.remove({ actor: beis, ...ids, expectedVersion: 1 }),
    () => upload(s, { actor: beis, requestId: 'u2' })
  ]) await assert.rejects(call, e => e.code === 403);
  await assert.rejects(() => heard(s, { actor: null }), e => e.code === 401);
  await assert.rejects(() => heard(s, { actor: { uid: 'boyA', role: 'student' } }), e => e.code === 401);
  await assert.rejects(() => heard(s, { actor: owner, studentId: 'other' }), e => e.code === 403);
});

test('a boy in two classes: each class sees and opens only its own records', async () => {
  const s = setup();
  await upload(s, { studentId: 'both' });
  assert.equal((await s.service.list({ actor: beis, classId: 'beis', studentId: 'both' })).records.length, 0);
  await assert.rejects(() => s.service.playback({ actor: beis, classId: 'beis', studentId: 'both', recordId: 'u1' }), e => e.code === 404);
  assert.equal((await s.service.list({ actor: alef, classId: 'alef', studentId: 'both' })).records.length, 1);
});

test('access stops when the boy leaves the class or the class loses Posuk Practice', async () => {
  const s = setup();
  await upload(s);
  const play = () => s.service.playback({ actor: alef, classId: 'alef', studentId: 'boyA', recordId: 'u1' });
  const sound = await play();
  assert.deepEqual([sound.contentType, sound.data.equals(wav()), sound.url], ['audio/wav', true, undefined]);
  const cls = s.db.root.b3Games.workspaces['b3-2026'].classes.alef;
  cls.members.boyA.active = false;
  await assert.rejects(play, e => e.code === 403);
  cls.members.boyA.active = true; cls.toolGrants = {};
  await assert.rejects(play, e => e.code === 403);
});

test('an uploaded recording keeps no file name, hands out no path, and can be graded later', async () => {
  const s = setup();
  const { record } = await upload(s, { fileName: 'WhatsApp Audio from Mrs Example.opus' });
  assert.deepEqual([record.label, record.grade, record.hasAudio, record.seconds], ['Uploaded by teacher', null, true, 12]);
  assert.doesNotMatch(JSON.stringify([record, s.db.root.posukTeacherEvidence]), /WhatsApp|Example/);
  assert.equal(record.path, undefined); assert.equal(record.audio, undefined);
  assert.ok([...s.stored.keys()][0].startsWith('posukTeacherEvidence/alef/boyA/u1/'));
  const graded = await s.service.edit({ actor: alef, classId: 'alef', studentId: 'boyA', recordId: 'u1', expectedVersion: 1, grade: 7 });
  assert.equal(graded.record.grade, 7);
});

test('wrong type, damaged, video, too long and too large files are refused and nothing is kept', async () => {
  const s = setup();
  const refused = async (code, extra, probe) => {
    if(probe) s.setProbe(probe);
    await assert.rejects(() => upload(s, extra), e => e.code === code);
  };
  await refused(415, { data: Buffer.from('%PDF-1.7 not audio at all') });
  await refused(415, {}, new Error('cannot decode'));
  await refused(415, {}, { seconds: 5, hasAudio: true, hasVideo: true });
  await refused(415, {}, { seconds: 0, hasAudio: true, hasVideo: false });
  await refused(413, {}, { seconds: 16 * 60, hasAudio: true, hasVideo: false });
  await refused(413, { data: Buffer.alloc(core.MAX_AUDIO_BYTES + 1) });
  await refused(400, { data: Buffer.alloc(0) });
  assert.equal(s.stored.size, 0);
  assert.equal(s.db.root.posukTeacherEvidence, undefined);
});

test('the file types teachers have are recognised by their first bytes', () => {
  const head = (...pieces) => Buffer.concat([...pieces.map(p => Buffer.from(p)), Buffer.alloc(16)]);
  assert.equal(core.sniffAudio(head([0, 0, 0, 24], 'ftypM4A ')).ext, 'm4a');
  assert.equal(core.sniffAudio(head('OggS')).ext, 'ogg');       // WhatsApp voice notes (.opus)
  assert.equal(core.sniffAudio(head('ID3')).ext, 'mp3');
  assert.equal(core.sniffAudio(head([0xff, 0xfb])).ext, 'mp3');
  assert.equal(core.sniffAudio(head([0x1a, 0x45, 0xdf, 0xa3])).ext, 'webm');
  assert.equal(core.sniffAudio(wav()).ext, 'wav');
  assert.equal(core.sniffAudio(head([0xff, 0xd8, 0xff, 0xe0])), null);   // a photo
});

test('a failed upload can be retried, and repeats never make a second record', async () => {
  const s = setup();
  s.failNextSave();
  await assert.rejects(() => upload(s), /network/);
  const listed = () => s.service.list({ actor: alef, classId: 'alef', studentId: 'boyA' });
  assert.equal((await listed()).records[0].hasAudio, false);
  assert.equal((await upload(s)).record.hasAudio, true);
  assert.equal((await upload(s)).duplicate, true);
  assert.equal((await upload(s, { requestId: 'u9' })).record.id, 'u1');          // same file picked again
  assert.equal((await listed()).records.length, 1);
  await assert.rejects(() => upload(s, { data: wav(1) }), e => e.code === 409);  // same request, another file
  assert.equal(s.stored.size, 1);
});

test('a double tap on a heard grade is one record', async () => {
  const s = setup();
  const [first, second] = [await heard(s), await heard(s)];
  assert.equal(second.duplicate, true);
  assert.equal(first.record.id, second.record.id);
  assert.equal(s.db.root.posukTeacherEvidence.records.alef.boyA.r1.history.length, 1);
});

test('edits and removal keep a history, and a stale page cannot overwrite a newer grade', async () => {
  const s = setup();
  await heard(s);
  const ids = { actor: alef, classId: 'alef', studentId: 'boyA', recordId: 'r1' };
  await s.service.edit({ ...ids, expectedVersion: 1, grade: 9 });
  await assert.rejects(() => s.service.edit({ ...ids, expectedVersion: 1, grade: 2 }), e => e.code === 409);
  await assert.rejects(() => s.service.edit({ ...ids, expectedVersion: 2, grade: null }), /0 to 10/);
  await s.service.remove({ ...ids, expectedVersion: 2 });
  assert.equal((await s.service.list({ actor: alef, classId: 'alef', studentId: 'boyA' })).records.length, 0);
  const kept = s.db.root.posukTeacherEvidence.records.alef.boyA.r1;
  assert.equal(kept.grade, 9);
  const log = kept.history;   // the refused stale edit left no line
  assert.deepEqual(log.map(e => e.action), ['create', 'edit', 'remove']);
  assert.deepEqual([log[1].before.grade, log[1].after.grade, log[1].by], [8, 9, 'teacherAlef']);
});

test('bad grades, pesukim and dates are refused', async () => {
  const s = setup();
  for(const extra of [{ grade: 11 }, { grade: 7.5 }, { grade: null }, { grade: true }, { sefer: 'Iyov' }, { perek: 51 },
    { start: 4, end: 2 }, { perek: 1, start: 89 }, { perek: 1, start: 30, end: 32 }, { sefer: 'Devarim', perek: 35 }, { heardOn: '2026-12-29' }, { heardOn: '2026-02-30' }, { requestId: '../x' }])
    await assert.rejects(() => heard(s, extra), e => e.code === 400, JSON.stringify(extra));
});

const listAlef = s => s.service.list({ actor: alef, classId: 'alef', studentId: 'boyA' });
const stored = s => Object.values(s.db.root.posukTeacherEvidence.records.alef.boyA);
const u1 = { actor: alef, classId: 'alef', studentId: 'boyA', recordId: 'u1' };
const gate = () => { let open; const wait = new Promise(r => { open = r; }); return { open, wait }; };

test('pesukim are checked against the real length of each perek', () => {
  const chazara = require('../chazara-cycle/cycle-core.js');
  for(const [sefer, counts] of Object.entries(core.PESUKIM)){
    counts.forEach((n, i) => assert.equal(chazara.pesukimIn(sefer, i + 1), n, `${sefer} ${i + 1}`));
    assert.equal(chazara.pesukimIn(sefer, counts.length + 1), 0);
  }
  assert.equal(core.cleanSelection({ sefer: 'Bamidbar', perek: 7, start: 89 }).endPosuk, 89);
  assert.equal(core.cleanSelection({ sefer: 'Bereishis', perek: 1, start: 31 }).startPosuk, 31);
  assert.throws(() => core.cleanSelection({ sefer: 'Bereishis', perek: 1, start: 32 }), /has 31 pesukim/);
});

test('a retry must match the first request exactly; a later edit does not turn it into a conflict', async () => {
  const s = setup();
  await heard(s, { note: 'a', heardOn: '2026-12-27' });
  for(const change of [{ grade: 9 }, { note: 'b' }, { heardOn: '2026-12-26' }, { heardOn: undefined }, { end: 4 }, { actor: owner }])
    await assert.rejects(() => heard(s, { note: 'a', heardOn: '2026-12-27', ...change }), e => e.code === 409, JSON.stringify(change));
  await s.service.edit({ ...u1, recordId: 'r1', expectedVersion: 1, grade: 3, note: 'changed' });
  const again = await heard(s, { note: 'a', heardOn: '2026-12-27' });
  assert.deepEqual([again.duplicate, again.record.grade, again.record.note], [true, 3, 'changed']);
  await s.service.remove({ ...u1, recordId: 'r1', expectedVersion: 2 });
  await assert.rejects(() => heard(s, { note: 'a', heardOn: '2026-12-27' }), e => e.code === 409);
});

test('two uploads of the same file at the same moment make one record', async () => {
  const s = setup();
  const results = await Promise.all([upload(s), upload(s, { requestId: 'u2' })]);
  assert.equal(stored(s).length, 1);
  assert.equal(s.stored.size, 1);
  assert.equal(results[0].record.id, results[1].record.id);
  assert.deepEqual(results.map(r => r.duplicate).sort(), [false, true]);
  await assert.rejects(() => upload(s, { requestId: 'u3', grade: 4 }), e => e.code === 409);   // same file, other details
});

test('after a failed upload, picking the file again finishes the same record', async () => {
  const s = setup();
  s.failNextSave();
  await assert.rejects(() => upload(s), /network/);
  const retry = await upload(s, { requestId: 'fresh' });          // page reloaded, so a new request id
  assert.deepEqual([retry.record.id, retry.record.hasAudio, stored(s).length], ['u1', true, 1]);
});

test('removing while the file is still saving stays removed', async () => {
  const s = setup();
  const reached = gate(), release = gate();
  s.hooks.save = async () => { reached.open(); await release.wait; };
  const pending = upload(s);
  await reached.wait;
  await s.service.remove({ ...u1, expectedVersion: 1 });
  release.open();
  await assert.rejects(pending, e => e.code === 409);
  assert.equal((await listAlef(s)).records.length, 0);
  await assert.rejects(() => s.service.playback(u1), e => e.code === 404);
  s.hooks.save = null;
  await assert.rejects(() => upload(s), e => e.code === 409);
  assert.equal((await upload(s, { requestId: 'again' })).record.hasAudio, true);
});

test('access taken away during a slow step is noticed before anything is saved or played', async () => {
  const revocations = [
    root => { root.b3Games.workspaces['b3-2026'].classes.alef.members.boyA.active = false; },
    root => { root.b3Games.workspaces['b3-2026'].teachers.teacherAlef.classIds.alef = false; },
    root => { root.b3Games.workspaces['b3-2026'].teachers.teacherAlef.active = false; }
  ];
  for(const revoke of revocations){
    let s = setup();
    s.hooks.probe = () => revoke(s.db.root);
    await assert.rejects(() => upload(s), e => e.code === 403);
    assert.equal(s.db.root.posukTeacherEvidence, undefined);
    assert.equal(s.stored.size, 0);

    s = setup();
    s.hooks.save = () => revoke(s.db.root);
    await assert.rejects(() => upload(s), e => e.code === 403);
    assert.equal(stored(s)[0].state, 'uploading');                // never became playable

    s = setup();
    await upload(s);
    s.hooks.read = () => revoke(s.db.root);
    await assert.rejects(() => s.service.playback(u1), e => e.code === 403);
  }
});

test('removal during playback sends nothing, and recordings are never public or cached', async () => {
  const s = setup();
  await upload(s);
  assert.equal(s.saves[0].cacheControl, 'private, no-store');
  const sound = await s.service.playback(u1);
  assert.equal(sound.headers['Cache-Control'], 'private, no-store');
  assert.equal(sound.headers['X-Content-Type-Options'], 'nosniff');
  s.hooks.read = () => s.service.remove({ ...u1, expectedVersion: 1 });
  await assert.rejects(() => s.service.playback(u1), e => e.code === 404);
  const source = fs.readFileSync(require.resolve('../backend/functions/posuk-teacher-evidence-core.cjs'), 'utf8');
  assert.doesNotMatch(source, /getSignedUrl|getDownloadURL|makePublic|firebaseStorageDownloadTokens|publicRead/);
});

test('the draft is not connected to any live function or page', () => {
  for(const file of ['backend/functions/index.js', 'record_pesukim/teacher.html', 'record_pesukim/student.html'])
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /posuk-teacher-evidence/);
});
