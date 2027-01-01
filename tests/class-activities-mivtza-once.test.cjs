'use strict';
// The same boy, act and day counts once, also when both of his classes save or approve it at the same moment (issue #1709).
// The real server code on a pretend school. Fictional boys only. Boy "both" is in sec01 and sec02.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { school, ACTS, ACTS_FILE, me, teacher, boy, core } = require('./helpers/class-activities-campaign-world.cjs');
const today = new Date().toISOString().slice(0, 10), KEY = today.replace(/-/g, '') + '-01', ONE = 'sec01', TWO = 'sec02', REBBI = { [ONE]: 'r0', [TWO]: 'r1' };
const code = (p, c, reason) => assert.rejects(p, e => { assert.equal(e.code, c, e.message); if (reason) assert.equal(e.reason, reason); return true; });
const snap = v => JSON.stringify(v);

// slow: every look at the pretend database takes a random number of turns, so calls mix in every order. seed makes a run repeatable.
async function start(seed) {
  const s = await school({ file: ACTS_FILE }), id = await s.give(), real = { ...s.w.store };
  let x = seed || 1; const next = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648, wait = async () => { for (let i = Math.floor(next() * 6); i > 0; i--) await new Promise(setImmediate); };
  if (seed) for (const k of ['get', 'set', 'update', 'transaction']) s.w.store[k] = async (...a) => { await wait(); const r = await real[k](...a); await wait(); return r; };
  const mark = (c, text = ACTS[0]) => s.w.run(boy('both', c), { action: 'approvalSubmit', id, entry: { id: KEY, date: today, category: '', text } });
  const takeBack = c => s.w.run(boy('both', c), { action: 'approvalUndo', id, entryId: KEY });
  const answer = (c, decision = 'approve', rev = 1) => s.w.run(teacher(REBBI[c]), { action: 'approvalDecide', id, classId: c, studentId: 'both', entryId: KEY, rev, decision });
  const at = c => `classActivityApprovals/b3-2026/${c}/${id}/students/both/${KEY}`, entry = c => real.get(at(c)), status = async () => [(await entry(ONE))?.status, (await entry(TWO))?.status];
  const claimAt = `teacherAddons/campaignClaims/${id}/both/${KEY}`, claim = () => real.get(claimAt);
  // An act from before this rule: an act and no record of which class has it.
  const old = (c, st = 'pending') => s.w.set(at(c), { date: today, category: '', text: ACTS[0], status: st, note: '', rev: 1, submittedAt: Date.now(), updatedAt: 1, decidedAt: st === 'pending' ? 0 : 5, ...(st === 'pending' ? {} : { history: [{ what: st === 'approved' ? 'approve' : 'sendBack', at: 5, by: 'r', rev: 1 }] }) });
  const see = async c => (await s.w.run(boy('both', c), { action: 'approvalState', id })).mivtza;
  return { ...s, id, real, next, mark, takeBack, answer, at, entry, status, claim, claimAt, old, see };
}
const settled = async list => { const r = await Promise.allSettled(list); for (const x of r) if (x.status === 'rejected') assert.ok([400, 404, 409].includes(x.reason.code), String(x.reason.stack)); return r; };

test('marked in both classes at the same moment, in 150 different orders: one act, and the other try is told', async () => {
  for (let seed = 1; seed <= 150; seed++) {
    const s = await start(seed), r = await settled([s.mark(ONE), s.mark(TWO), s.mark(ONE), s.mark(TWO)]), live = (await s.status()).filter(Boolean);
    assert.deepEqual(live, ['pending'], 'seed ' + seed); assert.ok(r.some(x => x.status === 'fulfilled'));
    for (const x of r) if (x.status === 'rejected') assert.ok(['already_marked', 'busy'].includes(x.reason.reason), x.reason.message);
  }
});

