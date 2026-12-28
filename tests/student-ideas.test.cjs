'use strict';
// "Suggest an idea": only a signed-in boy can send one, his name and class come from his sign-in, only the
// owner reads them (#1588: no teacher, principal or other admin), and the old weekly export is switched off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../backend/functions/student-ideas-core.cjs');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

const WS = 'b3Games/workspaces/b3-2026/';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
function makeDb() {
  const tree = {};
  const parts = p => p.split('/');
  const get = p => parts(p).reduce((o, k) => (o == null ? null : o[k] ?? null), tree);
  const set = (p, v) => { const k = parts(p), last = k.pop(); let o = tree; for (const x of k) o = o[x] ??= {}; if (v === null) delete o[last]; else o[last] = structuredClone(v); };
  for (const [id, name] of [['ALEF', 'Alef Class'], ['BEIS', 'Beis Class']]) { set(`${WS}classes/${id}/active`, true); set(`${WS}classes/${id}/name`, name); }
  set(`${WS}classes/ALEF/members/s1`, { active: true }); set('b3Games/students/s1/profile', { name: 'Test Student A1' });
  set(`${WS}classes/BEIS/members/s2`, { active: true }); set('b3Games/students/s2/profile', { name: 'Test Student B1' });
  set(`${WS}classes/ALEF/members/gone`, { active: false });
  set(`${WS}teachers/tAlef`, { active: true, classIds: { ALEF: true } });
  set(`${WS}teachers/tOff`, { active: false, classIds: { ALEF: true } });
  set(`${WS}teachers/pAll`, { active: true, role: 'principal', classIds: { ALEF: true, BEIS: true } });
  set('b3Games/admins/admin2/active', true);
  let n = 0, clock = 1_800_000_000_000;
  const store = {
    get: async p => structuredClone(get(p)), set: async (p, v) => set(p, v),
    lastChildren: async (p, max) => Object.fromEntries(Object.entries(get(p) || {}).sort().slice(-max)),
    increment: async (p, cap) => { const c = get(p) || 0; if (c >= cap) return false; set(p, c + 1); return true; },
    claimGap: async (p, now, gap) => { const last = get(p) || 0; if (last && now - last < gap) return false; set(p, now); return true; }
  };
  return { get, set, advance: ms => { clock += ms; }, run: (identity, body) => core.handle({ body, identity, store, ownerEmail: OWNER, now: () => clock, newId: () => 'id' + (++n) }) };
}
const boy = (id, classId) => ({ uid: 'u-' + id, b3StudentRole: 'student', b3StudentId: id, b3ClassId: classId });
const OWNER = 'owner1@x.test';
const adult = uid => ({ uid, email: uid + '@x.test', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
const A1 = boy('s1', 'ALEF'), B1 = boy('s2', 'BEIS');
const send = (over = {}) => ({ action: 'idea-submit', text: 'A timer in Chazara', page: { path: '/chazara/index.html?ticket=SECRET', title: 'Chazara' }, ...over });

test('an idea is saved with his name, class, page and date; name and class come from his sign-in', async () => {
  const db = makeDb();
  const { id } = await db.run(A1, send({ screenshot: JPEG, classId: 'BEIS', studentName: 'Somebody Else' }));
  assert.deepEqual(db.get('b3StudentIdeas/ideas/' + id), { id, at: 1_800_000_000_000, text: 'A timer in Chazara', classId: 'ALEF', className: 'Alef Class', studentId: 's1', studentName: 'Test Student A1', page: { path: '/chazara/index.html', title: 'Chazara' }, hasShot: true });
  assert.equal(db.get('b3StudentIdeas/shots/' + id), JPEG);
  assert.equal(db.get('b3StudentIdeas/byClass/ALEF/' + id), true);
});

test('Hebrew is kept, long text is cut, and an empty idea or a bad picture is refused', async () => {
  const db = makeDb();
  const { id } = await db.run(A1, send({ text: 'משחק חדש ' + 'x'.repeat(2000) }));
  const { text } = db.get('b3StudentIdeas/ideas/' + id);
  assert.ok(text.startsWith('משחק חדש') && text.length === core.LIMITS.text);
  await assert.rejects(db.run(B1, send({ text: '  \n ' })), { code: 400 });
  await assert.rejects(db.run(B1, send({ screenshot: 'data:text/html;base64,AAAA' })), { code: 400 });
});

test('only a boy of the class can send: not a visitor, a teacher, or a boy who was removed', async () => {
  const db = makeDb();
  await assert.rejects(db.run(null, send()), { code: 401 });
  for (const who of [adult('tAlef'), adult('owner1'), boy('gone', 'ALEF'), boy('s2', 'ALEF')]) await assert.rejects(db.run(who, send()), { code: 403 });
  assert.equal(db.get('b3StudentIdeas'), null);
});

test('one idea every 30 seconds and at most 5 an hour for each boy; another boy is not held back', async () => {
  const db = makeDb();
  await db.run(A1, send());
  await assert.rejects(db.run(A1, send()), { code: 429 });
  await db.run(B1, send());
  for (let i = 0; i < 4; i += 1) { db.advance(31000); await db.run(A1, send()); }
  db.advance(31000);
  await assert.rejects(db.run(A1, send()), { code: 429 });
});

const READS = ['idea-list', 'idea-get', 'idea-read', 'idea-unread'];
test('#1588: only the owner can list, open or mark ideas; a teacher of the same class and everyone else is refused, and nothing changes', async () => {
  const db = makeDb();
  const { id } = await db.run(A1, send({ screenshot: JPEG }));
  const before = structuredClone(db.get('b3StudentIdeas'));
  const looksLikeOwner = [{ ...adult('fake'), email: OWNER, email_verified: false }, { ...A1, email: OWNER, email_verified: true }];
  for (const who of [A1, B1, adult('tAlef'), adult('tOff'), adult('pAll'), adult('admin2'), adult('stranger'), ...looksLikeOwner]) {
    for (const action of READS) await assert.rejects(db.run(who, { action, id }), { code: 403 }, who.uid + ' ' + action);
  }
  for (const action of READS) await assert.rejects(db.run(null, { action, id }), { code: 401 });
  assert.deepEqual(db.get('b3StudentIdeas'), before);
});

test('#1588: the owner reads every class, and ideas and marks saved before the change stay', async () => {
  const db = makeDb();
  const a = await db.run(A1, send({ screenshot: JPEG })), b = await db.run(B1, send());
  db.set(`b3StudentIdeas/ideas/${a.id}/readBy`, { tAlef: 5 }); // a teacher's mark from before
  const list = async () => Object.fromEntries((await db.run(adult('owner1'), { action: 'idea-list' })).ideas.map(i => { assert.equal('readBy' in i, false); return [i.id, i.read]; }));
  assert.deepEqual(await list(), { [a.id]: false, [b.id]: false });
  assert.equal((await db.run(adult('owner1'), { action: 'idea-get', id: a.id })).screenshot, JPEG);
  await db.run(adult('owner1'), { action: 'idea-read', id: a.id });
  assert.equal((await list())[a.id], true);
  await db.run(adult('owner1'), { action: 'idea-unread', id: a.id });
  assert.equal((await list())[a.id], false);
  assert.deepEqual(db.get(`b3StudentIdeas/ideas/${a.id}/readBy`), { tAlef: 5 });
});

test('#1588: the owner can put another account on the readers list; it never works for a boy', async () => {
  const db = makeDb();
  await db.run(A1, send());
  db.set('b3StudentIdeas/readers/admin2', true); db.set('b3StudentIdeas/readers/u-s1', true); db.set('b3StudentIdeas/readers/tAlef', 'yes');
  assert.equal((await db.run(adult('admin2'), { action: 'idea-list' })).ideas.length, 1);
  for (const who of [A1, adult('tAlef')]) await assert.rejects(db.run(who, { action: 'idea-list' }), { code: 403 });
});

test('#1588: taking an account off the readers list shuts it out at once; ideas saved in the older, shorter form still open', async () => {
  const db = makeDb();
  db.set('b3StudentIdeas/ideas/old1', { id: 'old1', at: 1, text: 'An older idea', classId: 'ALEF', studentId: 's1' }); // no picture mark, page, class name or class index
  const live = body => core.handle({ body, identity: adult('owner1'), ownerEmail: '', now: () => 9, store: { get: async p => db.get(p), set: async (p, v) => db.set(p, v), lastChildren: async p => db.get(p) || {} } });
  db.set('b3StudentIdeas/readers/owner1', true);
  assert.deepEqual((await live({ action: 'idea-list' })).ideas.map(i => [i.id, i.read]), [['old1', false]]);
  assert.deepEqual(await live({ action: 'idea-get', id: 'old1' }), { idea: { id: 'old1', at: 1, text: 'An older idea', classId: 'ALEF', studentId: 's1', read: false }, screenshot: '' });
  await live({ action: 'idea-read', id: 'old1' });
  assert.equal((await live({ action: 'idea-list' })).ideas[0].read, true);
  const before = structuredClone(db.get('b3StudentIdeas/ideas'));
  for (const off of [null, false, 'true', 1]) {
    db.set('b3StudentIdeas/readers/owner1', off);
    for (const action of READS) await assert.rejects(live({ action, id: 'old1' }), { code: 403 }, off + ' ' + action);
  }
  assert.deepEqual(db.get('b3StudentIdeas/ideas'), before);
});

test('#1588: live has no owner address: with an empty list nobody reads, and a listed owner reads all', async () => {
  const db = makeDb();
  await db.run(A1, send()); await db.run(B1, send());
  const live = who => core.handle({ body: { action: 'idea-list' }, identity: who, ownerEmail: '', store: { get: async p => db.get(p), lastChildren: async p => db.get(p) || {} } });
  for (const who of [adult('owner1'), adult('admin2'), adult('tAlef'), { ...adult('x'), email: '' }]) await assert.rejects(live(who), { code: 403 });
  db.set('b3StudentIdeas/readers/owner1', true);
  assert.equal((await live(adult('owner1'))).ideas.length, 2);
  await assert.rejects(live(adult('admin2')), { code: 403 });
});

test('#1588: bug reports keep their own owner check, only the owner sees the link to ideas, and boys are told who reads them', () => {
  assert.match(read('backend/functions/bug-report.js'), /ownerEmail:'',/); // live: only the readers list counts, no address in the code
  const page = read('bug-reports/index.html');
  assert.match(page, /id="ideasLink" hidden /);
  assert.match(page, /\$\('ideasLink'\)\.hidden=!isOwner\(\)/);
  assert.match(read('suggest-idea.js'), /Send your idea to the SOLS Tools team\./);
});

test('no rules open the ideas to browsers: every rules file shuts the root and does not name them', () => {
  for (const f of ['firebase-rules.json', 'staging/database.rules.json', 'firebase-rules.hardened.json']) {
    const { rules } = JSON.parse(read(f));
    assert.deepEqual([rules['.read'], rules['.write']], [false, false], f);
    assert.ok(!Object.keys(rules).some(k => k === 'b3StudentIdeas' || k.startsWith('$')), f);
  }
});

test('the live and staging server files are the same, and both functions send ideas to them', () => {
  assert.equal(read('backend/functions/student-ideas-core.cjs'), read('backend/functions-staging/student-ideas-core.cjs'));
  for (const d of ['functions', 'functions-staging']) assert.match(read(`backend/${d}/bug-report.js`), /\(isIdea\?ideas:core\)\.handle/);
});

test('the idea button is for boys only, and the ideas page is in the owner sidebar and linked from Bug reports', () => {
  const widget = read('report-bug.js');
  assert.match(widget, /b3StudentRole === 'student'/);
  assert.match(widget, /ideaBtn\.style\.display = student &&/);
  assert.match(read('owner-sidebar.js'), /id: 'student-ideas'/);
  assert.match(read('bug-reports/index.html'), /href="\.\.\/student-ideas\/index\.html"/);
});

test('#1588: the old weekly export is switched off: it reads nothing and says so in the words the scheduled task stops on', () => {
  const run = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, '../scripts/student-ideas-week.cjs'), '--project', 'b3-games'], { encoding: 'utf8' });
  assert.deepEqual([run.status, run.stdout], [1, '']);
  assert.match(run.stderr, /^NOT READ: /);
  assert.ok(!/database:|spawn|child_process|fetch\(/.test(read('scripts/student-ideas-week.cjs')));
});

test('REGRESSION: the idea button only looks at who is signed in; it never subscribes to the page\'s sign-in (that broke Owner Admin\'s sign-in test)', async () => {
  const src = read('report-bug.js'), a = src.indexOf('  function watchSignIn() {'), body = src.slice(a, src.indexOf('\n  }\n', a) + 4);
  const user = role => ({ getIdTokenResult: async () => ({ claims: { b3StudentRole: role } }) });
  const auth = { currentUser: null, onAuthStateChanged() { throw new Error('must not subscribe'); } };
  const w = new Function('win', 'schedulePlace', `let student=false,seenUser=null,spot={};${body}return{look:watchSignIn,isStudent:()=>student};`)({ firebase: { apps: [{}], auth: () => auth } }, () => {});
  const after = async who => { auth.currentUser = who; w.look(); await new Promise(setImmediate); return w.isStudent(); };
  assert.deepEqual([await after(null), await after(user('student')), await after(user('teacher')), await after(user('student')), await after(null)], [false, true, false, true, false]);
  assert.ok(!/onAuthStateChanged/.test(body));
});
