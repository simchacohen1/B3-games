// Story 3 on the Yiddish server (issue 1591): strict story numbers, its own records, content only from private storage. Made-up story, fictional boys.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {makeService,defaults}=require('../backend/functions/yiddish-service/core.cjs');
const {build}=require('../scripts/yiddish-story3-build.cjs');
const fake=require('./helpers/yiddish-story3-fake.cjs'),story2=require('../backend/functions/yiddish-service/story2.json'),words1=require('../backend/functions/yiddish-service/words.json');
const RID=n=>'12345678-1234-1234-1234-'+String(n).padStart(12,'0'),D=fake.content();
const base=c=>c==='et'?'yiddishPrivate/':'yiddishPrivate/classes/b3-2026/'+c+'/';
function setup(classId='alpha',{ready=true}={}){
 const config=defaults();config.unlocked=classId==='et'?{et:4,wt:0}:{[classId]:4};config.sections.forEach(s=>s.verified=true);
 const data={'b3Games/students/s1/profile':{name:'Test Boy',passcode:'1234',active:true},'b3Games/students/s1/memberships':{a:{workspaceId:'b3-2026',classId,active:true}},['b3Games/workspaces/b3-2026/classes/'+classId]:{active:true,members:{s1:{name:'Test Boy',active:true}},toolGrants:{yiddish:true}},[base(classId)+'config']:config,
  [base(classId)+'students/s1']:{words:{[words1[0].id]:{credits:1,rounds:1,lastSeen:1}},lastActive:1},[base(classId)+'story2/config']:{version:0,unlockedSteps:classId==='et'?{et:3,wt:1}:{[classId]:3}},[base(classId)+'story2/students/s1']:{words:{[story2.words[0].id]:{credits:2,rounds:2,lastSeen:1}},lastActive:1},
  'b3Games/siteSettings':{classAccess:{et:{mode:'open'}}},'b3Games/workspaces/b3-2026/teachers/teacher':{active:true,classIds:{[classId]:true}}};
 if(classId!=='et')data['b3Games/workspaces/b3-2026/contentGrants/'+classId+'/yiddishWineMerchant']=true;
 const writes=[],store={get:async p=>structuredClone(data[p]??null),set:async(p,v)=>{writes.push(p);data[p]=v},tx:async(p,f)=>{const v=f(structuredClone(data[p]??null));if(v!==undefined&&JSON.stringify(v)!==JSON.stringify(data[p]??null)){writes.push(p);data[p]=v}}};
 const verify=async t=>t==='owner'?{uid:'owner',email:'simcha5770@gmail.com',email_verified:true}:{uid:t,email:t+'@test',email_verified:true};
 return {data,writes,classId,who:classId==='et'?'owner':'teacher',service:makeService(store,verify,Date.now,ready?{story3:async()=>D,mediaUrl:async f=>'https://private.test/'+f+'?for=a-while'}:undefined)};
}
const login=async x=>(await x.service({action:'login',studentId:'s1',classId:x.classId,pin:'1234'})).token;
const open3=(x,steps,more={})=>x.service({action:'teacherSetUnlock',story:3,idToken:x.who,classId:x.classId,track:x.classId,steps,...more});
const earlier=x=>JSON.stringify(Object.entries(x.data).filter(([p])=>p.startsWith('yiddishPrivate')&&!p.includes('story3')&&!/sessions|login/.test(p)));

