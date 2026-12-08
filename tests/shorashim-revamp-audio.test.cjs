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
  assert.ok(app.includes('say(e.en'), 'the line after an answer has its speaker button');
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

test('a wrong answer on a Hebrew-tile question names the right Hebrew (with nekudos) and its meaning, marked without color alone; the test shows nothing', () => {
  const fs2 = require('node:fs'), path2 = require('node:path');
  const app = fs2.readFileSync(path2.join(__dirname, '../shorashim/revamp/app.js'), 'utf8');
  const css = fs2.readFileSync(path2.join(__dirname, '../shorashim/revamp/style.css'), 'utf8');
  const html = fs2.readFileSync(path2.join(__dirname, '../shorashim/revamp/index.html'), 'utf8');
  assert.ok(app.includes('class="fbhe"') && app.includes('e.he') && app.includes("' = '") || app.includes('</span> = <span'), 'Hebrew = English in the feedback');
  assert.ok(/choices \.choice\.right::after\{content:"✓ correct"/.test(css), 'the right tile has a text mark');
  assert.ok(/choices \.choice\.wrong::after/.test(css));
  assert.ok(app.includes("if (st.mode === 'place') { if (b.dataset.id === id) b.classList.add('sel'); return; }"), 'the placement test still shows no right/wrong');
  assert.ok(html.includes('This takes a few minutes.') && !html.includes('About 5 minutes'));
});

test('a listening question shows the English word above the Hebrew choices with Hear it beside it', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '../shorashim/revamp/app.js'), 'utf8');
  assert.ok(app.includes('<span class="en">${esc(q.prompt.speak)}</span><button type="button" class="btn ghost speak" id="again">🔊 Hear it</button>'));
});
