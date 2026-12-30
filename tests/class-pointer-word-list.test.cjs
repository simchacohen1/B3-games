'use strict';
// Hebrew tiles: the reviewed words of Bereishis 6:19, 23 and 24. The fixture has every word of those pesukim, in order, with exactly what
// a teacher gets: word | English | shoresh or base word. "(name)" and so on = why the word is left out.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const P=require('../class-pointer-prototype/board-posuk-core.js');
const T=require('../class-pointer-prototype/board-tiles-core.js');
const LIST=require('../class-pointer-prototype/board-word-list.js');
const Bank=require('../shorashim/shoresh-bank.js');
const vocab=(()=>{const window={};new Function('window',read('shorashim/chumash-vocab.js'))(window);return window.FTT_CHUMASH_VOCAB})();
const find=P.lookup(Bank,vocab,LIST),plain=P.lookup(Bank,vocab);
const PESUKIM=[];
for(const line of read('tests/fixtures/hebrew-tiles-words-bereishis-23-24.txt').trim().split(/\r?\n/)){
  const place=/^(\d+):(\d+)$/.exec(line);
  if(place)PESUKIM.push({perek:+place[1],pasuk:+place[2],words:[]});
  else{const [word,meaning,shoresh]=line.split(' | ');PESUKIM.at(-1).words.push({word,meaning,shoresh})}
}
const placeOf=p=>({book:'Bereishis',perek:p.perek,pasuk:p.pasuk}),textOf=p=>p.words.map(w=>w.word).join(' ').replace(/־ /g,'־')+'׃';
const passage=(p,place=placeOf(p))=>({text:textOf(p),mark:'',part:null,place});
const got=(kind,p,place)=>P.passageRows(kind,[passage(p,place)],find,T.sourceWords);
const pointed=text=>/[\u05b0-\u05bb]/.test(text);
// The words of one perek, and the ones for the whole sefer.
const PEREK=LIST.filter(part=>part.perek),SEFER=LIST.filter(part=>!part.perek);
const entries=PEREK.flatMap(part=>part.words.trim().split('\n').flatMap(line=>{const [word,pesukim,english,root]=line.trim().split('|');return pesukim.split(',').map(n=>({perek:part.perek,pasuk:+n,word,english,root}))}));

test('all 14 words of 6:19, 275 of perek 23 and 919 of perek 24 give exactly the reviewed English and shoresh or base word',()=>{
  const count=n=>PESUKIM.filter(p=>p.perek===n).reduce((sum,p)=>sum+p.words.length,0);
  assert.equal(count(6),14);assert.equal(count(23),275);assert.equal(count(24),919);assert.equal(PESUKIM.filter(p=>p.perek===24).length,67);
  for(const p of PESUKIM)for(const kind of ['meaning','shoresh'])
    assert.deepEqual(got(kind,p).map(r=>r.word+' '+(r.label||'('+r.why+')')),p.words.map(w=>w.word+' '+w[kind]),p.perek+':'+p.pasuk+' '+kind);
});

test('every word has its English; only אֶת is left out, and no word is "not in our list"',()=>{
  for(const p of PESUKIM){
    // (24:33 has one word that is written and not read. It has no English either.)
    for(const r of got('meaning',p))assert.equal(!r.label,['אֵת','אֶת','וְאֵת','וְאֶת'].some(w=>P.norm(w)===P.norm(r.word))||r.word==='(ויישם)',r.word);
    for(const r of got('shoresh',p))assert.notEqual(r.why,'unknown',p.perek+':'+p.pasuk+' '+r.word);
  }
});

