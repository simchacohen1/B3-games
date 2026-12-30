'use strict';
// Student Screens, 28 Dec 2026: a boy's line died and his tile showed the old picture for up to 8 seconds with no label, because a boy who sits still
// and a boy whose line is dead looked the same until his next "I am here" was missed. His page now says "nothing changed" every 2 seconds
// (mirror-still), and a tile that has not heard it for 4 seconds says how far behind it is.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype',f),'utf8').replace(/\r\n/g,'\n');
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
const el=()=>({nodeType:1,style:{},children:[],setAttribute(){},appendChild(c){return c},append(){},remove(){},closest:()=>null,clientWidth:200,clientHeight:112});
// One clock for everything: the test moves it by hand, so nothing here depends on how fast the computer is.
function clock(){
  let now=1e12,id=0;const jobs=new Map();
  class D extends Date{static now(){return now}}
  const add=(fn,ms,every)=>{jobs.set(++id,{fn,at:now+Math.max(1,ms||0),every});return id};
  return{Date:D,now:()=>now,setTimeout:(f,ms)=>add(f,ms),setInterval:(f,ms)=>add(f,ms,ms),clear:i=>jobs.delete(i),
    async run(ms,each){for(const end=now+ms;now<end;){now+=50;for(const [i,j] of [...jobs])if(j.at<=now&&jobs.has(i)){if(j.every)j.at+=j.every;else jobs.delete(i);j.fn()}for(let k=0;k<6;k++)await null;each&&each(now)}}};
}
function world(){
  const c=clock(),recs=[],window={rrweb:{record:o=>{recs.push(o);return()=>{}}},addEventListener(){}};window.parent=window;window.rrweb.record.takeFullSnapshot=()=>{};
  const document={currentScript:{src:'https://sols.tools/x.js'},body:el(),head:el(),documentElement:el(),createElement:el,hidden:false,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}};
  const base={URL,JSON,Date:c.Date,Promise,Map,Uint8Array,ArrayBuffer,Number,Array,setTimeout:c.setTimeout,setInterval:c.setInterval,clearTimeout:c.clear,clearInterval:c.clear};
  const s={...base,window,document};vm.createContext(s);vm.runInContext(read('live-mirror-student.js'),s);
  const tw={},t={...base,window:tw,document:{createElement:el,head:el(),dispatchEvent(){}}};vm.createContext(t);vm.runInContext(read('live-mirror-teacher.js'),t);
  const env={window:{ClassPointerLiveMirror:{...tw.ClassPointerLiveMirror,pictureFrom:()=>'a'}},isBlocked:()=>false,excluded:()=>false,streamOf:()=>null,STALE_PING_MS:12000};
  const age=new Function('env','with(env){'+cut(read('student-boards.js'),'  const agoText=','  function showAges()')+';return pictureAge}')(env);
  return{c,recs,boy:window.ClassPointerLiveMirrorStudent,T:tw.ClassPointerLiveMirror,age};
}
const page=()=>({type:2,timestamp:2,data:{node:{type:0,childNodes:[]}}}),change=()=>({type:3,timestamp:3,data:{source:3,id:1,x:0,y:1}});

