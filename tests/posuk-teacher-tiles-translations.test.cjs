const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('record_pesukim/teacher.html', 'utf8').replace(/\r\n/g, '\n');

// Pull plain helper functions out of the page and run them on their own.
function pick(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a > 0 && b > a, 'found ' + start);
  return html.slice(a, b);
}
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pick('const BP_GREEN', 'async function renderClassPosukGrid'), ctx);
vm.runInContext(pick('function trOrderClasses', 'async function trLoadClasses'), ctx);
const green = c => { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c.bg); return m ? 255 * 3 - (+m[1] + +m[2] + +m[3]) : 0; };   // more = deeper green

test('By Posuk tiles: colored by how many boys recorded, not by scores', () => {
  const none = ctx.bpTileColor(0, 6);
  assert.equal(none.cls, 'tile-none', 'nobody = white with dashes');
  assert.equal(none.bg, '');
  const full = ctx.bpTileColor(6, 6);
  assert.equal(full.cls, 'cov-full', 'every boy = full green');
  assert.equal(full.bg, 'rgb(22,163,74)');
  const shades = [1, 2, 3, 4, 5].map(n => ctx.bpTileColor(n, 6));
  shades.forEach(s => assert.equal(s.cls, 'cov-some'));
  for (let i = 1; i < shades.length; i++) assert.ok(green(shades[i]) > green(shades[i - 1]), 'fewer boys = paler green');
  assert.ok(green(full) > green(shades[4]), 'all boys is greener than all but one');
  assert.ok(green(ctx.bpTileColor(1, 30)) > 0, 'one boy still shows a little green');
});

test('By Posuk: small tiles, details in a side panel, legend matches the colors', () => {
  assert.match(html, /\.bp \.posuk-grid\{grid-template-columns:repeat\(auto-fill,60px\)/);
  assert.match(html, /\.bp \.posuk-tile\{width:60px;height:60px/);
  assert.match(html, /id="bpSide"/);
  assert.match(html, /class="bp-text"/, 'the posuk text sits on top of the side panel');
  assert.match(html, /class="bp-chip"/, 'boys who have not recorded are gray chips');
  assert.match(html, /class="bp-play"/, 'each boy has a play button');
  assert.match(html, /All boys<\/span>/);
  assert.match(html, /paler = fewer/);
  assert.match(html, /Nobody yet/);
  assert.doesNotMatch(html, /its color is how most of them scored/, 'the old score-based legend is gone');
  assert.doesNotMatch(html, /class-posuk-detail-inline'/, 'details no longer open under the tiles');
});

test('Translations: one recording for all the teacher\'s classes, a class can be turned off', () => {
  assert.deepEqual([...ctx.trOrderClasses('B', ['A', 'B', '*', 'C', 'bad id'])], ['B', 'A', 'C'], 'the open class first, no duplicates, no wildcard');
  assert.deepEqual([...ctx.trSaveTargets(new Set(), ['A', 'B', 'C'])], ['A', 'B', 'C'], 'a new recording goes to every class');
  assert.deepEqual([...ctx.trSaveTargets(new Set(['A', 'C']), ['A', 'B', 'C'])], ['A', 'C'], 're-recording keeps a class that was turned off, off');
  assert.deepEqual([...ctx.trSaveTargets(new Set(['OLD']), ['A', 'B'])], ['A', 'B'], 'a class that is no longer his does not block saving');
  // Same place the boys read from, so recordings made before this keep working.
  assert.match(html, /const TR_PATH = 'posukPractice\/translationAudio\/';/);
  for (const role of ['record', 'stop', 'play', 'rerecord', 'delete', 'classes']) assert.match(html, new RegExp("'" + role + "'"), 'button ' + role);
  assert.match(html, /✓ Recorded/);
  assert.match(html, /\.tr-text\{[^}]*font-size:2rem/, 'the posuk is as large as the boys see it');
});