test('the owner’s words of 23:17: literal English, and nouns by their base word, never a made-up shoresh',()=>{
  const p=PESUKIM.find(x=>x.perek===23&&x.pasuk===17),m=got('meaning',p),s=got('shoresh',p);
  const label=(rows,word)=>rows.find(r=>P.norm(r.word)===P.norm(word));
  for(const [word,english] of [['שְׂדֵה','the field of'],['הַשָּׂדֶה','the field'],['בַּשָּׂדֶה','in the field'],['בְּכׇל','in all'],['וַיָּקׇם','and he got up'],['הָעֵץ','the tree'],['עֶפְרוֹן','Efron'],['מַמְרֵא','Mamre'],['בַּמַּכְפֵּלָה','in Machpelah']])
    assert.equal(label(m,word).label,english);
  for(const [word,base] of [['שְׂדֵה','שָׂדֶה'],['הַשָּׂדֶה','שָׂדֶה'],['בַּשָּׂדֶה','שָׂדֶה'],['וְהַמְּעָרָה','מְעָרָה'],['הָעֵץ','עֵץ'],['וְכׇל','כָּל'],['בְּכׇל','כָּל']])assert.equal(label(s,word).label,base);
  for(const name of ['עֶפְרוֹן','מַמְרֵא','בַּמַּכְפֵּלָה']){assert.equal(label(s,name).label,'');assert.equal(label(s,name).why,'name')}
  const made=P.make('shoresh',s,T.LIMITS);
  assert.equal(made.activity.instruction,'Drag each word to its shoresh or base word');
  // Any of the three "field" words is right in any of the three boxes that say שָׂדֶה.
  const boxes=made.activity.boxes.filter(b=>b.label==='שָׂדֶה');assert.equal(boxes.length,3);
  for(const b of boxes)assert.equal(made.answers[b.id].length,3);
  assert.equal(P.make('shoresh',s.filter(r=>r.label&&!pointed(r.label)),T.LIMITS).activity.instruction,'Drag each word to its shoresh');
});

test('final review: one word is one label everywhere, and "and plead!" follows Rashi on 23:8',()=>{
  const all=kind=>PESUKIM.flatMap(p=>got(kind,p).map(r=>({at:p.perek+':'+p.pasuk,word:r.word.replace(/[^א-ת]/g,''),label:r.label})));
  const meaning=(at,word)=>all('meaning').find(r=>r.at===at&&r.word===word).label;
  assert.equal(meaning('23:8','ופגעו'),'and plead!');
  assert.equal(meaning('23:9','בכסף'),'with silver');
  assert.equal(meaning('23:6','בתוכנו'),'in our midst');assert.equal(meaning('23:9','בתוככם'),'in your midst');
  // A word that belongs to the next one says "of", like "the cave of".
  for(const [at,word,english] of [['23:7','לעם','to the nation of'],['23:12','עם','the nation of'],['23:13','עם','the nation of'],['23:10','שער','the gate of'],['23:18','שער','the gate of'],['23:13','כסף','the silver of']])assert.equal(meaning(at,word),english,at);
  // Two boxes for one base (פנה and פָּנִים, or עיר and עִיר) would mark a right answer wrong.
  const byLetters=new Map();
  for(const {label} of all('shoresh'))if(label){const bare=label.replace(/[^א-ת]/g,'');byLetters.set(bare,(byLetters.get(bare)||new Set()).add(label))}
  for(const [bare,labels] of byLetters)assert.equal(labels.size,1,bare+': '+[...labels]);
  assert.ok(!byLetters.has('פנים'));
});

test('a noun’s base word has nekudos and a shoresh is plain letters; the undecided ones are left to the teacher',()=>{
  for(const e of entries){
    if(!e.root)continue;
    if(e.root[0]==='@')assert.match(e.root,/^@(name|number|small|ask)$/);
    else if(!pointed(e.root))assert.match(e.root,/^[א-ת]{3}$/,e.word);
  }
  assert.deepEqual([...new Set(entries.filter(e=>e.root==='@ask').map(e=>e.word))].sort(),['גֵּר','וַיִּשְׁתַּחוּ','יִכְלֶה','לִקְרָאתָהּ','לִקְרָאתֵנוּ','וָאֶשְׁתַּחֲוֶה','וּמִגְדָּנֹת'].sort());
});

