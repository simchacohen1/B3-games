'use strict';
// Fictional students and classes only. A PDF or picture the TEACHER puts on an assignment for the boys to work on:
// the teacher who made it adds and removes them; the boys it is for (and the class's teachers) open them; nobody else;
// limits on type, size and count; files go when the assignment is deleted. Live and staging copies behave the same.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { seed, students, teachers, makeStore } = require('./fixtures/synthetic-class.cjs');
const HA = require('../backend/functions/homework-attachments-core.cjs');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const cores = {
  live: require('../backend/functions/homework-core.cjs').homeworkApi,
  staging: require('../backend/functions/homework-staging/homework-core.cjs').homeworkApi
};
const base = c => 'assignmentCenter/workspaces/b3-2026/classes/' + c;
const JPG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(200, 7)]).toString('base64');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%fake worksheet\n').toString('base64');
const FAKE_PDF = 'data:application/pdf;base64,' + Buffer.from('<html>not a pdf</html>').toString('base64');

function storeWithFiles() {
  const store = makeStore(seed()), types = new Map();
  const put = store.putFile;
  store.putFile = async (p, buf, type) => { types.set(p, type); await put(p, buf); };
  store.getFile = async p => store.files.has(p) ? { data: store.files.get(p), contentType: types.get(p) } : null;
  store.deleteFile = async p => { store.files.delete(p); };
  return store;
}

for (const [name, homeworkApi] of Object.entries(cores)) {
  let n = 0;
  const newId = () => 'id' + (++n);
  const teacher = (store, who, classId, body, now = 1000) => homeworkApi(store, teachers[who], { classId, ...body }, now, newId);
  const student = (store, who, body, now = 1000) => homeworkApi(store, {}, { ...students[who], ...body }, now, newId);
  // The page's order: saved as a draft, the files added, then sent.
  async function withWorksheet(store, studentIds) {
    const { id } = await teacher(store, 'a', 'synth-a', { action: 'create', type: 'other', title: 'Worksheet', details: 'Fill it in',
      items: [{ type: 'other', details: {}, note: 'Worksheet' }], autoDone: true, publishNow: false, ...(studentIds ? { studentIds } : {}) }, 1000);
    const added = await teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'Perek 3 worksheet.pdf', dataURL: PDF }, 1100);
    await teacher(store, 'a', 'synth-a', { action: 'publish', assignmentId: id }, 1200);
    return { id, file: added.attachment };
  }

  test(name + ': the teacher adds a PDF; boys it is for see it and open it; the teacher list shows it', async () => {
    const store = storeWithFiles();
    const { id, file } = await withWorksheet(store);
    assert.equal(file.name, 'Perek 3 worksheet.pdf');
    assert.equal(file.type, 'application/pdf');
    assert.ok(store.files.has(HA.attachmentPath('synth-a', id, file.id)), 'stored in Cloud Storage, not the database');
    const def = await store.get(base('synth-a') + '/definitions/' + id);
    assert.equal(JSON.stringify(def).includes('base64'), false, 'the assignment keeps only the list');
    const mine = (await student(store, 'a1', { action: 'studentList' }, 1300)).assignments.find(a => a.id === id);
    assert.deepEqual(mine.attachments.map(f => f.name), ['Perek 3 worksheet.pdf']);
    const opened = await student(store, 'a1', { action: 'attachmentRead', assignmentId: id, fileId: file.id }, 1300);
    assert.equal(opened.dataURL, PDF);
    const row = (await teacher(store, 'a', 'synth-a', { action: 'teacherList' }, 1300)).assignments.find(a => a.id === id);
    assert.equal(row.attachments.length, 1);
    const t = await teacher(store, 'both', 'synth-a', { action: 'attachmentRead', assignmentId: id, fileId: file.id }, 1300);
    assert.equal(t.dataURL, PDF, 'another teacher of the class can open it');
  });

  test(name + ': a boy can write on it and send the page back as his own photo', async () => {
    const store = storeWithFiles();
    const { id } = await withWorksheet(store);
    const sent = await student(store, 'a1', { action: 'fileAdd', assignmentId: id, name: 'Perek 3 worksheet (my work).jpg', dataURL: JPG }, 1400);
    assert.equal(sent.file.name, 'Perek 3 worksheet (my work).jpg');
    const row = (await teacher(store, 'a', 'synth-a', { action: 'teacherList' }, 1500)).assignments.find(a => a.id === id);
    assert.equal(row.students.synthA1.files.length, 1, 'his teacher sees it where she checks photos');
  });

  test(name + ': nobody else opens it: another class, a boy it is not for, before it is sent, a wrong file id', async () => {
    const store = storeWithFiles();
    const { id, file } = await withWorksheet(store, ['synthA1']);
    await assert.rejects(student(store, 'a2', { action: 'attachmentRead', assignmentId: id, fileId: file.id }, 1300), { code: 404 });
    await assert.rejects(student(store, 'b1', { action: 'attachmentRead', assignmentId: id, fileId: file.id }, 1300), { code: 404 });
    await assert.rejects(teacher(store, 'b', 'synth-a', { action: 'attachmentRead', assignmentId: id, fileId: file.id }, 1300), { code: 403 });
    await assert.rejects(student(store, 'a1', { action: 'attachmentRead', assignmentId: id, fileId: 'nope' }, 1300), { code: 404 });
    // A draft: the boys do not see it at all.
    const draft = await teacher(store, 'a', 'synth-a', { action: 'create', type: 'other', title: 'Later', details: '', publishNow: false }, 2000);
    const f2 = await teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: draft.id, name: 'later.jpg', dataURL: JPG }, 2001);
    await assert.rejects(student(store, 'a1', { action: 'attachmentRead', assignmentId: draft.id, fileId: f2.attachment.id }, 2002), { code: 404 });
  });

  test(name + ': only the teacher who made it adds or removes; boys can not', async () => {
    const store = storeWithFiles();
    const { id, file } = await withWorksheet(store);
    await assert.rejects(teacher(store, 'both', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'x.jpg', dataURL: JPG }, 1300), { code: 403 });
    await assert.rejects(teacher(store, 'both', 'synth-a', { action: 'attachmentRemove', assignmentId: id, fileId: file.id }, 1300), { code: 403 });
    await assert.rejects(student(store, 'a1', { action: 'attachmentAdd', assignmentId: id, name: 'x.jpg', dataURL: JPG }, 1300));
    await teacher(store, 'a', 'synth-a', { action: 'attachmentRemove', assignmentId: id, fileId: file.id }, 1400);
    assert.equal(store.files.has(HA.attachmentPath('synth-a', id, file.id)), false, 'the stored file goes too');
    const mine = (await student(store, 'a1', { action: 'studentList' }, 1500)).assignments.find(a => a.id === id);
    assert.deepEqual(mine.attachments, []);
  });

  test(name + ': limits: real PDF or picture only, ' + HA.ATTACH_MAX + ' at most', async () => {
    const store = storeWithFiles();
    const { id } = await withWorksheet(store);
    await assert.rejects(teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'x.pdf', dataURL: FAKE_PDF }, 1300), { code: 400 });
    await assert.rejects(teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'x.txt', dataURL: 'data:text/plain;base64,aGk=' }, 1300), { code: 400 });
    for (let i = 1; i < HA.ATTACH_MAX; i++) await teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'p' + i + '.jpg', dataURL: JPG }, 1300 + i);
    await assert.rejects(teacher(store, 'a', 'synth-a', { action: 'attachmentAdd', assignmentId: id, name: 'one too many.jpg', dataURL: JPG }, 1400), { code: 429 });
    const def = await store.get(base('synth-a') + '/definitions/' + id);
    assert.equal(def.attachments.length, HA.ATTACH_MAX);
  });

  test(name + ': deleting the assignment for good removes its files; editing keeps them', async () => {
    const store = storeWithFiles();
    const { id, file } = await withWorksheet(store);
    await teacher(store, 'a', 'synth-a', { action: 'edit', assignmentId: id, title: 'Worksheet (changed)' }, 1500);
    assert.equal((await store.get(base('synth-a') + '/definitions/' + id)).attachments.length, 1, 'edit keeps the files');
    await teacher(store, 'a', 'synth-a', { action: 'deletePermanently', assignmentId: id, confirm: true }, 1600);
    assert.equal(store.files.has(HA.attachmentPath('synth-a', id, file.id)), false);
  });
}

