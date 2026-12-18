'use strict';
// 18 Dec 2026, B3 ET: Berel Raichik took "B3 ET Shoroshim Week 12" but the teacher dashboard never listed him.
// His account id is student_a01a… (from the class record), while the teacher page's built-in B3 ET list only had
// slug ids (and an old "berel_raichik" that never existed as an account). His answers were saved, only hidden.
// These checks keep a later change from hiding a boy again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('weekly-quiz/teacher.html');
const control = read('weekly-quiz/teacher-control.js');
const BEREL = 'student_a01a530c7b964c89acc0395e83104410';

function pageContext() {
  const rosters = html.slice(html.indexOf('const CLASS_ROSTERS={'), html.indexOf('const SKILL_LABELS='));
  const rules = html.slice(html.indexOf('const TEST_WORD='), html.indexOf('function asArray(v)'));
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(rosters + '\nvar roster={};\n' + rules + '\nthis.CLASS_ROSTERS=CLASS_ROSTERS;this.getRoster=()=>roster;this.setLegacy=v=>{legacyRoster=v;rebuildRoster();};', ctx);
  return ctx;
}

test('the B3 ET list takes in boys from the real class record, with their names', () => {
  const c = pageContext();
  assert.ok(!c.CLASS_ROSTERS.et.students.includes(BEREL), 'precondition: the built-in list does not have him');
  c.setLegacy({ chaim_chaikin: { name: 'Chaim Chaikin' } });
  c.mergeClassMembers('et', {
    chaim_chaikin: { active: true, name: 'Chaim C (class record)' },
    [BEREL]: { active: true, name: 'Berel Raichik', studentId: BEREL },
    student_1940a6f742b84938b8d97d7904a51f12: { active: true, name: 'Nissan Eber' },
    yossi_gourarie: { active: false, name: 'Yossi Gourarie' }
  });
  const et = c.CLASS_ROSTERS.et.students;
  assert.ok(et.includes(BEREL) && et.includes('student_1940a6f742b84938b8d97d7904a51f12'));
  assert.ok(!et.includes('yossi_gourarie'), 'a member marked inactive is taken off');
  assert.ok(et.includes('avrohom_rosenfeld'), 'boys only on the built-in list stay');
  assert.equal(c.getRoster()[BEREL].name, 'Berel Raichik');
  assert.equal(c.getRoster().chaim_chaikin.name, 'Chaim Chaikin', 'the old name list still wins for boys it has');
  // A later update from the old name list keeps the class-record names.
  c.setLegacy({});
  assert.equal(c.getRoster()[BEREL].name, 'Berel Raichik');
  // The class record changes again: an inactive boy comes back, the rest stay.
  c.mergeClassMembers('et', { [BEREL]: { active: true, name: 'Berel Raichik' }, yossi_gourarie: { active: true } });
  assert.ok(c.CLASS_ROSTERS.et.students.includes('yossi_gourarie'));
  assert.equal(c.mergeClassMembers('nope', {}), false);
});

test('the teacher page reads the B3 ET and B3 WT class records after sign-in', () => {
  const attach = html.slice(html.indexOf('function attachQuizListeners(){'), html.indexOf("db.ref(QROOT+'/quizzes')"));
  assert.match(attach, /\['et','wt'\]\.forEach\(c=>db\.ref\('b3Games\/workspaces\/b3-2026\/classes\/'\+c\+'\/members'\)/);
  assert.match(attach, /mergeClassMembers\(c,snap\.val\(\)\)/);
  assert.match(html, /db\.ref\('posukPractice\/allowedStudents'\)\.on\('value',snap=>\{legacyRoster=snap\.val\(\)\|\|\{\};rebuildRoster\(\);/);
});

function dashboardContext(state) {
  const fn = control.slice(control.indexOf('function rosterRowsForLaunch('), control.indexOf('function questionOptions('));
  const nameOfSrc = control.slice(control.indexOf('function nameOf('), control.indexOf('\n', control.indexOf('function nameOf(')));
  const ctx = Object.assign({ giveRosterCache: {}, isHiddenStudent: id => id === 'simcha_cohen' }, state);
  vm.createContext(ctx);
  vm.runInContext(nameOfSrc + '\n' + fn, ctx);
  return ctx;
}

test('a boy who saved answers is always on the dashboard, even when he is missing from the class list', () => {
  const launch = { classId: 'et', started: true };
  const responses = {
    chaim_chaikin: [{ points: 1, name: 'Chaim Chaikin' }],
    [BEREL]: [null, { points: 1, name: 'Berel  Raichik' }],
    simcha_cohen: { 0: { points: 1, name: 'Simcha' } }
  };
  const c = dashboardContext({
    CLASS_ROSTERS: { et: { label: 'B3 ET', students: ['chaim_chaikin', 'avrohom_rosenfeld', 'simcha_cohen'] } },
    roster: { chaim_chaikin: { name: 'Chaim Chaikin' }, avrohom_rosenfeld: { name: 'Avrohom Rosenfeld' } },
    liveLaunch: launch, activeLaunchId: 'L1', allLaunches: { L1: launch }, allResponses: { L1: responses }, liveResponses: responses, completions: { L1: {} }
  });
  const rows = c.rosterRowsForLaunch(launch);
  assert.deepEqual(rows.map(r => r.id), ['avrohom_rosenfeld', BEREL, 'chaim_chaikin']);
  assert.equal(rows.find(r => r.id === BEREL).name, 'Berel Raichik');
});

test('a boy who only has a completion (and an ended quiz looked up from history) is listed too', () => {
  const l2 = { classId: 'et', endedAt: 1 };
  const c = dashboardContext({
    CLASS_ROSTERS: { et: { label: 'B3 ET', students: ['chaim_chaikin'] } }, roster: {},
    liveLaunch: null, activeLaunchId: '', allLaunches: { L2: l2 }, allResponses: {}, liveResponses: {},
    completions: { L2: { [BEREL]: { name: 'Berel Raichik', pct: 72 } } }
  });
  const rows = c.rosterRowsForLaunch(l2);
  assert.ok(rows.some(r => r.id === BEREL && r.name === 'Berel Raichik'));
});

test('Nigri sending uses Berel Raichik\'s real account, not the old id that never existed', () => {
  const nigri = read('weekly-quiz/nigri-sync.js');
  const et = nigri.slice(nigri.indexOf('    et: ['), nigri.indexOf('\n', nigri.indexOf('    et: [')));
  assert.ok(et.includes("'" + BEREL + "'") && !et.includes("'berel_raichik'"));
  assert.match(nigri, new RegExp(BEREL + ": 'Raichik Berel'"));
});