test('every line of the list is really used in its pasuk, once, and fits a box',()=>{
  const seen=new Set();
  for(const e of entries){
    const p=PESUKIM.find(x=>x.perek===e.perek&&x.pasuk===e.pasuk),key=[e.perek,e.pasuk,P.norm(e.word)].join(' ');
    assert.ok(p?.words.some(w=>P.norm(w.word)===P.norm(e.word)),e.perek+':'+e.pasuk+' '+e.word);
    assert.ok(!seen.has(key),'written twice: '+key);seen.add(key);
    assert.ok(e.english.length<=T.LIMITS.label);
  }
});

test('nowhere else changes: the same words in another pasuk, perek or sefer, or pasted, are read by the bank alone',()=>{
  const bank=(kind,word)=>plain[kind](word),find=P.lookup(Bank,vocab,PEREK),got=(kind,p,place)=>P.passageRows(kind,[passage(p,place)],find,T.sourceWords);
  for(const p of PESUKIM)for(const place of [null,{book:'Shemos',perek:p.perek,pasuk:p.pasuk},{book:'Bereishis',perek:p.perek+20,pasuk:p.pasuk},{book:'Bereishis',perek:p.perek,pasuk:p.pasuk+100}])for(const kind of ['meaning','shoresh'])
    for(const r of got(kind,p,place))if(!['the years of','its border'].includes(r.label))assert.equal(r.label,bank(kind,r.word),r.word);
  for(const item of vocab)for(const kind of ['meaning','shoresh'])assert.equal(find[kind](item.front),plain[kind](item.front));
});

test('what a teacher types or clears still wins, and the answers stay off the board',()=>{
  const p=PESUKIM.find(x=>x.perek===24&&x.pasuk===1),rows=got('meaning',p).map((r,i)=>i===0?{...r,label:'my own words'}:i===1?{...r,label:''}:r),made=P.make('meaning',rows,T.LIMITS);
  const labels=made.activity.boxes.map(b=>b.label);
  assert.ok(labels.includes('my own words'));assert.ok(!labels.includes('old'));assert.ok(!JSON.stringify(made.activity).includes('answers'));
  assert.deepEqual(T.cleanActivity?T.cleanActivity(made.activity)?.boxes:made.activity.boxes,made.activity.boxes);
});

