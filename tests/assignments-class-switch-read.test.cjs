// Regression test: the teacher's Assignments page must ask the server about the class that was chosen when the call
// started, not the class chosen after the sign-in wait. Otherwise switching A -> B -> A while the sign-in token refreshes
// could show class B's boys under class A (found in the #1601 review).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'assignment-center', 'teacher.html'), 'utf8').replace(/\r\n/g, '\n');

function apiSource() {
  const m = html.match(/async function api\(body\)\{[^\n]*?\}(?= *(\/\/[^\n]*)?\n)/);
  assert.ok(m, 'api() is on one line in teacher.html');
  return m[0];
}

function makeApi() {
  let releaseToken;
  const sent = [];
  const ctx = {
    state: { classId: 'A' },
    auth: { currentUser: { getIdToken: () => new Promise((r) => { releaseToken = () => r('tok'); }) } },
    H: { call: (body) => { sent.push(body); return Promise.resolve({ ok: true }); } },
  };
  vm.createContext(ctx);
  vm.runInContext(apiSource() + '\nthis.api = api;', ctx);
  return { ctx, sent, release: () => releaseToken() };
}

test('a call started for class A still asks about class A when the teacher switches class during the sign-in wait', async () => {
  const { ctx, sent, release } = makeApi();
  const p = ctx.api({ action: 'teacherList' });
  ctx.state.classId = 'B'; // he switches class while the token is being fetched
  release();
  await p;
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].classId, 'A');
  assert.strictEqual(sent[0].action, 'teacherList');
});

test('A -> B -> A: the first load cannot bring class B into class A', async () => {
  const { ctx, sent, release } = makeApi();
  const p = ctx.api({ action: 'teacherList' }); // load for A
  ctx.state.classId = 'B';
  ctx.state.classId = 'A';
  release();
  await p;
  assert.strictEqual(sent[0].classId, 'A');
});

test('a write (Mark done) goes to the class it was started in, never the class picked a moment later', async () => {
  const { ctx, sent, release } = makeApi();
  const p = ctx.api({ action: 'markComplete', assignmentId: 'x', studentId: 's1' });
  ctx.state.classId = 'B';
  release();
  await p;
  assert.strictEqual(sent[0].classId, 'A');
});

test('a caller that names a class on purpose still wins', async () => {
  const { ctx, sent, release } = makeApi();
  const p = ctx.api({ action: 'teacherList', classId: 'C' });
  release();
  await p;
  assert.strictEqual(sent[0].classId, 'C');
});

test('load() still drops a response for a class he has already left', () => {
  assert.match(html, /if\(classId!==state\.classId\)return; \/\/ the teacher switched class while this was loading/);
});
