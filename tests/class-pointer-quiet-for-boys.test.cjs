'use strict';
// 24 Dec 2026, the owner: boys get no message only because the teacher opened Class Pointer or is looking. What stays: messages that ask a boy
// to do something, and one quiet line on his Home page that is always the same.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const share=read('class-pointer-prototype/activity-share.js');

// The real connection banner, with small stand-ins for the page and the clock.
function banner({page=false}={}){
  const a=share.indexOf('  const BANNER_DELAY=5000;'),b=share.indexOf('  function classLink(');
  const el={style:{},setAttribute(){}},body={firstChild:{},insertBefore(){},appendChild(){}};
  let now=1000,timers=[];
  const make=new Function('presentationView','persistentShareWindow','document','Date','setTimeout','clearTimeout',
    share.slice(a,b)+';return {banner,friendlyLink,sharing:v=>{teacherIsSharing=()=>v}};');
  const api=make(page,false,{body,createElement:()=>el},{now:()=>now},(fn,ms)=>{timers.push({fn,at:now+ms});return timers.length},()=>{timers=[]});
  return {...api,pass(ms){now+=ms;const due=timers.filter(t=>t.at<=now);timers=timers.filter(t=>t.at>now);due.forEach(t=>t.fn())},shown:()=>el.style.display==='block'?el.textContent:''};
}
const TROUBLE=['Connecting to your teacher…','Reconnecting…','Weak connection','Waiting for your teacher…','Can’t reach your teacher’s class right now. Trying again…',
  'Can’t reach your teacher’s class right now. Try refreshing the page. If it keeps happening, tell your teacher.'];

test('nothing is being shared: no connection message, however long the trouble lasts',()=>{
  for(const text of TROUBLE){const b=banner();b.banner(text,'#b45309');b.pass(6000);b.banner(text,'#b91c1c');b.pass(60000);assert.equal(b.shown(),'',text)}
});
test('the teacher is sharing, or the boy opened the Class Pointer page himself: he is told about the trouble, and it goes when it is over',()=>{
  for(const text of TROUBLE){
    const b=banner();b.sharing(true);b.banner(text,'#b45309');assert.equal(b.shown(),'','not in the first seconds');b.pass(6000);assert.equal(b.shown(),text);b.banner(null);assert.equal(b.shown(),'');
    const c=banner({page:true});c.banner(text,'#b45309');c.pass(6000);assert.equal(c.shown(),text);
  }
});
test('the teacher stops sharing while the message is up: it goes away',()=>{
  const b=banner();b.sharing(true);b.banner('Reconnecting…','#b45309');b.pass(6000);assert.equal(b.shown(),'Reconnecting…');
  b.sharing(false);b.banner('Reconnecting…','#b45309');assert.equal(b.shown(),'');
});
test('something the boy must do about it is always shown',()=>{
  for(const raw of ['Can’t connect – your sign-in was not accepted. Sign out and sign in again.','Can’t connect – no internet or the school server can’t be reached.',
    'Can’t connect – the lesson list is blocked for your sign-in (PERMISSION_DENIED).','Can’t connect – you are already connected to this class in another window or tab.']){
    const b=banner(),text=b.friendlyLink(raw);b.banner(text,'#b91c1c');b.pass(6000);assert.equal(b.shown(),text,raw);
  }
});
test('"is he sharing" follows the teacher, and starts over each time the boy is let in',()=>{
  const a=share.indexOf('    function noteSharing(message){'),b=share.indexOf('    function closeJoinCard()');
  const s=new Function('let teacherSharing=false;'+share.slice(a,b)+';return {note:noteSharing,on:()=>teacherSharing};')();
  assert.match(share,/teacherIsSharing=\(\)=>teacherSharing;/);
  s.note({type:'present'});s.note({type:'mirror-ctl',level:'light'});s.note({type:'lesson-tools',level:'none'});assert.equal(s.on(),false,'looking is not sharing');
  s.note({type:'lesson-presentation',active:true});assert.equal(s.on(),true);s.note({type:'present'});assert.equal(s.on(),false);
  s.note({type:'ia-start'});assert.equal(s.on(),true);s.note({type:'ia-stop'});assert.equal(s.on(),false);
});
test('"tap to join" is only about class: no word about watching or screens',()=>{
  const fn=share.slice(share.indexOf('function checkJoinCard()'),share.indexOf('function schedulePresence('));
  assert.match(fn,/const say='Class Pointer is open — tap to join\.'/);
  assert.match(fn,/go\.textContent='Join'/);
  const words=[...fn.matchAll(/textContent='([^']*)'|say='([^']*)'|aria-label','([^']*)'/g)].map(m=>m[1]||m[2]||m[3]).join(' ');
  assert.doesNotMatch(words,/watch|screen|shar|see|view|look|📺/i);
});
test('no "somebody can see you" message anywhere in the boys\' lesson code',()=>{
  for(const f of ['activity-share.js','live-mirror-student.js','live-mirror-frame.js','student-present.js'])
    assert.doesNotMatch(read('class-pointer-prototype/'+f),/can see your sols|(being|is|are) watch(ed|ing) you/i,f);
});
test('the boy\'s Home page always has the one quiet line, tied only to being signed in as a boy',()=>{
  const home=read('index.html');
  assert.equal(home.split('Your teachers can view your sols.tools page during class.').length,2,'said once');
  assert.match(home,/<\/div>\n  <p id="teacherViewLine">Your teachers can view your sols\.tools page during class\.<\/p>/,'right after the name bar (the style needs it there)');
  assert.match(home,/#studentBar:not\(\.hidden\):has\(#switchStudentBtn:not\(\.hidden\)\) \+ #teacherViewLine \{ display: block; \}/);
  assert.equal((home.match(/teacherViewLine/g)||[]).length,3,'no script turns it on or off');
  assert.doesNotMatch(share,/teacherViewLine/);
});
