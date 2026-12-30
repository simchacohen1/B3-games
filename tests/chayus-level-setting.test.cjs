// "Show boys their Chayus level" (#1645): off hides only the level display; on (or nothing saved) is the meter as before.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const S = require('../chayus-meter/level-setting.js');

test('the setting lives under the class access node, which only its teachers may write', () => {
  assert.strictEqual(S.path('abc'), 'b3Games/workspaces/b3-2026/classes/abc/access/chayusShowLevels');
  for (const file of ['firebase-rules.json', 'firebase-rules.hardened.json']) {
    const access = JSON.parse(read(file)).rules.b3Games.workspaces.$workspaceId.classes.$classId.access;
    assert.ok(access['.write'].includes("/teachers/' + auth.uid + '/classIds/' + $classId"), file);
    assert.ok(!access['.write'].includes('b3StudentId'), file + ': a boy cannot write it');
    assert.ok(access['.read'].includes('auth.token.b3ClassId == $classId'), file + ': the boys of the class can read it');
  }
});

test('only the saved value false hides, and a boy follows the class of his own sign-in', () => {
  const src = read('chayus-meter/level-setting.js');
  assert.match(src, /snap\.val\(\) === false \? 'off' : 'on'/);
  assert.match(src, /claims\.b3StudentId && SAFE_ID\.test\(String\(claims\.b3ClassId/);
  assert.ok(!/setInterval\([^)]*once\(/.test(src), 'a live listener, not polling');
});

test('the level name, points, bar, countdown, celebration and level wording are hidden; save warnings are not', () => {
  const panel = read('chayus-meter/panel.js');
  const rule = panel.split('\n').find(l => l.startsWith('html:is(.chayus-levels-off') && l.includes('display:none'));
  for (const c of ['chayus-level-head', 'chayus-level-bar', 'chayus-level-next', 'chayus-celebrate', 'chayus-level-copy']) assert.ok(rule.includes('.' + c), c);
  for (const c of ['chayus-save-warn', 'chayus-status', 'chayus-controls', 'chayus-live', 'chayus-feedback']) assert.ok(!rule.includes('.' + c), c + ' stays');
  assert.match(panel, /classList\.contains\('chayus-levels-off'\)\) return;/, 'no celebration is built while hidden');
  assert.match(read('chayus-meter/index.html'), /<span class="chayus-level-copy"> You move up 10 levels/);
});

test('every page with the meter panel reads the setting, after the live sync', () => {
  for (const p of ['chayus-meter/index.html', 'davening_student_app_et/index.html', 'davening_student_app_wt/index.html']) {
    const html = read(p);
    assert.ok(html.indexOf('chayus-meter/level-setting.js') > html.indexOf('davening-sync/sync.js'), p);
  }
});

test('the teacher page saves off as false and on as nothing saved', () => {
  const html = read('chayus-meter/teacher.html');
  assert.match(html, /id="showLevels"/);
  assert.match(html, /on\?ref\.remove\(\):ref\.set\(false\)/);
});

// The flame ring stays on screen when levels are hidden, so it must not show saved time or progress.
test('the flame ring follows recent voice only: saved minutes do not move it and it falls when quiet', () => {
  const { createMeter } = require('../chayus-meter/core.js');
  function listen(savedSeconds) {
    const m = createMeter({ calibrationMs: 0 }); m.start(0);
    if (savedSeconds) m.adoptCountedSeconds(savedSeconds);
    let t = 0;
    const feed = (level, ms) => { for (let i = 0; i < ms / 200; i++) { t += 200; m.sample(level, t); } return m.live(); };
    const spoken = feed(0.15, 8000).steadiness;
    const quiet = feed(0, 60000).steadiness;
    return { spoken, quiet, counted: m.live().countedSeconds };
  }
  const fresh = listen(0), longDay = listen(1500);
  assert.ok(fresh.spoken > 0.2, 'ring rises while he is heard: ' + fresh.spoken);
  assert.ok(fresh.quiet < 0.05, 'ring empties again when quiet: ' + fresh.quiet);
  assert.equal(longDay.spoken, fresh.spoken);
  assert.equal(longDay.quiet, fresh.quiet);
  assert.ok(longDay.counted >= 1500);
  const panel = require('node:fs').readFileSync(require('node:path').join(__dirname, '../chayus-meter/panel.js'), 'utf8');
  assert.match(panel, /strokeDashoffset = \(RING \* \(1 - \(shown === 'calibrating' \? 1 : steadiness\)\)\)/);
});
