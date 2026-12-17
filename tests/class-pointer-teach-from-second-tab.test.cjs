'use strict';
// Live bug, 17 Dec 2026: the teacher taught from a second Class Pointer tab. That tab has no lesson, so the whiteboard and the Interactive he
// opened there reached nobody ("0/9 see it"). Now it asks, and moves the lesson to that tab. Run: node --test tests/class-pointer-teach-from-second-tab.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype',f),'utf8').replace(/\r\n/g,'\n');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function makeHub(){
  const all=[];
  return class{constructor(name){this.name=name;all.push(this)}postMessage(data){const copy=structuredClone(data);for(const c of all)if(c!==this&&c.name===this.name)setTimeout(()=>c.onmessage?.({data:copy}),0)}};
}
function el(tag){
  const e={tag,children:[],style:{},attrs:{},on:{},setAttribute(k,v){e.attrs[k]=v},addEventListener(t,f){e.on[t]=f},append(...c){for(const x of c){x.parent=e;e.children.push(x)}},remove(){const p=e.parent;if(p)p.children.splice(p.children.indexOf(e),1)},focus(){}};
  return e;
}
const find=(e,f)=>{for(const c of e.children){if(f(c))return c;const x=find(c,f);if(x)return x}return null};
function tab(Channel,url,log,name){
  const on={win:{},doc:{}},body=el('body');let companion=false,started=false;
  const add=where=>(t,f)=>{(on[where][t]=on[where][t]||[]).push(f)};
  const location={href:url,reload(){log.push(name+' reload')},replace(u){log.push(name+' open '+u)}};
  const document={body,createElement:el,addEventListener:add('doc'),dispatchEvent(e){for(const f of on.doc[e.type]||[])f(e)}};
  const window={B3_APP_CONTEXT:{workspaceId:'ws'},addEventListener:add('win'),ClassPointerTeacherTabs:{isCompanion:()=>companion},ClassPointerBridge:{started:()=>started||companion},
    FTTSavedWork:{auto:{flush:async()=>{log.push(name+' saved')}}}};
  class CustomEvent{constructor(type,o){this.type=type;this.detail=o&&o.detail}}
  vm.runInNewContext(read('teach-here.js'),{window,document,location,URL,BroadcastChannel:Channel,setTimeout,clearTimeout,CustomEvent,Promise,Math});
  // What classroom.js does when the lesson is taken over: it ends, and hands back the promise of the clean end.
  document.addEventListener('class-pointer-taken-over',e=>{log.push(name+' ends');started=false;e.detail.ended(sleep(30).then(()=>log.push(name+' ended')))});
  return{window,body,document,start(){started=true},second(){companion=true},
    click(hit){const e={target:{closest:()=>hit?{}:null},stopped:false,preventDefault(){},stopImmediatePropagation(){e.stopped=true}};for(const f of on.win.click)f(e);return e.stopped},
    dialog:()=>body.children[0]||null,CustomEvent};
}
const A='https://sols.tools/class-pointer-prototype/classroom.html?dashboard=teacher&class=C1',B=A+'&view=screens';

test('teaching in the second tab asks first, then the lesson moves: the first tab saves and ends before this one opens',async()=>{
  const Hub=makeHub(),log=[],one=tab(Hub,A,log,'one'),two=tab(Hub,B,log,'two'),other=tab(Hub,A.replace('C1','C2'),log,'other');
  one.start();two.second();other.start();
  assert.equal(two.click(true),true,'the Whiteboard button does not open a board nobody sees');
  assert.ok(two.dialog(),'he is asked');assert.deepEqual(log,[],'nothing happens before he answers');
  find(two.dialog(),x=>x.id==='cpTeachHereYes').on.click();
  await sleep(250);
  assert.deepEqual(log,['two saved','one saved','one ends','one ended','two open '+A],'in this order, without the Student Screens start, and no other class is touched');
});
test('Cancel leaves the lesson where it is',async()=>{
  const Hub=makeHub(),log=[],one=tab(Hub,A,log,'one'),two=tab(Hub,B,log,'two');one.start();two.second();
  two.click(true);find(two.dialog(),x=>x.textContent==='Cancel').on.click();await sleep(50);
  assert.equal(two.dialog(),null);assert.deepEqual(log,[]);
});
test('the teaching tab itself is never asked, and other buttons in the second tab work as before',()=>{
  const Hub=makeHub(),one=tab(Hub,A,[],'one'),two=tab(Hub,B,[],'two');one.start();two.second();
  assert.equal(one.click(true),false);assert.equal(one.window.ClassPointerTeachHere.ask(),false);assert.equal(one.dialog(),null);
  assert.equal(two.click(false),false);assert.equal(two.dialog(),null);
});
test('a board shown to the boys from the second tab any other way asks too; closing one does not',()=>{
  const two=tab(makeHub(),B,[],'two');two.second();
  two.document.dispatchEvent(new two.CustomEvent('class-pointer-document-presentation',{detail:{stream:null}}));assert.equal(two.dialog(),null);
  two.document.dispatchEvent(new two.CustomEvent('class-pointer-document-presentation',{detail:{stream:{}}}));assert.ok(two.dialog());
});
test('wiring: the page loads it, the lesson hands over its clean end, and an Interactive asks before it opens',()=>{
  assert.match(read('classroom.html'),/teach-here\.js\?v=/);
  assert.match(read('classroom.js'),/const ended=endClass\(\);showTakenOver\(event&&event\.detail\);event\?\.detail\?\.ended\?\.\(ended\)/);
  const mode=read('interactive-mode.js');
  for(const fn of ['async function openSaved(file){','async function open({html'])assert.match(mode.slice(mode.indexOf(fn),mode.indexOf(fn)+200),/ClassPointerTeachHere\?\.ask\(\)/,fn);
});

// ---------- "Not seeing it" named Shorashim and My Island although they were closed ----------
test('a boy behind the lock is named as behind the lock, not as if he was in the activity',()=>{
  const Core=require('../class-pointer-prototype/interactive-core.js');
  const boy=(id,o)=>({id,admitted:true,studentId:id,name:id,connection:{open:true},lookAt:1,...o});
  const text=m=>Core.seeSummary(Core.roster([m]),{},{},Date.now()).notYet[0].text;
  assert.equal(text(boy('a',{activity:'My Island',closed:true})),'on another page: My Island (closed, he sees the lock)');
  assert.equal(text(boy('b',{activity:'Shorashim',closed:false})),'on another page: Shorashim');
  assert.equal(text(boy('c',{activity:'Shorashim'})),'on another page: Shorashim','an older copy of his page does not say');
  assert.equal(Core.roster([boy('d',{activity:'Class Pointer',closed:true})])[0].page,undefined);
  assert.match(read('activity-share.js'),/type:'tab-state'[^\n]*closed:window\.B3GameGate\?\.isLocked\?\.\(\)===true/);
  assert.match(read('classroom.js'),/member\.closed=message\.closed===true/);
});
