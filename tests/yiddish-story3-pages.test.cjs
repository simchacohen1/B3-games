// Story 3 on the Yiddish pages (issue 1591): strict story numbers, nothing sent to a server without Story 3, colors, spoken place, chart. Made-up story.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../yiddish/story3/reader.js'),W=require('../yiddish/word-chart.js'),D=require('./helpers/yiddish-story3-fake.cjs').content();
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
const words1=require('../backend/functions/yiddish-service/words.json'),words2=require('../backend/functions/yiddish-service/story2.json').words;
function api(answer,fixtures=false){
 const sent=[],box={},window={B3_STAGING_TEST_FIXTURES:fixtures,B3_STAGING_FIREBASE_CONFIG:fixtures?{projectId:'fun-torah-tools-staging'}:undefined};
 const store={getItem:k=>box[k]??null,setItem:(k,v)=>{box[k]=v}};
 vm.runInNewContext(read('yiddish/api.js'),{window,sessionStorage:store,location:{search:''},URLSearchParams,structuredClone,setTimeout,clearTimeout,AbortController,Error,Object,console,fetch:async(u,o)=>{const b=JSON.parse(o.body);sent.push(b);return {ok:true,json:async()=>answer(b)}}});
 return {call:(a,d)=>window.YiddishAPI.call(a,d),sent,window};
}
const ODD=[0,4,'1','2','3',null,true,'',1.5,{}];
for(const fixtures of [false,true])test('an unknown story number never leaves the page'+(fixtures?' (staging stand-in)':''),async()=>{
 const x=api(()=>({ok:true}),fixtures);
 for(const story of ODD)for(const a of ['status','start','answer','storyAnswer','storyContent','teacherSetUnlock'])await assert.rejects(x.call(a,{story}),e=>e.status===400,a+' '+story);
 assert.equal(x.sent.length,0);
});
test('a server without Story 3 is only asked to look; nothing that could be saved as Story 1 is sent',async()=>{
 const old=api(()=>({student:{},config:{},progress:{}}));            // an old server answers as Story 1
 await assert.rejects(old.call('status',{story:3}),e=>e.status===404);
 for(const a of ['start','answer','storyAnswer','storyContent','teacherSetUnlock'])await assert.rejects(old.call(a,{story:3}),e=>e.status===404,a);
 assert.deepEqual(old.sent.map(b=>b.action),['status']);
 await old.call('start',{group:0,part:0});await old.call('start',{story:2,group:0,part:0});assert.equal('story' in old.sent[1],false);assert.equal(old.sent[2].story,2);
 const fresh=api(b=>({story:b.story}));await fresh.call('status',{story:3});await fresh.call('start',{story:3,group:0,part:0});assert.equal(fresh.sent[1].story,3);
 const teacher=api(()=>({story3:{config:{}}}));await teacher.call('teacherLoad',{});await teacher.call('teacherSetUnlock',{story:3});assert.equal(teacher.sent.length,2);
});
test('on staging Story 3 is not ready, and Stories 1 and 2 work as before',async()=>{
 const x=api(()=>({}),true);assert.equal((await x.call('status',{story:3})).notReady,true);await assert.rejects(x.call('start',{story:3,group:0,part:0}),e=>e.status===404);
});
test('colors: earlier stories and steps, this step, later steps plain; never by a boy\'s progress',()=>{
 const o={words3:D.words,words2,story1Words:words1.slice(1).map(w=>w.id)};
 assert.equal(R.kind(D.words[8].id,2,o),'now');assert.equal(R.kind(D.words[7].id,2,o),'earlier');assert.equal(R.kind(D.words[12].id,2,o),'');
 assert.equal(R.kind(words2[0].id,0,o),'earlier');assert.equal(R.kind(words1[1].id,0,o),'earlier');assert.equal(R.kind(words1[0].id,0,o),'','a word the teacher took out of his Story 1 list');
 assert.doesNotMatch(read('yiddish/story3/reader.js'),/story1Progress|credits|\.progress\b/);
});
test('the word being spoken: only from its own time, else its phrase; between phrases neither',()=>{
 assert.deepEqual(R.spoken(D.paras,0.1),{p:0,phrase:0,word:0});assert.deepEqual(R.spoken(D.paras,1.7),{p:0,phrase:0,word:-1});assert.deepEqual(R.spoken(D.paras,9),{p:0,phrase:-1,word:-1});assert.equal(R.spoken(D.paras,51).p,5);
 assert.deepEqual(R.split('„וואָרט."'),['„','וואָרט','."']);assert.deepEqual(R.split('hello'),['hello','','']);
});
test('the word chart has Story 3 only when the server has it, and the best record of a word counts',()=>{
 const sections=(ws)=>[0,1,2,3].map(g=>({words:ws.filter(w=>w.group===g).map(w=>w.id)})),c={sections:sections(words1)},c2={sections:sections(words2)};
 assert.equal(W.plan(words1,words2,c,c2).length,64);const all=W.plan(words1,words2,c,c2,D.words,{sections:D.sections});assert.equal(all.length,96);assert.equal(all.filter(w=>w.story===3).length,32);
});
test('the pages: Story 3 stays hidden until the server names it, and no page holds its content',()=>{
 assert.match(read('yiddish/teacher.html'),/id="story3Settings" hidden/);assert.match(read('yiddish/app.js'),/story3There=s\.story3Open!==undefined/);
 const v=f=>/[/"]api\.js\?v=([\w-]+)/.exec(read(f))[1];assert.deepEqual(['yiddish/teacher.html','yiddish/story2/index.html','yiddish/story3/index.html'].map(v),Array(3).fill(v('yiddish/index.html')));
 assert.match(read('yiddish/story3/index.html'),/<main hidden>/);assert.deepEqual(fs.readdirSync(path.join(root,'yiddish/story3')).sort(),['README.md','index.html','reader.js']);
});
test('teacher demonstration: odd story numbers refused, Story 3 only when the server gives it, nothing saved',async()=>{
 const run=async story3=>{
  const calls=[],sections=ws=>[0,1,2,3].map(g=>({verified:true,words:ws.filter(w=>w.group===g).map(w=>w.id)})),store={getItem:()=>null,setItem(){},removeItem(){}};
  const api={call:async(action,data)=>{calls.push(action);return {config:{version:0,unlocked:{mine:4},unlockedSteps:{mine:8},sections:sections(words1)},storyGranted:true,...(story3?{story3:{config:{sections:D.sections},students:{},teacherOnly:true,title:D.title,steps:D.steps,known:D.known,words:D.words,questions:D.questions,sentences:D.sentences}}:{})}}};
  const window={YiddishAPI:api,YIDDISH_CONTENT:{words:words1},YIDDISH_STORY_2_CONTENT:require('../backend/functions/yiddish-service/story2.json'),B3TeacherAccountReady:Promise.resolve({user:{getIdToken:async()=>'t'},authorized:true,access:{classIds:['mine']}})};
  vm.runInNewContext(read('yiddish/teacher-preview.js'),{window,B3SiteSettings:{getActingStudent:()=>null},URLSearchParams,location:{search:'?class=mine'},sessionStorage:store,localStorage:store,structuredClone,crypto,console,Error,Object,Promise,setTimeout});
  await api.ready;return {api,calls};
 };
 const a=await run(true);for(const story of ODD)await assert.rejects(a.api.call('start',{story,group:0,part:0}),e=>e.status===400,String(story));
 const st=await a.api.call('status',{story:3});assert.equal(st.locked,false);assert.equal(st.content.words.length,32);
 const {round}=await a.api.call('start',{story:3,group:0,part:1});assert.ok(round.total>=4);assert.equal((await a.api.call('status',{})).story3Open,true);
 const b=await run(false);assert.equal((await b.api.call('status',{story:3})).notReady,true);await assert.rejects(b.api.call('start',{story:3,group:0,part:0}),e=>e.status===404);assert.equal('story3Open' in await b.api.call('status',{}),false);
 assert.ok([...a.calls,...b.calls].every(x=>x==='teacherLoad'),'only reads: '+a.calls);
});
test('Missing Word: the number of a card has its own space beside a long sentence',()=>{
 assert.match(read('yiddish/style.css'),/\.sentence-line\{width:100%;box-sizing:border-box;padding-left:34px;/);
});
