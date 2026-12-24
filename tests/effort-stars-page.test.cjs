'use strict';
// The pages' side of effort stars: what counts as practice, what is sent, and that every learning tool is connected.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { createClock } = require('../shared/effort-stars.js');
const read = f => fs.readFileSync(require('node:path').join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const at = () => { const t = { now: 0 }; return Object.assign(t, { clock: o => createClock({ now: () => t.now * 1000, ...o }) }); };

test('an open tab nobody touches earns nothing', () => {
  const t = at(), c = t.clock({}); t.now = 3600; assert.equal(c.take(true), null);
});
test('time counts up to 60 seconds after the last real action, then stops', () => {
  const t = at(), c = t.clock({}); c.touch(); t.now = 600; assert.equal(c.take(true).seconds, 60);
});
test('a hidden tab does not count, and coming back alone does not either', () => {
  const t = at(), c = t.clock({}); c.touch(); t.now = 20; c.setVisible(false); t.now = 500; c.setVisible(true); t.now = 530;
  assert.equal(c.take(true).seconds, 20);
});
test('a batch waits for 30 seconds, and leaving the page sends what there is', () => {
  const t = at(), c = t.clock({}); c.touch(); t.now = 20; assert.equal(c.take(false), null); assert.equal(c.take(true).seconds, 20); assert.equal(c.take(true), null);
});
test('question tools send only with an answer, so a slow boy keeps his thinking time', () => {
  const t = at(), c = t.clock({ answers: true, idleMs: 30000 }); c.touch(); t.now = 28; assert.equal(c.take(false), null);
  c.touch(); t.now = 45; c.answer('w1', false, 45000); c.setLevel(3);
  assert.deepEqual(c.take(false), { seconds: 45, answers: [{ w: 'w1', ok: false, ms: 45000 }], level: 3 });
});
test('one batch is never longer than the server allows', () => {
  const t = at(), c = t.clock({}); for (let i = 0; i < 20; i++) { c.touch(); t.now += 30; } assert.ok(c.take(false).seconds <= 110);
});
test('all five learning tools load the shared clock and name themselves', () => {
  for (const [f, tool] of [['shorashim/revamp/app.js', 'shorashim'], ['chazara-cycle/app.js', 'chazara'], ['record_pesukim/student.html', 'posuk'], ['mishnayos/student.html', 'mishnayos'], ['rashi-letters/student.html', 'rashi']])
    assert.match(read(f), new RegExp("EF\\.start\\(\\{ ?tool: ?'" + tool + "'|EffortStars\\.start\\(\\{ ?tool: ?'" + tool + "'"), f);
  for (const f of ['shorashim/revamp/index.html', 'chazara-cycle/index.html', 'record_pesukim/student.html', 'mishnayos/student.html', 'rashi-letters/student.html']) assert.match(read(f), /shared\/effort-stars\.js\?v=/, f);
});
test('recess games never report practice time', () => {
  for (const f of ['multiplayer/game.js', 'multiplayer/game.html']) assert.doesNotMatch(read(f), /effort-stars|effort-report/);
});
test('Student Rewards shows 1 point as 10 stars only when the switch is on', () => {
  const src = read('student-rewards/student.js'), part = src.slice(src.indexOf('function effortStarsOn()'), src.indexOf('function classGoalCard'));
  const ctx = vm.createContext({ state: { effort: null } }); vm.runInContext(part, ctx);
  const run = code => vm.runInContext(code, ctx);
  assert.equal(run('S(12.5)'), 12.5); assert.equal(run('starWord()'), 'points'); assert.equal(run("inStars('You need 5 more points')"), 'You need 5 more points');
  ctx.state.effort = { on: true };
  assert.equal(run('S(12.5)'), 125); assert.equal(run('modePoints(2.5)'), '25'); assert.equal(run("inStars('You need 5 more points')"), 'You need 50 more stars');
});
test('the owner can turn it off again, and only the owner', () => {
  const src = read('student-rewards/teacher.js');
  assert.match(src, /async function saveStars\(\)\{\n  if\(state\.teacherMode\)/); assert.match(src, /enabled:who!=="off"/);
});
test('database rules: only the server can write practice time and stars; only the owner the switch', () => {
  for (const f of ['firebase-rules.json', 'staging/database.rules.json']) {
    const sr = JSON.parse(read(f)).rules.studentRewards;
    assert.equal(sr['.read'], false, f); assert.equal(sr['.write'], false, f);
    assert.equal(sr.effort, undefined, f + ': no rule may open the practice clock');
    assert.match(sr.settings['.write'], /auth\.token\.email == '|b3Games\/admins/, f);
    assert.doesNotMatch(sr.settings['.write'], /teachers\//, f);
    assert.equal(sr.settings.effortStars, undefined, f);
  }
});
test('a locked or closed page counts nothing and shows no message', () => {
  const s = read('shared/effort-stars.js');
  assert.match(s, /function covered\(\)[\s\S]*b3StudentLockCover[\s\S]*b3-gate-overlay/);
  assert.equal(s.split('boxes.then(uncovered)').length - 1, 2, 'both messages wait');
  assert.match(s, /clock\.setVisible\(!d\.hidden && !covered\(\)\)/);
});
test('the last minute counts from its 55th second, once a day, and never sooner', async () => {
  const core = require('../backend/functions/effort-stars-core.cjs'), at = Date.parse('2026-12-23T18:00:00Z');
  const pay = async seconds => (await core.today({ get: async p => (/days\//.test(p) ? { seconds } : null) }, 'boy', at)).todayMinutes;
  assert.deepEqual([await pay(54), await pay(55), await pay(114), await pay(115), await pay(175)], [0, 1, 1, 2, 3]);
});
test('Chazara does not say "your points will be added later" to a boy who is earning stars', () => {
  assert.match(read('chazara-cycle/app.js'), /r\.pointsNotSetUp && !EF\.isOn\(\)/);
});
test('a boy with two rewards records is never guessed at, and the log says why; one record is found', async () => {
  for (const d of ['functions', 'functions-staging']) {
    const src = read('backend/' + d + '/student-rewards-auto-award.js'), at = src.indexOf('async function resolveRewardStudentId');
    const body = src.slice(at, src.indexOf('\n  const direct', at)) + '\n return "none";}', warned = [];
    const run = rows => new Function('rtdb', 'SR_ROOT', 'console', body + ';return resolveRewardStudentId;')({ ref: () => ({ get: async () => ({ val: () => rows }) }) }, 'sr', { warn: (...a) => warned.push(a) })('boy');
    assert.equal(await run({ a: { b3StudentId: 'boy' }, b: { b3StudentId: 'other' } }), 'a');
    assert.equal(warned.length, 0);
    assert.equal(await run({ a: { b3StudentId: 'boy' }, b: { b3StudentId: 'boy' } }), null);
    assert.equal(warned[0][0], 'TWO_REWARDS_RECORDS');
  }
});
test('a refused save of the New stars setting tells the owner', () => {
  const s = read('student-rewards/teacher.js'), fn = s.slice(s.indexOf('async function saveStars'), s.indexOf('function settingsPage'));
  assert.match(fn, /try\{await db\.ref[^;]*effortStars[\s\S]*catch\(err\)[\s\S]*Not saved/);
});