test('two old copies, both rebbis press Approve at the same moment, in 150 different orders: exactly one is approved', async () => {
  for (let seed = 1; seed <= 150; seed++) {
    const s = await start(seed); await s.old(ONE); await s.old(TWO);
    const r = await settled([s.answer(ONE), s.answer(TWO), s.answer(ONE), s.answer(TWO)]); assert.ok(r.some(x => x.status === 'fulfilled'), 'seed ' + seed);
    assert.deepEqual((await s.status()).sort(), ['approved', 'pending'], 'seed ' + seed);
    const won = (await s.entry(ONE)).status === 'approved' ? ONE : TWO, lost = won === ONE ? TWO : ONE;
    assert.equal((await s.entry(won)).history.length, 1, 'approved once, not twice'); await code(s.answer(lost), 409, 'already_counted');
    assert.deepEqual([(await s.see(ONE)).classTotal + (await s.see(TWO)).classTotal, (await s.see(ONE)).mine, (await s.report()).totals.approved], [1, 1, 1]);
  }
});

test('anything at once in both classes, 400 random runs: never approved twice, never waiting in both', async () => {
  for (let seed = 1; seed <= 400; seed++) {
    const s = await start(seed), rev = async c => (await s.entry(c))?.rev || 1;
    const check = async () => { const st = await s.status(); assert.ok(st.filter(x => x === 'approved').length < 2, `seed ${seed}: approved twice`); };
    const realTx = s.w.store.transaction; s.w.store.transaction = async (...a) => { const r = await realTx(...a); await check(); return r; };
    for (let round = 0; round < 4; round++) {
      await settled(Array.from({ length: 4 }, async () => {
        const c = s.next() < .5 ? ONE : TWO, n = Math.floor(s.next() * 7);
        if (n < 2) return s.mark(c, n ? ACTS[0] + ': more words ' + round : ACTS[0]);
        if (n === 2) return s.takeBack(c);
        return s.answer(c, ['approve', 'approve', 'sendBack', 'undo'][n - 3], await rev(c));
      }));
      const live = (await s.status()).filter(x => x === 'approved' || x === 'pending'); assert.ok(live.length < 2, `seed ${seed}: ${live}`);
      assert.deepEqual(Object.keys((await s.claim())?.runs || {}), [], 'no turn is left open');
    }
  }
});

test('one after the other: refused in the second class, and the rebbi who has it approves it once', async () => {
  const s = await start(); await s.mark(ONE); await code(s.mark(TWO), 409, 'already_marked'); await s.answer(ONE); await s.answer(ONE); await code(s.mark(TWO), 409, 'already_marked');
  assert.equal((await s.entry(ONE)).history.length, 1); assert.equal(await s.entry(TWO), null); assert.equal((await s.claim()).c, ONE);
});

test('sent back in one class, marked in the other: the first class can not open it again; sent back there too, he can correct it here', async () => {
  const s = await start(); await s.mark(ONE); await s.answer(ONE, 'sendBack'); await s.mark(TWO); assert.equal((await s.claim()).c, TWO);
  await code(s.answer(ONE, 'undo'), 409, 'already_counted'); await code(s.mark(ONE, ACTS[0] + ': again'), 409, 'already_marked'); await s.answer(TWO); await code(s.answer(ONE, 'undo'), 409, 'already_counted');
  assert.deepEqual(await s.status(), ['sent_back', 'approved']); assert.equal((await s.entry(ONE)).history.length, 1, 'its history is kept');
  await s.answer(TWO, 'undo'); await s.answer(TWO, 'sendBack'); await s.mark(ONE, ACTS[0] + ': again'); await s.answer(ONE, 'approve', 2); assert.deepEqual(await s.status(), ['approved', 'sent_back']);
  assert.deepEqual((await s.entry(ONE)).history.map(h => h.what), ['sendBack', 'corrected', 'approve']);
});

test('taken back by the boy: he can mark it in the other class', async () => {
  const s = await start(); await s.mark(ONE); await s.takeBack(ONE); await s.mark(TWO); await s.answer(TWO); await code(s.mark(ONE), 409, 'already_marked'); assert.deepEqual(await s.status(), [undefined, 'approved']);
});