test('only the teacher’s page loads the list, with the other word lists',()=>{
  const s=read('class-pointer-prototype/student-boards.js');
  assert.match(s,/add\('class-pointer-prototype\/board-word-list\.js\?v=/);assert.match(s,/Posuk\.lookup\(window\.ShorashimBank,window\.FTT_CHUMASH_VOCAB,window\.ClassPointerWordList\)/);
  assert.doesNotMatch(read('class-pointer-prototype/classroom.html'),/board-word-list/);
});

test('the owner’s pasuk, 6:19: every word is ready, not five of fourteen',()=>{
  const p=PESUKIM.find(x=>x.perek===6),m=got('meaning',p),was=P.passageRows('meaning',[passage(p)],plain,T.sourceWords);
  assert.equal(was.filter(r=>r.label).length,5);assert.equal(m.filter(r=>r.label).length,14);
  for(const [word,english] of [['וּמִכׇּל','and from all'],['הָחַי','the living'],['מִכׇּל','from all'],['שְׁנַיִם','two'],['תָּבִיא','you will bring'],['לְהַחֲיֹת','to keep alive']])
    assert.equal(m.find(r=>P.norm(r.word)===P.norm(word)).label,english);
});

test('perek 24: a word that means something else here does not keep its usual meaning',()=>{
  const label=(pasuk,word,kind='meaning')=>got(kind,PESUKIM.find(x=>x.perek===24&&x.pasuk===pasuk)).find(r=>r.word.replace(/[^א-ת]/g,'')===word).label;
  assert.equal(label(29,'לבן'),'Lavan');assert.equal(label(50,'לבן'),'Lavan');
  assert.equal(label(29,'העין'),'the spring');assert.equal(label(63,'עיניו'),'his eyes');
  assert.equal(label(8,'תשב'),'you will bring back');assert.equal(label(8,'תשב','shoresh'),'שוב');
  assert.equal(label(55,'תשב'),'she will stay');assert.equal(label(55,'תשב','shoresh'),'ישב');
  assert.equal(label(38,'תלך'),'you will go');assert.equal(label(39,'תלך'),'she will go');
  assert.equal(label(14,'כי'),'that');assert.equal(label(41,'כי'),'when');
});

test('the counting script reads the same words as the window',()=>{
  const C=require('../scripts/hebrew-tiles-coverage.cjs'),six=C.pasuk('Bereishis',6,19);
  assert.deepEqual(C.count(six),{words:14,english:14,shoresh:14});
  assert.equal(C.count(C.perekWords('Bereishis',24)).shoresh,919);
});

test('every pasuk of perek 24 now makes boards that fit, with each word on one of them',()=>{
  for(const p of PESUKIM.filter(x=>x.perek===24))for(const kind of ['meaning','shoresh']){
    const rows=got(kind,p),{boards,skipped}=P.boardsFrom(kind,[passage(p)],rows,{limits:T.LIMITS,fits:T.fitsBoard});
    assert.deepEqual(skipped,[],p.pasuk+' '+kind);
    assert.equal(boards.reduce((n,b)=>n+b.activity.tiles.length,0),rows.filter(r=>r.label).length,p.pasuk+' '+kind);
    for(const b of boards)assert.ok(T.cleanActivity(b.activity)&&T.fitsBoard(b.activity),p.pasuk+' '+kind);
  }
});

// ---- The commonest words, for the whole of Bereishis ----
const Count=require('../scripts/hebrew-tiles-coverage.cjs'),TORAH=JSON.parse(read('weekly-quiz/torah-pointed.json')).books.Genesis;
const ALL=TORAH.flatMap((pesukim,i)=>pesukim.map((_,j)=>({at:(i+1)+':'+(j+1),words:Count.pasuk('Bereishis',i+1,j+1)}))),AT=new Map(ALL.map(p=>[p.at,p.words]));
const lines=SEFER.flatMap(part=>part.words.trim().split('\n').map(line=>{const [word,where,english,root]=line.split('|');return{word,where,english,root,key:P.norm(word),all:where[0]==='*',refs:where.replace(/^\*\s*-?/,'').split(',').filter(Boolean)}}));

test('sefer list: every place it names has that word, no place is named twice, and every line is used',()=>{
  const named=new Set(),everywhere=new Set();
  for(const l of lines){
    assert.match(l.where,/^(\*( -\d+:\d+(,\d+:\d+)*)?|\d+:\d+(,\d+:\d+)*)$/,l.word+' '+l.where);
    for(const at of l.refs)assert.ok(AT.get(at)?.some(w=>P.norm(w.word)===l.key),l.word+' '+at);
    if(l.all){assert.ok(!everywhere.has(l.key),l.word+' twice');everywhere.add(l.key);assert.ok(ALL.some(p=>p.words.some(w=>P.norm(w.word)===l.key)),l.word)}
    else for(const at of l.refs){const k=l.key+' '+at;assert.ok(!named.has(k),l.word+' '+at+' twice');named.add(k);assert.ok(AT.get(at).some(w=>P.norm(w.word)===l.key&&(!l.english||w.english===l.english)),l.word+' '+at)}
    assert.ok(l.english.length<=T.LIMITS.label);
    if(l.root&&l.root[0]==='@')assert.match(l.root,/^@(name|number|small|ask)$/);else if(l.root&&!pointed(l.root))assert.match(l.root,/^[א-ת]{3}$/,l.word);
  }
});

test('sefer list: a word that means something else in one pasuk has its own English there, or none',()=>{
  const says=(at,word,k='english')=>AT.get(at).find(w=>P.norm(w.word)===P.norm(word))[k];
  for(const [at,word,english] of [
    ['5:7','שֶׁבַע','seven'],['26:33','שֶׁבַע','Sheva'],['14:18','אֵל','G-d'],['28:19','אֵל','Eil'],['19:8','הָאֵל','these'],['31:13','הָאֵל','the G-d'],
    ['34:2','שְׁכֶם','Shechem'],['9:23','שְׁכֶם','the shoulder of'],['48:22','שְׁכֶם',''],['30:6','דָּן','Dan'],['15:14','דָּן','judging'],['11:18','רְעוּ','Re\'u'],['29:7','רְעוּ','graze!'],
    ['12:12','וְהָיָה','and it will be'],['38:9','וְהָיָה','and it was'],['28:12','אַרְצָה','to the ground'],['12:5','אַרְצָה','to the land of'],
    ['3:3','מִמֶּנּוּ','from it'],['26:16','מִמֶּנּוּ','from us'],['48:19','מִמֶּנּוּ','from him'],['23:6','מִמֶּנּוּ','from us'],['43:20','בִּי',''],['6:2','הָאֱלֹהִים',''],['5:22','הָאֱלֹהִים','G-d'],
    ['13:7','מִקְנֵה','the livestock of'],['49:32','מִקְנֵה','the purchase of'],['28:2','בֵּיתָה','to the house of'],['39:14','בֵּיתָה','her house'],['45:12','פִּי','my mouth']
  ].filter(x=>AT.get(x[0]).some(w=>P.norm(w.word)===P.norm(x[1]))))assert.equal(says(at,word),english,at+' '+word);
  // The gods of other people are not called by the same name.
  assert.equal(says('35:2','אֱלֹהֵי'),'the gods of');assert.equal(says('31:53','אֱלֹהֵי'),'');
});

test('sefer list: only Bereishis changes; pasted words and the other sefarim are read by the bank alone',()=>{
  for(const l of lines){
    for(const place of [undefined,null,{book:'Shemos',perek:1,pasuk:1},{book:'Devarim',perek:24,pasuk:1}])assert.equal(find.at(l.word,place),undefined,l.word);
    if(l.all)for(const at of l.refs)if(!lines.some(x=>!x.all&&x.key===l.key&&x.refs.includes(at)))assert.equal(find.at(l.word,{book:'Bereishis',perek:+at.split(':')[0],pasuk:+at.split(':')[1]}),undefined,l.word+' '+at);
  }
});

test('all of Bereishis: no pasuk has two spellings of one base word, and more than two thirds of the words have English',()=>{
  for(const p of ALL){const by=new Map();for(const w of p.words)if(w.shoresh){const bare=w.shoresh.replace(/[^א-ת]/g,'');assert.equal(by.get(bare)??w.shoresh,w.shoresh,p.at+' '+w.word);by.set(bare,w.shoresh)}}
  const c=Count.count(ALL.flatMap(p=>p.words));assert.ok(c.english/c.words>.69,JSON.stringify(c));
});

test('all of Bereishis: every pasuk still makes boards that fit',()=>{
  TORAH.forEach((pesukim,i)=>pesukim.forEach((_,j)=>{const at=(i+1)+':'+(j+1),place={book:'Bereishis',perek:i+1,pasuk:j+1},one={text:AT.get(at).map(w=>w.word).join(' ').replace(/־ /g,'־'),mark:'',part:null,place};
    for(const kind of ['meaning','shoresh']){
      const rows=P.passageRows(kind,[one],find,T.sourceWords),known=rows.filter(r=>r.label).length;if(known<2)continue; // one word alone is no activity
      const {boards,skipped}=P.boardsFrom(kind,[one],rows,{limits:T.LIMITS,fits:T.fitsBoard});
      assert.deepEqual(skipped,[],at+' '+kind);assert.equal(boards.reduce((n,b)=>n+b.activity.tiles.length,0),known,at+' '+kind);
    }}));
});
