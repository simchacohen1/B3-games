'use strict';
// #1584 (27 Dec 2026, the owner): no rotating "Hi! Come do Posuk Practice" reminders on the boys' home page. One quiet welcome line instead.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const home=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8').replace(/\r\n/g,'\n');
const from=home.indexOf('  function welcomeName('),to=home.indexOf('  function showLogin(){');
const NY=hour=>Date.parse('2026-12-28T00:00:00-05:00')+hour*3600000;

// The page's own code, with a small stand-in for the title.
function page({name='',id='boy1',teacher=false,at=NY(9),broken=false}={}){
  assert.ok(from>0&&to>from);
  const title={parts:[],set textContent(v){this.parts=[v]},replaceChildren(...p){this.parts=p}};
  const state={name,id,teacher,at};
  const IntlNow=broken?{DateTimeFormat:function(){throw Error('no time zones')}}:Intl;
  const run=new Function('s','el','document','schoolNow','Intl',home.slice(from,to).replace(/isAuthorizedTeacher/g,'s.teacher').replace(/myStudentId/g,'s.id').replace(/myStudentName/g,'s.name')+';return {renderHomeWelcome,welcomeName};')
    (state,k=>k==='homeWelcome'?title:null,{createElement:tag=>({tag,textContent:''})},()=>state.at,IntlNow);
  run.renderHomeWelcome();
  return {state,again:run.renderHomeWelcome,name:run.welcomeName,title,text:()=>title.parts.map(p=>typeof p==='string'?p:p.textContent).join('')};
}

test('the reminders are gone: no words, bubble, glow, timer or visit record',()=>{
  assert.doesNotMatch(home,/nudge/i);
  assert.doesNotMatch(home,/b3Games_lastVisit_|is waiting for you!|Come see what’s happening|Come on in/);
});
test('it says good morning, afternoon or evening by New York time, whatever the computer\'s own time zone is',()=>{
  for(const [hour,words] of [[4.9,'Good evening'],[5,'Good morning'],[11.9,'Good morning'],[12,'Good afternoon'],[16.9,'Good afternoon'],[17,'Good evening'],[23.5,'Good evening'],[0.2,'Good evening']])
    assert.equal(page({name:'Mendel Levin',at:NY(hour)}).text(),words+', Mendel',String(hour));
  assert.equal(page({name:'Mendel Levin',at:Date.parse('2026-07-01T13:30:00Z')}).text(),'Good morning, Mendel','summer time');
});
test('when the time is not known it only says welcome',()=>{
  assert.equal(page({name:'Mendel Levin',at:NaN}).text(),'Welcome, Mendel');
  assert.equal(page({name:'Mendel Levin',broken:true}).text(),'Welcome, Mendel');
});
test('double names stay whole, a single name is used as it is, and a Hebrew name keeps its direction',()=>{
  const {name}=page();
  for(const [full,first] of [['Sholom Ber Cohen','Sholom Ber'],['Mendel Levin','Mendel'],['Mendel','Mendel'],['  Levi   Yitzchok  Katz ','Levi Yitzchok'],['שלום בער כהן','שלום בער'],['',''],[null,'']])assert.equal(name(full),first,String(full));
  const he=page({name:'שלום בער כהן'}).title.parts;assert.equal(he[1].tag,'bdi');assert.equal(he[1].textContent,'שלום בער');
});
test('a name is only ever put in as text',()=>{
  const p=page({name:'<img src=x onerror=alert(1)> Cohen'});
  assert.equal(p.title.parts[1].textContent,'<img src=x onerror=alert(1)>');
  assert.doesNotMatch(home.slice(from,to),/innerHTML|insertAdjacentHTML/);
});
test('the next boy gets his own name; signing out, a guest and a teacher leave no boy\'s name',()=>{
  const p=page({name:'Mendel Levin'});
  p.state.name='Sholom Ber Cohen';p.again();assert.equal(p.text(),'Good morning, Sholom Ber');
  p.state.name=p.state.id='';p.again();assert.equal(p.text(),'Welcome to Learning Island!');
  assert.equal(page({name:'Mendel Levin',teacher:true}).text(),'Welcome to Learning Island!');
  const login=home.slice(to,home.indexOf('\n  }\n',to)),render=home.slice(home.indexOf('  function renderStudentAccess(){'));
  assert.match(login,/renderHomeWelcome\(\);/);
  assert.ok(render.indexOf('renderHomeWelcome();')>0&&render.indexOf('renderHomeWelcome();')<render.indexOf('if(isAuthorizedTeacher){'));
});
test('it is the page\'s own title line: not floating, no timer, and hidden while only allowed tools show',()=>{
  assert.match(home,/<div class="island-intro"><div><h2 id="homeWelcome">/);
  assert.doesNotMatch(home,/#homeWelcome[^{\n]*\{/);
  assert.doesNotMatch(home.slice(from,to),/setTimeout|setInterval|animation/);
  assert.match(home,/#gamesArea\.allow-only \.island-intro \{ display: none/);
});
test('the notices that matter are still on the page',()=>{
  for(const f of ['shared/redo-notice.js','grade-alerts.js','assignment-center/home-link.js','student-lock.js','class-pointer-prototype/activity-share.js','follow-teacher/student.js','class-confirm-gate.js'])assert.ok(home.includes('src="'+f),f);
  for(const id of ['lockedCard','lockedMessage','specialAccessNote','disabledMessage'])assert.ok(home.includes('id="'+id+'"'),id);
});
