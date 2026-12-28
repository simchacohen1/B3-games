'use strict';
// Posuk Practice: what a TEACHER records about a boy's reading (issue #1589).
//
//   heard  : the teacher heard the boy read in class and enters a grade. No recording.
//   upload : the teacher attaches an audio file he already has, and may grade it now or later.
//
// This is deliberately NOT a student submission. Nothing here reads or writes
// posukPractice/* or studentRewards/*: no points, no charge or refund, no gold lock,
// no redo, no homework tick and no change to the weekly marks. Those only change if
// the owner approves it separately.
//
// NOT WIRED UP YET: no Cloud Function exports this file (docs/POSUK-TEACHER-EVIDENCE-PLAN.md).
//
// Every call names one class. The teacher must have that class and the boy must be an
// active member of it, on every create, read, edit, upload and playback. Records and
// audio are stored under the class id, so a boy in two classes keeps them apart.

const crypto = require('node:crypto');
const teacherClassScope = require('./teacher-class-scope.js');

const ROOT = 'posukTeacherEvidence';
const TOOL = 'posuk-practice-scroll';
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;   // under the 32 MB request limit of a Cloud Function
const MAX_AUDIO_SECONDS = 15 * 60;
const MAX_RANGE = 40;
const MAX_PASUK = 89;                       // the longest perek in Chumash (Bamidbar 7)
const PERAKIM = Object.freeze({ Bereishis: 50, Shemos: 40, Vayikra: 27, Bamidbar: 36, Devarim: 34 });
const NOTE_MAX = 300;
const LABELS = Object.freeze({ heard: 'Heard by teacher', upload: 'Uploaded by teacher' });

const fail = (message, code = 400) => { throw Object.assign(new Error(message), { code }); };
const validKey = teacherClassScope.validKey;
const cleanNote = text => [...String(text == null ? '' : text)].filter(c => c >= ' ' && c !== '<' && c !== '>').join('').trim().slice(0, NOTE_MAX);
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
const nyDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(ms));

