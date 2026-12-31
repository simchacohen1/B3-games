'use strict';
// Class Activities: one activity for many classes, and one read-only report of it (issue #1683, docs/class-activities-campaign.md).
//   teacherAddons/campaignOwner = '<uid>'   the ONE account that may give ITS OWN activities to classes it does not teach, and read the
//                                           all-classes report of ITS OWN activities. Missing = nobody. No browser can read or write it.
// This is not the "site owner" setting: it opens no other teacher's activity, no class's approvals and no boy's saved work, and it cannot
// approve or change an act. The class's own rebbi still does that. Locks, points and records are not touched here: this file only reads.
// The same file is kept, byte for byte, in backend/functions and backend/functions-staging (a test checks that).
const approval=require('./class-activities-approval.cjs');
const {validId}=require('./teacher-student-files-core.cjs');
const base='b3Games/workspaces/b3-2026/';
const OWNER_PATH='teacherAddons/campaignOwner';
const RANK={approved:3,pending:2,sent_back:1};

// A verified adult sign-in whose uid is exactly the recorded one.
async function isCampaignOwner({get,identity,stagingPassword}){
  if(!identity||!identity.uid||identity.b3StudentRole)return false;
  const provider=identity.firebase?.sign_in_provider;
  const google=provider==='google.com'&&identity.email_verified===true,test=!!stagingPassword&&identity.b3StagingAccount===true&&provider==='password';
  if(!google&&!test)return false;
  const uid=await get(OWNER_PATH);
  return typeof uid==='string'&&uid!==''&&uid===identity.uid;
}

const plain=t=>String(t||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tally=statuses=>({approved:statuses.filter(s=>s==='approved').length,pending:statuses.filter(s=>s==='pending').length,sentBack:statuses.filter(s=>s==='sent_back').length});

// Every class this one activity is in, or has a record from. A class that could not be read has counts null, never 0.
// detail: '' = numbers only (no boy's name is read), a class id = that class's acts, 'all' = every act.
async function report({store,record,detail,cleanText}){
  const get=store.get,id=record.id,given=record.profile.classIds||{};
  const ids=[...new Set([...await store.keys(base+'classes'),...Object.keys(given)])].filter(validId);
  const all=await Promise.all(ids.map(async c=>{
    const assigned=given[c]===true;
    let acts=null;
    try{
      const boys=await get(`${approval.ROOT}${c}/${id}/students`)||{};
      acts=Object.entries(boys).filter(([b])=>validId(b)).flatMap(([b,list])=>approval.rowsOf(list).map(e=>({c,b,e,key:b+'/'+e.id})));
    }catch(_){/* shown as "could not be read" */}
    if(!assigned&&acts&&!acts.length)return null;
    const [name,grant,active,archived]=await Promise.all(['name','toolGrants/class-activities','active','archived'].map(k=>get(`${base}classes/${c}/${k}`).catch(()=>undefined)));
    // on: is Class Activities switched on for this class? null = not known.
    return{id:c,name:cleanText(name,60)||c,assigned,inUse:active!==false&&archived!==true,on:c==='et'||c==='wt'?true:grant===undefined?null:grant===true,acts};
  }));
  const classes=all.filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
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
    activity:{id,name:record.profile.name},complete:classes.every(c=>c.acts!==null),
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
module.exports={OWNER_PATH,isCampaignOwner,report};
