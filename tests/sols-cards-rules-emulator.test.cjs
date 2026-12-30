'use strict';
// SOLS Cards (#1658): the PROPOSED rules against the real Realtime Database emulator, with made-up people only. The rules are joined to each of
// the site's rules files in memory; those files are not changed. The tool's own store.mjs and live.mjs do the reading and writing.
// Runs with B3_RUN_RTDB_EMULATOR_TESTS=1.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const on = process.env.B3_RUN_RTDB_EMULATOR_TESTS === '1', suite = on ? test : test.skip;
const { initializeTestEnvironment } = on ? require('@firebase/rules-unit-testing') : {};
const port = Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT || 19100), WS = 'b3-2026', W = `b3Games/workspaces/${WS}`, N = `solsCards/${WS}`;
const root = path.join(__dirname, '..'), read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const NOW = { '.sv': 'timestamp' }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f) => { for (let i = 0; i < 200; i++) { if (await f()) return; await wait(25); } assert.fail('never happened: ' + what); };
const no = async (p, what) => { let ok = false; try { await p; ok = true; } catch (e) { assert.match(String(e.code || e.message), /permission.?denied/i, what); } assert.equal(ok, false, 'was allowed: ' + what); };
const cards = Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, term: 'מילה' + i, def: 'word ' + i }));
const GAME = { mode: 'teams', size: 2, target: 6, dir: 'term', penalty: 'reset' };

