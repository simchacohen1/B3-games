'use strict';
// Shorashim never says Hebrew aloud, on any of its pages, old links included; the English beside it is still read (owner, 28 Dec 2026, issue 1604).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const { only } = require('../shorashim/english-only.js'), Bank = require('../shorashim/shoresh-bank.js');
const HEB = /[\u0590-\u05FF\uFB1D-\uFB4F]/;

test('the Hebrew part is dropped and the English is kept', () => {
  for (const [raw, want] of [['to eat אוכל', 'to eat'], ['and (וַ־ can also be Vav HaHipuch)', 'and'], ['land - אֶרֶץ', 'land'], ['אוֹר = light', 'light'], ['ox, שׁוֹר', 'ox'], ['אֶרֶץ', ''], ['\uFB2A', ''], ['', ''], [null, ''],
    ['saw / appeared', 'saw / appeared'], ['Weight (like in a scale)', 'Weight (like in a scale)'], ['Threw/shot', 'Threw/shot'], ["Don't", "Don't"]]) assert.equal(only(raw), want, String(raw));
});

test('every meaning in every Shorashim word file gives English and no Hebrew', () => {
  let n = 0, mixed = 0;
  const check = (en, where) => { n++; if (HEB.test(en)) mixed++; else assert.equal(only(en), en.trim(), where); const said = only(en); assert.match(said, /[a-z0-9]/i, where + ': ' + en); assert.doesNotMatch(said, HEB, where); };
  for (const f of ['bank.json', 'lists.json', 'perakim.json']) (function go(o, k) { if (typeof o === 'string') { if (k === 'en') check(o, f); } else if (o && typeof o === 'object') Object.keys(o).forEach(x => go(o[x], x)); })(JSON.parse(read('shorashim/revamp/' + f)), '');
  for (const f of ['shorashim/app.js', 'shorashim/booklet-3rd-grade.js', 'shorashim/chumash-vocab.js']) for (const m of read(f).matchAll(/"?\benglish"?\s*:\s*"((?:[^"\\]|\\.)*)"/g)) check(m[1], f);
  Bank.ROOTS.forEach(r => check(r.gloss, 'shoresh ' + r.id));
  assert.ok(n > 2000, 'looked at ' + n); assert.ok(mixed >= 15, 'the shoresh bank does hold mixed meanings (' + mixed + ')');
});

test('the old copy of the page (an old link) says only the English, and only with an English voice', () => {
  const vm = require('node:vm'), src = read('preview-pointer-repair/shorashim/app.js'), at = src.indexOf('  let voiceCache=[];'), from = src.lastIndexOf('(function(){', at), to = src.indexOf('})();', at) + 5;
  for (const [voices, want] of [[[{ lang: 'he-IL', name: 'Hila' }], []], [[{ lang: 'he-IL', name: 'Hila' }, { lang: 'en-US', name: 'Sam' }], [['to eat', 'en-US']]]]) {
    const said = [], speechSynthesis = { getVoices: () => voices, cancel() {}, speak(u) { said.push([u.text, u.lang]); } };
    const window = { ShorashimEnglish: { only } }; vm.runInNewContext(src.slice(from, to), { window, speechSynthesis, SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } } });
    window.__speakNatural('to eat אוכל'); window.__speakNatural('אֶרֶץ'); assert.deepEqual(said, want);
  }
});

test('all Shorashim speech goes through the guard', () => {
  const app = read('shorashim/revamp/app.js'), old = read('shorashim/app.js'), copy = read('preview-pointer-repair/shorashim/app.js');
  assert.equal((app.match(/SolsVoice\.speak\(/g) || []).length, 1); assert.match(app, /function speak\(raw\) \{ const text = window\.ShorashimEnglish\.only\(raw\); if \(text && window\.SolsVoice\)/);
  assert.equal((old.match(/SolsVoice\.speak\(/g) || []).length, 2); assert.equal((old.match(/ShorashimEnglish\.only\(/g) || []).length, 2);
  assert.match(copy, /ShorashimEnglish\.only\(text\)/); assert.doesNotMatch(copy, /voiceCache\[0\]/, 'never a voice of another language');
  assert.match(read('preview-pointer-repair/audio-mode.js'), /shorashim[^\n]*ShorashimEnglish\.only\(text\)/);
  for (const f of ['shorashim/revamp/index.html', 'shorashim/index.html', 'preview-pointer-repair/shorashim/index.html']) { const h = read(f), g = h.indexOf('english-only.js?v='); assert.ok(g > 0 && g < h.search(/<script src="app\.js\?v=/), f); }
  // no other file of Shorashim talks to a browser voice by itself
  const files = fs.readdirSync(path.join(__dirname, '../shorashim')).map(f => 'shorashim/' + f).concat(fs.readdirSync(path.join(__dirname, '../shorashim/revamp')).map(f => 'shorashim/revamp/' + f)).filter(f => /\.(js|html)$/.test(f));
  for (const f of files) assert.doesNotMatch(read(f), /speechSynthesis|SpeechSynthesisUtterance|FTTAudio|new Audio\(/, f);
});
