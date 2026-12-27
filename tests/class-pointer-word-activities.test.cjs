'use strict';
// 🧱 Build the Word and ✂️ Break Down the Word: the pilot words, one board for each, checking, tapping and saving.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const W=require('../class-pointer-prototype/board-words-core.js');
const T=require('../class-pointer-prototype/board-tiles-core.js');
const P=require('../class-pointer-prototype/board-posuk-core.js');
const plain=v=>JSON.parse(JSON.stringify(v));
const word=he=>W.WORDS.find(w=>w.word===he);
const item=(he,pasuk)=>({word:word(he),pasuk:pasuk||word(he).pesukim[0]});
const place={book:'Bereishis',perek:23};
// Every tile where it belongs, put in through the same moves a boy makes.
function solve(m,skip=0){
  let state=T.defaultState(m.activity);
  for(const [box,want] of Object.entries(m.answers))for(const id of (want.all||[want[0]]).slice(skip&&want.all?skip:0)){state=T.move(m.activity,state,{id,x:.5,y:.7,box});assert.ok(state,box+' takes '+id)}
  return state;
}

test('the pilot is exactly the eight agreed words, each with pieces and letters that make the real word',()=>{
  assert.deepEqual(W.WORDS.map(w=>w.word).sort(),['בְּאֶרֶץ','וַיְדַבֵּר','קִבְרוֹ','שְׁמָעֵנוּ','הָאָרֶץ','לִקְבֹּר','שְׁמָעֵנִי','הַכֶּסֶף'].sort());
  const draft=JSON.parse(read('docs/hebrew-tiles/perek-23-words.draft.json'));
  assert.equal(draft.approved,false,'the draft list stays a draft');
  for(const w of W.WORDS){
    assert.equal([...w.prefixes.map(p=>p[0]),w.base,...w.endings.map(p=>p[0])].join(''),w.word);
    assert.equal(W.letters(w.word).join(''),w.word);
    assert.equal(new Set(W.letters(w.word)).size,W.letters(w.word).length,'no letter twice, so a letter has one right box');
    assert.equal(W.bare(w.base),W.bare(w.shoresh),'only words whose shoresh is all there');
    const row=draft.words.find(d=>W.same(d.word,w.word)),n=v=>JSON.parse(JSON.stringify(v).normalize('NFD'));
    assert.deepEqual(n([w.pesukim,w.prefixes,w.base,w.endings,w.shoresh,w.meaning]),n([row.pesukim,row.prefixes,row.base,row.endings,row.shoresh,row.meaning]));
    assert.equal(row.ask,undefined,'none of the words with an open question');
  }
});

test('only the words of the picked pesukim, or of the picked phrase, and never in another perek',()=>{
  const at=(nums,list)=>W.inPesukim(place,nums,list).map(i=>i.word.word);
  assert.deepEqual(at([6]),['קִבְרוֹ','שְׁמָעֵנוּ']);
  assert.deepEqual(at([13]),['וַיְדַבֵּר','הָאָרֶץ','שְׁמָעֵנִי']);
  assert.deepEqual(at([12,13]).filter(w=>w==='הָאָרֶץ').length,1,'a word that comes twice is one board');
  assert.deepEqual(at([6],['שְׁמָעֵ֣נוּ ׀','אֲדֹנִי'].map(t=>t.split(' ')[0])),['שְׁמָעֵנוּ'],'with its trop');
  assert.deepEqual(at([1]),[]);
  assert.deepEqual(W.inPesukim({book:'Bereishis',perek:24},[2]),[]);
  assert.deepEqual(W.inPesukim({book:'Shemos',perek:23},[2]),[]);
});

test('practice words are other pilot words with a true shared part, and say which',()=>{
  const why=nums=>Object.fromEntries(W.related(W.inPesukim(place,nums)).map(i=>[i.word.word,i.why]));
  const six=why([6]);
  assert.equal(six['שְׁמָעֵנִי'],'same shoresh: שמע');assert.equal(six['לִקְבֹּר'],'same shoresh: קבר');
  assert.equal(six['הַכֶּסֶף'],undefined,'nothing shared: not offered');
  assert.equal(why([7])['הַכֶּסֶף'],'same prefix: ה (the)');
  assert.ok(!('קִבְרוֹ' in six));
});

