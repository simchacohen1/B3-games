'use strict';
// A PDF or picture the TEACHER puts on one assignment, for the boys to work on (a worksheet, a page to read, a diagram).
// The bytes live in Cloud Storage, written and read only through the homework service with the Admin SDK
// (no client Storage or database rules cover them), at
//   homeworkAttachments/<classId>/<assignmentId>/<fileId>
// The assignment definition keeps only a short list: attachments: [{ id, name, type, size, createdAt }].
// Allowed: JPG, PNG, WebP pictures and PDF files, up to 4 MB each (the same check as a boy's own files,
// homework-files-core.cjs), 5 per assignment. Only the teacher who made the assignment adds or removes them;
// every teacher of the class and every boy the assignment is for can open them.
// This file is copied unchanged into homework-staging/ (a test keeps them equal).

const HF = require('./homework-files-core.cjs');

const ATTACH_MAX = 5;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };

const attachmentPath = (classId, aid, fileId) => 'homeworkAttachments/' + classId + '/' + aid + '/' + fileId;
const listOf = def => (Array.isArray(def && def.attachments) ? def.attachments.filter(f => f && ID.test(String(f.id))) : []);
// What teachers and boys see: the list only, never the bytes.
const publicAttachments = def => listOf(def).map(f => ({ id: f.id, name: f.name || '', type: f.type || '', size: Number(f.size) || 0, createdAt: f.createdAt || null }));

// where = { defPath, classId, aid }. The teacher adds one file to his assignment.
async function addAttachment(store, where, body, now, newId) {
  if (!store.putFile) fail(503, 'Adding a PDF or picture is not available yet.');
  const { data, mime } = HF.decodeFile(body.dataURL);
  const before = listOf(await store.get(where.defPath));
  if (before.length >= ATTACH_MAX) fail(429, 'An assignment can have up to ' + ATTACH_MAX + ' PDFs or pictures. Remove one to add another.');
  const id = 'a' + String(newId()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30);
  if (!ID.test(id)) fail(500, 'Could not add the file.');
  const file = { id, name: HF.cleanName(body.name, mime, before.length + 1), type: mime, size: data.length, createdAt: now };
  const fp = attachmentPath(where.classId, where.aid, id);
  // The file first, so the assignment never lists a file that is not there.
  await store.putFile(fp, data, mime);
  let problem = null;
  const tx = await store.tx(where.defPath, cur => {
    if (!cur) { problem = [404, 'That assignment was not found.']; return undefined; }
    const list = listOf(cur);
    if (list.length >= ATTACH_MAX) { problem = [429, 'An assignment can have up to ' + ATTACH_MAX + ' PDFs or pictures. Remove one to add another.']; return undefined; }
    return { ...cur, attachments: [...list, file], updatedAt: now };
  });
  if (problem || !tx || tx.committed === false) {
    if (store.deleteFile) await store.deleteFile(fp).catch(() => {});
    if (problem) fail(problem[0], problem[1]);
    fail(409, 'The file could not be saved. Please try again.');
  }
  return { ok: true, attachment: { id: file.id, name: file.name, type: file.type, size: file.size, createdAt: file.createdAt } };
}

async function removeAttachment(store, where, body, now) {
  const fileId = body.fileId;
  if (typeof fileId !== 'string' || !ID.test(fileId)) fail(404, 'That file is no longer there.');
  let problem = null;
  const tx = await store.tx(where.defPath, cur => {
    if (!cur) { problem = [404, 'That assignment was not found.']; return undefined; }
    const list = listOf(cur);
    if (!list.some(f => f.id === fileId)) { problem = [404, 'That file is no longer there.']; return undefined; }
    return { ...cur, attachments: list.filter(f => f.id !== fileId), updatedAt: now };
  });
  if (problem) fail(problem[0], problem[1]);
  if (!tx || tx.committed === false) fail(409, 'The file could not be removed. Please try again.');
  if (store.deleteFile) await store.deleteFile(attachmentPath(where.classId, where.aid, fileId)).catch(() => {});
  return { ok: true };
}

// def is the assignment the caller is already allowed to see.
async function readAttachment(store, where, def, body) {
  const fileId = body.fileId;
  if (typeof fileId !== 'string' || !ID.test(fileId)) fail(404, 'That file is no longer there.');
  const meta = listOf(def).find(f => f.id === fileId);
  if (!meta || !store.getFile) fail(404, 'That file is no longer there.');
  const file = await store.getFile(attachmentPath(where.classId, where.aid, fileId));
  if (!file) fail(404, 'That file is no longer there.');
  const type = HF.FILE_TYPES.includes(file.contentType) ? file.contentType : meta.type;
  return { ok: true, name: meta.name, type, dataURL: 'data:' + type + ';base64,' + Buffer.from(file.data).toString('base64') };
}

// When an assignment is deleted, its files go too.
async function deleteAllAttachments(store, def, classId, aid) {
  if (!store.deleteFile) return;
  for (const f of listOf(def)) await store.deleteFile(attachmentPath(classId, aid, f.id)).catch(() => {});
}

module.exports = { ATTACH_MAX, attachmentPath, publicAttachments, addAttachment, removeAttachment, readAttachment, deleteAllAttachments };
