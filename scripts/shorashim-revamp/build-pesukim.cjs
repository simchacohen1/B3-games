#!/usr/bin/env node
/* Shorashim: every pasuk each card is in, for the perakim that were checked word by word (static file, no Firebase). Used only to print cards for chosen pesukim.
   perakim.json keeps one place for each card; that is not enough to know what is in pesukim 1 to 20. Here every single word of the perek must be accounted for:
   its card, its card with a note, or "no card". Anything left over, counted twice, or not the same as the perek's own word list stops the build: nothing is guessed.
   Source: pesukim-words.json (checked by hand; to fix a word, change it there). Output: shorashim/revamp/pesukim.json. Usage: node scripts/shorashim-revamp/build-pesukim.cjs [--check] */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));
const OUT = path.join(root, 'shorashim', 'revamp', 'pesukim.json');
const nfc = s => String(s).normalize('NFC');
/* the words of a pasuk as they are read: the ksiv in (round) brackets and the {פ} marks are left out */
const wordsOf = pasuk => nfc(pasuk).replace(/\([^)]*\)|\{[^}]*\}|[[\]]/g, '').split(/[ \u05BE]+/).filter(w => /[א-ת]/.test(w));

function build(src = read('scripts', 'shorashim-revamp', 'pesukim-words.json')) {
  const list = read('scripts', 'shorashim-revamp', 'perakim-words.json').perakim, torah = read('weekly-quiz', 'torah-pointed.json').books.Genesis, perakim = {};
  Object.keys(src.perakim).forEach(n => {
    const s = src.perakim[n], ids = list[n].map(x => x[0]), known = new Set(ids), form = new Map(), used = new Set(), at = {}, notes = {}, sure = new Set(), fail = m => { throw new Error('Perek ' + n + ': ' + m); };
    const put = (w, v) => { w = nfc(w); if (form.has(w)) fail(w + ' is there twice'); form.set(w, v); };
    Object.keys(s.cards).forEach(id => { if (!known.has(id)) fail('no card ' + id); s.cards[id].forEach(w => put(w, [id])); });
    Object.keys(s.unsure).forEach(w => put(w, s.unsure[w])); s.none.forEach(w => put(w, []));
    ids.forEach(id => { at[id] = []; });
    const places = new Set();
    torah[n - 1].forEach((pasuk, i) => wordsOf(pasuk).forEach((w, k) => {
      const place = (i + 1) + '.' + (k + 1), special = s.at[place], v = special || form.get(w); if (!v) fail(place + ' ' + w + ' is not accounted for');
      if (special) places.add(place); else used.add(w);
      const [id, why] = v; if (!id) return; if (!known.has(id)) fail('no card ' + id);
      at[id].push((i + 1) * 100 + k + 1);
      if (why) (notes[id] = notes[id] || {})[(i + 1) * 100 + k + 1] = why; else sure.add(id);
    }));
    form.forEach((v, w) => { if (!used.has(w)) fail(w + ' is not in the perek'); });
    Object.keys(s.at).forEach(p => { if (!places.has(p)) fail('no place ' + p); });
    list[n].forEach(([id, first, w]) => { if (!at[id].length) fail(id + ' is in no pasuk'); if (Math.floor(at[id][0] / 100) !== first) fail(id + ' ' + w + ' is first in pasuk ' + Math.floor(at[id][0] / 100) + ', the word list says ' + first); });
    Object.keys(s.related).forEach(id => { if (!known.has(id)) fail('no card ' + id); });
    perakim[n] = { pesukim: torah[n - 1].length, at, notes, related: s.related };
  });
  return { version: 1, note: 'Built by scripts/shorashim-revamp/build-pesukim.cjs. Do not edit by hand. at: pasuk * 100 + the place of the word in the pasuk.', perakim };
}
module.exports = { build, wordsOf };
if (require.main === module) {
  const text = JSON.stringify(build()) + '\n';
  if (process.argv.includes('--check')) { const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === text; console.log(same ? 'pesukim.json is up to date' : 'pesukim.json is OUT OF DATE'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(OUT, text); console.log('wrote', OUT, text.length);
}
