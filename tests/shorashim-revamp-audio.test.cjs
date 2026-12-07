const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs');
const app = fs.readFileSync('shorashim/revamp/app.js', 'utf8');
const html = fs.readFileSync('shorashim/revamp/index.html', 'utf8');

/* Boys who cannot read must be able to hear every English word on the page: each place that prints one also prints its 🔊 button. */
test('every place that shows an English word also has its 🔊 button', () => {
  const lines = app.split('\n');
  const show = (re) => lines.filter(l => re.test(l));
  // the English answer choices (the Hebrew ones are skipped)
  const choices = show(/class="cw/)[0] || ''; assert.match(choices, /\$\{heb \? '' : say\(c\.label\)\}/, 'English answer choices');
  assert.match(show(/matchEn'\)\.innerHTML/)[0], /say\(get\(id\)\.en\)/, 'match game English side');
  assert.match(show(/q\.prompt\.en\)/)[0], /say\(q\.prompt\.en/, 'English prompt (which Hebrew word means this?)');
  assert.match(show(/class="tile /)[0] + show(/s === 'new' \? '&nbsp;'/)[0], /say\(e\.en/, 'meanings on the home tiles');
  assert.match(app, /say\(ent\(item\.id\)\.en/, 'the "It is ..." line after an answer');
  assert.match(app, /\$\('introSpeak'\)\.onclick = \(\) => speak\(e\.en\)/, 'new word screen');
  assert.match(html, /id="introSpeak"[^>]*>🔊/, 'new word screen button is a 🔊');
  assert.match(app, /'again'[\s\S]{0,200}speak\(q\.prompt\.speak\)/, 'listen question');
  // one handler speaks whatever a .say button carries
  assert.match(app, /closest\('\.say'\)[\s\S]{0,120}speak\(b\.dataset\.say\)/);
});

test('no English word is printed without going through say() or a speak button', () => {
  // any template that prints an English field (.en / c.label for English choices) must sit next to say(
  const printers = app.split('\n').filter(l => /esc\((get\(id\)\.en|e\.en|q\.prompt\.en|c\.label)\)/.test(l));
  assert.ok(printers.length >= 4);
  for (const l of printers) assert.match(l, /say\(/, 'English printed without 🔊: ' + l.trim().slice(0, 90));
});

test('the 🔊 is a separate button, so tapping it never answers or selects', () => {
  const css = fs.readFileSync('shorashim/revamp/style.css', 'utf8');
  assert.match(css, /\.say\{/);
  assert.doesNotMatch(app.split('\n').filter(l => /class="say/.test(l)).join('\n'), /class="choice/);
});
