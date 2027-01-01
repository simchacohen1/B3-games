'use strict';
// Posuk Practice word translations: the owner's rules of 22 Dec 2026.
//  - they are made from the Hebrew itself, never from Kehot, Torah Umesorah or any other outside translation
//  - a perek stays hidden from boys until the owner approves it
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const data=JSON.parse(fs.readFileSync('record_pesukim/word-translations.json','utf8'));
const backend=fs.readFileSync('backend/functions/index.js','utf8');
const maker=backend.slice(backend.indexOf('exports.generateTranslationChunks = onRequest('),backend.indexOf('* gradeTranslationChunk — Firebase Cloud Function'));

test('the translation maker is given only the Hebrew',()=>{
  assert.ok(maker.length>1000);
  assert.doesNotMatch(maker,/fetchPosukPractice(Kehot|TorahUmesorah)Reference|classroomReferenceTranslation|posukTranslation/);
  assert.match(maker,/const userPrompt = `Posuk \(Hebrew\): \$\{String\(posukText\)\.trim\(\)\}`;/);
});

test('every perek says whether the owner approved it',()=>{
  for(const perakim of Object.values(data.sefarim))for(const [n,p] of Object.entries(perakim))
    assert.equal(typeof p.approved,'boolean','perek '+n);
});

test('perek 23 has all 20 pesukim and a meaning for every word except es',()=>{
  const p=data.sefarim.Bereishis['23'].pesukim;
  assert.deepEqual(Object.keys(p).map(Number),Array.from({length:20},(_,i)=>i+1));
  const bare=w=>w.replace(/[\u0591-\u05C7]/g,'');
  for(const [n,words] of Object.entries(p))for(const [he,en] of words){
    assert.match(he,/^[\u05D0-\u05EA\u05B0-\u05C7]+$/,n+' '+he);
    if(!en)assert.equal(bare(he),'את',n+' '+he+' has no meaning');
    else assert.match(en,/^[A-Za-z' -]+$/,n+' '+he);
  }
});
