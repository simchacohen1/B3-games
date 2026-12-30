'use strict';
// Teacher Labs: start from an existing tool (labs/templates.js), the starter ZIP, and the preview before upload (labs/preview.js).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const T=require('../labs/templates.js');
const Zip=require('../labs/zip.js');
const Preview=require('../labs/preview.js');
const bridge=require('../labs/bridge.js');
const {bundle}=require('../labs/bundle.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const registry=JSON.parse(read('labs/templates/index.json'));
const HELPER=read('labs/sols-lab.js');
const get=async p=>read('labs/'+p);

test('every tool in the list is complete, and holds nothing that needs the site: no sign-in, database, address or key',async()=>{
  const list=T.clean(registry);
  assert.equal(list.length,registry.templates.length,'an entry was not accepted');
  assert.equal(new Set(list.map(t=>t.id)).size,list.length);
  for(const t of list){
    for(const f of await T.load(t,get)){
      assert.ok(!/firebase|cloudfunctions|firebaseio|googleapis|https?:\/\/|localStorage|sessionStorage|document\.cookie|fetch\(|XMLHttpRequest|WebSocket|RTCPeer|AIza|window\.(parent|top|opener)|b3(StudentId|ClassId|Games)|[\w.]+@[\w-]+\.\w/i.test(f.text),t.id+' '+f.name);
    }
    const r=bundle(await T.load(t,get),{helper:HELPER,main:'index.html'});
    assert.deepEqual([r.missing,r.outside],[[],[]]);
    assert.ok(r.html.includes(`<meta name="sols-template" content="${t.id}@${t.version}">`));
  }
});

test('a list entry that points outside labs/, or is not complete, is left out',()=>{
  const ok=registry.templates[0];
  for(const change of [{files:[{name:'index.html',from:'../firebase-config.js'}]},{files:[{name:'index.html',from:'/x.html'}]},{files:[{name:'index.html',from:'https://x.example/a.html'}]},{files:[{name:'a.html',from:'a.html'}]},{files:[]},{id:'../x'},{version:0},{version:'1'},{name:''}])
    assert.equal(T.clean({templates:[{...ok,...change}]}).length,0,JSON.stringify(change));
  assert.deepEqual(T.clean(null),[]);
});

test('starter ZIP: opens with our own strict reader, and comes back as the same tool with the current helper',async()=>{
  const t=T.clean(registry)[0],files=await T.load(t,get);
  const z=await Zip.open(Zip.make(T.starter(t,files,'OLD HELPER')));
  assert.equal(z.main,'index.html');assert.deepEqual(z.skipped,['START-HERE.md']);
  const back=T.withoutHelper(z.files);
  assert.ok(!back.some(f=>/sols-lab\.js/.test(f.name)));
  const page=bundle(back,{helper:HELPER,main:z.main}).html;
  assert.equal(page,bundle(files,{helper:HELPER,main:'index.html'}).html);
  assert.ok(!page.includes('OLD HELPER')&&page.includes('window.SolsLab = {'));
});

test('preview: same network rules as an uploaded tool, no origin, rules before the tool',()=>{
  const server=/const csp=\[(.*?)\]\.join/.exec(read('backend/functions/class-activities-core.cjs'))[1].match(/"[^"]*"/g).map(s=>s.slice(1,-1)).filter(s=>!/^(frame-ancestors|sandbox)/.test(s));
  assert.deepEqual(Preview.CSP.split('; '),server);
  assert.ok(!/same-origin|top-navigation|popups/.test(Preview.SANDBOX));
  assert.ok(Preview.page('<script>x</script>').indexOf('Content-Security-Policy')<Preview.page('<script>x</script>').indexOf('<script>'));
  const order=[],frame={setAttribute:(k)=>order.push(k),set srcdoc(v){order.push('srcdoc')}};
  Preview.open({html:'',role:'student',work:{},box:{appendChild(){}},bridge,win:{addEventListener(){},removeEventListener(){}},doc:{createElement:()=>frame}});
  assert.equal(order[0],'sandbox');assert.ok(order.includes('srcdoc'));
});

test('preview: pretend people only; a boy has no teacher answers; the teacher sees the pretend work',()=>{
  const work={},boy=Preview.ops('student',work),teacher=Preview.ops('teacher',work);
  assert.equal(boy.me().test,true);assert.equal(boy.save('a','{"x":1}'),true);assert.equal(boy.load('a'),'{"x":1}');assert.equal(boy.load('constructor'),null);
  assert.throws(()=>boy.classList(),/teachers/);assert.throws(()=>boy.allWork(),/teachers/);
  assert.deepEqual(teacher.allWork().map(w=>[w.name,w.value]),[['Test Boy One',{x:1}]]);
  teacher.save('b','1');assert.equal(work.b,undefined);
  assert.ok(!/fetch|firebase|localStorage/.test(read('labs/preview.js')));
});

test('My lab: a copy is uploaded as a NEW tool, with classes he ticks himself',()=>{
  const page=read('labs/manage.html');
  assert.match(page,/drawClasses\(\[\]\);/);
  assert.match(page,/if \(state\.editing && state\.bundled\) body\.id = state\.editing\.id;/);
  assert.match(page,/\$\('ways'\)\.hidden = true/,'the gallery is not offered while changing an existing tool');
});
