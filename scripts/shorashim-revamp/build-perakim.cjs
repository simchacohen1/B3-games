#!/usr/bin/env node
/* Shorashim Perakim: which words of our own lists appear in each perek of Bereishis, and in the perakim of the other seforim that were checked so far (static file, no Firebase).
   Source: perakim-words.json (checked by hand; to fix a word, change it there). Hebrew and English come from bank.json / lists.json, so a card reads the same everywhere.
   Every word is checked to really be written in its pasuk (weekly-quiz/torah-pointed.json).
   Output: shorashim/revamp/perakim.json. Usage: node scripts/shorashim-revamp/build-perakim.cjs [--check] */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const Source = require(path.join(root, 'shorashim', 'revamp', 'source.js'));
const read = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));
const OUT = path.join(root, 'shorashim', 'revamp', 'perakim.json');
const letters = s => String(s).replace(/\([^)]*\)|\{[^}]*\}/g, '').replace(/[^א-ת]/g, '');

function build() {
  const src = read('scripts', 'shorashim-revamp', 'perakim-words.json');
  const cards = new Map();
  read('shorashim', 'revamp', 'bank.json').entries.forEach(e => cards.set(e.id, e));
  read('shorashim', 'revamp', 'lists.json').lists.forEach(l => (l.entries || []).forEach(e => cards.set(e.id, e)));
  const books = read('weekly-quiz', 'torah-pointed.json').books, aliases = new Set(Object.values(src.sameWord).flat());
  const words = {}, perakim = {}, more = {}, owner = new Map();
  const perek = (n, pesukim, list) => {
    const seen = new Set();
    return list.map(([id, pasuk, form]) => {
      const card = cards.get(id);
      if (!card) throw new Error('Perek ' + n + ': no card ' + id);
      if (seen.has(id)) throw new Error('Perek ' + n + ': ' + id + ' is there twice');
      if (aliases.has(id)) throw new Error('Perek ' + n + ': ' + id + ' is another card of a word that has its own');
      if (!letters(pesukim[pasuk - 1]).includes(letters(form))) throw new Error('Perek ' + n + ':' + pasuk + ' does not have ' + form);
      seen.add(id);
      words[id] = { he: card.he, en: card.en };
      return id;
    });
  };
  books.Genesis.forEach((pesukim, i) => { perakim[String(i + 1)] = perek(String(i + 1), pesukim, src.perakim[i + 1]); });
  Object.keys(src.more).forEach(ref => {
    const at = Source.place(ref), pesukim = at && at.book && books[at.torah][at.n - 1];
    if (!pesukim) throw new Error('no such perek: ' + ref);
    more[ref] = perek(ref, pesukim, src.more[ref]);
    (src.leftOut[ref] || []).forEach(([pasuk, form, why]) => { if (!why || !letters(pesukim[pasuk - 1]).includes(letters(form))) throw new Error(ref + ': bad left out word ' + form); });
  });
  Object.keys(src.sameWord).forEach(id => {
    if (!words[id]) throw new Error('sameWord: ' + id + ' is in no perek');
    src.sameWord[id].forEach(o => { if (!cards.has(o) || words[o] || owner.has(o)) throw new Error('sameWord: bad card ' + o); owner.set(o, id); });
    words[id].same = src.sameWord[id];
  });
  src.noPicture.forEach(id => { if (!aliases.has(id)) throw new Error('noPicture: ' + id + ' is not in sameWord'); });
  return { version: 1, note: 'Built by scripts/shorashim-revamp/build-perakim.cjs. Do not edit by hand.', words, perakim, more, noPicture: src.noPicture };
}
module.exports = { build };
if (require.main === module) {
  const text = JSON.stringify(build()) + '\n';
  if (process.argv.includes('--check')) { const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === text; console.log(same ? 'perakim.json is up to date' : 'perakim.json is OUT OF DATE'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(OUT, text); console.log('wrote', OUT, text.length);
}
