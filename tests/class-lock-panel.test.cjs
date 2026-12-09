const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const core = require('../class-lock-panel-core.js');
// Wed 2026-12-09 1:41 pm New York = 18:41 UTC (EST). The real live B3 WT schedule that locked the class.
const WT = { mode: 'auto', lockWindows: { wed: [{ start: '12:20', end: '13:52' }, { start: '14:00', end: '14:47' }, { start: '14:55', end: '15:35' }, { start: '16:15', end: '18:47' }], mon: [], tue: [], thu: [], fri: [], sat: [], sun: [] } };
const base = o => ({ siteEnabled: true, classAccess: { wt: Object.assign({}, WT, o || {}) }, classLockedGameOverride: { wt: '' }, classLockedGameOverrideUntil: {} });
const at = (h, m) => Date.UTC(2026, 11, 9, h + 5, m);

test('scheduled lock is shown as locked, with when it ends', () => {
  const s = core.summarize(base(), 'wt', at(13, 41));
  assert.equal(s.state, 'locked-schedule'); assert.equal(s.open, false);
  assert.match(s.headline, /Locked by the schedule until 1:52 pm/);
  assert.equal(s.until, at(13, 52));
});
test('a timed unlock wins over the scheduled lock', () => {
  const s = core.summarize(base({ openUntil: at(13, 56) }), 'wt', at(13, 41));
  assert.equal(s.state, 'timed-open'); assert.equal(s.open, true); assert.match(s.headline, /Open until 1:56 pm/);
});
test('an expired timed unlock is ignored', () => {
  assert.equal(core.summarize(base({ openUntil: at(13, 30) }), 'wt', at(13, 41)).state, 'locked-schedule');
});
test('manual lock and keep-open modes', () => {
  assert.equal(core.summarize(base({ mode: 'locked' }), 'wt', at(15, 50)).state, 'locked-manual');
  assert.equal(core.summarize(base({ mode: 'open' }), 'wt', at(13, 41)).state, 'open');
});
test('between lock windows the class is open and the next lock is named', () => {
  const s = core.summarize(base(), 'wt', at(13, 55));
  assert.equal(s.state, 'open-schedule'); assert.match(s.detail, /2:00 pm/);
});
test('the emergency lock cannot be lifted from this panel', () => {
  const s = core.summarize(Object.assign(base(), { siteEnabled: false }), 'wt', at(15, 50));
  assert.equal(s.state, 'site-off'); assert.equal(s.open, false);
});
test('single items kept open during the lock are listed, expired ones are not', () => {
  const st = base(); st.classLockedGameOverride.wt = 'student-rewards,halacha';
  st.classLockedGameOverrideUntil.wt = { 'student-rewards': at(13, 52), halacha: at(13, 0) };
  const s = core.summarize(st, 'wt', at(13, 41));
  assert.deepEqual(s.openItems.map(x => x.id), ['student-rewards']);
});
test('Prize Store / Student Rewards is the first item in the list', () => {
  assert.equal(core.ITEMS[0].id, 'student-rewards'); assert.match(core.ITEMS[0].title, /Prize Store/);
});
test('the lock button opens the simple panel for B3 ET/WT (and Class Access for other classes)', () => {
  const g = fs.readFileSync('teacher-global-controls.js', 'utf8'), h = fs.readFileSync('index.html', 'utf8');
  assert.match(g, /class-lock-panel\.html/); assert.match(h, /class-lock-panel\.html\?class=/);
  assert.doesNotMatch(g, /applySource\(accessFrame, classUrl\('admin\.html', id, \{tab:'access',embed:'1'\}\)\)/);
});
test('the panel page is guarded, loads no old admin page, and wires the three actions', () => {
  const html = fs.readFileSync('class-lock-panel.html', 'utf8'), js = fs.readFileSync('class-lock-panel.js', 'utf8');
  assert.match(html, /teacher-page-guard\.js/); assert.doesNotMatch(html, /<iframe/);
  for (const fn of ['updateClassTimedOpen', 'updateClassMode', 'setClassLockedGame']) assert.ok(js.includes(fn), fn);
});