test('a watched page that sits still says every 2 seconds that its picture is right, and nothing once nobody looks',async()=>{
  const w=world(),sent=[];await w.boy.ask('light',x=>sent.push(x),()=>true,false);
  await w.c.run(5000);assert.deepEqual(sent,[],'nothing is said before a picture went');
  w.recs[0].emit(page());await w.c.run(10000);
  const still=sent.filter(x=>x.type==='mirror-still');assert.ok(still.length>=4&&still.length<=5,'about every 2 seconds: '+still.length);
  assert.ok(JSON.stringify(still[0]).length<60,'a few bytes');assert.deepEqual(Object.keys(still[0]).sort(),['t','type'],'and nothing about the boy');
  w.boy.off();const n=sent.length;await w.c.run(6000);assert.equal(sent.length,n);
});
test('it never says so while a change still waits, or the line is backed up',async()=>{
  const w=world(),sent=[];let room=true;await w.boy.ask('light',x=>sent.push(x),()=>room,false);
  w.recs[0].emit(page());await w.c.run(500);room=false;w.recs[0].emit(change());const n=sent.length;
  await w.c.run(8000);assert.equal(sent.length,n,'the teacher does not have his newest picture');
  room=true;await w.c.run(3000);assert.ok(sent.slice(n).some(x=>x.type==='mirror-data'));assert.equal(sent[n].type,'mirror-data','the change goes first');w.boy.off();
});
// The test's own worst line: 6 seconds dead, 9 good, for every moment at which his heartbeat can fall.
for(const moving of [true,false])test('a line that is dead 6 of 15 seconds: no picture over 6 seconds old without a label, no label on a good line ('+(moving?'moving page':'boy sits still')+')',async()=>{
  for(let phase=0;phase<4000;phase+=500){
    const w=world(),m={id:'a',studentId:'a',tabVisible:true,lastPing:w.c.now(),rtt:0},tile={goodAt:w.c.now(),heldAt:0},start=w.c.now(),dead=()=>(w.c.now()-start)%15000>=9000;
    const line=[];let newest=0,bad=0,wrong=0,labels=0;
    await w.boy.ask('light',x=>line.push(x),()=>line.length<3,false);w.recs[0].emit(page());
    let changeAt=0,pingAt=start+phase;
    await w.c.run(60000,now=>{
      if(moving&&now-changeAt>=500){changeAt=now;w.recs[0].emit(change())}
      if(now%4000<50)void w.boy.ask('light',x=>line.push(x),()=>line.length<3,false);
      if(now>=pingAt){pingAt+=4000;line.push({type:'ping'})}
      if(!dead())for(const x of line.splice(0)){if(x.type==='ping'){m.lastPing=now;continue}w.T.fromStudent(m,x);newest=Math.max(newest,x.t)}
      const label=w.age(tile,m,now),old=now-newest,since=(now-start)%15000;
      if(old>6000&&!label)bad++;
      if(label)labels++;
      if(label&&since>2500&&since<9000)wrong++;   // the line has been good for a while
    });
    w.boy.off();assert.equal(bad,0,'old and not labelled, heartbeat at '+phase);assert.equal(wrong,0,'labelled on a good line, heartbeat at '+phase);assert.ok(labels>10,'the dead line is labelled');
  }
});
test('a page from before this keeps the old rule, and one that reconnected starts afresh',()=>{
  const w=world(),old={id:'b',studentId:'b',rtt:0},m={id:'a',studentId:'a',rtt:0},t=()=>w.c.now();
  w.T.fromStudent(old,{type:'mirror-data',c:0,d:'[]',t:t()});assert.equal(w.T.unknownMs(old),0);
  w.T.fromStudent(m,{type:'mirror-still',t:t()});assert.equal(w.T.unknownMs(m),0,'no picture yet: it proves nothing');
  const p={id:'p',studentId:'p',rtt:0};assert.equal(w.T.join(p,{type:'mirror-part',id:1,i:0,n:1,c:0,d:'[]',t:t(),q:0,k:1}).k,1,'a picture that came in parts says it too');
  w.T.fromStudent(m,{type:'mirror-data',c:0,d:'[]',t:t()});w.T.fromStudent(m,{type:'mirror-still',t:t()});
  return w.c.run(5000).then(()=>{assert.ok(w.T.unknownMs(m)>=4900);assert.equal(w.T.unknownMs(old),0);m.id='a2';assert.equal(w.T.unknownMs(m),0)});
});
test('it reaches the tile only as a label: never the class, a principal or the replay',()=>{
  const s=read('classroom.js');assert.match(s,/if\(message\.type==='mirror-still'\)\{window\.ClassPointerLiveMirror\?\.fromStudent\(member,message\);return\}/);
  assert.match(read('teacher-tabs.js'),/\/\^mirror-\/\.test\(m\.msg\.type\)\)window\.ClassPointerLiveMirror/,'her second tab gets it too');
});