test('homework-attachments-core.cjs is copied unchanged into homework-staging/', () => {
  assert.equal(read('backend/functions/homework-attachments-core.cjs'), read('backend/functions/homework-staging/homework-attachments-core.cjs'));
});

test('the server lets a teacher file through at the same size as a boy file (live and staging)', () => {
  for (const f of ['backend/functions/homework.js', 'backend/functions/homework-staging/homework.js'])
    assert.match(read(f), /const fileUpload=\['fileAdd','attachmentAdd'\]\.includes\(req\.body\?\.action\)/);
});

test('pages: the form has the picker; Send saves a draft, adds the files, then sends; the boy gets the list', () => {
  const t = read('assignment-center/teacher.html'), s = read('assignment-center/student.html');
  assert.match(t, /id="attachField"[\s\S]*id="attachHost"/);
  assert.match(t, /if\(files\.length\)body\.publishNow=false;/);
  assert.ok(t.indexOf('HomeworkAttachments.upload(api,created.id') < t.indexOf("await api({action:'publish',assignmentId:created.id})"), 'files before sending');
  assert.match(t, /attach\.setExisting\(a\.attachments\|\|\[\],a\.ownedByMe===true\)/);
  assert.match(s, /HomeworkAttachments\.list\(\{attachments:a\.attachments,read:function\(fileId\)\{return call\(\{action:'attachmentRead'/);
  assert.match(s, /send:function\(body\)\{return call\(Object\.assign\(\{assignmentId:a\.id\},body\)\)\},onSent:refresh/);
});

test('the writer sends the page with his writing as a JPG through his own files (fileAdd)', () => {
  const js = read('assignment-center/homework-attachments.js');
  assert.match(js, /options\.send\(\{ action: 'fileAdd', name: base \+/);
  assert.match(js, /\.hwa-ink\{[^}]*touch-action:none/, 'a finger writes instead of scrolling');
  assert.match(js, /vendor\/pdf\.min\.js/, 'PDF pages use the PDF reader the site already has');
});
