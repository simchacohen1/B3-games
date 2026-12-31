'use strict';
// Class Activities: ONE approved activity for ONE approved list of classes, and one read-only report of it (issue #1683, docs/class-activities-campaign.md).
// Server-only records (no browser can read or write them):
//   teacherAddons/campaign = {uid,schoolId,classes:{<class>:true},sha256}   the owner's grant: who, which school, exactly which classes, exactly which file
//   teacherAddons/campaignActivity = {id,at,run,uid,schoolId,sha256,done}  the one activity made with it. Its id is reserved before anything is saved and
//                                                                           is never given up; done is written together with the activity itself
//   teacherAddons/campaignHistory/<activity>/<class> = time                 every class it was ever given to (never removed)
// The grant opens nothing else: no other activity (also not another one of his own), class, approval, answer or saved work. It cannot approve.
// The class's own rebbi does that. Locks and points are not touched. The grant is checked again on every call; delete it and it is over.
// The same file is kept, byte for byte, in backend/functions and backend/functions-staging (a test checks that).
const approval=require('./class-activities-approval.cjs');
const {validId}=require('./teacher-student-files-core.cjs');
const base='b3Games/workspaces/b3-2026/',ROOT='teacherAddons/';
const GRANT=ROOT+'campaign',MADE=ROOT+'campaignActivity',HISTORY=ROOT+'campaignHistory/';
const GRADES=['B2','B3','B4','B5','B6'],MAX=40,CLAIM_MS=5*60000;
const RANK={approved:3,pending:2,sent_back:1};
const fail=(message,code)=>Object.assign(new Error(message),{code});

// The grant, only for a verified adult sign-in whose uid is exactly the one in it. Anything missing or odd in it = no grant.
async function grantFor({get,identity,stagingPassword}){
  if(!identity||typeof identity.uid!=='string'||!identity.uid||identity.b3StudentRole)return null;
  const provider=identity.firebase?.sign_in_provider;
  const google=provider==='google.com'&&identity.email_verified===true,test=!!stagingPassword&&identity.b3StagingAccount===true&&provider==='password';
  if(!google&&!test)return null;
  const g=await get(GRANT);
  if(!g||typeof g!=='object'||g.uid!==identity.uid||!validId(g.schoolId)||typeof g.sha256!=='string'||!/^[0-9a-f]{64}$/.test(g.sha256)||!g.classes||typeof g.classes!=='object')return null;
  const ids=Object.keys(g.classes);
  if(!ids.length||ids.length>MAX||ids.some(c=>!validId(c)||g.classes[c]!==true))return null;
  const made=await get(MADE);
  return{uid:g.uid,schoolId:g.schoolId,sha256:g.sha256,classes:ids,made:made&&typeof made==='object'&&typeof made.id==='string'?made:null};
}
// Is this record the campaign's one activity, and his own?
const isHis=(grant,record)=>!!grant&&!!record&&record.owner===grant.uid&&!!grant.made&&grant.made.id===record.id&&record.state.campaign===true;

// The approved classes as they are now. A class is refused unless it is in use, in the approved school, in B2-B6 and not a test class.
async function approvedClasses({get,grant,classCard}){
  const cards=await Promise.all(grant.classes.map(async c=>({id:c,card:await classCard(get,c)})));
  const ok=({card})=>!!card&&card.schoolId===grant.schoolId&&GRADES.includes(card.grade)&&!card.test;
  const sort=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
  return{classes:cards.filter(ok).map(x=>x.card).sort(sort),refused:cards.filter(x=>!ok(x)).map(x=>x.id)};
}

// Only once, also when it is not known whether a save arrived. The id is reserved first and every later try uses the SAME id, so a save that
// arrives late writes the same activity again and never a second one. Nothing here ever gives the id up: only the site owner can, by hand.
// While one try may still be running (CLAIM_MS, longer than a request can live) no other try starts.
const ONCE='The mivtza was already uploaded. There can only be one.',BUSY='An upload is still running, or did not finish. Wait 5 minutes, then refresh this page and look before you try again.',CHECK='An earlier upload does not match. Nothing was changed. The site owner has to check it.';
async function reserve({store,grant,id,run,now}){
  let out;
  await store.transaction(MADE,cur=>{
    out={};
    if(cur===null||cur===undefined){out.id=id;return{id,at:now(),run,uid:grant.uid,schoolId:grant.schoolId,sha256:grant.sha256}}
    if(cur.done===true)out.stop=ONCE;
    else if(typeof cur.id!=='string'||cur.uid!==grant.uid||cur.schoolId!==grant.schoolId||cur.sha256!==grant.sha256)out.stop=CHECK;
    else if(now()-(Number(cur.at)||0)<CLAIM_MS)out.stop=BUSY;
    else{out.id=cur.id;return{...cur,at:now(),run}}
    return undefined;
  });
  if(out.stop)throw fail(out.stop,409);
  return out.id;
}
// Asked right before the save: is this still the try that holds the id?
async function holds({get,id,run}){const m=await get(MADE);return!!m&&m.id===id&&m.run===run&&m.done!==true}
// Only when the save was surely never sent: the next try need not wait. The id stays reserved.
const retryNow=({store,run})=>store.transaction(MADE,cur=>cur&&cur.run===run&&cur.done!==true?{...cur,at:0}:cur===null?null:undefined);
// What is really there under the reserved id. 'none' = nothing, 'whole' = exactly this upload, 'other' = anything else (never touched).
async function saved({get,grant,id}){
  const [owner,mine,profile,state,history]=await Promise.all([get(ROOT+'owners/'+id),get(`${ROOT}byOwner/${grant.uid}/${id}`),get(ROOT+'profile/'+id),get(ROOT+'state/'+id),get(HISTORY+id)]);
  if(!owner&&!mine&&!profile&&!state&&!history)return'none';
  const classes=Object.keys(profile&&profile.classIds||{});
  if(owner!==grant.uid||mine!==true||!classes.length||!state||state.campaign!==true||state.approval!==true||state.hash!==grant.sha256||state.uploadedBy!==grant.uid||classes.some(c=>!history||!history[c]))return'other';
  return(await Promise.all(classes.map(c=>get(`${ROOT}byClass/${c}/${id}`)))).every(v=>v===true)?'whole':'other';
}

