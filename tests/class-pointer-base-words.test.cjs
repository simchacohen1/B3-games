'use strict';
// Hebrew tiles: the base word of each word, nouns included, and why a word is left out.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype',name),'utf8');
const P=require('../class-pointer-prototype/board-posuk-core.js');
const B=require('../class-pointer-prototype/board-base-words.js').make(P.norm);
const at=pasuk=>({book:'Bereishis',perek:23,pasuk});
const find={meaning:()=>'',shoresh:()=>'',base:B};
const label=(kind,word,pasuk)=>P.rows(kind,[word],find,at(pasuk))[0].label;

test('base words: nouns too, and the base word is not the shoresh',()=>{
  const base=(w,p)=>label('base',w,p),root=(w,p)=>label('shoresh',w,p);
  assert.equal(base('הַשָּׂדֶה',17),'שָׂדֶה');assert.equal(base('שְׂדֵה',17),'שָׂדֶה');
  assert.equal(base('בְּאׇזְנֵי',16),'אֹזֶן');
  assert.equal(base('שְׁמָעֵנִי',13),'שָׁמַע');assert.equal(root('שְׁמָעֵנִי',13),'שמע');
  assert.equal(base('מֵתִי',4),'מֵת');assert.equal(root('מֵתִי',4),'מות');
  assert.equal(base('וַיִּשְׁקֹל',16),'שָׁקַל');assert.equal(base('גְּבֻלוֹ',17),'גְּבוּל');
});

test('base words: a small word, a word a teacher must decide and a word nobody checked are three different things',()=>{
  const kind=(w,p)=>B.find(w,at(p))?.kind;
  assert.equal(kind('אֶת־',16),'small');assert.equal(kind('אֲשֶׁר',17),'small');
  assert.equal(kind('הָעֵץ',17),'review');assert.equal(kind('עֹבֵר',16),'review');assert.equal(kind('וַיָּקׇם',17),'review');
  assert.equal(kind('וַיָּקׇם',3),'base');assert.equal(kind('שֶׁקֶל',16),'same');
  assert.equal(B.find('בְּרֵאשִׁית',at(1)),null);
  for(const [w,p] of [['אֶת',16],['הָעֵץ',17],['עֹבֵר',16],['נַפְשְׁכֶם',8],['בְּרֵאשִׁית',1]])assert.equal(label('base',w,p),'',w+' is left out');
  assert.equal(B.has(at(5)),true);assert.equal(B.has({book:'Shemos',perek:23,pasuk:1}),false);assert.equal(B.has(null),false,'pasted words have no place, so nothing is guessed');
});

test('base words: the review list stays the same 25 words, and בֶּן and עַם beside them; none has a base word filled in',()=>{
  const rows=fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype','board-base-words.js'),'utf8').match(/review:'([^']+)'/)[1].split(',').map(x=>x.trim().split(' ')[0]);
  assert.equal(new Set(rows.map(P.norm)).size,26,'בְּנֵי and בְנֵי are one');
});

test('base word boards: the same base word twice accepts either word',()=>{
  const made=P.make('base',P.rows('base',['שְׂדֵה','גְּבֻלוֹ','בַּשָּׂדֶה'],find,at(17)),{tiles:40,tileText:40,label:40});
  assert.ok(!made.error);assert.equal(made.activity.instruction,'Drag each word to its base word');
  assert.equal(made.answers.b1.length,2);assert.deepEqual([...made.answers.b1].sort(),[...made.answers.b3].sort());assert.equal(made.answers.b2.length,1);
  assert.doesNotMatch(JSON.stringify(made.activity),/answers|info/);
});

test('a boy’s page never loads the base word list',()=>{
  for(const f of ['classroom.html','activity-share.js'])assert.doesNotMatch(read(f),/board-base-words/);
});
