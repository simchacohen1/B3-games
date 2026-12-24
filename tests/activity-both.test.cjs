'use strict';
// One HTML activity in both places (shared/activity-both.js): the one ChatGPT text, and "Use in both" from either page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const Both = require('../shared/activity-both.js');
const SWC = require('../class-pointer-prototype/saved-work-core.js'), Core = require('../class-pointer-prototype/interactive-core.js'), Live = require('../shared/live-scores.js');
const HTML = '<!doctype html><html><head></head><body>one</body></html>', ID = 'ad_abcdefgh12345678';

// A pretend My files folder and Class Activities server.
function world({ fail } = {}) {
  const files = new Map(), calls = [];
  const ref = name => ({ name, put: async (blob, m) => { files.set(name, { text: await blob.text(), customMetadata: m.customMetadata }); },
    getMetadata: async () => ({ name, customMetadata: files.get(name).customMetadata }),
    updateMetadata: async m => { Object.assign(files.get(name).customMetadata, m.customMetadata); } });
  const storage = () => ({ ref: p => { assert.equal(p, 'pointerWhiteboards/t1/'); return { child: ref, listAll: async () => ({ items: [...files.keys()].map(ref) }) }; } });
  Object.assign(globalThis, { FTTSavedWorkCore: SWC, ClassPointerInteractiveCore: Core, B3LiveScores: Live,
    firebase: { storage, auth: () => ({ currentUser: { uid: 't1', getIdToken: async () => 'tok' } }) },
    fetch: async (url, o) => { const body = JSON.parse(o.body); calls.push(body);
      if (fail && fail(body)) return { ok: false, json: async () => ({ error: 'That class already has 40 activities.' }) };
      return { ok: true, json: async () => body.action === 'upload' ? { id: ID } : body.action === 'mine' ? { activities: [{ id: ID }] } : {} }; } });
  return { files, calls };
}
const html = (w, name) => JSON.parse(w.files.get(name).text).html;

test('the text covers every feature of both places', () => {
  for (const must of ['ONE .html file, under 5 MB', 'Load nothing from the internet', '{ type: "sols-ready" }', 'e.data.type === "sols-load"', '{ type: "sols-save", state: progress }', '{ type: "sols-done" }',
    'SolsLab.load("progress")', 'SolsLab.save("progress", progress)', 'SolsLab.page(n, total)', 'SolsLab.onGoToPage(function (n)', 'SolsLab.onLock(function (locked)',
    'window.SolsLab && SolsLab.score', 'SolsLab.setScore(total)', 'SolsLab.onStart(', 'Never move to the next question by itself', '960 by 540, because a leaderboard may sit beside the activity', 'Keep the answer boxes small enough', 'never take points away'])
    assert.ok(Both.PROMPT.includes(must), must);
  assert.ok(!/<script/i.test(Both.PROMPT));
});

test('both pages show that one text and no other', () => {
  const teacher = read('class-activities/teacher.html'), mode = read('class-pointer-prototype/interactive-mode.js'), room = read('class-pointer-prototype/classroom.html');
  assert.match(teacher, /<pre id="howText"><\/pre>/); assert.match(teacher, /\$\('howText'\)\.textContent = both\.PROMPT/);
  assert.match(mode, /const GUIDE_PROMPT=Both\(\)\?\.PROMPT/); assert.doesNotMatch(mode, /SolsLab\.save\(/);
  assert.ok(room.indexOf('shared/activity-both.js') > 0 && room.indexOf('shared/activity-both.js') < room.indexOf('interactive-mode.js'), 'loaded before it is used');
});

test('the test activity uses the score helper and the finished signal the way the site looks for them', () => {
  const f = read('e2e-staging/fixtures/activity-both.html');
  assert.notEqual(Live.addHelper(f, 'x'), f); assert.match(f, /sols-done/);
});

test('from Class Activities: kept in My files as an Interactive that can be opened, and remembers its activity', async () => {
  const w = world(), id = await Both.keepInMyFiles({ name: 'Parsha', html: HTML, activityId: ID });
  const saved = w.files.get(id + '.json');
  assert.deepEqual(Core.parseSaved(saved.text), { name: 'Parsha', html: HTML });
  const row = SWC.fileFromMetadata({ name: id + '.json', customMetadata: saved.customMetadata });
  assert.equal(row.kind, 'interactive'); assert.equal(row.name, 'Parsha'); assert.equal(row.activityId, ID);
});

test('a file over 5 MB, or a full My files, says why and keeps nothing', async () => {
  const w = world();
  await assert.rejects(Both.keepInMyFiles({ name: 'Big', html: '<p>' + 'x'.repeat(5 * 1024 * 1024), activityId: ID }), /5 MB/);
  assert.equal(w.files.size, 0);
  for (let i = 0; i < SWC.LIMITS.teacherBoards; i++) w.files.set('f' + i + '.json', { text: '', customMetadata: {} });
  await assert.rejects(Both.keepInMyFiles({ name: 'More', html: HTML, activityId: ID }), /already have 200 files/);
});

test('replacing the file updates only its own My files copy, under the same id and name', async () => {
  const w = world(), id = await Both.keepInMyFiles({ name: 'Parsha', html: HTML, activityId: ID });
  const other = await Both.keepInMyFiles({ name: 'Other', html: HTML, activityId: 'ad_zzzzzzzz12345678' });
  w.files.get(id + '.json').customMetadata.folderId = 'keepme';
  assert.equal(await Both.updateMyFiles({ activityId: ID, html: HTML.replace('one', 'two') }), 1);
  assert.match(html(w, id + '.json'), /two/); assert.match(html(w, other + '.json'), /one/);
  const d = w.files.get(id + '.json').customMetadata;
  assert.deepEqual([d.displayName, d.activityId, d.folderId], ['Parsha', ID, 'keepme']);
  assert.equal(await Both.updateMyFiles({ activityId: 'ad_nothere12345678', html: HTML }), 0);
});

test('from Class Pointer: added hidden for this class only, and the My files entry is linked', async () => {
  const w = world(), fileId = await Both.keepInMyFiles({ name: 'Parsha', html: HTML });
  const r = await Both.addToActivities({ name: 'Parsha <b>', html: HTML, classId: 'c1', fileId });
  assert.deepEqual(r, { id: ID, hidden: true, linked: true });
  assert.deepEqual(w.calls, [{ action: 'upload', name: 'Parsha b', classIds: ['c1'], html: HTML }, { action: 'update', id: ID, hidden: true }]);
  assert.equal(w.files.get(fileId + '.json').customMetadata.activityId, ID);
  assert.equal(await Both.inActivities(ID), true); assert.equal(await Both.inActivities('ad_deleted12345678'), false);
});

test('a refusal is passed on, and "could not hide" is told', async () => {
  world({ fail: b => b.action === 'upload' });
  await assert.rejects(Both.addToActivities({ name: 'x', html: HTML, classId: 'c1' }), /already has 40/);
  world({ fail: b => b.action === 'update' });
  assert.equal((await Both.addToActivities({ name: 'x', html: HTML, classId: 'c1' })).hidden, false);
});

test('after Replace the teacher sees the result: the picture message does not wipe it out', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'class-activities', 'teacher.html'), 'utf8');
  assert.match(page, /return makePicture\(a\.id, sent\); \}\)\.then\(function \(\) \{ say\(text\); \}\)/);
});
