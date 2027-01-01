'use strict';
// PROTOTYPE, issue #1657: import a tool from a teacher's own GitHub repository. Pretend GitHub, two fictional teachers, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { create, LIMITS } = require('./prototypes/labs-github-import/import-core.cjs');
const mockGithub = require('./prototypes/labs-github-import/mock-github.cjs');
const tool = word => ({ 'index.html': '<!doctype html><title>T</title><script src="js/a.js"></script>', 'js/a.js': `var word=${JSON.stringify(word)};`, 'README.md': 'x' });

async function setup() {
  let time = 1e12, n = 0;
  const now = () => time, gh = mockGithub(now);
  const data = { teachers: { t1: { builder: true, classIds: ['c1', 'c2'] }, t2: { builder: true, classIds: ['c3'] }, t3: { builder: false, classIds: ['c1'] } }, links: {}, states: {}, tools: {}, log: [], hits: {} };
  gh.repo(11, 'one/tool'); gh.repo(12, 'one/other'); gh.repo(22, 'two/tool');
  gh.install(1, [11]); gh.install(2, [22]);
  const labs = create({ github: gh, data, now, random: () => ('r' + ++n).padStart(16, '0'), ownerUid: 'owner' });
  const connect = async (uid, code, id) => { gh.person(code, [id]); await labs.finish(uid, { state: labs.begin(uid).state, code, installationId: id }); };
  await connect('t1', 'code1', 1); await connect('t2', 'code2', 2);
  const later = ms => { time += ms; };
  const add = async (files, extra = {}, commitExtra) => { later(LIMITS.gapMs); const sha = gh.commit(11, 'main', files, commitExtra); return labs.importDraft('t1', { repoId: 11, branch: 'main', sha, ...extra }); };
  const look = d => labs.ownerApprove('owner', { id: d.id, version: d.version, hash: labs.ownerPreview('owner', d.id, d.version).hash });
  const go = (d, more = {}) => { if (!data.tools[d.id].live) look(d); return publish(d, more); };
  const publish = (d, more = {}) => labs.publish('t1', { id: d.id, version: d.version, hash: labs.preview('t1', d.id, d.version).hash, classIds: ['c1'], seenLive: data.tools[d.id].live, ...more });
  return { gh, data, labs, later, add, go, publish, look };
}
const refused = (p, why) => assert.rejects(async () => p(), e => { assert.match(e.message, why); return true; });