for (const file of ['firebase-rules.json', 'firebase-rules.hardened.json', 'staging/database.rules.json']) suite(`SOLS Cards proposed rules with ${file}`, async (t) => {
  const { makeStore } = await import('../sols-cards/store.mjs'), { LiveRoom } = await import('../sols-cards/live.mjs');
  const site = read(file); assert.equal(site.rules.solsCards, undefined, 'the site files do not have these rules yet');
  site.rules.solsCards = read('security/proposed/sols-cards.rules.json').rules.solsCards;
  const env = await initializeTestEnvironment({ projectId: 'demo-sols-cards-' + file.replace(/[^a-z]+/g, '-'), database: { host: '127.0.0.1', port, rules: JSON.stringify(site) } });
  const rooms = [];
  try {
    await env.clearDatabase();
    const raw = async (p, v) => { let out; await env.withSecurityRulesDisabled(async (c) => { const r = c.database().ref(p); out = v === undefined ? (await r.once('value')).val() : await r.set(v); }); return out; };
    // Two schools. North: classes n5 (t1, co) and n6 (t2). South: s5 (t3).
    const boys = (...ids) => Object.fromEntries(ids.map((id) => [id, { active: true, name: 'Real ' + id }]));
    const seed = { [`${W}/schools`]: { north: { name: 'North' }, south: { name: 'South' } },
      [`${W}/classes`]: { n5: { active: true, name: 'B5', schoolId: 'north', members: { ...boys('a', 'b', 'c', 'd', 'e'), gone: { active: false, name: 'Gone' } } }, n6: { active: true, name: 'B6', schoolId: 'north', members: boys('x', 'a') },
        s5: { active: true, name: 'B5 S', schoolId: 'south', members: boys('y') }, noschool: { active: true, name: 'No school', members: boys('z') }, closed: { active: false, name: 'Old', schoolId: 'north', members: boys('w') } },
      [`${W}/teachers`]: {}, [`${W}/teacherInvites`]: {}, 'b3Games/admins/adm': { active: true } };
    const staff = (uid, schoolId, classIds, more = {}, inv = {}) => {
      const c = Object.fromEntries(classIds.map((x) => [x, true]));
      seed[`${W}/teachers`][uid] = { active: true, accountType: 'teacher', displayName: 'Teacher ' + uid, classIds: c, inviteId: 'i_' + uid, ...more };
      seed[`${W}/teacherInvites`]['i_' + uid] = { active: true, claimedUid: uid, classIds: c, ...(schoolId ? { schoolId } : {}), ...inv };
    };
    staff('t1', 'north', ['n5']); staff('co', 'north', ['n5']); staff('t2', 'north', ['n6']); staff('t3', 'south', ['s5']);
    staff('none', null, ['n5', 'noschool']); staff('ghost', 'nowhere', ['n5']); staff('off', 'north', ['n5'], { active: false }); staff('revoked', 'north', ['n5'], {}, { active: false });
    staff('stolen', 'north', ['n5'], {}, { claimedUid: 'someone' }); staff('cross', 'south', ['s5', 'n5']); staff('stale', 'north', ['n5'], {}, { classIds: {} }); staff('head', 'north', ['n5', 'n6'], { accountType: 'principal' });
    staff('old', 'north', ['closed']);
    for (const [p, v] of Object.entries(seed)) await raw(p, v);

    const person = (uid, claims, me, schoolId) => { const db = env.authenticatedContext(uid, claims).database(); return { uid, db, me, store: makeStore({ db, stamp: NOW, ws: WS, me, schoolId }) }; };
    const T = (uid, classes, school) => person(uid, {}, { id: uid, name: 'Teacher ' + uid, role: 'teacher', classes: classes.map((id) => ({ id })) }, school);
    const B = (id, cls) => person('u_' + id + cls, { b3StudentRole: 'student', b3StudentId: id, b3ClassId: cls }, { id, name: 'Fake name', role: 'student', classes: [{ id: cls }] }, null);
    const get = (p, at) => p.db.ref(at).once('value'), ids = async (p) => (await p.store.library()).map((s) => s.id);
    const t1 = T('t1', ['n5'], 'north'), co = T('co', ['n5'], 'north'), t2 = T('t2', ['n6'], 'north'), t3 = T('t3', ['s5'], 'south'), a = B('a', 'n5'), b = B('b', 'n5'), x = B('x', 'n6'), y = B('y', 's5');
    const bad = { none: T('none', ['n5'], 'north'), ghost: T('ghost', ['n5'], 'nowhere'), off: T('off', ['n5'], 'north'), revoked: T('revoked', ['n5'], 'north'), stolen: T('stolen', ['n5'], 'north'), head: T('head', ['n5'], 'north'), stranger: T('nobody', ['n5'], 'north') };
    let id, set;

    await t.test('a private set: known id or not, nobody else can open it', async () => {
      id = await t1.store.saveSet({ title: 'Perek 12', subject: 'Chumash', cards });
      assert.deepEqual(await ids(t1), [id]);
      for (const p of [co, t2, t3, a, x, y, T('adm', [], null), ...Object.values(bad)]) for (const at of [`teacherSets/t1/cards/${id}`, `teacherSets/t1/list/${id}`, 'teacherSets/t1', 'teacherSets', '']) await no(get(p, `${N}/${at}`), `${p.uid} reads ${at}`);
      await no(env.unauthenticatedContext().database().ref(`${N}/teacherSets/t1/cards/${id}`).once('value'), 'signed out');
      assert.equal(await a.store.getSet(id), null);
    });
    await t.test('given to a class: only that class\'s boys and teachers; taken out again at once', async () => {
      await t1.store.library(); set = await t1.store.getSet(id); assert.equal(set.cards.length, 12);
      await t1.store.saveSet({ ...set, places: { classes: { n5: true } } }, {});
      assert.deepEqual([await ids(a), await ids(co)], [[id], [id]]); assert.equal((await a.store.getSet(id)).cards[3].def, 'word 3');
      for (const p of [t2, t3, x, y, B('a', 'n6'), B('gone', 'n5'), B('y', 'n5'), ...Object.values(bad)]) await no(get(p, `${N}/classSets/n5/cards/${id}`), p.uid + ' reads the class set');
      assert.equal(await raw(`${N}/classSets/n5/list/${id}/places`), null, 'the class does not see where else the set is');
      await t1.store.saveSet({ ...set, places: {} }, { classes: { n5: true } });
      assert.deepEqual(await ids(a), []); assert.equal(await raw(`${N}/classSets`), null);
    });
    await t.test('the teachers\' library is one school only, and never for boys', async () => {
      await t1.store.saveSet({ ...set, title: 'Shared', places: { school: 'north', grades: { B5: true } } }, {});
      assert.deepEqual([await ids(t2), await ids(t3)], [[id], []]); assert.equal((await t2.store.getSet(id)).title, 'Shared');
      for (const p of [t3, a, x, y, ...Object.values(bad)]) await no(get(p, `${N}/schoolSets/north`), p.uid + ' reads the school library');
      await no(T('t3', ['s5'], 'north').store.saveSet({ title: 'x', cards, places: { school: 'north' } }), 'a teacher adds to another school');
      const copy = await t2.store.saveSet({ title: 'Copy', cards }); assert.notEqual(copy, id); await t2.store.deleteSet({ id: copy, places: {} });
    });
    await t.test('nobody changes another teacher\'s set, gives one to a class that is not his, or gets in with a broken account', async () => {
      const rec = await raw(`${N}/schoolSets/north/list/${id}`);
      for (const ownerUid of ['t1', 't2']) await no(t2.db.ref(`${N}/schoolSets/north`).update({ [`list/${id}`]: { ...rec, title: 'hacked', ownerUid, ownerName: 'Teacher t2', updatedAt: NOW }, [`cards/${id}`]: { ownerUid, items: cards } }), 'takes over a set as ' + ownerUid);
      await no(t2.db.ref(`${N}/schoolSets/north/list/${id}`).remove(), 'deletes it'); await no(t2.db.ref(`${N}/teacherSets/t1/list/${id}`).remove(), 'deletes the private copy');
      await no(T('t1', ['n6'], 'north').store.saveSet({ title: 'x', cards, places: { classes: { n6: true } } }), 'a class of another teacher');
      await no(T('t1', ['s5'], 'north').store.saveSet({ title: 'x', cards, places: { classes: { s5: true } } }), 'a class of another school');
      await no(T('cross', ['n5'], 'south').store.saveSet({ title: 'x', cards, places: { classes: { n5: true } } }), 'a class listed on him but in another school');
      await no(T('stale', ['n5'], 'north').store.saveSet({ title: 'x', cards, places: { classes: { n5: true } } }), 'a class no longer on his invitation');
      await no(T('old', ['closed'], 'north').store.saveSet({ title: 'x', cards, places: { classes: { closed: true } } }), 'a closed class');
      await no(T('adm', ['noschool'], null).store.saveSet({ title: 'x', cards, places: { classes: { noschool: true } } }), 'a class with no school, even for an admin');
      for (const [k, p] of Object.entries(bad)) await no(p.store.saveSet({ title: 'x', cards }), k + ' saves a set');
      for (const p of [a, y]) await no(p.db.ref(`${N}/classSets/n5/list/zz`).set({ title: 'boy' }), 'a boy writes a set');
      await no(person('u_mix', { b3StudentId: 'a', b3ClassId: 'n5' }, { id: 't1' }).db.ref(`${N}/teacherSets/u_mix/list/q`).set({ title: 'x' }), 'a boy without the role claim');
    });
    await t.test('the shape: owner, name, sizes and unknown fields are checked, and words never go without their record', async () => {
      const put = (rec, items = cards.slice(0, 2), more = {}) => t1.db.ref(`${N}/teacherSets/t1`).update({ 'list/s': { title: 'T', subject: 'General', ownerUid: 't1', ownerName: 'Teacher t1', count: 2, updatedAt: NOW, ...rec }, 'cards/s': { ownerUid: 't1', items, ...more } });
      await put({});
      for (const r of [{ ownerName: 'Rabbi Else' }, { ownerUid: 't2' }, { title: '' }, { title: 'x'.repeat(201) }, { count: 301 }, { count: 1.5 }, { updatedAt: 5 }, { points: 9 }, { places: { all: true } }]) await no(put(r), JSON.stringify(r).slice(0, 60));
      for (const items of [[{ id: '../a', term: 'a', def: 'b' }], [{ id: 'a', term: 'x'.repeat(501), def: 'b' }], [{ id: 'a', term: 'a', def: 'b', html: 1 }], [{ id: 'a', term: 'a', def: 'b', auto: 'ai' }], { 300: cards[0] }]) await no(put({}, items), 'cards ' + JSON.stringify(items).slice(0, 60));
      await no(t1.db.ref(`${N}/teacherSets/t1/cards/lonely`).set({ ownerUid: 't1', items: cards.slice(0, 1) }), 'words with no record'); await no(t1.db.ref(`${N}/teacherSets/t1/list/s`).remove().then(() => t1.db.ref(`${N}/teacherSets/t1/cards/s/items/0/term`).set('z')), 'words whose record is gone');
      await t1.store.deleteSet({ id: 's', places: {} });
    });
    await t.test('a teacher who lost a class: his next save takes the set out of it, and saving still works', async () => {
      await t1.store.saveSet({ ...set, places: { classes: { n5: true } } }, { school: 'north' });
      await raw(`${W}/teachers/t1/classIds`, { n6: true }); await raw(`${W}/teacherInvites/i_t1/classIds`, { n6: true });
      const now6 = T('t1', ['n6'], 'north'); await now6.store.library(); const mine = await now6.store.getSet(id);
      await now6.store.saveSet({ ...mine, title: 'Moved' }, mine.places); assert.equal(await raw(`${N}/classSets/n5`), null); assert.deepEqual(await ids(a), []);
      await raw(`${W}/teachers/t1/classIds`, { n5: true }); await raw(`${W}/teacherInvites/i_t1/classIds`, { n5: true });
      await t1.store.saveSet({ ...set, places: { classes: { n5: true } } }, {});
    });
    await t.test('practice results: his own, for a set his class has, counted honestly, read by his class\'s teachers', async () => {
      for (const v of [60, 90, 70]) await a.store.saveScore('n5', id, 'choice', v);
      for (const v of [30000, 21000, 25000]) await a.store.saveScore('n5', id, 'match', v);
      const [r] = await co.store.results('n5', id, [{ id: 'a', name: 'A' }]); assert.deepEqual([r.choice.best, r.choice.plays, r.match.best, r.match.last], [90, 3, 21000, 25000]);
      const at = `${N}/scores/n5/a/${id}/choice`, s = (o) => ({ best: 90, last: 50, plays: 4, at: NOW, ...o });
      for (const o of [{ best: 100 }, { best: 50 }, { plays: 9 }, { plays: 3 }, { last: 101, best: 101 }, { last: -1 }, { at: 5 }, { points: 1 }]) await no(a.db.ref(at).set(s(o)), JSON.stringify(o));
      await no(a.db.ref(at).remove(), 'clears a result'); await no(b.db.ref(at).set(s({})), 'another boy writes it'); await no(get(b, `${N}/scores/n5/a`), 'another boy reads it'); await no(get(a, `${N}/scores/n5`), 'a boy reads the class');
      for (const p of [t2, t3, bad.head, bad.none]) await no(get(p, `${N}/scores/n5`), p.uid + ' reads the class results');
      await no(a.store.saveScore('n6', id, 'choice', 50), 'his other class'); await no(a.store.saveScore('n5', 'madeup', 'choice', 50), 'a set the class does not have');
      await no(B('gone', 'n5').store.saveScore('n5', id, 'choice', 50), 'a boy who left'); await no(t1.db.ref(at).set(s({})), 'a teacher writes a result');
    });

    await t.test('SOLS Live: a whole game, one host, own answers only, reconnecting, removing a boy', async () => {
      const L = `${N}/live/n5`, names = Object.fromEntries('abcde'.split('').map((k) => [k, 'Real ' + k])), host = { me: t1.me, live: t1.store.live };
      const all = Object.fromEntries('abcde'.split('').map((k) => [k, k === 'a' ? a : k === 'b' ? b : B(k, 'n5')])), view = {}, hand = {};
      await no(a.store.live.join('n5'), 'joining when there is no game');
      let room = new LiveRoom(host, 'n5', names); room.awayMs = 150; rooms.push(room); await room.open({ id, title: 'Set', cards }, GAME);
      for (const [k, p] of Object.entries(all)) { p.store.live.watch('n5', (v) => { view[k] = v; }); p.store.live.watchHand('n5', (v) => { hand[k] = v; }); }
      for (const p of [x, y, B('gone', 'n5'), B('a', 'n6')]) await no(p.store.live.join('n5'), p.uid + ' joins'); await no(get(x, L + '/view'), 'another class watches');
      await no(a.db.ref(L + '/players/a').set({ here: true, at: NOW, name: 'Teacher' }), 'a boy names himself'); await no(a.db.ref(L + '/players/b').set({ here: true, at: NOW }), 'a boy joins another boy');
      for (const k of 'abcd') await all[k].store.live.join('n5');
      await until('four joined', () => room.here().length === 4); assert.deepEqual(room.here().map((p) => p.name).sort(), ['Real a', 'Real b', 'Real c', 'Real d']);
      await no(a.db.ref(L + '/answers/a').set({ game: 0, round: 0, pick: '0', at: NOW }), 'an answer in the lobby');
      const co2 = new LiveRoom({ me: co.me, live: co.store.live }, 'n5', names); await no(co2.open({ id, title: 'Mine', cards }, GAME), 'another teacher takes over a running game');
      await no(co.store.live.read('n5'), 'another teacher reads the answers'); await no(co.db.ref(L + '/view/status').set('done'), 'another teacher changes it'); await no(co.store.live.close('n5'), 'another teacher ends it'); await no(t3.store.live.close('n5'), 'another school ends it');
      room.makeTeams(); await room.start(); await until('dealt', () => hand.a?.tiles && view.a?.status === 'play' && 'abcd'.split('').every((k) => hand[k]?.game === view.a.startedAt));
      for (const at of ['/private', '/hands/b', '/hands', '/answers', '/players', '/host', '']) await no(get(a, L + at), 'a boy reads ' + (at || 'the game'));
      for (const at of ['/view/teams/t1/score', '/hands/a/round', '/private', '/kicked/b', '/host/uid']) await no(a.db.ref(L + at).set(6), 'a boy writes ' + at);
      assert.ok(!/word \d|"[abcd]"/.test(JSON.stringify(view.a)), 'the class view has no answers and no ids');
      const G = () => room.game, team = (k) => Object.values(G().teams).find((tm) => tm.members[k]), holder = (tm) => Object.keys(tm.hands).find((k) => tm.hands[k].includes(tm.now));
      const h = hand.a, ans = (o) => a.db.ref(L + '/answers/a').set({ game: h.game, round: h.round, pick: '0', at: NOW, ...o });
      for (const o of [{ round: h.round + 1 }, { round: h.round - 1 }, { game: h.game + 1 }, { pick: '9' }, { pick: 0 }, { pick: 'tiles' }, { at: 1 }, { score: 9 }]) await no(ans(o), 'answer ' + JSON.stringify(o));
      await no(a.db.ref(L + '/answers/b').set({ game: h.game, round: h.round, pick: '0', at: NOW }), 'answers for another boy'); await no(all.e.db.ref(L + '/answers/e').set({ game: h.game, round: 1, pick: '0', at: NOW }), 'a boy who did not join');
      const answer = async (k, right) => { // through his own page's data, as his browser does it
        const tm = team(k), round = tm.round; await until('hand ' + k, () => hand[k]?.round === round);
        const game = hand[k].game, pick = right ? tm.hands[k].indexOf(tm.now) : tm.hands[k].findIndex((c) => c !== tm.now);
        const send = () => all[k].store.live.answer('n5', { game, round, pick }), sent = send(); await no(send(), 'the same round twice'); await sent; await until('judged', () => tm.round > round || G().status === 'done');
      };
      const ta = team('a'); for (let i = 0; i < 2; i++) await answer(holder(ta), true); assert.equal(ta.score, 2);
      // the teacher refreshes his page: the new tab goes on, the old one stops
      let taken = false; room.onTaken = () => { taken = true; }; const second = new LiveRoom(host, 'n5', names); second.awayMs = 150; rooms.push(second); await second.resume(); await until('old tab stops', () => taken); room = second;
      await until('players again', () => room.here().length === 4); assert.equal(team('a').score, 2);
      await t1.db.ref(L + '/view/hostHere').set(false); await until('boys told', () => view.a.hostHere === false); await room.live.beat('n5'); await until('back', () => view.a.hostHere === true);
      const mate = Object.keys(team('a').members).find((k) => k !== 'a'); await answer('a', false); assert.equal(team('a').score, 0);
      // a boy drops off, his answers go to his team, and he comes back to the same team
      const tid = Object.keys(room.game.teams).find((k) => room.game.teams[k].members[mate]); await all[mate].db.ref(`${L}/players/${mate}`).set({ here: false, at: NOW });
      await until('off the team', () => !team(mate)); await no(all[mate].db.ref(`${L}/answers/${mate}`).set({ game: hand[mate]?.game || 1, round: 99, pick: '0', at: NOW }), 'an answer while away');
      await all[mate].store.live.join('n5'); await until('back on the team', () => room.game.teams[tid].members[mate]); await answer(holder(team(mate)), true);
      // removed by the teacher: out, and he cannot come back
      const out = Object.keys(room.game.teams).filter((k) => k !== tid).flatMap((k) => Object.keys(room.game.teams[k].members))[0]; await room.kick(out); assert.equal(team(out), undefined); await no(all[out].store.live.join('n5'), 'a removed boy joins again');
      const win = team('a'); while (room.game.status === 'play') await answer(holder(win), true); await until('done', () => view.a.status === 'done'); assert.equal(view.a.teams[view.a.winner].score, 6);
      await no(all.a.db.ref(L + '/answers/a').set({ game: hand.a.game, round: hand.a.round, pick: '0', at: NOW }), 'an answer after the end');
      await room.again(); await room.start(); await until('a second game', () => view.a.status === 'play' && hand.a?.tiles); await answer(holder(team('a')), true);
      // a boy taken off the class list in the middle is out at once
      await raw(`${W}/classes/n5/members/a/active`, false); await until('his open page is cut off', () => view.a === null); await no(get(all.a, L + '/view'), 'a boy taken off the class'); await raw(`${W}/classes/n5/members/a/active`, true);
      // the host is gone for good: after ten minutes another teacher of the class can open a game
      room.stop(); await raw(L + '/host/at', Date.now() - 11 * 60000); await no(bad.none.store.live.open('n5', { host: { uid: 'none', name: 'x', tab: 't' }, private: '{}', view: { status: 'lobby' } }), 'a teacher with no school'); rooms.push(co2); await co2.open({ id, title: 'Mine', cards }, GAME); await no(t1.store.live.beat('n5'), 'the old host goes on'); await co2.close(); assert.equal(await raw(L), null);
      await no(all.b.store.live.join('n5'), 'joining after the end');
    });
    await t.test('the rest of the database is as before, and deleting a set removes every copy', async () => {
      await t1.store.deleteSet({ ...set, places: { classes: { n5: true } } }); assert.deepEqual([await raw(`${N}/teacherSets`), await raw(`${N}/classSets`), await raw(`${N}/schoolSets`)], [null, null, null]);
      await no(t1.db.ref(`${N}/other`).set(1), 'a new place under solsCards'); await no(t1.db.ref(`${W}/teachers/t1/classIds/n6`).set(true), 'a teacher adds a class to himself');
    });
  } finally { rooms.forEach((r) => r.stop()); await env.cleanup(); }
});

