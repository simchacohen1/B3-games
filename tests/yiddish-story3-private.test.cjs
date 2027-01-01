'use strict';
// yiddish-service/private-story.cjs: Story 3 from private storage. Made-up content only.
const test=require('node:test'),assert=require('node:assert/strict');
const {privateStory}=require('../backend/functions/yiddish-service/private-story.cjs'),D=require('./helpers/yiddish-story3-fake.cjs').content();
function make(o={}){
 const s={t:1e6,reads:0,signed:[],fail:false,body:JSON.stringify(D),logs:[],...o};
 const bucket={file:name=>({download:async()=>{s.reads++;if(s.hang)return new Promise(()=>{});if(s.fail)throw Object.assign(Error('secret detail'),{code:403});assert.equal(name,'f/story3.json');return [Buffer.from(s.body)]},
  getSignedUrl:async x=>{s.signed.push({name,...x});if(s.failSign)throw Error('no');return ['https://x.test/'+name+'?'+s.signed.length]}})};
 return Object.assign(s,privateStory({bucket,folder:'f',now:()=>s.t,wait:40,log:(...a)=>s.logs.push(a.join(' '))}));
}
test('the content is read once, kept for ten minutes, and read again',async()=>{
 const s=make(),[a,b]=await Promise.all([s.story3(),s.story3()]);assert.deepEqual(a,D);assert.equal(a,b);assert.equal(s.reads,1);
 s.t+=9*60000;await s.story3();assert.equal(s.reads,1);s.t+=2*60000;await s.story3();assert.equal(s.reads,2);
});
test('a storage problem is "not ready", never an error for the other stories, and is tried again after 30 seconds',async()=>{
 for(const bad of [{fail:true},{hang:true},{body:'<html>'},{body:'{"story":3}'},{body:JSON.stringify({...D,audio:'story.m4a'})}]){
  const s=make(bad);assert.equal(await s.story3(),null);await s.story3();assert.equal(s.reads,1);assert.equal(s.logs.length,1);
  Object.assign(s,{fail:false,hang:false,body:JSON.stringify(D)});s.t+=31000;assert.deepEqual(await s.story3(),D);
  s.fail=true;s.t+=11*60000;assert.deepEqual(await s.story3(),D,'a later problem keeps the copy already read');
 }
});
test('an address is for one file, works 15 minutes, and always has at least 10 left when handed out',async()=>{
 const s=make(),u=await s.mediaUrl('step-1.m4a');assert.equal(s.signed[0].name,'f/media/step-1.m4a');assert.equal(s.signed[0].action,'read');assert.equal(s.signed[0].expires,s.t+15*60000);
 s.t+=4*60000;assert.equal(await s.mediaUrl('step-1.m4a'),u);s.t+=2*60000;assert.notEqual(await s.mediaUrl('step-1.m4a'),u);
 for(const n of ['../story3.json','story3.json','a/b.webp','',null,'https://x.test/a.webp'])await assert.rejects(s.mediaUrl(n),/Invalid/);
 const f=make({failSign:true});await assert.rejects(f.mediaUrl('step-1.m4a'));f.failSign=false;assert.ok(await f.mediaUrl('step-1.m4a'),'a failure is not kept');
});
test('the recording is one piece for each step',()=>{assert.deepEqual(D.audio,D.steps.map((_,i)=>'step-'+(i+1)+'.m4a'))});
test('the staging test never saves a readable copy of the story: its results are public',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../e2e-staging/yiddish-story3-private.spec.ts'),'utf8');
 assert.match(s,/test\.use\(\{ screenshot: 'off', trace: 'off', video: 'off'/);assert.equal(s.split('.screenshot(').length,2,'pictures only through shot(), which covers the text');
 assert.doesNotMatch(s,/toHaveText|toContainText|innerText|textContent|console\.log/);
 assert.match(s,/mask: \['#text', '#stage', '#caption', '#titleYi', '#lessonCount', '#wordChart', '#wordFilters'\]\.map/);
});
