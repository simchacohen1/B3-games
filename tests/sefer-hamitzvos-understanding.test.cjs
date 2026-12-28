// Issue #1577: understanding questions and word choices that do not give the answer away.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),calendar=require('../sefer-hamitzvos/calendar.js'),days=require('../sefer-hamitzvos/schedule.js');
const WEEK=['2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02'];
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

class El{
 constructor(){this.children=[];this.dataset={};this.textContent='';this.disabled=false;this.hidden=false;this.className='';const s=new Set();this.classes=s;
  this.classList={add:c=>s.add(c),remove:c=>s.delete(c),toggle:(c,on)=>{on?s.add(c):s.delete(c)}}}
 append(...x){this.children.push(...x)} replaceChildren(){this.children=[]} setAttribute(){}
 querySelectorAll(s){return this.children.filter(x=>'.'+x.className===s)}
 querySelector(s){const id=s.match(/data-word="([^"]+)"/)[1];return this.children.find(x=>x.className==='vocab-en'&&x.dataset.word===id)}
}
function page(){
 const els={},collected=[],spoken=[],c=vm.createContext({console,CSS:{escape:x=>x},setTimeout:()=>0,speechSynthesis:{}});
 for(const id of ['vocabMatches','vocabStatus','vocabCelebrate','vocabTitle','vocabIntro','understand','understandAsk','understandChoices','understandStatus','understandListen'])els[id]=new El();
 c.window=c;c.document={getElementById:id=>els[id]||null,createElement:()=>new El()};
 c.FTTWordBank={collect:(lesson,words)=>collected.push([lesson.id,words.map(w=>w.id)])};
 c.FTTAudio={stop(){},speak:t=>{spoken.push(t);return true}};
 for(const f of ['word-bank/mitzvah-titles.js','word-bank/sefer-vocabulary-catalog.js','sefer-hamitzvos/understanding-questions.js','word-bank/sefer-activity.js'])vm.runInContext(read(f),c);
 return {c,els,collected,spoken,open:r=>c.FTTSeferWordActivity.open(r)};
}

test('every mitzvah of the pilot week has one complete question',()=>{
 const {c}=page(),week=WEEK.flatMap(d=>calendar.lesson(d,days).mitzvos);
 assert.equal(week.length,14);assert.deepEqual([...c.FTTSeferQuestions.refs()].sort(),[...week].sort());
 for(const ref of week){
  const q=c.FTTSeferQuestions.forRef(ref);
  for(const k of ['ask','hint','why'])assert.ok(q[k].length>10,ref+' '+k);
  assert.equal(new Set(q.choices.map(x=>x.toLowerCase())).size,3,ref);
  assert.ok(!q.hint.toLowerCase().includes(q.choices[0].toLowerCase()),ref+' hint gives the answer');
 }
 assert.equal(c.FTTSeferQuestions.forRef('P1'),null);assert.equal(c.FTTSeferQuestions.forRef('toString'),null);
});

// Content review on PR #1583: these four must keep the exact case they are about.
test('reviewed wording: P180 is edim zomemim, N195 is only the ben sorer u’moreh, P37 and N166 keep their exact case',()=>{
 const {c}=page(),q=r=>c.FTTSeferQuestions.forRef(r);
 assert.match(q('P180').ask,/two other witnesses prove that the first two were with them somewhere else/);assert.match(q('P180').ask,/\$100/);
 assert.match(q('P180').choices[0],/\$100/);assert.match(q('P180').why,/not for every false witness/);
 assert.match(q('N195').ask,/one special case, the rebellious son/);
 for(const part of [/steals his father’s money/,/meat and wine/,/bad group/])assert.match(q('N195').choices[0],part);
 assert.match(q('N195').why,/Being hungry or eating a lot does not make a boy the rebellious son/);
 assert.match(q('P37').ask,/regular kohen’s father/);assert.match(q('P37').choices[0],/must help bury him, even though he becomes tamei/);
 assert.match(q('N166').ask,/regular kohen’s neighbor .*other people are burying him/);
});