// The two made-up schools for a later staging test (tests/fixtures/sols-cards-two-schools.cjs): they work, stay apart, and go away without a trace.
const { twoSchools } = require('./fixtures/sols-cards-two-schools.cjs');
test('the two-school test data is made up, marked, and names only its own places', () => {
  const f = twoSchools('demo1'), g = twoSchools('demo2'), text = JSON.stringify(f.put);
  assert.deepEqual(f.mustBeEmpty.filter((p) => g.mustBeEmpty.includes(p)), [], 'two runs never share a place');
  for (const p of f.mustBeEmpty) assert.match(p.split('/').at(-1), /^(test_cards_demo1_|TEST-CARDS-DEMO1-)/, p);
  assert.deepEqual(Object.keys(f.remove), f.mustBeEmpty); assert.ok(Object.keys(f.put).every((p) => p in f.remove)); assert.ok(Object.values(f.remove).every((v) => v === null));
  assert.doesNotMatch(text, /passcode|password|token|apiKey|itemAccess/i); assert.ok((text.match(/[\w.+-]+@[\w.-]+/g) || []).every((e) => e.endsWith('@example.test')));
  for (const bad of ['', 'x', 'a/b1', '../../x', 'DEMO1', undefined]) assert.throws(() => twoSchools(bad));
  assert.throws(() => twoSchools('demo1', { ta: 'same', co: 'same' })); assert.throws(() => twoSchools('demo1', { ta: 'a/b' }));
});
suite('the two-school test data: each school apart, then removed with everything else left as it was', async () => {
  const { makeStore } = await import('../sols-cards/store.mjs'), site = read('staging/database.rules.json'), f = twoSchools('demo1');
  site.rules.solsCards = read('security/proposed/sols-cards.rules.json').rules.solsCards;
  const env = await initializeTestEnvironment({ projectId: 'demo-sols-cards-two-schools', database: { host: '127.0.0.1', port, rules: JSON.stringify(site) } });
  try {
    await env.clearDatabase();
    const admin = (fn) => { let out; return env.withSecurityRulesDisabled(async (c) => { out = await fn(c.database()); }).then(() => out); };
    const all = () => admin(async (db) => (await db.ref().once('value')).val());
    await admin((db) => db.ref().update({ [`${W}/schools/kept`]: { name: 'Kept' }, [`${W}/classes/TEST-ALEF`]: { active: true, schoolId: 'kept' }, [`${N}/teacherSets/kept/list/s`]: { title: 'Kept' } }));
    const before = await all(); await admin((db) => db.ref().update(f.put));
    const T = (t, c, s) => makeStore({ db: env.authenticatedContext(f.uid[t]).database(), stamp: NOW, ws: WS, schoolId: f.school[s], me: { id: f.uid[t], name: f.names[t], role: 'teacher', classes: [{ id: f.cls[c] }] } });
    const B = (b, c) => makeStore({ db: env.authenticatedContext('u_' + b, { b3StudentRole: 'student', b3StudentId: f.boy[b], b3ClassId: f.cls[c] }).database(), stamp: NOW, ws: WS, me: { id: f.boy[b], name: '', role: 'student', classes: [{ id: f.cls[c] }] } });
    for (const t of ['ta', 'tb']) { const at = Object.keys(f.put).find((k) => k.includes('/teacherInvites/') && f.put[k].claimedUid === f.uid[t]), as = (email) => env.authenticatedContext(f.uid[t], { email, email_verified: true }).database().ref(at).once('value'); assert.equal((await as(f.email[t])).val().claimedUid, f.uid[t]); await no(as('other@example.test'), 'his invitation with another address'); }
    const ids = async (s) => (await s.library()).map((x) => x.id), ta = T('ta', 'a5', 'a'), tb = T('tb', 'b5', 'b');
    const give = (t, c, s) => t.saveSet({ title: 'Set of ' + c, subject: 'Chumash', cards, places: { classes: { [f.cls[c]]: true }, school: f.school[s], grades: {} } });
    const one = await give(ta, 'a5', 'a'), two = await give(tb, 'b5', 'b'); await B('a1', 'a5').saveScore(f.cls.a5, one, 'choice', 80);
    assert.deepEqual([await ids(B('a1', 'a5')), await ids(B('a3', 'a6')), await ids(B('b1', 'b5'))], [[one], [], [two]], 'a boy: only his own class');
    assert.deepEqual([await ids(T('co', 'a5', 'a')), await ids(T('ta6', 'a6', 'a')), await ids(tb)], [[one], [one], [two]], 'the library: only the own school');
    for (const p of [`schoolSets/${f.school.a}`, `classSets/${f.cls.a5}`, `scores/${f.cls.a5}`]) await no(env.authenticatedContext(f.uid.tb).database().ref(`${N}/${p}`).once('value'), 'school B reads ' + p);
    await admin((db) => db.ref().update(f.remove)); assert.deepEqual(await all(), before);
  } finally { await env.cleanup(); }
});