test('connect: the answer must belong to this teacher, once, in time; an installation number alone proves nothing', async () => {
  const { gh, labs, later } = await setup();
  const s = labs.begin('t1').state; gh.person('x', [1]);
  await refused(() => labs.finish('t2', { state: s, code: 'x', installationId: 1 }), /not valid any more/);
  await refused(() => labs.finish('t1', { state: s, code: 'x', installationId: 1 }), /not valid any more/);
  gh.person('y', [1]);
  await refused(() => labs.finish('t1', { state: labs.begin('t1').state, code: 'y', installationId: 2 }), /not yours/);
  const old = labs.begin('t1').state; later(LIMITS.stateMs + 1);
  await refused(() => labs.finish('t1', { state: old, code: 'y', installationId: 1 }), /not valid/);
  await refused(() => labs.finish('t1', { state: 'constructor', code: 'y', installationId: 1 }), /not valid/);
  assert.throws(() => labs.begin('t3'), /not set up as a lab builder/);
});
test('connect: all repositories, or any right to write, is refused', async () => {
  for (const extra of [{ selection: 'all' }, { permissions: { contents: 'write', metadata: 'read' } }, { permissions: { contents: 'read', metadata: 'read', actions: 'read' } }]) {
    const { gh, labs } = await setup(); gh.install(5, [11], extra); gh.person('z', [5]);
    await refused(() => labs.finish('t1', { state: labs.begin('t1').state, code: 'z', installationId: 5 }), /Only select|read-only/);
  }
});
test('a teacher reaches only his own connected repository; the token is for that one repository, to read', async () => {
  const { gh, labs, add, later } = await setup();
  gh.commit(22, 'main', tool('two')); gh.commit(12, 'main', tool('x'));
  assert.deepEqual(await labs.repos('t1'), [{ id: 11, name: 'one/tool', private: false }]);
  for (const repoId of [22, 12]) { later(LIMITS.gapMs); await refused(() => labs.importDraft('t1', { repoId, branch: 'main' }), /not connected/); }
  await add(tool('a'));
  assert.deepEqual(gh.calls.filter(c => c[0] === 'token').map(c => c[1]), [{ repositoryIds: [11], permissions: { contents: 'read', metadata: 'read' } }]);
});
test('an import is a draft: no boy gets it, and preview publishes nothing', async () => {
  const { data, labs, add } = await setup(), d = await add(tool('first'));
  assert.ok(labs.preview('t1', d.id, d.version).html.includes('first'));
  assert.throws(() => labs.forBoy('c1', d.id), /not available/);
  assert.equal(data.tools[d.id].live, 0); assert.deepEqual(data.tools[d.id].classIds, {});
});
test('publish: only his classes, only what he previewed; other classes and other teachers get nothing', async () => {
  const { labs, add, go } = await setup(), d = await add(tool('first'));
  assert.throws(() => go(d, { classIds: ['c3'] }), /own classes/); assert.throws(() => go(d, { classIds: [] }), /at least one/); assert.throws(() => go(d, { hash: 'x' }), /preview again/);
  go(d);
  assert.ok(labs.forBoy('c1', d.id).html.includes('first')); assert.throws(() => labs.forBoy('c2', d.id), /not available/);
  assert.throws(() => labs.preview('t2', d.id, 1), /your own tools/);
  assert.throws(() => labs.publish('t2', { id: d.id, version: 1, hash: 'x', classIds: ['c3'], seenLive: 1 }), /your own tools/);
  await refused(() => labs.importDraft('t2', { repoId: 22, branch: 'main', toolId: d.id }), /your own tools/);
});
test('the commit is pinned: pushing to GitHub changes nothing for the boys; an update waits as a draft; rollback works', async () => {
  const { gh, labs, add, go, later } = await setup(), one = await add(tool('first')); go(one);
  const sha2 = gh.commit(11, 'main', tool('second'));
  assert.deepEqual(await labs.update('t1', one.id), { newer: true, sha: sha2 });
  assert.ok(labs.forBoy('c1', one.id).html.includes('first'));
  later(LIMITS.gapMs);
  const two = await labs.importDraft('t1', { repoId: 11, branch: 'main', toolId: one.id });
  assert.deepEqual([two.id, two.version, two.sha], [one.id, 2, sha2]);
  assert.ok(labs.forBoy('c1', one.id).html.includes('first'), 'still the published one');
  go(two); assert.ok(labs.forBoy('c1', one.id).html.includes('second'));
  assert.throws(() => go(one, { seenLive: 1 }), /in the meantime/, 'an old page cannot publish over a newer one');
  go(one); assert.ok(labs.forBoy('c1', one.id).html.includes('first'));
  const again = await add(tool('second'), { toolId: one.id });
  assert.equal(labs.preview('t1', one.id, again.version).hash, labs.preview('t1', one.id, 2).hash, 'same files give the same page');
});
test('old drafts are dropped, never the published version', async () => {
  const { data, add, go } = await setup(), one = await add(tool('v1')); go(one);
  for (let i = 2; i <= 9; i++) await add(tool('v' + i), { toolId: one.id });
  const kept = Object.keys(data.tools[one.id].versions).map(Number);
  assert.ok(kept.includes(1)); assert.equal(kept.length, 1 + LIMITS.keep);
});
test('disconnect or repository taken away: no more fetching, published tool stays', async () => {
  const { gh, labs, add, go, later } = await setup(), d = await add(tool('first')); go(d);
  gh.installs[1].repoIds = []; later(LIMITS.gapMs);
  await refused(() => labs.importDraft('t1', { repoId: 11, branch: 'main' }), /not connected any more/);
  await refused(() => labs.update('t1', d.id), /not connected any more/);
  labs.disconnect('t1');
  await refused(() => labs.repos('t1'), /Connect GitHub first/);
  assert.ok(labs.forBoy('c1', d.id).html.includes('first'));
});
test('unsafe or unsuitable repositories are refused, and leave no tool behind', async () => {
  const ok = tool('x'), big = Buffer.alloc(LIMITS.fileBytes + 1, 97);
  for (const [files, why, extra, commitExtra] of [
    [{ ...ok, 'a.js': { mode: '120000', data: '/etc/passwd' } }, /link to another file/],
    [{ ...ok, lib: { mode: '160000' } }, /another repository inside/],
    [{ ...ok, '../a.js': '1' }, /outside its folder/],
    [{ ...ok, 'INDEX.html': '1' }, /same file name twice/],
    [{ ...ok, 'run.exe': '1' }, /cannot use/],
    [{ ...ok, 'functions/server.js': '1' }, /server part/],
    [{ ...ok, 'firebase.json': '{}' }, /server part/],
    [{ ...ok, 'big.txt': big }, /too big/],
    [Object.fromEntries([...Array(LIMITS.files + 1)].map((_, i) => ['f' + i + '.js', '1'])), /more than 300/],
    [{ ...ok, 'a.png': 'version https://git-lfs.github.com/spec/v1' }, /Git LFS/],
    [{ 'index.html': '<script src="https://cdn.example.com/x.js"></script>' }, /from the internet/],
    [{ 'index.html': '<script src="gone.js"></script>' }, /not there/],
    [{ 'a.js': '1' }, /./],
    [ok, /too big to read/, {}, { truncated: true }],
    [ok, /did not arrive whole/, {}, { corrupt: true }],
    [ok, /Choose a commit/, { sha: 'main' }], [ok, /Choose a branch/, { branch: '../x' }], [ok, /Choose a folder/, { folder: '../x' }], [ok, /not on this branch/, { sha: 'b'.repeat(40) }],
  ]) {
    const { data, add } = await setup();
    await refused(() => add(files, extra, commitExtra), why);
    assert.deepEqual(data.tools, {}, String(why));
  }
});
test('a finished folder can be chosen; hidden Git and package folders are left out', async () => {
  const { labs, add } = await setup();
  const d = await add({ 'package.json': '{}', 'src/a.ts': 'x', 'dist/index.html': '<script src="a.js"></script>', 'dist/a.js': 'var fromDist=1' }, { folder: 'dist' });
  assert.ok(labs.preview('t1', d.id, 1).html.includes('fromDist'));
  const e = await add({ ...tool('y'), 'node_modules/x/run.exe': '1', '.github/workflows/a.yml': 'x' });
  assert.ok(labs.preview('t1', e.id, 1).html.includes('"y"'));
});
test('first import: the owner looks at that exact version before the first publish; later versions do not wait', async () => {
  const { data, labs, add, publish, look } = await setup(), one = await add(tool('v1'));
  assert.throws(() => publish(one), /owner looks/);
  for (const uid of ['t1', 't2', '', undefined]) {
    assert.throws(() => labs.ownerPreview(uid, one.id, 1), /Only the owner/);
    assert.throws(() => labs.ownerApprove(uid, { id: one.id, version: 1, hash: data.tools[one.id].versions[1].hash }), /Only the owner/);
  }
  assert.throws(() => labs.ownerApprove('owner', { id: one.id, version: 1, hash: 'x' }), /preview again/);
  look(one);
  assert.equal(data.tools[one.id].live, 0, 'the owner\'s yes publishes nothing');
  const two = await add(tool('v2'), { toolId: one.id });
  assert.throws(() => publish(two), /owner looks/, 'his yes was for version 1 only');
  publish(one); publish(two);
  assert.ok(labs.forBoy('c1', one.id).html.includes('v2'));
});
test('public repositories only: a private one is refused, also when it becomes private later', async () => {
  const { gh, labs, add, later } = await setup(), d = await add(tool('a'));
  gh.repos[11].private = true; later(LIMITS.gapMs);
  await refused(() => labs.importDraft('t1', { repoId: 11, branch: 'main' }), /Only public/);
  await refused(() => labs.update('t1', d.id), /Only public/);
});
test('builder switched off: connection gone at once, nothing can be imported or published, boys stop getting the tool; back on = connect again', async () => {
  const { gh, data, labs, add, go, later } = await setup(), d = await add(tool('a')); go(d);
  const waiting = labs.begin('t1').state; labs.builderRemoved('t1');
  assert.equal(data.links.t1, undefined); assert.ok(data.links.t2, 'the other teacher is not touched');
  assert.throws(() => labs.preview('t1', d.id, 1), /not set up/); assert.throws(() => labs.forBoy('c1', d.id), /not available/);
  data.teachers.t1.builder = true; later(LIMITS.gapMs); gh.person('w', [1]);
  await refused(() => labs.finish('t1', { state: waiting, code: 'w', installationId: 1 }), /not valid/);
  await refused(() => labs.importDraft('t1', { repoId: 11, branch: 'main' }), /Connect GitHub first/);
});
test('too many imports are slowed down', async () => {
  const { labs, add, later } = await setup(); await add(tool('a'));
  await refused(() => labs.importDraft('t1', { repoId: 11, branch: 'main' }), /few seconds/);
  for (let i = 1; i < LIMITS.perHour; i++) await add(tool('a' + i));
  later(LIMITS.gapMs); await refused(() => labs.importDraft('t1', { repoId: 11, branch: 'main' }), /one hour/);
});
test('no token is kept, logged or given to anyone; a boy gets no word about the source', async () => {
  const { gh, data, labs, add, go } = await setup(), d = await add(tool('first')); go(d);
  assert.ok(Object.keys(gh.tokens).length > 0);
  assert.ok(!/ghs_|code1/.test(JSON.stringify([data, d, labs.preview('t1', d.id, 1)])));
  assert.deepEqual(Object.keys(labs.forBoy('c1', d.id)).sort(), ['html', 'id', 'name']);
  assert.ok(!/one\/tool|aaaa/.test(JSON.stringify(labs.forBoy('c1', d.id))));
  assert.deepEqual(data.log.map(l => l.what), ['connect', 'connect', 'import', 'ownerApprove', 'publish']);
});
test('it is only a prototype: no page or function loads it', () => {
  const root = path.join(__dirname, '..');
  for (const f of fs.readdirSync(path.join(root, 'labs')).filter(f => /\.(html|js)$/.test(f))) assert.ok(!/prototypes|github-import/.test(fs.readFileSync(path.join(root, 'labs', f), 'utf8')), f);
  assert.ok(!/require\('(node:)?(https?|net|child_process|vm)'\)|fetch\(|eval\(/.test(fs.readFileSync(path.join(__dirname, 'prototypes/labs-github-import/import-core.cjs'), 'utf8')));
});