test('acts from before this rule: nothing is changed until somebody presses, and an approval there can still be taken back', async () => {
  const s = await start(); await s.old(ONE); const was = snap(await s.entry(ONE)); await s.see(ONE); await s.report('all'); assert.equal(snap(await s.entry(ONE)), was); assert.equal(await s.claim(), null);
  await code(s.mark(TWO), 409, 'already_marked'); await s.answer(ONE); assert.equal((await s.entry(ONE)).status, 'approved'); assert.equal((await s.claim()).c, ONE);
  // Both already approved, as an old double would be: reading and pressing Approve again change neither. One can be taken back, and then it stays one.
  const d = await start(); await d.old(ONE, 'approved'); await d.old(TWO, 'approved'); const both = snap([await d.entry(ONE), await d.entry(TWO)]);
  await d.answer(ONE); await d.answer(TWO); assert.equal(snap([await d.entry(ONE), await d.entry(TWO)]), both); assert.equal((await d.report()).totals.approved, 1, 'the school total already counts it once');
  await d.answer(TWO, 'undo'); await code(d.answer(TWO), 409, 'already_counted'); await d.answer(TWO, 'sendBack'); assert.deepEqual(await d.status(), ['approved', 'sent_back']);
});

test('the server stops in the middle: the same class can go on at once, the other class after 5 minutes, and never both', async () => {
  for (const saved of [false, true]) {
    const s = await start(), tx = s.w.store.transaction; s.w.store.transaction = async (p, fn) => { if (!p.startsWith('classActivityApprovals/')) return tx(p, fn); if (saved) await tx(p, fn); throw new Error('connection lost'); };
    await assert.rejects(s.mark(ONE), /connection lost/); s.w.store.transaction = tx; assert.equal(Object.keys((await s.claim()).runs).length, 1);
    await code(s.mark(TWO), 409, saved ? 'already_marked' : 'busy');
    if (!saved) { const c = await s.claim(); await s.w.set(s.claimAt + '/runs', Object.fromEntries(Object.keys(c.runs).map(k => [k, c.runs[k] - 6 * 60000]))); await s.mark(TWO); assert.deepEqual(await s.status(), [undefined, 'pending']); await code(s.mark(ONE), 409, 'already_marked'); }
    else { await s.mark(ONE); await s.answer(ONE); assert.deepEqual(await s.status(), ['approved', undefined]); }
  }
});

test('a refused act leaves no turn open, and a wrong id makes no record', async () => {
  const s = await start(); await s.mark(ONE); await code(s.answer(ONE, 'approve', 9), 409, 'changed'); assert.deepEqual(Object.keys((await s.claim()).runs || {}), []);
  const t = await start(); for (const entryId of ['../x', 'a/b', '', null, {}]) { await code(t.w.run(boy('both', ONE), { action: 'approvalSubmit', id: t.id, entry: { id: entryId, date: today, text: ACTS[0] } }), 400); await code(t.w.run(teacher('r0'), { action: 'approvalDecide', id: t.id, classId: ONE, studentId: 'both', entryId, rev: 1, decision: 'approve' }), 400); }
  await code(t.answer(ONE), 404); assert.equal(t.w.data.teacherAddons.campaignClaims, undefined);
});

test('each rebbi still answers only his own class, and other boys and days are not involved', async () => {
  const s = await start(); await s.mark(ONE); for (const who of [teacher('r1'), teacher('r5'), me]) await code(s.w.run(who, { action: 'approvalDecide', id: s.id, classId: ONE, studentId: 'both', entryId: KEY, rev: 1, decision: 'approve' }), 403);
  await s.w.run(boy('a1', TWO), { action: 'approvalSubmit', id: s.id, entry: { id: KEY, date: today, category: '', text: ACTS[0] } }); await s.decide(s.id, TWO, 'a1', KEY, 'approve'); await s.answer(ONE); assert.equal((await s.report()).totals.approved, 2);
});

test('an ordinary activity has no such record, and no browser can read or write it', async () => {
  const s = await school(), id = await s.give(); await s.send(id, 'both', ONE, 'free', 'Anything'); await s.send(id, 'both', TWO, 'free', 'Anything'); await s.decide(id, ONE, 'both', 'free', 'approve'); await s.decide(id, TWO, 'both', 'free', 'approve');
  assert.equal(s.w.data.teacherAddons.campaignClaims, undefined);
  for (const f of ['firebase-rules.json', 'firebase-rules.hardened.json']) assert.ok(!fs.readFileSync(path.join(__dirname, '..', f), 'utf8').includes('campaignClaims'));
});
