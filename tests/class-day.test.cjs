'use strict';
// One timetable and one choice per class (class-day.js, owner 15 Dec 2026): closed during class time, open in the breaks; "Locked" and
// "Open" beat the timetable until the next class time starts; everything left open closes at that moment.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const D = require('../class-day.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const ny = (t, day = '14') => Date.parse(`2026-12-${day}T${t}:00-05:00`);   // the 14th is a Monday
const et = (access = {}) => ({ classId: 'et', settings: { siteEnabled: true, classAccess: { et: { mode: 'auto', ...access } } } });
const TIMES = { enabled: false, days: { mon: { a: { start: '09:00', end: '10:00' }, b: { start: '10:15', end: '11:00' } } } };
const other = (access, extra = {}) => ({ classId: 'c1', access, schedule: TIMES, ...extra });

test('the server copies are the same file', () => {
  for (const dir of ['functions', 'functions-staging']) assert.equal(read('backend/' + dir + '/class-day.cjs'), read('class-day.js'));
});
test('Keep to schedule: closed in class, open in the breaks, after the last class and on days without class', () => {
  for (const [t, open] of [['08:44', true], ['08:45', false], ['10:16', false], ['10:17', true], ['10:25', false], ['12:30', true], ['15:15', true], ['20:00', true]]) assert.equal(D.isOpen(et(), ny(t)), open, 'ET ' + t);
  assert.equal(D.isOpen(et(), ny('09:00', '13')), true, 'Sunday');
  for (const [t, open] of [['08:00', true], ['09:30', false], ['10:05', true], ['10:15', false], ['11:00', true]]) assert.equal(D.isOpen(other({ mode: 'auto' }), ny(t)), open, 'c1 ' + t);
});
test('Locked and Open beat the schedule until the next class time starts, then it keeps to the schedule again', () => {
  for (const make of [a => et(a), a => other(a)]) {
    const next = ny('10:30'), at = ny('10:05');
    assert.equal(D.status(make({ mode: 'locked', modeUntil: next }), at).open, false);
    assert.equal(D.status(make({ mode: 'open', modeUntil: next }), ny('09:30')).open, true, 'open in class time');
    const after = D.status(make({ mode: 'open', modeUntil: next }), next);
    assert.deepEqual([after.choice, after.open, after.reason], ['auto', false, 'class']);
    assert.equal(D.status(make({ mode: 'locked', modeUntil: next }), ny('12:10')).open, true);
  }
});
test('nothing stays open past the start of the next class time', () => {
  const days = D.timesOf('c1', { schedule: TIMES });
  assert.equal(D.cap(ny('23:59'), days, ny('09:30')), ny('10:15'));
  assert.equal(D.cap(ny('10:10'), days, ny('10:05')), ny('10:10'), 'a shorter time stays');
  assert.equal(D.cap(0, days, ny('11:30')), ny('09:00', '21'), 'no end time: next Monday');
  assert.equal(D.cap(5, {}, 1), 5, 'no class times: nothing to cut short');
});
test('a class with no class times is open, and a choice stays until it is changed', () => {
  assert.equal(D.status({ classId: 'c1', access: {} }, ny('09:30')).reason, 'no-times');
  assert.equal(D.status({ classId: 'c1', access: { mode: 'locked' } }, ny('09:30')).open, false);
});
test('what was saved before there was a choice: "open" keeps to the class times, "locked" stays locked', () => {
  assert.equal(D.status(other({ mode: 'open' }), ny('09:30')).choice, 'auto');
  assert.equal(D.status(other({ mode: 'locked' }), ny('12:00')).open, false);
  assert.equal(D.status(other({}, { siteEnabled: false }), ny('12:00')).open, false);
  assert.equal(D.status(et({ mode: 'open' }), ny('09:00')).open, true);
});
test('the emergency lock wins, then a timed unlock', () => {
  assert.equal(D.status({ ...et({ openUntil: ny('12:00') }), settings: { siteEnabled: false, classAccess: {} } }, ny('09:00')).reason, 'emergency');
  assert.equal(D.status(et({ mode: 'locked', openUntil: ny('09:15') }), ny('09:00')).reason, 'timed');
});
test('B3: one set of standard times everywhere; older standard days get today\'s times; an emptied day stays empty', () => {
  const s = read('site-settings.js');
  for (const id of ['et', 'wt']) for (const w of D.B3_TIMES[id].mon.concat(D.B3_TIMES[id].fri)) assert.ok(new RegExp(`start: ?"${w.start}", ?end: ?"${w.end}"`).test(s), id + ' ' + w.start + '-' + w.end);
  const old = ['08:45-10:17', '10:25-11:07', '11:15-12:00', '12:45-13:32', '13:40-14:27', '14:35-15:15'].map(x => ({ start: x.split('-')[0], end: x.split('-')[1] }));
  assert.deepEqual(D.timesOf('et', { settings: { classAccess: { et: { lockWindows: { mon: old, tue: 'none' } } } } }).mon, D.B3_TIMES.et.mon);
  assert.deepEqual(D.timesOf('et', { settings: { classAccess: { et: { lockWindows: { mon: old, tue: 'none' } } } } }).tue, []);
});
test('New York time, also across both clock changes', () => {
  const sunday = { sun: { a: { start: '09:00', end: '10:00' } } };
  assert.equal(D.nextStart(sunday, Date.parse('2026-11-01T03:00:00Z')), Date.parse('2026-11-01T14:00:00Z'), 'clocks go back');
  assert.equal(D.nextStart(sunday, Date.parse('2027-03-14T03:00:00Z')), Date.parse('2027-03-14T13:00:00Z'), 'clocks go forward');
});
test('the words say what is happening and until when', () => {
  assert.equal(D.words(D.status(et(), ny('09:00')), ny('09:00')), 'Closed now: class time until 10:17 am.');
  assert.equal(D.words(D.status(et(), ny('10:20')), ny('10:20')), 'Open now until 10:25 am, when class starts.');
  assert.equal(D.words(D.status(et({ mode: 'locked', modeUntil: ny('08:45', '15') }), ny('20:00')), ny('20:00')), 'Closed until Tuesday 8:45 am.');
  assert.equal(D.CHOICES.length, 3); for (const c of D.CHOICES) assert.ok(c.line.length > 20);
});