// ── CANDIDATE ONLY (tests/fixtures/sols-cards-pass-candidate.cjs): the 60-second pass for the lock on direct reads. Not in the proposed rules, not a function. ──
// The passes here are made by the candidate with the site's REAL lock code, reading the emulator. Shorter passes stand in for the 60 seconds.
for (const file of ['firebase-rules.json', 'firebase-rules.hardened.json', 'staging/database.rules.json']) suite(`SOLS Cards 60-second pass, candidate only, with ${file}`, async (t) => {
  const P = require('./fixtures/sols-cards-pass-candidate.cjs'), site = read(file), made = P.candidateRules(read('security/proposed/sols-cards.rules.json').rules.solsCards);
  assert.deepEqual(made.count, { boys: 9, host: 1 }); site.rules.solsCards = made.rules;
  const env = await initializeTestEnvironment({ projectId: 'demo-sols-pass-' + file.replace(/[^a-z]+/g, '-'), database: { host: '127.0.0.1', port, rules: JSON.stringify(site) } });
  try {
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.database(), store = { get: async (p) => (await db.ref(p).once('value')).val(), set: (p, v) => db.ref(p).set(v) }, reads = { n: 0 }, counted = { get: (p) => { reads.n++; return store.get(p); }, set: store.set };
      const M = `multiplayerCenter/workspaces/${WS}`, MC = `${M}/classes/n5`, K = `${W}/classes/n5`, AT = Date.parse('2026-12-30T10:00:00-05:00'), DAY = { a: { start: '09:00', end: '15:00' } };
      const member = { active: true, name: 'Real a' }, base = { [W]: { schools: { north: { name: 'North' } }, classes: { n5: { active: true, name: 'B5', schoolId: 'north', members: { a: member } }, n6: { active: true, name: 'B6', schoolId: 'north', members: { a: member } } },
        teachers: { t1: { active: true, accountType: 'teacher', displayName: 'T', classIds: { n5: true }, inviteId: 'i' } }, teacherInvites: { i: { active: true, claimedUid: 't1', classIds: { n5: true }, schoolId: 'north' } } } };
      const clear = async () => { await env.clearDatabase(); for (const [p, v] of Object.entries(base)) await store.set(p, v); await store.set(`${N}/classSets/n5`, { list: { s: { title: 'x' } } }); await store.set(`${MC}/itemAccess/defaultOn/sols-cards`, true); };
      const boy = env.authenticatedContext('u_a', { b3StudentRole: 'student', b3StudentId: 'a', b3ClassId: 'n5' }).database(), host = env.authenticatedContext('t1', {}).database();
      const readSet = () => boy.ref(`${N}/classSets/n5`).once('value'), game = (n) => host.ref(`${N}/live/n5`).set({ host: { uid: 't1', name: 'T', tab: 'x', at: NOW }, view: { status: 'play', n }, private: '{}' });
      const pass = (studentId = 'a', more = {}) => P.issuePass(counted, { ws: WS, classId: 'n5', studentId, at: AT, ...more });

      await t.test('no pass, no reading; open gives one of at most 60 seconds; nobody but the server touches passes', async () => {
        await clear(); await no(readSet(), 'without a pass'); await no(game(0), 'host without a pass');
        reads.n = 0; const p = await pass(); console.log(`INFO reads for one pass, lock of today: ${reads.n}`); assert.ok(p.until <= Date.now() + 60000); await readSet(); await pass(''); await game(1);
        for (const who of [boy, host]) for (const q of ['passes', 'passes/n5', 'passes/n5/a', 'passes/n5/_host']) { await no(who.ref(`${N}/${q}`).once('value'), 'reads ' + q); await no(who.ref(`${N}/${q}`).set({ until: 9e15 }), 'writes ' + q); }
        await store.set(`${MC}/itemAccess/defaultOn/sols-cards`, null); assert.equal(await pass(), null, 'closed by default'); await no(readSet(), 'closed');
      });
      // A teacher's own close: void at once, for the boy, for a page that is listening, and for the host's publishing; and no new pass is given.
      const closes = { 'Lock Games': [`${MC}/gamesLocked`, true], 'closed for today': [`${MC}/itemAccess/closedUntil/sols-cards`, AT + 9e6], 'closed for the class': [`${MC}/itemAccess/defaultOn/sols-cards`, false], 'the class is locked': [`${K}/access`, { mode: 'locked' }], 'the tool\'s own lock': [`${K}/locks/features/sols-cards`, { locked: true, by: 't1', at: 9 }], 'emergency lock': ['b3Games/siteSettings/siteEnabled', false] };
      await t.test('a teacher closes it: refused at once, no live updates, no new pass', async () => {
        for (const [name, [path, v]] of Object.entries(closes)) {
          await clear(); await pass(); await pass(''); await game(1); const got = [], ref = boy.ref(`${N}/live/n5/view`), f = ref.on('value', (s) => got.push(s.val()?.n), () => {}); await until('listening', () => got.length);
          await store.set(path, v); await no(readSet(), name); await no(game(2), name + ': host'); await wait(60); assert.deepEqual(got.filter((x) => x > 1), [], name); ref.off('value', f);
          assert.equal(await pass(), null, name + ': a new pass'); assert.equal(await pass(''), null, name + ': a new host pass'); await host.ref(`${N}/live/n5`).remove(); // ending the game is always possible
        }
      });
      await t.test('a close in the very moment the pass is made: the pass is already void', async () => {
        await clear(); let hit = false; const racing = { set: store.set, get: async (p) => { const v = await store.get(p); if (!hit && p === `${MC}/schedule`) { hit = true; await store.set(`${MC}/gamesLocked`, true); } return v; } };
        const p = await P.issuePass(racing, { ws: WS, classId: 'n5', studentId: 'a', at: AT }); assert.ok(hit && p, 'the pass was written'); await no(readSet(), 'the race');
      });
      await t.test('the bell and timers: the pass ends with them, not up to 60 seconds later', async () => {
        await clear(); await store.set(`${MC}/itemAccess`, { openUntil: { 'sols-cards': AT + 20000 } }); const now = Date.now(), p = await pass('a', { real: now }); assert.ok(p.until > now + 18000 && p.until <= now + 20000, String(p.until - now));
      });
      // What is NOT in the copy. Each: the old pass still reads until it ends, then nothing; and no new pass is given.
      const later = {
        'the school-wide default': [{ [`${MC}/itemAccess`]: null, [`${M}/schoolDefaults/defaultOn/sols-cards`]: true }, `${M}/schoolDefaults/defaultOn/sols-cards`, false],
        'the class\'s daily minutes, set lower': [{ [`${MC}/gameTime/2026-12-30/a/sols-cards`]: 600 }, `${MC}/itemAccess/dailyMinutes/sols-cards`, 5],
        'the school\'s daily minutes, set lower': [{ [`${MC}/gameTime/2026-12-30/a/sols-cards`]: 600 }, `${M}/schoolDefaults/dailyMinutes/sols-cards`, 5],
        'his daily minutes ran out': [{ [`${MC}/itemAccess/dailyMinutes/sols-cards`]: 5 }, `${MC}/gameTime/2026-12-30/a/sols-cards`, 300],
        'his extra minutes taken back': [{ [`${MC}/itemAccess/dailyMinutes/sols-cards`]: 5, [`${MC}/gameTime/2026-12-30/a/sols-cards`]: 300, [`${MC}/itemAccess/extraMinutes/2026-12-30/a/sols-cards`]: 10 }, `${MC}/itemAccess/extraMinutes/2026-12-30/a/sols-cards`, null],
        'his own switch': [{}, `${K}/members/a/toolAccess/sols-cards`, false]
      };
      await t.test('the changes that can take up to 60 seconds: the old pass works until it ends, never longer, and there is no new one', async () => {
        for (const [name, [before, path, v]] of Object.entries(later)) {
          await clear(); for (const [p, x] of Object.entries(before)) await store.set(p, x);
          const p = await pass('a', { ms: 1200 }); assert.ok(p, name + ': open before'); await store.set(path, v); await readSet(); assert.equal(await P.isOpen(store, { ws: WS, classId: 'n5', studentId: 'a', at: AT }), false, name + ': closed now');
          await wait(Math.max(0, p.until - Date.now()) + 60); await no(readSet(), name + ': after it ended'); assert.equal(await pass(), null, name + ': a new pass');
        }
      });
      await t.test('leaving the class works at once, without waiting for the pass', async () => { await clear(); await pass(); await store.set(`${K}/members/a/active`, false); await no(readSet(), 'not in the class'); });
      await t.test('the new lock page: open now, close now and end each void the passes; his other class can take up to 60 seconds', async () => {
        const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs'); assert.equal(typeof saveOneLock, 'function');
        await clear(); const rec = (on, who = {}) => ({ now: { n1: { who: 'class', items: { 'sols-cards': on }, at: AT - 1000, until: AT + 6e5, by: 'T', ...who } }, log: [{ at: AT - 1000, by: 'T', did: on ? 'open' : 'close' }] });
        await store.set(`${W}/oneLockSwitch`, { on: true, at: 1 }); await store.set(`${W}/oneLock/n5`, rec(true)); await store.set('b3Games/students/a/memberships', { m1: { workspaceId: WS, classId: 'n5', active: true } });
        reads.n = 0; assert.ok(await pass(), 'open now'); console.log(`INFO reads for one pass, new lock: ${reads.n}`); await readSet(); await store.set(`${W}/oneLock/n5`, { ...rec(false), log: [{ at: AT, by: 'T', did: 'close' }] }); await no(readSet(), 'close now'); assert.equal(await pass(), null);
        // His other class is in class time now and closes it: that class decides.
        await store.set(`${W}/oneLock/n5`, rec(true)); const p = await pass('a', { ms: 1200 }); assert.ok(p); await store.set('b3Games/students/a/memberships/m2', { workspaceId: WS, classId: 'n6', active: true }); await store.set(`${M}/classes/n6/schedule`, { days: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, DAY])) }); await store.set(`${W}/oneLock/n6`, rec(false));
        if (await pass('b_check_only', { ms: 1 })) assert.fail('a boy who is not in the class'); const still = await P.isOpen(store, { ws: WS, classId: 'n5', studentId: 'a', at: AT }); console.log('INFO other class decides:', still ? 'still open' : 'closed');
        if (!still) { await readSet(); await wait(Math.max(0, p.until - Date.now()) + 60); await no(readSet(), 'other class, after the pass ended'); }
        assert.equal(still, false);
      });
    });
  } finally { await env.cleanup(); }
});