// The file's own first bytes decide the type. The name and the browser's content type are not trusted.
function sniffAudio(buf){
  if(!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const text = (from, to) => buf.toString('latin1', from, to);
  if(text(4, 8) === 'ftyp') return { ext: 'm4a', contentType: 'audio/mp4' };
  if(text(0, 4) === 'OggS') return { ext: 'ogg', contentType: 'audio/ogg' };
  if(text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return { ext: 'wav', contentType: 'audio/wav' };
  if(buf.readUInt32BE(0) === 0x1a45dfa3) return { ext: 'webm', contentType: 'audio/webm' };
  // MP3: an ID3 tag, or an MPEG audio Layer III frame header.
  if(text(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) === 0x02)) return { ext: 'mp3', contentType: 'audio/mpeg' };
  return null;
}

function cleanSelection({ sefer, perek, start, end }){
  if(!Object.hasOwn(PERAKIM, sefer)) fail('Choose a Chumash.');
  const p = Number(perek), a = Number(start), b = Number(end ?? start);
  if(!Number.isInteger(p) || p < 1 || p > PERAKIM[sefer]) fail('Choose a perek of ' + sefer + '.');
  if(!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > MAX_PASUK) fail('Choose a pasuk or a range of pesukim.');
  if(b - a + 1 > MAX_RANGE) fail('A range can have at most ' + MAX_RANGE + ' pesukim.');
  return { sefer, perek: p, startPosuk: a, endPosuk: b };
}

function cleanGrade(value, required){
  if(value === null || value === undefined || value === ''){
    if(required) fail('Pick a grade from 0 to 10.');
    return null;
  }
  const n = Number(value);
  if(!(typeof value === 'number' || typeof value === 'string') || !Number.isInteger(n) || n < 0 || n > 10) fail('Pick a grade from 0 to 10.');
  return n;
}

// deps:
//   rtdb       Realtime Database (Admin)
//   files      { save(path, buffer, contentType), read(path) -> buffer } on the private bucket
//   probeAudio (buffer, ext) -> { seconds, hasAudio, hasVideo }; decodes the file (ffmpeg in the function)
function createTeacherEvidence({ rtdb, files, probeAudio, now = () => Date.now() }){
  const get = async path => (await rtdb.ref(path).get()).val();
  const recordsPath = (classId, studentId) => `${ROOT}/records/${classId}/${studentId}`;

  // actor: { uid, role: 'admin'|'teacher', classIds } from the verified Google sign-in, never from the request body.
  async function authorize(actor, classId, studentId){
    if(!actor || !validKey(actor.uid) || !['admin', 'teacher'].includes(actor.role)) fail('Teacher sign-in required.', 401);
    if(!validKey(classId)) fail('Choose a class.', 403);
    if(!validKey(studentId)) fail('Choose a student.');
    const scope = await teacherClassScope.roster(get, { authorized: true, role: actor.role, classIds: actor.classIds }, classId, TOOL);
    if(!Object.hasOwn(scope.students, studentId)) fail('This student is not in the selected class.', 403);
  }

  function newRecord({ actor, classId, studentId, id, source, selection, heardOn, note, grade }){
    const t = now(), day = heardOn == null || heardOn === '' ? nyDay(t) : String(heardOn);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) fail('Choose the date.');
    if(day > nyDay(t)) fail('The date cannot be in the future.');
    return { id, classId, studentId, source, ...selection, heardOn: day, note: cleanNote(note), grade,
      createdAt: t, createdBy: actor.uid, gradedAt: grade === null ? null : t, gradedBy: grade === null ? null : actor.uid, version: 1,
      // The history lives in the record, so a change and its history line are one write.
      history: [{ action: 'create', by: actor.uid, at: t, after: { grade } }] };
  }

  // The same request sent twice (double tap, lost reply, retry) is one record.
  const sameRequest = (old, rec) => ['source', 'sefer', 'perek', 'startPosuk', 'endPosuk'].every(k => old[k] === rec[k]);

  async function claim(rec){
    const ref = rtdb.ref(`${recordsPath(rec.classId, rec.studentId)}/${rec.id}`);
    const tx = await ref.transaction(cur => cur ? undefined : rec);
    if(tx.committed) return { ref, saved: rec, created: true };
    const old = (await ref.get()).val();
    if(!old) fail('Could not save. Please try again.', 409);
    if(!sameRequest(old, rec) || (old.audio?.sha256 || '') !== (rec.audio?.sha256 || '')) fail('This was already saved with different details.', 409);
    return { ref, saved: old, created: false };
  }

  async function addHeard({ actor, classId, studentId, requestId, sefer, perek, start, end, grade, heardOn, note }){
    await authorize(actor, classId, studentId);
    if(!validKey(requestId)) fail('Missing request id.');
    const rec = newRecord({ actor, classId, studentId, id: requestId, source: 'heard',
      selection: cleanSelection({ sefer, perek, start, end }), heardOn, note, grade: cleanGrade(grade, true) });
    const { saved, created } = await claim({ ...rec, state: 'ready' });
    return { ok: true, duplicate: !created, record: view(saved) };
  }

  async function addUpload({ actor, classId, studentId, requestId, sefer, perek, start, end, grade, heardOn, note, data }){
    await authorize(actor, classId, studentId);
    if(!validKey(requestId)) fail('Missing request id.');
    if(!Buffer.isBuffer(data) || !data.length) fail('Choose an audio file.');
    if(data.length > MAX_AUDIO_BYTES) fail('The file is too large (15 MB at most).', 413);
    const selection = cleanSelection({ sefer, perek, start, end }), score = cleanGrade(grade, false);
    const type = sniffAudio(data);
    if(!type) fail('This is not an audio file the site can play (M4A, MP3, OGG, WebM or WAV).', 415);
    let probe;
    try{ probe = await probeAudio(data, type.ext); }
    catch{ fail('The audio file is damaged and could not be read.', 415); }
    if(!probe || probe.hasVideo || !probe.hasAudio) fail('Choose a file with sound only, not a video.', 415);
    if(!(probe.seconds > 0)) fail('The audio file is empty.', 415);
    if(probe.seconds > MAX_AUDIO_SECONDS) fail('The recording is too long (15 minutes at most).', 413);

    const hash = sha256(data);
    // The same file already attached to the same pesukim of this boy: hand back that record.
    const existing = Object.values((await get(recordsPath(classId, studentId))) || {}).find(r =>
      r && r.id !== requestId && !r.removedAt && r.state === 'ready' && r.audio?.sha256 === hash &&
      sameRequest(r, { source: 'upload', ...selection }));
    if(existing) return { ok: true, duplicate: true, record: view(existing) };

    const path = `${ROOT}/${classId}/${studentId}/${requestId}/${hash.slice(0, 16)}.${type.ext}`;
    const rec = newRecord({ actor, classId, studentId, id: requestId, source: 'upload', selection, heardOn, note, grade: score });
    // The original file name is not kept: it often carries a contact name or phone number.
    const { ref, saved } = await claim({ ...rec, state: 'uploading',
      audio: { path, sha256: hash, bytes: data.length, seconds: Math.round(probe.seconds), contentType: type.contentType } });
    if(saved.removedAt) fail('This recording was removed.', 409);
    if(saved.state === 'ready') return { ok: true, duplicate: true, record: view(saved) };
    // A first try, or a retry after the file did not finish saving.
    await files.save(saved.audio.path, data, saved.audio.contentType);
    await ref.update({ state: 'ready' });
    return { ok: true, duplicate: false, record: view({ ...saved, state: 'ready' }) };
  }

  async function load(actor, classId, studentId, recordId){
    await authorize(actor, classId, studentId);
    if(!validKey(recordId)) fail('Missing record.');
    const ref = rtdb.ref(`${recordsPath(classId, studentId)}/${recordId}`), rec = (await ref.get()).val();
    // A record of another class is simply not found here.
    if(!rec || rec.removedAt) fail('Not found.', 404);
    return { ref, rec };
  }

  // Applies a change only if nobody else changed the record since the teacher saw it.
  async function change(actor, ref, rec, expectedVersion, action, patch){
    const conflict = () => fail('This was changed somewhere else. Refresh and try again.', 409);
    if(Number(expectedVersion) !== rec.version) conflict();
    const before = {}, after = {};
    for(const key of ['grade', 'note', 'heardOn', 'removedAt']) if(key in patch && patch[key] !== rec[key]){
      before[key] = rec[key] ?? null; after[key] = patch[key];
    }
    if(!Object.keys(after).length) return rec;
    const entry = { action, by: actor.uid, at: now(), before, after };
    const tx = await ref.transaction(cur => {
      if(cur === null) return null;
      return cur.version === rec.version && !cur.removedAt ? { ...cur, ...patch, version: rec.version + 1, history: [...(cur.history || []), entry] } : undefined;
    });
    if(!tx.committed || !tx.snapshot.val()) conflict();
    return tx.snapshot.val();
  }

  async function edit({ actor, classId, studentId, recordId, expectedVersion, grade, note }){
    const { ref, rec } = await load(actor, classId, studentId, recordId);
    if(rec.state !== 'ready') fail('The upload did not finish. Attach the file again.', 409);
    const patch = {};
    if(grade !== undefined){
      // A grade entered by hand can be changed, not emptied. An upload can go back to "not graded".
      patch.grade = cleanGrade(grade, rec.source === 'heard');
      if(patch.grade !== rec.grade){
        patch.gradedAt = patch.grade === null ? null : now();
        patch.gradedBy = patch.grade === null ? null : actor.uid;
      }
    }
    if(note !== undefined) patch.note = cleanNote(note);
    return { ok: true, record: view(await change(actor, ref, rec, expectedVersion, 'edit', patch)) };
  }

  // Hidden from every list and no longer playable. The record, file and history are kept.
  async function remove({ actor, classId, studentId, recordId, expectedVersion }){
    const { ref, rec } = await load(actor, classId, studentId, recordId);
    await change(actor, ref, rec, expectedVersion, 'remove', { removedAt: now(), removedBy: actor.uid });
    return { ok: true };
  }

  async function list({ actor, classId, studentId }){
    await authorize(actor, classId, studentId);
    const rows = Object.values((await get(recordsPath(classId, studentId))) || {}).filter(r => r && !r.removedAt);
    rows.sort((a, b) => String(b.heardOn).localeCompare(String(a.heardOn)) || b.createdAt - a.createdAt);
    return { ok: true, records: rows.map(view) };
  }

  // The sound itself, sent only after the same checks. No link is ever made, so there is nothing to forward.
  async function playback({ actor, classId, studentId, recordId }){
    const { rec } = await load(actor, classId, studentId, recordId);
    if(!rec.audio || rec.state !== 'ready') fail('There is no recording here.', 404);
    return { ok: true, contentType: rec.audio.contentType, data: await files.read(rec.audio.path) };
  }

  // What a page gets back: never the storage path or the file's hash.
  function view(r){
    return { id: r.id, classId: r.classId, studentId: r.studentId, source: r.source, label: LABELS[r.source],
      sefer: r.sefer, perek: r.perek, startPosuk: r.startPosuk, endPosuk: r.endPosuk, heardOn: r.heardOn,
      grade: r.grade ?? null, note: r.note || '', state: r.state, version: r.version, createdAt: r.createdAt,
      gradedAt: r.gradedAt ?? null,
      history: (r.history || []).map(({ action, at, before, after }) => ({ action, at, before: before || null, after: after || null })), hasAudio: !!r.audio && r.state === 'ready', seconds: r.audio?.seconds ?? null };
  }

  return { addHeard, addUpload, edit, remove, list, playback };
}

module.exports = { createTeacherEvidence, sniffAudio, cleanSelection, ROOT, LABELS, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, PERAKIM };
