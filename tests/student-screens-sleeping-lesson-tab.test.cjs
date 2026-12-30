'use strict';
// Live, 30 Dec 2026 (issue 1678): Student Screens showed 0 of 12 and stayed so until the teacher went to another open Class Pointer tab.
// What these tests show: the tab that runs the lesson can be asleep (the browser froze or unloaded it in the background, no boy connected).
// The Student Screens tab then only kept asking it, for ever. Run: node --test tests/student-screens-sleeping-lesson-tab.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype',f),'utf8').replace(/\r\n/g,'\n');
const settle=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const until=async(f,ms=4000)=>{const end=Date.now()+ms;while(!f()&&Date.now()<end)await settle(10);assert.ok(f(),'in time: '+f)};
const PAGE='https://sols.tools/class-pointer-prototype/classroom.html?dashboard=teacher&class=C1';

// One computer. The clock is moved by hand; channel messages to a frozen tab wait until it wakes, as in a real browser.
function computer({locks=true}={}){
  const pc={now:1e12,rows:{},log:[],tabs:[]},channels=[];let held=false,rooms=0;
  class FakeDate extends Date{static now(){return pc.now}}
  const lockApi={request:async(_n,_o,fn)=>{if(held)return fn(null);held=true;try{return await fn({})}finally{held=false}}};
  pc.live=()=>Object.values(pc.rows).filter(r=>pc.now-r.lastSeenAt<180000&&!(r.teacherOfflineAt&&pc.now-r.teacherOfflineAt>=120000));
  pc.tab=name=>{
    const on={win:{},doc:{}},timers=[],presence=new Map(),status=[],gone=[],queue=[];let started=false,frozen=false,dead=false,workspace=null,room='';
    const add=w=>(t,f)=>{(on[w][t]=on[w][t]||[]).push(f)};
    class Channel{constructor(n){this.n=n;channels.push(this)}
      postMessage(d){const copy=structuredClone(d);for(const c of channels)if(c!==this&&c.n===this.n)c.take(copy)}
      take(d){if(dead)return;if(frozen){queue.push(()=>this.onmessage?.({data:d}));return}setTimeout(()=>{if(!dead)this.onmessage?.({data:d})},0)}}
    class CustomEvent{constructor(type,o){this.type=type;this.detail=o&&o.detail}}
    const button=w=>({click(){workspace=w;pc.log.push(name+' opens '+w)},getAttribute:()=>String(workspace===w)});
    const document={hidden:false,body:null,getElementById:()=>null,createElement:()=>({}),addEventListener:add('doc'),
      querySelector:s=>button(/screens/.test(s)?'screens':null),dispatchEvent(e){for(const f of on.doc[e.type]||[])f(e)}};
    const window={B3_APP_CONTEXT:{workspaceId:'ws'},addEventListener:add('win'),
      ClassPointerDashboard:{abandonedLesson:async()=>{pc.asked=(pc.asked||0)+1;if(pc.dbDown)throw Error('offline');return !pc.live().length&&Object.keys(pc.rows).length>0}},
      ClassPointerBoards:{workspace:()=>workspace,lessonGone:v=>gone.push(v),studentJoined(){},studentLeft(){}}};
    window.ClassPointerBridge={started:()=>started||window.ClassPointerTeacherTabs.isCompanion(),status:t=>status.push(t),presence:()=>presence,members:()=>new Map(),send(){},lessonKind:()=>null};
    const ctx=vm.createContext({window,document,navigator:locks?{locks:lockApi}:{},location:{href:PAGE},history:{state:null,replaceState(){}},URL,BroadcastChannel:Channel,setTimeout,clearTimeout,
      setInterval:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearInterval(i){if(timers[i-1])timers[i-1].off=true},CustomEvent,Event:CustomEvent,structuredClone,Date:FakeDate});
    vm.runInContext(read('teacher-tabs.js'),ctx);vm.runInContext(read('teach-here.js'),ctx);
    const tabs=window.ClassPointerTeacherTabs;
    const start=async()=>{if(await tabs.probe()){tabs.becomeCompanion();pc.log.push(name+' watches');return}started=true;room='r'+(++rooms);pc.rows={...Object.fromEntries(pc.live().map(r=>[r.room,r])),[room]:{room,lastSeenAt:pc.now}};pc.log.push(name+' runs the lesson')};
    const end=()=>{started=false;tabs.ownerEnded();delete pc.rows[room];presence.clear()};
    document.addEventListener('class-pointer-teach-here',()=>void start());
    document.addEventListener('class-pointer-taken-over',e=>{end();pc.log.push(name+' ended');e.detail.ended(Promise.resolve())});
    document.addEventListener('class-pointer-watch-only',e=>{pc.log.push(name+(e.detail.ok?' goes on watching':' shows a notice'));if(e.detail.ok)void start()});
    const t={name,tabs,window,document,presence,status,gone,start,end,owns:()=>started&&!tabs.isCompanion(),watches:()=>tabs.isCompanion(),opens(w){workspace=w},workspace:()=>workspace,
      freeze(){frozen=true},wake(){frozen=false;for(const f of queue.splice(0))setTimeout(f,0)},discard(){dead=true;if(pc.rows[room])pc.rows[room].teacherOfflineAt=pc.now},
      tick(){if(frozen||dead)return;if(started&&pc.rows[room])pc.rows[room].lastSeenAt=pc.now;for(const x of timers)if(!x.off)x.fn()},
      joins(...ids){for(const id of ids)presence.set(id,{id,studentId:'s-'+id,name:'Boy '+id,admitted:true,presence:true,connection:{open:true,peer:id}})}};
    pc.tabs.push(t);return t;
  };
  pc.pass=async seconds=>{for(let s=0;s<seconds;s+=3){pc.now+=3000;for(const t of pc.tabs)t.tick();await settle(2)}await settle()};
  return pc;
}
async function twoTabs(options){
  const pc=computer(options),lesson=pc.tab('lesson'),screens=pc.tab('screens');
  await lesson.start();await screens.start();screens.opens('screens');assert.ok(lesson.owns()&&screens.watches());pc.log.length=0;
  return{pc,lesson,screens};
}