test('build: the English is shown, the pieces are mixed with others, and only the right ones in order are right',()=>{
  for(const w of W.WORDS)for(let n=0;n<40;n++){
    const m=W.make('build',{word:w,pasuk:w.pesukim[0]},{ref:'בראשית פרק כ״ג, פסוק י״ג'}),a=m.activity;
    assert.deepEqual(plain(T.cleanActivity(plain(a))),plain(a),'nothing is lost on the way to a boy');
    assert.equal(a.cue,w.meaning);assert.doesNotMatch(JSON.stringify(a),/answers/);
    assert.ok(a.tiles.length>a.boxes.length,'some pieces do not belong');
    assert.equal(new Set(a.tiles.map(t=>W.bare(t.text))).size,a.tiles.length,'no two pieces that look the same');
    assert.deepEqual(a.boxes.map(b=>a.tiles.find(t=>t.id===m.answers[b.id][0]).text).join(''),w.word);
    const done=solve(m);assert.ok(T.isFull(a,done));assert.ok(P.isRight(m.answers,done));
  }
  const m=W.make('build',item('וַיְדַבֵּר')),swap=T.defaultState(m.activity);
  const ids=m.activity.boxes.map(b=>m.answers[b.id][0]);
  let s=swap;[[ids[1],'b1'],[ids[0],'b2'],[ids[2],'b3']].forEach(([id,box])=>{s=T.move(m.activity,s,{id,x:.5,y:.8,box})});
  assert.deepEqual(P.score(m.answers,s),{marks:{b1:false,b2:false,b3:true},right:1,total:3});
});

test('break down: several letters in a box, a box may stay empty, and every letter must be somewhere',()=>{
  const m=W.make('break',item('קִבְרוֹ')),a=m.activity;
  assert.deepEqual(a.boxes.map(b=>b.label),['Prefix','Shoresh: grave','Ending: his']);
  assert.deepEqual(plain(T.cleanActivity(plain(a))),plain(a));
  const done=solve(m);
  assert.ok(T.isFull(a,done));assert.deepEqual(P.score(m.answers,done),{marks:{b1:true,b2:true,b3:true},right:3,total:3});
  const missing=done.map(t=>t.id==='t1'?{...t,box:''}:t);
  assert.equal(T.isFull(a,missing),false);assert.equal(P.score(m.answers,missing),null);
  const wrong=T.move(a,done,{id:'t1',x:.8,y:.7,box:'b1'});
  assert.deepEqual(P.score(m.answers,wrong).marks,{b1:false,b2:false,b3:true});
  // The letters stand in the order of the word, right to left, however they were put in.
  let s=T.defaultState(a);for(const id of ['t3','t1','t2'])s=T.move(a,s,{id,x:.5,y:.7,box:'b2'});
  const x=id=>s.find(t=>t.id===id).x;assert.ok(x('t1')>x('t2')&&x('t2')>x('t3'));
  assert.deepEqual(T.cleanState(a,plain(s)),s,'the same after saving');
});

test('break down for older boys: no meaning is given away, letters and meanings each have their own boxes',()=>{
  const m=W.make('break',item('הָאָרֶץ'),{match:true}),a=m.activity;
  assert.deepEqual(a.boxes.map(b=>b.label),['Prefix','Shoresh','Ending','Prefix means','Shoresh means','Ending means']);
  assert.equal(a.say,undefined);
  const english=a.tiles.filter(t=>/[a-z]/.test(t.text));
  assert.deepEqual(english.map(t=>t.text).sort(),['(nothing)','land','the']);
  const home=T.defaultState(a);
  assert.equal(T.move(a,home,{id:english[0].id,x:.5,y:.7,box:'b1'}),null);
  assert.equal(T.move(a,home,{id:'t1',x:.5,y:.9,box:'b4'}),null);
  assert.ok(P.isRight(m.answers,solve(m)));
});

test('nothing on a word board overlaps or leaves the board, in every arrangement and at Large',()=>{
  for(const w of W.WORDS)for(const made of [W.make('build',{word:w,pasuk:2}),W.make('break',{word:w,pasuk:2}),W.make('break',{word:w,pasuk:2},{match:true})])for(const style of [undefined,{size:'large',bold:true}]){
    const a=T.cleanActivity({...made.activity,...(style?{style}:{})}),W_=1366,H=768,boxes=T.boxLayout(a).map(b=>[b.x-b.w/2,b.y-b.h/2,b.x+b.w/2,b.y+b.h/2]);
    const tiles=state=>state.map(t=>{const s=T.tileSize(a,a.tiles.find(x=>x.id===t.id).text,W_);return[t.x-s.w/W_/2,t.y-s.h/H/2,t.x+s.w/W_/2,t.y+s.h/H/2]});
    const check=(list,why)=>list.forEach((r,i)=>{assert.ok(r[0]>=0&&r[1]>=0&&r[2]<=1&&r[3]<=1,why+' '+w.word+JSON.stringify(r));list.slice(i+1).forEach(q=>assert.ok(r[2]<=q[0]+.001||q[2]<=r[0]+.001||r[3]<=q[1]+.001||q[3]<=r[1]+.001,why+' '+w.word))});
    check([...boxes,...tiles(T.defaultState(a))],'start');
    // The name of a box is a line at its top. No tile in the box reaches it.
    const names=T.boxLayout(a).map(b=>[b.x-b.w/2,b.y-b.h/2,b.x+b.w/2,b.y-b.h/2+T.LABEL*1.45]);
    for(const t of tiles(solve({activity:a,answers:made.answers})))for(const n of names)assert.ok(t[1]>=n[3]||t[3]<=n[1]||t[2]<=n[0]||t[0]>=n[2],'a tile covers the name of a box: '+w.word+' '+a.boxes.length);check(tiles(solve({activity:a,answers:made.answers})),'done');
  }
});