test('word choices are reviewed meanings, all different, and never from a later day',()=>{
 const {c}=page(),order=Object.keys(days).length?new Map():null;let i=0;
 for(let d=new Date('2026-12-01T12:00:00Z');d<new Date('2027-01-03T00:00:00Z');d.setUTCDate(d.getUTCDate()+1),i++)for(const r of calendar.lesson(d.toISOString().slice(0,10),days).mitzvos)order.set(r,i);
 for(const ref of c.FTTSeferQuestions.refs()){
  const own=c.FTTSeferVocabulary.forRef(ref),others=c.FTTSeferQuestions.forRef(ref).words;
  assert.equal(own.length,1);assert.equal(others.length,2);
  assert.equal(new Set([own[0].english,...others.map(r=>c.FTTSeferVocabulary.forRef(r)[0].english)]).size,3,ref);
  for(const r of others)assert.ok(order.get(r)<=order.get(ref),ref+' shows a word from the future: '+r);
 }
});

test('question: a wrong choice gives a hint and can be retried; the right one explains why',()=>{
 const {els,open,spoken,c}=page();open('P210');
 const q=c.FTTSeferQuestions.forRef('P210'),all=els.understandChoices.children,right=all.find(b=>b.textContent===q.choices[0]),wrong=all.find(b=>b!==right);
 assert.equal(els.understand.hidden,false);assert.equal(all.length,3);
 els.understandListen.onclick();assert.equal(spoken[0],[q.ask,...all.map(b=>b.textContent)].join('. '));
 wrong.onclick();assert.equal(wrong.disabled,true);assert.equal(right.disabled,false);
 assert.ok(els.understandStatus.textContent.includes(q.hint));assert.ok(!els.understandStatus.textContent.includes(q.choices[0]));
 open('P210');assert.equal(els.understandChoices.children[0],all[0],'opening the same card again keeps his answer');
 right.onclick();assert.ok(els.understandStatus.textContent.includes(q.why));assert.ok(all.every(b=>b.disabled));
 open('N318');assert.equal(els.understandStatus.textContent,'');assert.ok(els.understandChoices.children.every(b=>!b.disabled));
 open('P1');assert.equal(els.understand.hidden,true);
});

test('the right choice moves around, in the question and in the word',()=>{
 const {els,open,c}=page(),ask=new Set(),word=new Set(),meaning=c.FTTSeferVocabulary.forRef('P174')[0].english;
 for(let i=0;i<120;i++){open('P174');ask.add(els.understandChoices.children.findIndex(b=>b.textContent===c.FTTSeferQuestions.forRef('P174').choices[0]));
  const w=els.vocabMatches.children;assert.equal(w.length,4);word.add(w.findIndex(b=>b.textContent===meaning));open('N312')}
 assert.deepEqual([...ask].sort(),[0,1,2]);assert.deepEqual([...word].sort(),[1,2,3]);
});

test('several words: the two columns are mixed separately',()=>{
 const {els,open}=page();let apart=0;
 for(let i=0;i<120;i++){open('P169');const k=els.vocabMatches.children;assert.equal(k.length,6);
  if([0,2,4].some(n=>k[n].dataset.word!==k[n+1].dataset.word))apart++;
  assert.deepEqual([1,3,5].map(n=>k[n].dataset.word).sort(),[0,2,4].map(n=>k[n].dataset.word).sort());open('N312')}
 assert.ok(apart>60,'the meaning beside a word is usually not its own: '+apart);
});

test('only the card’s own words are collected, with the same word bank ids as before',()=>{
 const {open,collected,c}=page();open('N318');c.FTTSeferWordActivity.collectDay('2026-12-28',['P174']);
 assert.deepEqual(JSON.parse(JSON.stringify(collected)),[['sefer:N318',['word:אב ואם']],['sefer:P174',['word:בית דין הגדול']]]);
});

test('the page loads the questions before the activity',()=>{
 const html=read('sefer-hamitzvos/index.html');
 assert.ok(html.indexOf('understanding-questions.js?v=')>0&&html.indexOf('understanding-questions.js?v=')<html.indexOf('word-bank/sefer-activity.js?v='));
 assert.ok(html.includes('id="understandChoices"'));
});