const ODD=[0,4,-1,1.5,'1','2','3','',null,true,false,{},[],[3]];
for(const ready of [true,false])test('an unknown story number is refused before anything is read or saved'+(ready?'':', also before Story 3 has content'),async()=>{
 const x=setup('alpha',{ready}),token=await login(x),before=JSON.stringify(x.data);x.writes.length=0;
 const teacher={idToken:'teacher',classId:'alpha'},id=words1[0].id;
 for(const story of ODD)for(const b of [{action:'status',token},{action:'start',token,group:0,part:0},{action:'answer',token,roundId:'r',index:0,answer:id,requestId:RID(1)},{action:'storyAnswer',token,group:0,paragraph:2,position:1,total:1,wrongCount:0,requestId:RID(2)},{action:'storyContent',token},
   {action:'teacherLoad',...teacher},{action:'teacherStoryContent',...teacher},{action:'teacherSetUnlock',...teacher,track:'alpha',steps:2},{action:'teacherSave',...teacher,config:{version:0,sections:defaults().sections}}])
  await assert.rejects(x.service({...b,story}),e=>e.code===400&&e.message==='Unknown story.',b.action+' '+JSON.stringify(story));
 assert.equal(JSON.stringify(x.data),before);assert.deepEqual(x.writes,[]);
});
test('no story number is still Story 1, and 1 is the same; the Story 1 lesson cannot be saved as another story',async()=>{
 const x=setup(),token=await login(x);
 assert.deepEqual(await x.service({action:'status',token}),await x.service({action:'status',token,story:1}));
 assert.ok((await x.service({action:'start',token,group:0,part:0})).round);assert.ok(x.data[base('alpha')+'students/s1'].round);
 const before=earlier(x),cfg=x.data[base('alpha')+'config'];
 for(const story of [2,3])await assert.rejects(x.service({action:'teacherSave',story,idToken:'teacher',classId:'alpha',config:{version:cfg.version,sections:cfg.sections}}),e=>e.code===400);
 assert.equal(earlier(x),before);
});
test('without its private content Story 3 is not there, for boys and teachers, and nothing is saved',async()=>{
 const x=setup('alpha',{ready:false}),token=await login(x),before=JSON.stringify(x.data);
 const st=await x.service({action:'status',token,story:3});assert.equal(st.story,3);assert.equal(st.locked,true);assert.equal(st.notReady,true);assert.equal(st.config,undefined);
 assert.equal('story3Open' in await x.service({action:'status',token}),false);assert.equal('story3' in await x.service({action:'teacherLoad',idToken:'teacher',classId:'alpha'}),false);
 for(const b of [{action:'start',group:0,part:0},{action:'storyContent'},{action:'storyAnswer',group:0,paragraph:0,position:1,total:1,wrongCount:0,requestId:RID(3)}])await assert.rejects(x.service({...b,token,story:3}),e=>e.code===404);
 await assert.rejects(open3(x,2),e=>e.code===404);await assert.rejects(x.service({action:'teacherStoryContent',story:3,idToken:'teacher',classId:'alpha'}),e=>e.code===404);
 assert.equal(JSON.stringify(x.data),before);
});
for(const classId of ['alpha','et'])test(classId+': only the teacher\'s open steps open Story 3; Stories 1 and 2 are never changed',async()=>{
 const x=setup(classId),token=await login(x),before=earlier(x),start=(group,part)=>x.service({action:'start',token,story:3,group,part});
 let st=await x.service({action:'status',token,story:3});assert.equal(st.locked,true);assert.deepEqual(st.content.words,[]);assert.deepEqual(st.content.questions,[]);
 assert.equal((await x.service({action:'status',token})).story3Open,false);
 for(const f of [()=>start(0,0),()=>x.service({action:'storyContent',token,story:3})])await assert.rejects(f(),e=>e.code===403&&/has not opened Story 3/.test(e.message));
 const saved=await open3(x,3,{expectedSteps:0});assert.equal(saved.story,3);assert.equal(saved.config.unlockedSteps[classId],3);
 assert.deepEqual(x.data[base(classId)+'story3/config'].unlockedSteps,classId==='et'?{et:3,wt:0}:{alpha:3});
 st=await x.service({action:'status',token,story:3});assert.equal(st.locked,false);assert.equal(st.story1Done,false);assert.equal(st.content.words.length,12);assert.equal((await x.service({action:'status',token})).story3Open,true);
 const {round}=await start(1,0);assert.ok(round);await assert.rejects(start(1,1),e=>e.code===403);await assert.rejects(start(1,undefined),e=>e.code===403);await assert.rejects(start(2,0),e=>e.code===403);
 const r=x.data[base(classId)+'story3/students/s1'].round,fresh=D.words.filter(w=>w.step===2).map(w=>w.id),shown=new Set([...words1,...story2.words,...st.content.words].map(w=>w.id));
 assert.ok(fresh.every(id=>r.items.some(i=>i.wordId===id)));assert.ok(D.known[2].every(id=>r.items.some(i=>i.wordId===id)),'the review words of the step');
 assert.ok(r.items.every(i=>i.choices.every(id=>shown.has(id))),'every answer is a word his page has');
 for(let i=0;i<round.total;i++)await x.service({action:'answer',token,story:3,roundId:round.id,index:i,answer:r.items[i].wordId,requestId:RID(100+i)});
 assert.equal(x.data[base(classId)+'story3/students/s1'].words[fresh[0]].credits,1);
 assert.deepEqual(await x.service({action:'storyAnswer',token,story:3,group:0,paragraph:3,position:1,total:2,wrongCount:0,requestId:RID(9)}),{ok:true});
 await assert.rejects(x.service({action:'storyAnswer',token,story:3,group:1,paragraph:6,position:1,total:2,wrongCount:0,requestId:RID(10)}),e=>e.code===403);
 await open3(x,0);await assert.rejects(start(0,0),e=>e.code===403);assert.equal((await x.service({action:'status',token,story:3})).locked,true);
 assert.equal(earlier(x),before,'Story 1 and Story 2 settings and progress');
});
test('the text, pictures and recording go only to a boy with open steps, and only of those steps',async()=>{
 const x=setup(),token=await login(x);await open3(x,2);
 const {content:c}=await x.service({action:'storyContent',token,story:3});
 assert.deepEqual(c.paras.map(p=>p.p),[0,1,2,3]);assert.equal(c.pictures.length,4);assert.ok(c.pictures.every(p=>p.src.startsWith('https://private.test/scene-')));assert.deepEqual(c.audio,[1,2].map(n=>'https://private.test/step-'+n+'.m4a?for=a-while'),'the sound of the open steps only');
 assert.equal(c.questions.length,4);assert.equal(Object.keys(c.sentences).length,8);
 assert.ok(!JSON.stringify(c).includes(D.words[8].en),'no word of a closed step');
 await assert.rejects(x.service({action:'storyContent',story:3}),e=>e.code===401);
 const t=await x.service({action:'teacherStoryContent',story:3,idToken:'teacher',classId:'alpha'});assert.equal(t.content.paras.length,16);assert.equal(t.content.words.length,32);
 await assert.rejects(x.service({action:'teacherStoryContent',story:3,idToken:'other',classId:'alpha'}),e=>e.code===403);
 await assert.rejects(x.service({action:'teacherStoryContent',story:2,idToken:'teacher',classId:'alpha'}),e=>e.code===400);
 delete x.data['b3Games/workspaces/b3-2026/contentGrants/alpha/yiddishWineMerchant'];
 await assert.rejects(x.service({action:'storyContent',token,story:3}),e=>e.code===403);await assert.rejects(x.service({action:'teacherStoryContent',story:3,idToken:'teacher',classId:'alpha'}),e=>e.code===403);
});
test('two teachers: a stale page cannot overwrite, wrong numbers and other tracks are refused',async()=>{
 const x=setup();await open3(x,2,{expectedSteps:0});
 await assert.rejects(open3(x,5,{expectedSteps:0}),e=>e.code===409&&e.details.current===2);
 for(const steps of [-1,9,1.5,'3'])await assert.rejects(open3(x,steps),e=>e.code===400);
 await assert.rejects(x.service({action:'teacherSetUnlock',story:3,idToken:'teacher',classId:'alpha',track:'beta',steps:1}),e=>e.code===400);
 const t=await x.service({action:'teacherLoad',idToken:'teacher',classId:'alpha'});assert.equal(t.story3.config.unlockedSteps.alpha,2);assert.equal(t.story3.words.length,32);assert.deepEqual(t.story3.students,{s1:{}});
});
test('the builder keeps the text, marks exact places only, and stops on a mistake',()=>{
 assert.equal(D.words.length,32);assert.deepEqual(D.sections.map(s=>s.words.length),[8,8,8,8]);assert.equal(D.paras[0].w.join(' '),fake.pack().timings.source_paragraphs[0]);assert.equal(D.paras[0].t[2],0,'a word without its own time');
 assert.ok(D.words.every(w=>D.sentences[w.yi].includes('___')&&!D.sentences[w.yi].includes(w.yi)));
 const bad=(change,why)=>{const p=fake.pack();change(p);assert.throws(()=>build(p),why)};
 bad(p=>{p.manifest.words[0].yi=p.manifest.words[0].yiNikud=words1[0].yi},/is not the id/);
 bad(p=>{p.manifest.occurrences=p.manifest.occurrences.filter(o=>o.id!==p.manifest.words[5].id)},/not in the text of its step/);
 bad(p=>{p.manifest.steps[3].first++},/not continuous/);bad(p=>{p.timings.source_paragraphs[2]+=' נאך'},/not the source text/);
 bad(p=>{p.manifest.known[1].push(p.manifest.words[31].id)},/was not taught before/);bad(p=>{p.manifest.steps[0].questions[0].source_paragraph=9},/does not fit/);bad(p=>{p.storyboard.pictures[3].at=1},/out of order/);
});
test('nothing of the real Story 3 is in this public repository',()=>{
 const root=path.join(__dirname,'..'),files=execFileSync('git',['ls-files','-co','--exclude-standard'],{cwd:root,encoding:'utf8',maxBuffer:1<<26}).split('\n').filter(Boolean);
 assert.deepEqual(files.filter(f=>/story3\.json$|scene-\d+\.webp$|^yiddish\/story3\/.*\.(m4a|mp3|webp|jpg|png|json)$|Holy_Tailor/i.test(f)),[]);
 const hits=files.filter(f=>/yiddish/i.test(f)&&/\.(js|cjs|json|html|md|ts)$/.test(f)&&fs.existsSync(path.join(root,f))&&/yi3_[0-9a-f]{16}/.test(fs.readFileSync(path.join(root,f),'utf8')));assert.deepEqual(hits,[]);
});
