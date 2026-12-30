'use strict';
// Class Activities: a mivtza (issue #1683, docs/class-activities-mivtza.md). One uploaded activity that uses Teacher approval, given to several
// classes, can be open while Class Activities itself stays locked, and shows how many acts were APPROVED.
//   classActivityMivtza/<ws>/<activity> = {on,title,day,startAt,submitUntil,reviewUntil,classes:{<class>:{open,paused}},createdAt,updatedAt,by}
//   b3Games/workspaces/<ws>/classes/<class>/toolGrants/mivtza = true   only a sign for the boys' home page to ask the server; it opens nothing
// Written ONLY here (admin SDK). No database rule mentions the first node, so browsers have no access. The owner decides; a class's own staff can
// pause it for their class. Approvals stay in class-activities-approval.cjs: nothing here approves, and there is no way to count without approval.
// Totals are always worked out from the approval records, never added up in a counter, so a repeated click or a lost answer cannot change them.
// The same file is kept, byte for byte, in backend/functions and backend/functions-staging (a test checks that).
const {validId}=require('./teacher-student-files-core.cjs');
const approval=require('./class-activities-approval.cjs');
const WS='b3-2026';
const ROOT=`classActivityMivtza/${WS}/`;
const marker=classId=>`b3Games/workspaces/${WS}/classes/${classId}/toolGrants/mivtza`;
const TOOL='class-activities',MAX_CLASSES=40,CACHE_MS=60000,DAY=/^\d{4}-\d\d-\d\d$/;
const fail=(message,code,reason)=>Object.assign(new Error(message),{code,reason});
const entries=o=>Object.entries(o||{});
const approvedIds=list=>entries(list).filter(([,e])=>e&&e.status==='approved').map(([id])=>id);

const load=(get,id)=>get(ROOT+id);
const given=(record,classId)=>!!(record&&record.profile.classIds&&record.profile.classIds[classId]===true);
const inClass=(m,classId)=>!!(m&&m.classes&&m.classes[classId]&&m.classes[classId].open===true);
// Is the mivtza itself running for this class? (Nothing about locks.)
function running(m,classId,now){return !!m&&m.on===true&&inClass(m,classId)&&m.classes[classId].paused!==true&&!(m.startAt>now)}

// May this boy open the mivtza now? This is the ONLY question for an activity that is (or was) a mivtza, also while Class Activities is open:
// off, paused, not started or not his class = closed everywhere, by any address. The class's own locks do not close it. These always win: the owner's emergency lock, Class Activities
// switched off for the whole site or for this class, and a boy his teacher took Class Activities away from. The one lock does not look at the
// last ones, so they are asked here, whichever lock is in use. Anything that cannot be read throws, which refuses.
async function through({get,record,m,classId,studentId,now}){
  if(!record||record.disabled||record.state.hidden===true||record.state.approval!==true||!given(record,classId))return false;
  if(!running(m,classId,now()))return false;
  const [settings,tools]=await Promise.all([get('b3Games/siteSettings'),get(`b3Games/workspaces/${WS}/classes/${classId}/members/${studentId}/toolAccess`)]),s=settings||{};
  return s.siteEnabled!==false&&s.games?.[TOOL]!==false&&s.classGames?.[classId]?.[TOOL]!==false&&!(tools&&tools[TOOL]===false);
}

// A boy sends an act (or changes one). An activity that is not a mivtza is not affected.
async function checkSubmit({get,id,classId,now}){
  const m=await load(get,id);
  if(!m)return;
  const t=now();
  if(m.on!==true||!inClass(m,classId)||m.classes[classId].paused===true)throw fail('The mivtza is closed for your class right now.',403,'closed');
  if(m.startAt>t)throw fail('The mivtza has not started yet.',403,'closed');
  if(m.submitUntil&&t>=m.submitUntil)throw fail('The mivtza is over, so nothing new can be sent.',403,'closed');
}
async function checkReview({get,id,now}){
  const m=await load(get,id);
  if(m&&m.reviewUntil&&now()>=m.reviewUntil)throw fail('Checking for this mivtza is over, so its record cannot be changed.',403,'closed');
}

// Everything approved in one class: {boy:[act ids]}. Kept for a minute (cache), so a whole class looking at once reads it once.
async function approvedIn({get,id,classId,cache,now}){
  const key=`${classId}/${id}`,hit=cache&&cache.get(key);
  if(hit&&now()-hit.at<CACHE_MS&&now()>=hit.at)return hit.rows;
  const all=await get(`${approval.ROOT}${classId}/${id}/students`),rows={};
  for(const [boy,list] of entries(all)){const ids=approvedIds(list);if(ids.length)rows[boy]=ids}
  if(cache)cache.set(key,{at:now(),rows});
  return rows;
}
const forget=(cache,classId,id)=>{if(cache)cache.delete(`${classId}/${id}`)};
const sum=rows=>Object.values(rows).reduce((n,ids)=>n+ids.length,0);

// What a boy may know: his own number and his class's number. Never another boy, never another class.
//   mine = his approved acts in every class of the mivtza, each act once, also when two of his rebbis approved the same act.
//   Every class it was ever opened for still counts (open:false stays in the list), so leaving a class loses nothing.
async function boyView({get,id,m,classId,studentId,own,cache,now}){
  const mine=new Set(own.filter(e=>e.status==='approved').map(e=>e.id));
  const others=await Promise.all(Object.keys(m.classes||{}).filter(c=>c!==classId).map(c=>get(`${approval.ROOT}${c}/${id}/students/${studentId}`)));
  for(const list of others)for(const act of approvedIds(list))mine.add(act);
  return{title:m.title,day:m.day||'',submitUntil:m.submitUntil||0,open:running(m,classId,now())&&!(m.submitUntil&&now()>=m.submitUntil),mine:mine.size,classTotal:sum(await approvedIn({get,id,classId,cache,now}))};
}