// ---------- every reader and writer uses it: a later session must not bring a second timetable back ----------
test('the pages and the server ask class-day.js, and no second timetable is left', () => {
  const gate = read('game-gate.js'), home = read('index.html');
  assert.match(gate, /class-day\.js\?v=/); assert.match(gate, /day\.status\(classRow\(settings, classId\), schoolNow\(\)\)/);
  for (const gone of [/DEFAULT_LOCKS/, /scheduleVerdict/, /B3ClassSchedule/]) { assert.doesNotMatch(gate, gone); assert.doesNotMatch(home, gone); }
  assert.match(home, /dayRules\.status\(\{classId:myClassId/);
  for (const dir of ['functions', 'functions-staging']) {
    assert.match(read('backend/' + dir + '/multiplayer-lock-policy.cjs'), /require\('\.\/class-day\.cjs'\)/);
    assert.match(read('backend/' + dir + '/class-access-core.cjs'), /require\('\.\/class-day\.cjs'\)/);
    assert.match(read('backend/' + dir + '/student-locks-core.cjs'), /require\('\.\/class-day\.cjs'\)/);
    assert.doesNotMatch(read('backend/' + dir + '/multiplayer-games.js'), /class-schedule/);
  }
  assert.doesNotMatch(read('admin.html'), /action:"setAll",locked:true/, 'a lock on every tool would outlast the choice "Locked"');
});
test('the server: a boy is let into the Arcade by the same answer', () => {
  for (const dir of ['functions', 'functions-staging']) {
    const { allowsMultiplayer } = require('../backend/' + dir + '/multiplayer-lock-policy.cjs');
    const ask = (access, t) => allowsMultiplayer({ actorRole: 'student', classId: 'c1', studentId: 'x', settings: { siteEnabled: true }, classRow: { access, schedule: TIMES, siteEnabled: true }, date: new Date(ny(t)) });
    assert.equal(ask({ mode: 'auto' }, '09:30'), false); assert.equal(ask({ mode: 'auto' }, '10:05'), true);
    assert.equal(ask({ mode: 'open', modeUntil: ny('10:15') }, '09:30'), true); assert.equal(ask({ mode: 'locked', modeUntil: ny('10:15') }, '10:05'), false);
  }
});
test('opening one tool: never past the next class time, and in class it is let through as well', () => {
  const open = require('../arcade-open-policy.js'), allow = require('../lock-allow-core.js');
  const w = open.openWrites(['halacha'], ny('09:30'), 0, ny('10:15')), a = allow.allowWrites(['halacha'], ny('09:30'), 0, ny('10:15'));
  assert.equal(w['itemAccess/openUntil/halacha'], ny('10:15')); assert.equal(a['itemAccess/allowUntil/halacha'], ny('10:15'));
  const c = read('multiplayer/center.js');
  assert.match(c, /if \(classLock\.inClass && allowCore\) Object\.assign\(writes, allowCore\.allowWrites\(ids, schoolNow\(\), minutes, closesAt\(\)\)\)/);
});
test('Teacher Home: three choices in their own row, with the current one marked; not in the crowded top bar', () => {
  const html = read('teacher-home.html'), js = read('class-choice.js'), css = read('teacher-home.css');
  assert.match(html, /<main class="th-main" id="thMain">\n   <div id="thClassChoice"/);
  assert.match(html, /class-day\.js\?v=[^"]+"><\/script><script src="class-choice\.js/);
  assert.match(html, /!previewActive&&!principalHome\)window\.__thClassChoice=/);
  assert.doesNotMatch(html + css, /thSiteSwitch|\.csw/);
  assert.match(js, /'role', 'radio'/); assert.match(js, /setClassChoice\(id, choice\)/); assert.doesNotMatch(js, /confirm\(|alert\(/);
  assert.doesNotMatch(css.slice(css.indexOf('.th-choice'), css.indexOf('.cch-now a')), /position:(fixed|absolute)|z-index/);
});
test('the "N open" count on the class bar: in class time, or locked, only what was let through is counted', () => {
  global.B3ClassDay = require('../class-day.js'); global.B3LockAllowCore = require('../lock-allow-core.js');
  const bar = require('../boys-panel-status.js'), policy = require('../arcade-open-policy.js');
  const at = (t, access, itemAccess = {}) => bar.summarize(policy, { itemAccess: { openUntil: { halacha: ny('23:00'), gematria: ny('23:00') }, ...itemAccess }, lock: { classId: 'c1', access, schedule: TIMES, settings: {} } }, ny(t)).text;
  assert.equal(at('10:05', { mode: 'auto' }), '2 open');
  assert.equal(at('09:30', { mode: 'auto' }), 'All closed');
  assert.equal(at('09:30', { mode: 'auto' }, { allowUntil: { halacha: ny('10:00') } }), '1 open');
  assert.equal(at('10:05', { mode: 'locked', modeUntil: ny('10:15') }), 'All closed');
  assert.match(read('teacher-global-controls.js'), /\['B3ClassDay','class-day\.js'\],\['B3LockAllowCore','lock-allow-core\.js'\]/);
});
test('a class that meets once a week: its next class time is said as "next Tuesday", not "Tuesday"', () => {
  const now = ny('10:05');
  assert.match(D.clock(now + 7 * 86400000, now), /^next [A-Z][a-z]+day /); assert.doesNotMatch(D.clock(now + 86400000, now), /next|^\d/);
});