test('tap a piece, then tap a box: the same as dragging, and a small shake is still a tap',()=>{
  const m=W.make('build',item('הַכֶּסֶף')),a=m.activity;let state=T.defaultState(a),picked='';
  const d=T.dragger({activity:()=>a,state:()=>state,size:()=>({w:1366,h:768}),picked:()=>picked,pick:id=>{picked=id},apply:op=>{state=T.move(a,state,op.tile)||state},redraw(){}});
  const spot=id=>{const t=state.find(x=>x.id===id);return{x:t.x,y:t.y}},box=id=>{const b=T.boxLayout(a).find(x=>x.id===id);return{x:b.x,y:b.y}};
  const id=m.answers.b1[0],from=spot(id);
  d.down(from);d.move({x:from.x+.004,y:from.y},false);d.up({x:from.x+.004,y:from.y});
  assert.equal(picked,id);assert.deepEqual(spot(id),from,'it did not move');
  assert.equal(d.hit(box('b1')),true);d.down(box('b1'));d.up(box('b1'));
  assert.equal(state.find(t=>t.id===id).box,'b1');assert.equal(picked,'');
  // Dragging works as before.
  const two=m.answers.b2[0];d.down(spot(two));d.move(box('b2'),true);d.up(box('b2'));
  assert.equal(state.find(t=>t.id===two).box,'b2');assert.ok(P.isRight(m.answers,state));
});

test('the English that can be heard is only what is already written on the board',()=>{
  assert.deepEqual(T.sounds(W.make('build',item('שְׁמָעֵנוּ')).activity),['listen to us']);
  assert.deepEqual(T.sounds(W.make('break',item('קִבְרוֹ')).activity),['his grave','grave','his']);
  assert.deepEqual(T.sounds(W.make('break',item('הָאָרֶץ'),{match:true}).activity).sort(),['land','the']);
  assert.deepEqual(T.sounds(P.make('meaning',[{word:'אָב',label:'father'},{word:'בֵּן',label:'son'}],T.LIMITS).activity),[]);
});

test('✓ and ✗ stand in the corner of the box on a word board, never over a name',()=>{
  const m=W.make('break',item('שְׁמָעֵנִי'),{match:true}),a=m.activity,state=solve(m),marks=P.score(m.answers,state).marks,dots=[];
  const ctx=new Proxy({},{get:(t,k)=>k==='measureText'?s=>({width:String(s).length*10}):k==='arc'?(x,y,r)=>dots.push([x,y,r]):k in t?t[k]:()=>({}),set:(t,k,v)=>{t[k]=v;return true}});
  T.paint(ctx,1366,768,a,state,marks);
  const at=dots.map(d=>d.map(Math.round).join()).filter((d,i,all)=>all.indexOf(d)===i);
  assert.equal(at.length,6);
  for(const b of T.boxLayout(a))assert.ok(dots.some(([x,y,r])=>x-r>=(b.x-b.w/2)*1366&&x+r<=(b.x-b.w/4)*1366&&y-r>=(b.y-b.h/2)*768-1&&y+r<=b.y*768),b.id);
});

test('an ordinary tiles board keeps exactly its old shape and one tile in a box',()=>{
  const m=P.make('meaning',[{word:'אָב',label:'father'},{word:'בֵּן',label:'son'}],T.LIMITS);
  const a=T.cleanActivity({...m.activity,boxes:m.activity.boxes.map(b=>({...b,many:true}))});
  assert.deepEqual(plain(a),plain(m.activity));
  const s=T.move(a,T.defaultState(a),{id:'t1',x:.5,y:.7,box:'b1'});assert.equal(T.move(a,s,{id:'t2',x:.5,y:.7,box:'b1'}),null);
  assert.equal(T.cleanActivity({kind:'tiles',word:'build',tiles:m.activity.tiles,boxes:m.activity.boxes}),null,'a word board needs its word');
});

test('the words are loaded with the picker on the teacher’s side, never with the page or by a boy',()=>{
  for(const file of ['classroom.html','activity-share.js','my-files.html'])assert.doesNotMatch(read('class-pointer-prototype/'+file),/board-words-(core|picker)/);
  assert.match(read('class-pointer-prototype/student-boards.js'),/loadPosukParts\(\)\{[\s\S]{0,1200}board-words-core\.js/);
});