// For the home page and the mivtza page: the one mivtza of this boy's class, or null. The page never names an activity itself.
async function forBoy({m,classId,record,locked,now}){
  if(!running(m,classId,now())||record.state.approval!==true||await locked(record))return null;
  return{id:record.id,title:m.title,day:m.day||'',submitUntil:m.submitUntil||0,icon:record.profile.icon||'🧩'};
}

// For the rebbi's Pause button: the mivtza of his class, also while it is paused or has not started. Nothing when the owner turned it off.
function forStaff({m,id,classId,now}){
  if(!m||m.on!==true||!inClass(m,classId))return null;
  return{id,title:m.title,paused:m.classes[classId].paused===true,startAt:m.startAt||0,submitUntil:m.submitUntil||0,open:running(m,classId,now())};
}

// Staff of one class: its own boys only.
async function classTotals({get,id,classId}){
  const rows=await approvedIn({get,id,classId,now:Date.now});
  return{classTotal:sum(rows),boys:entries(rows).map(([studentId,ids])=>({studentId,approved:ids.length}))};
}
// The owner: numbers only. total counts one act of one boy once, whoever approved it. twice = acts of one boy approved in two classes.
async function programTotals({get,id,m}){
  const seen=new Set(),classes=[];let all=0;
  const ids=Object.keys(m.classes||{}),lists=await Promise.all(ids.map(classId=>approvedIn({get,id,classId,now:Date.now})));
  for(const [i,c] of ids.entries()){
    const rows=lists[i],n=sum(rows);
    all+=n;classes.push({id:c,approved:n});
    for(const [boy,ids] of entries(rows))for(const act of ids)seen.add(boy+'/'+act);
  }
  return{total:seen.size,twice:all-seen.size,classes};
}

const when=(v,what)=>{if(v===undefined||v===null||v===0)return 0;if(!Number.isSafeInteger(v)||v<1577836800000||v>4102444800000)throw fail(`The ${what} is not a real time.`,400);return v};
// Owner only (the caller checks). classes = every class it is open for; one that is left out is closed but kept, so its approvals still count.
async function save({store,record,body,uid,now,clean}){
  const get=store.get,id=record.id,old=await load(get,id)||{};
  if(typeof body.on!=='boolean')throw fail('Choose on or off.',400);
  if(record.state.approval!==true)throw fail('A mivtza needs an activity that uses Teacher approval.',400,'not_enabled');
  const title=clean(body.title,60),day=body.day||'';
  if(!title)throw fail('Give the mivtza a title.',400);
  if(day&&(typeof day!=='string'||!DAY.test(day)||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day))throw fail('Choose a real day.',400);
  const startAt=when(body.startAt,'start'),submitUntil=when(body.submitUntil,'last time to send'),reviewUntil=when(body.reviewUntil,'last time to check');
  if(submitUntil&&startAt>=submitUntil)throw fail('The last time to send must be after the start.',400);
  if(reviewUntil&&(!submitUntil||reviewUntil<submitUntil))throw fail('The last time to check cannot be before the last time to send.',400);
  const classIds=[...new Set(Array.isArray(body.classes)?body.classes:[])];
  if(!classIds.length||classIds.length>MAX_CLASSES)throw fail('Choose the classes.',400);
  for(const c of classIds){
    if(!validId(c)||!given(record,c))throw fail('The activity must first be given to each of those classes.',400);
    if(body.on)for(const other of Object.keys(await get(`teacherAddons/byClass/${c}`)||{}))if(other!==id){const o=await load(get,other);if(o&&o.on===true&&inClass(o,c))throw fail('One of those classes already has a mivtza.',409)}
  }
  const classes={};
  for(const [c,v] of entries(old.classes))classes[c]={...v,open:false};
  for(const c of classIds)classes[c]={open:true,...(classes[c]&&classes[c].paused===true?{paused:true}:{})};
  const t=now(),m={on:body.on,title,day,startAt,submitUntil,reviewUntil,classes,createdAt:old.createdAt||t,updatedAt:t,by:uid};
  await store.update({[ROOT+id]:m,...signs(record,m)});
  return{saved:true,mivtza:m};
}
// The sign for each class's home page.
function signs(record,m){
  const up={},ok=!!record&&record.state.approval===true&&record.state.hidden!==true;
  for(const c of Object.keys(m&&m.classes||{}))up[marker(c)]=ok&&m.on===true&&inClass(m,c)&&m.classes[c].paused!==true&&given(record,c)?true:null;
  return up;
}
// After the activity was hidden, replaced, taken off a class or deleted (record = null): the signs follow. Not a mivtza = nothing is written.
async function sync({store,id,record}){
  const m=await load(store.get,id);
  if(m)await store.update(signs(record,m));
}
async function pause({store,record,classId,paused,now}){
  const m=await load(store.get,record.id);
  if(typeof paused!=='boolean')throw fail('Choose pause or go on.',400);
  if(!inClass(m,classId))throw fail('That mivtza is not in this class.',404);
  // Only these paths, so an owner saving at the same moment is not undone.
  await store.update({[`${ROOT}${record.id}/classes/${classId}/paused`]:paused?true:null,[`${ROOT}${record.id}/updatedAt`]:now()});
  await sync({store,id:record.id,record});
  return{paused};
}

module.exports={ROOT,marker,load,through,checkSubmit,checkReview,boyView,forBoy,forStaff,classTotals,programTotals,save,sync,pause,forget};
