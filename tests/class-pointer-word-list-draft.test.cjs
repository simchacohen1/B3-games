'use strict';
// The Perek 23 word list is a DRAFT for a teacher to check. Its pieces must join back to the exact word, and no page may load it
// before it is approved.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const list=JSON.parse(fs.readFileSync(path.join(root,'docs/hebrew-tiles/perek-23-words.draft.json'),'utf8'));
test('prefixes + base + endings are exactly the word, with nothing added or lost',()=>{
  assert.ok(list.words.length>100);
  const norm=s=>s.normalize('NFD');
  for(const w of list.words){
    assert.equal(norm(w.prefixes.map(p=>p[0]).join('')+w.base+w.endings.map(p=>p[0]).join('')),norm(w.word));
    assert.ok(w.meaning&&w.pesukim.every(n=>n>=1&&n<=20),w.word);
    assert.match(w.shoresh,/^$|^[א-ת]{2,4}$/,w.word);
    for(const [,m] of w.prefixes.concat(w.endings))assert.ok(m,w.word+': every piece says what it means');
  }
  assert.equal(new Set(list.words.map(w=>norm(w.word))).size,list.words.length);
});
test('until it is approved no page loads it',()=>{
  if(list.approved)return;
  for(const f of fs.readdirSync(path.join(root,'class-pointer-prototype')).filter(f=>/\.(js|html)$/.test(f)))assert.doesNotMatch(fs.readFileSync(path.join(root,'class-pointer-prototype',f),'utf8'),/perek-23-words/,f);
});
