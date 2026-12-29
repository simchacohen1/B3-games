'use strict';
/* Every built-in Shorashim word, small, for the friends-race function (backend/functions/shorashim-friends.js): { words: { id: [he, en] }, same: { other card's id: the word's own id } }.
   Source: bank.json, lists.json, perakim.json. Run after any of them changes: node scripts/shorashim-revamp/build-friends-words.cjs (tests/shorashim-friends.test.cjs checks it is up to date). */
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..', '..'), read = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'shorashim', 'revamp', f), 'utf8'));
const OUT = ['backend/functions', 'backend/functions-staging'].map(d => path.join(ROOT, d, 'shorashim-friends-words.json'));
function build() {
  const words = {}, same = {}, add = (id, e) => { if (e && e.he && e.en && !words[id]) words[id] = [e.he, e.en]; };
  read('bank.json').entries.forEach(e => add(e.id, e));
  read('lists.json').lists.forEach(l => (l.entries || []).forEach(e => add(e.id, e)));
  const per = read('perakim.json').words;
  Object.keys(per).forEach(id => { add(id, per[id]); (per[id].same || []).forEach(o => { same[o] = id; }); });
  return JSON.stringify({ words, same }) + '\n';
}
if (require.main === module) { const text = build(); OUT.forEach(f => fs.writeFileSync(f, text)); console.log(Object.keys(JSON.parse(text).words).length + ' words'); }
module.exports = { build, OUT };
