'use strict';
// Most boys are in two or more classes. A boy must not get out of a lock by pressing "Change class" (owner, 15 Dec 2026): the class he is
// signed in to never decides by itself. The cover names the class that is locked. Runs the real student-lock.js.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const core = require('../student-lock-core.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 30; i++) await tick(); };
const locked = () => ({ features: Object.fromEntries(core.FEATURES.map(f => [f.id, { locked: true }])) });
const allDay = { u: { name: 'T', rules: { a: { days: core.DAYS.slice(), start: '00:00', end: '23:59', targets: ['gematria'] } } } };

// classes: { id: locks, or undefined = its locks have not arrived yet }
async function boy({ classes, signedIn, names = {}, feature = 'multiplayer-center', live = '' }) {
  const store = { b3Games_studentId: 'boy1' }; if (signedIn) store.b3Games_studentClass = signedIn;
  const el = () => {
    const e = { style: {}, children: [], hidden: false, isConnected: true, textContent: '', setAttribute() {}, removeAttribute() {}, hasAttribute: () => false, remove() {},
      append(...k) { e.children.push(...k); }, appendChild(k) { e.children.push(k); return k; }, querySelector: s => e.children.find(c => '#' + c.id === s) || null };
    return e;
  };
  const root = el(), intervals = [], events = [];
  const memberships = Object.fromEntries(Object.keys(classes).map(c => ['b3-2026_' + c, { workspaceId: 'b3-2026', classId: c, active: true }]));
  const answer = p => {
    if (p.endsWith('/memberships')) return memberships;
    const m = /classes\/([^/]+)\/(locks|name)$/.exec(p); if (!m) return null;
    if (m[2] === 'locks') return classes[m[1]] === undefined ? new Promise(() => {}) : classes[m[1]];
    if (m[1] !== signedIn) throw new Error('permission_denied');   // the live rule: only the signed-in class's name
    return names[m[1]] || null;
  };
  const db = { ref: p => ({
    once: async () => { const v = await answer(p); return { val: () => v }; }, off() {},
    on: (_e, cb) => { const c = /classes\/([^/]+)\/locks/.exec(p); if (c && classes[c[1]] !== undefined) setTimeout(() => cb({ val: () => classes[c[1]] }), 0); return cb; }
  }) };
  const window = { B3StudentLockCore: core, B3ClassTimerStudent: { start() {} }, FTTArcadeInvites: { start() {} }, B3_FIREBASE_CONFIG: {}, ClassPointerLiveClass: live, addEventListener() {}, dispatchEvent: e => events.push(e.type) };
  window.top = window;
  window.firebase = { apps: [{}], database: () => db, auth: () => ({}) };
  const document = { currentScript: { src: 'https://x.test/student-lock.js', getAttribute: a => a === 'data-feature' ? feature : '' }, documentElement: root, head: root, body: Object.assign(el(), { inert: false }),
    visibilityState: 'visible', createElement: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const sessionStorage = { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); } };
  vm.runInNewContext(read('student-lock.js'), { window, document, firebase: window.firebase, sessionStorage, location: { href: 'https://x.test/multiplayer/index.html', search: '' }, URL, URLSearchParams, Event, CustomEvent, console,
    setTimeout, clearTimeout, setInterval: fn => { intervals.push(fn); return intervals.length; }, clearInterval() {}, MutationObserver: class { observe() {} }, Intl, Date });
  await settle();
  const cover = () => root.children.find(c => c.id === 'b3StudentLockCover');
  return { window, store, events, secondPasses: async () => { intervals.forEach(f => f()); await settle(); },
    covered: () => !!cover() && cover().hidden === false, text: () => cover() ? cover().children.map(c => c.textContent).join(' | ') : '' };
}