test('the lesson tab is frozen in the background: the Student Screens tab goes on by itself, and the boys appear',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.freeze();
  await pc.pass(150);assert.ok(screens.watches(),'the lesson record still counts: nothing is taken');
  await pc.pass(60);await until(()=>screens.owns());
  assert.equal(pc.live().length,1,'one lesson');await until(()=>screens.workspace()==='screens');
  screens.joins('a','b');assert.equal(screens.presence.size,2);
});
test('the frozen tab wakes later: it hands over and watches, so there are never two lessons',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.freeze();await pc.pass(210);await until(()=>screens.owns());
  screens.joins('a','b');lesson.wake();await until(()=>lesson.watches());
  await pc.pass(6);assert.ok(screens.owns());assert.equal(pc.live().length,1);
  assert.deepEqual(Array.from(lesson.presence.keys()).sort(),['a','b']);assert.ok(!pc.log.some(x=>/notice/.test(x)),pc.log.join(', '));
});
test('the browser unloaded the lesson tab without a word: the same, after its two minutes of grace',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.discard();await pc.pass(90);assert.ok(screens.watches());
  await pc.pass(60);await until(()=>screens.owns());
});
test('a lesson tab that answers late, or a boy count of 0 in a healthy lesson, is never taken over',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.freeze();await pc.pass(60);lesson.wake();await pc.pass(300);
  assert.ok(lesson.owns()&&screens.watches());assert.deepEqual(pc.log,[]);
});
test('a lesson that was ended is not started again by a tab that watches',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.end();lesson.discard();await pc.pass(400);
  assert.ok(screens.watches());assert.deepEqual(pc.log,[]);
});
test('a Student Screens tab nobody is looking at takes nothing, and neither does one that cannot read the lesson list',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.freeze();screens.document.hidden=true;await pc.pass(400);assert.ok(screens.watches());
  pc.dbDown=true;screens.document.hidden=false;await pc.pass(60);assert.ok(screens.watches());
  pc.dbDown=false;await pc.pass(30);await until(()=>screens.owns());
});
test('two Student Screens windows: only one goes on, the other watches it',async()=>{
  const{pc,lesson,screens}=await twoTabs(),third=pc.tab('third');await third.start();pc.log.length=0;
  lesson.freeze();await pc.pass(210);await until(()=>screens.owns()||third.owns());await pc.pass(30);await settle(900);
  assert.equal([screens,third].filter(t=>t.owns()).length,1,pc.log.join(', '));assert.equal(pc.live().length,1);
});
test('a second lesson tab with no boys cannot empty the list of the tab that has them',async()=>{
  const{pc,lesson,screens}=await twoTabs();lesson.joins('a','b');await pc.pass(6);assert.equal(screens.presence.size,2);
  const stray=pc.tab('stray');stray.window.ClassPointerBridge.started=()=>true;let lost=0;
  const remove=screens.presence.delete.bind(screens.presence);screens.presence.delete=id=>{lost++;return remove(id)};
  await pc.pass(30);assert.equal(lost,0,'no boy blinked out');assert.equal(screens.presence.size,2);
  stray.tabs.ownerEnded();await settle();assert.equal(lost,0,'and its end is not the end of this lesson');
});