const plain=t=>String(t||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tally=statuses=>({approved:statuses.filter(s=>s==='approved').length,pending:statuses.filter(s=>s==='pending').length,sentBack:statuses.filter(s=>s==='sent_back').length});

// Only the classes this activity is in or was ever given to; no other class is looked at. One that could not be read has counts null, never 0.
// detail: '' = numbers only (no boy's name is read), one of those classes = its acts, 'all' = every act.
async function report({store,record,detail,cleanText}){
  const get=store.get,id=record.id,given=record.profile.classIds||{};
  const ids=[...new Set([...Object.keys(given),...Object.keys(await get(HISTORY+id)||{})])].filter(validId);
  if(detail&&detail!=='all'&&!ids.includes(detail))throw fail('That class is not in this report.',404);
  const classes=(await Promise.all(ids.map(async c=>{
    let acts=null;
    try{
      const boys=await get(`${approval.ROOT}${c}/${id}/students`)||{};
      acts=Object.entries(boys).filter(([b])=>validId(b)).flatMap(([b,list])=>approval.rowsOf(list).map(e=>({c,b,e,key:b+'/'+e.id})));
    }catch(_){/* shown as "could not be read" */}
    const [name,grant,active,archived]=await Promise.all(['name','toolGrants/class-activities','active','archived'].map(k=>get(`${base}classes/${c}/${k}`).catch(()=>undefined)));
    // on: is Class Activities switched on for this class? null = not known.
    return{id:c,name:cleanText(name,60)||c,assigned:given[c]===true,inUse:active!==false&&archived!==true,on:c==='et'||c==='wt'?true:grant===undefined?null:grant===true,acts};
  }))).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
  const acts=classes.flatMap(c=>c.acts||[]);
  // The same boy and the same act id in two classes is one act in the school total; an approved copy wins.
  const best=new Map();
  for(const a of acts)if(!best.has(a.key)||RANK[a.e.status]>RANK[best.get(a.key)])best.set(a.key,a.e.status);
  // The same boy, day and words under different ids is only pointed out, never joined: he may really have done it twice.
  const same=new Map(),repeat=new Set();
  for(const a of acts)if(a.e.status!=='sent_back'){const k=JSON.stringify([a.b,a.e.date,plain(a.e.text)]);if(!same.has(k))same.set(k,new Set());same.get(k).add(a.key)}
  let repeats=0;
  for(const keys of same.values())if(keys.size>1){repeats+=keys.size-1;for(const k of keys)repeat.add(k)}
  const boys=(list,only)=>new Set(list.filter(a=>!only||a.e.status===only).map(a=>a.b)).size;
  const out={
    created:true,activity:{id,name:record.profile.name},complete:classes.every(c=>c.acts!==null),
    totals:{...tally([...best.values()]),boys:boys(acts),boysApproved:boys(acts,'approved'),repeats,inTwoClasses:acts.length-best.size},
    classes:classes.map(({acts:list,...c})=>({...c,counts:list&&tally(list.map(a=>a.e.status)),boys:list&&boys(list),repeats:list&&list.filter(a=>repeat.has(a.key)).length}))
  };
  if(!detail)return out;
  const wanted=acts.filter(a=>detail==='all'||a.c===detail),names=new Map(),member=new Map(),className=new Map(classes.map(c=>[c.id,c.name]));
  await Promise.all([...new Set(wanted.map(a=>a.b))].map(async b=>names.set(b,cleanText(await get(`b3Games/students/${b}/profile/name`).catch(()=>''),60))));
  await Promise.all([...new Set(wanted.map(a=>a.c+'/'+a.b))].map(async k=>{const [c,b]=k.split('/');member.set(k,await get(`${base}classes/${c}/members/${b}`).catch(()=>undefined))}));
  out.entries=wanted.map(({c,b,e,key})=>{
    const m=member.get(c+'/'+b);
    return{classId:c,className:className.get(c),studentId:b,name:names.get(b)||cleanText(m&&m.name,60),inClass:m===undefined?null:!!m&&m.active!==false,
      entryId:e.id,date:e.date,category:e.category,text:e.text,status:e.status,note:e.note,submittedAt:e.submittedAt,decidedAt:e.decidedAt,repeat:repeat.has(key)};
  });
  return out;
}
module.exports={GRANT,MADE,HISTORY,grantFor,isHis,approvedClasses,reserve,holds,retryNow,saved,BUSY,CHECK,ONCE,report};