test('no escape: signed in to the open class, a lock in his other class still covers him and is named', async () => {
  const b = await boy({ classes: { b5_et_morning: {}, b5_et_afternoon: locked() }, signedIn: 'b5_et_morning' });
  assert.equal(b.covered(), true); assert.match(b.text(), /Games are locked right now \| Locked for class: B5 ET Afternoon/);
  assert.equal(b.window.B3StudentLock.isLocked('gematria'), true);
});
test('no escape: pressing "Change class" never takes the cover away, and the cover does not suggest it', async () => {
  const b = await boy({ classes: { one: {}, two: locked() }, signedIn: 'two' });
  assert.equal(b.covered(), true); assert.doesNotMatch(b.text(), /Change class/);
  b.store.b3Games_studentClass = 'one'; await b.secondPasses(); assert.equal(b.covered(), true);
});
test('the real class name is used for the class he is signed in to', async () => {
  const b = await boy({ classes: { one: {}, b5_wt_afternoon: locked() }, signedIn: 'b5_wt_afternoon', names: { b5_wt_afternoon: 'B5 WT - Rabbi Test' } });
  assert.match(b.text(), /Locked for class: B5 WT - Rabbi Test/);
});
test('none of his classes locked: not covered', async () => {
  assert.equal((await boy({ classes: { one: {}, two: {} }, signedIn: 'one' })).covered(), false);
});
test('a live lesson\'s class comes first, then the class in session, whatever class he is signed in to', async () => {
  const b = await boy({ classes: { one: {}, two: locked() }, signedIn: 'one', live: 'two' });
  assert.equal(b.covered(), true); assert.match(b.text(), /Locked for class: Two/);
  assert.equal((await boy({ classes: { one: {}, two: locked() }, signedIn: 'two', live: 'one' })).covered(), false);
  assert.equal((await boy({ classes: { one: { schedules: allDay }, two: locked() }, signedIn: 'two' })).covered(), false);
});
test('the home page is still told the class that is meeting now', async () => {
  const b = await boy({ classes: { one: {}, two: { schedules: allDay } }, signedIn: 'one', feature: 'home' });
  assert.equal(b.window.B3CurrentClassId, 'two'); assert.ok(b.events.includes('b3:current-class'));
});
test('one class only: locked is locked', async () => {
  const b = await boy({ classes: { et: locked() }, signedIn: 'et' });
  assert.equal(b.covered(), true); assert.match(b.text(), /Locked for class: B3 ET/);
});

test('the page gate\'s closed cover names the class; waiting, the emergency lock and used-up minutes do not', () => {
  const gate = read('game-gate.js'), body = gate.slice(gate.indexOf('  var classNames = {}, classNameAsked'), gate.indexOf('  var lastClosed = null;'));
  const run = (title, isLock, waiting) => {
    const line = { style: {}, textContent: '' };
    new Function('overlay', 'fetchJson', 'databaseUrl', 'WORKSPACE_ID', 'lastClosed', 'studentActive', 'studentClassId', 'T', body + ';nameClosedClass(T.title,T.isLock,T.waiting);')(
      { querySelector: () => line }, () => new Promise(() => {}), () => '', 'b3-2026', null, true, 'b5_wt_afternoon', { title, isLock, waiting });
    return line;
  };
  const closed = run('Games are closed right now', true, undefined);
  assert.equal(closed.style.display, 'block'); assert.match(closed.textContent, /^Closed for class: B5 WT Afternoon$/);
  assert.equal(run('Closed right now', true, undefined).textContent, 'Closed for class: B5 WT Afternoon');
  assert.equal(run('Checking…', true, 'waiting').style.display, 'none');
  assert.equal(run('Fun Torah Tools is closed', true, undefined).style.display, 'none');
  assert.equal(run("You've used your 5 minutes of Chess today", true, undefined).style.display, 'none');
  assert.match(gate, /nameClosedClass\(title, isLock, waiting\);\n  \}/);
});
test('the home page\'s locked card names the class', () => {
  assert.match(read('index.html'), /"Your class is locked";el\("lockedMessage"\)\.textContent=String\(myClassRecord\?\.name\|\|myClassId\)\+" is locked right now/);
});
