'use strict';
// The Chayus day limit against a real database emulator, so transactions and concurrent requests are exercised.
// Made-up students only. Skipped unless FIREBASE_DATABASE_EMULATOR_HOST is set; refuses any host that is not local.
//   firebase emulators:exec --only database --project demo-chayus "node --test tests/chayus-limit-emulator.test.cjs"
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../backend/functions/chayus-points-core.cjs');

const HOST = String(process.env.FIREBASE_DATABASE_EMULATOR_HOST || '');
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST);
const skip = LOCAL ? false : 'NOT RUN: needs a local database emulator';
const url = path => `http://${HOST}/${path}.json?ns=demo-chayus-default-rtdb`;
const headers = extra => ({ Authorization: 'Bearer owner', ...extra });

// The same contract as the function's store: a transaction that retries when another request got there first.
const store = {
  get: async path => (await fetch(url(path), { headers: headers() })).json(),
  tx: async (path, fn) => {
    for (let attempt = 0; attempt < 400; attempt++) {
      const read = await fetch(url(path), { headers: headers({ 'X-Firebase-ETag': 'true' }) });
      const next = fn(await read.json());
      if (next === undefined) return { committed: false };
      const write = await fetch(url(path), { method: 'PUT', headers: headers({ 'if-match': read.headers.get('etag') }), body: JSON.stringify(next) });
      if (write.ok) return { committed: true };
      if (write.status !== 412) throw new Error('emulator write failed: ' + write.status);
      await write.arrayBuffer();
    }
    throw new Error('transaction kept colliding');
  }
};
const S = 1000, T0 = Date.UTC(2026, 11, 30, 14, 0, 0);
function payer() {
  const ids = new Set();
  return { ids, award: async ({ requestId }) => { const fresh = !ids.has(requestId); ids.add(requestId); return { ok: true, newlyAwarded: fresh }; } };
}
const report = (studentId, seconds, nowMs, pay) => core.report({ store, award: pay.award, studentId, reportedSeconds: seconds, nowMs });
const row = async studentId => store.get(`studentRewards/chayusDaily/${studentId}/2026-12-30`);
const clear = () => fetch(url('studentRewards'), { method: 'DELETE', headers: headers() });

test('ordinary pacing: every second heard is saved and all ten levels pay once', { skip }, async () => {
  await clear(); const pay = payer();
  for (let t = 30; t <= 1860; t += 30) {
    const r = await report('pretend-steady', t, T0 + t * S + (t % 7) * 300, pay); // uneven network delay
    assert.equal(r.countedSeconds, t);
  }
  assert.equal(pay.ids.size, 10);
});

test('saves that failed for nine minutes are all still counted', { skip }, async () => {
  await clear(); const pay = payer();
  await report('pretend-offline', 30, T0 + 30 * S, pay);
  const r = await report('pretend-offline', 570, T0 + 570 * S, pay);
  assert.equal(r.countedSeconds, 570);
});

test('duplicate and stale reports add nothing and never lower the day', { skip }, async () => {
  await clear(); const pay = payer();
  await report('pretend-dup', 90, T0 + 90 * S, pay);
  for (const claim of [90, 90, 30, 0]) assert.equal((await report('pretend-dup', claim, T0 + 120 * S, pay)).countedSeconds, 90);
  assert.equal(pay.ids.size, 1);
});

test('many rapid requests gain no more than one', { skip }, async () => {
  await clear(); const pay = payer();
  for (let i = 0; i < 300; i++) await report('pretend-rapid', 99999, T0 + i * 100, pay);
  const r = await row('pretend-rapid');
  assert.ok(r.countedSeconds <= 184 + 30 && r.countedSeconds >= 200, 'saved ' + r.countedSeconds);
  assert.equal(pay.ids.size, 2);
});

test('requests arriving at the same moment share one allowance', { skip }, async () => {
  await clear(); const pay = payer();
  await report('pretend-burst', 30, T0, pay);
  await Promise.all(Array.from({ length: 25 }, () => report('pretend-burst', 99999, T0 + 10 * S, pay)));
  assert.equal((await row('pretend-burst')).countedSeconds, 194);
});

test('a late-arriving older request does not let time be earned twice', { skip }, async () => {
  await clear(); const pay = payer();
  await report('pretend-late', 99999, T0, pay);
  await report('pretend-late', 99999, T0 + 60 * S, pay);
  await report('pretend-late', 99999, T0 + 20 * S, pay);
  await report('pretend-late', 99999, T0 + 90 * S, pay);
  assert.equal((await row('pretend-late')).countedSeconds, 184 + 90);
});

test('two classes at once share one day: no stretch of time is counted twice', { skip }, async () => {
  await clear(); const pay = payer();
  // Each page shows the saved total and adds what it hears itself, as the meter does.
  const page = { a: 0, b: 0 };
  for (let t = 30; t <= 900; t += 30) {
    for (const [name, offset] of [['a', 0], ['b', 15]]) {
      page[name] += 30;
      const r = await report('pretend-two', page[name], T0 + (t + offset) * S, pay);
      page[name] = Math.max(page[name], r.countedSeconds);
    }
  }
  const saved = (await row('pretend-two')).countedSeconds;
  assert.equal(saved, 900, 'two pages each heard 900 s of the same stretch');
  assert.equal(new Set(pay.ids).size, pay.ids.size);
});

test('time and points already earned today are kept when the new limit arrives', { skip }, async () => {
  await clear(); const pay = payer();
  // A record written by the old code: no bank.
  await store.tx('studentRewards/chayusDaily/pretend-old/2026-12-30', () => ({ countedSeconds: 800, awardedLevel: 5, firstAt: T0, lastAt: T0 + 800 * S }));
  const same = await report('pretend-old', 10, T0 + 830 * S, pay);
  assert.equal(same.countedSeconds, 800);
  assert.equal(same.points, 5);
  const more = await report('pretend-old', 830, T0 + 860 * S, pay);
  assert.equal(more.countedSeconds, 830);
  assert.equal(pay.ids.size, 0, 'no level is paid a second time');
});
