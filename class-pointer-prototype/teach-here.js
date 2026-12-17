'use strict';
/* Teaching from the second teacher tab (2026-12-17). A second Class Pointer tab for the same class is only a Student Screens window
   (teacher-tabs.js): it has no lesson of its own. Its Whiteboard, PDF, Webpage and Interactive buttons still worked, but nothing opened there
   could reach a boy: B3 ET saw "0/9 see it" and an empty whiteboard on every boy's screen, with no word about why.
   Now, when the teacher starts to teach there, he is asked once and the lesson MOVES to this tab: the other tab saves its board and ends its
   lesson, this tab opens again as the teaching tab, and the boys' pages follow by themselves, as they do when a lesson is taken over.
   The two tabs talk over a same-computer BroadcastChannel. Nothing leaves this computer and nothing is stored. */
(function(){
  if(window.ClassPointerTeachHere)return;
  const params=new URL(location.href).searchParams;
  const classId=params.get('class')||'',ws=(window.B3_APP_CONTEXT&&window.B3_APP_CONTEXT.workspaceId)||'';
  const NAME='cp-teach-here:'+ws+':'+classId,tab='h'+Math.random().toString(36).slice(2,10);
  // How long the other tab may take to save and end. After that this tab goes ahead: the newest lesson of a class wins (dashboard-session.js).
  const SAVE_MS=3000,ANSWER_MS=9000;
  // What shows something to the boys. My files and Fill-in worksheet also work without a lesson, so they stay open here.
  const TEACHES='#openWhiteboard,#openPdf,#openWebpage,#openInteractive,#shareScreen,#openBrowserTab,.cp-source-tile:not([data-source="pointerPdfLibrary"]):not([data-source="pointerWorksheet"]),.cp-mode-btn[data-mode="board"]';
  const companion=()=>window.ClassPointerTeacherTabs?.isCompanion?.()===true;
  const wait=(promise,ms)=>Promise.race([Promise.resolve(promise).catch(()=>{}),new Promise(r=>setTimeout(r,ms))]);
  let chan=null,veil=null,moving=false,answered=null;
  const post=m=>{try{chan?.postMessage({...m,from:tab})}catch{}};
  const save=()=>{try{return wait(window.FTTSavedWork?.auto?.flush?.(),SAVE_MS)}catch{return Promise.resolve()}};

  // ---------- the tab that is teaching: give the lesson away ----------
  async function give(to){
    if(moving||companion()||window.ClassPointerBridge?.started?.()!==true)return;
    moving=true;
    try{
      await save();
      let ended=null;
      document.dispatchEvent(new CustomEvent('class-pointer-taken-over',{detail:{movedHere:true,ended:p=>{ended=p}}}));
      await wait(ended,ANSWER_MS-SAVE_MS-1000);
      post({t:'given',to});
    }finally{moving=false}
  }
  function onMessage(m){
    if(!m||typeof m!=='object'||m.from===tab)return;
    if(m.t==='take')void give(m.from);
    else if(m.t==='given'&&m.to===tab)answered?.();
  }
  if(classId&&typeof BroadcastChannel==='function'){try{chan=new BroadcastChannel(NAME);chan.onmessage=event=>onMessage(event.data)}catch{chan=null}}

  // ---------- the second tab: ask, then take the lesson ----------
  async function take(){
    if(moving)return;
    moving=true;
    await save();
    await new Promise(resolve=>{const timer=setTimeout(resolve,ANSWER_MS);answered=()=>{clearTimeout(timer);resolve()};post({t:'take'})});
    // Opened again without "start on Student Screens": he wants to teach here.
    const url=new URL(location.href);url.searchParams.delete('view');url.hash='';
    if(url.href===location.href)location.reload();else location.replace(url.href);
  }
  function close(){veil?.remove();veil=null}
  // true: this tab cannot teach, and he has been asked. false: go on as usual.
  function ask(){
    if(!companion())return false;
    if(veil)return true;
    veil=document.createElement('div');veil.id='cpTeachHere';veil.setAttribute('role','alertdialog');veil.setAttribute('aria-modal','true');veil.setAttribute('aria-labelledby','cpTeachHereTitle');
    veil.style.cssText='position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;background:#0f172acc;font:16px/1.5 system-ui,sans-serif';
    const box=document.createElement('div');box.style.cssText='max-width:480px;margin:16px;padding:22px;border-radius:16px;background:#fff;color:#0f172a;box-shadow:0 20px 60px #0006';
    const h=document.createElement('h2');h.id='cpTeachHereTitle';h.style.cssText='margin:0 0 8px;font-size:20px';h.textContent='Your lesson is open in another tab';
    const p=document.createElement('p');p.style.cssText='margin:0 0 16px';
    p.textContent='The boys follow that tab, so they would not see what you open here. Teach from this tab instead? The other tab stops showing, and the boys move here by themselves in a few seconds.';
    const row=document.createElement('div');row.style.cssText='display:flex;gap:10px;flex-wrap:wrap';
    const yes=document.createElement('button');yes.type='button';yes.id='cpTeachHereYes';yes.textContent='Teach from this tab';
    yes.style.cssText='min-height:44px;padding:0 18px;border:0;border-radius:10px;background:#1d4ed8;color:#fff;font:800 16px system-ui;cursor:pointer';
    const no=document.createElement('button');no.type='button';no.textContent='Cancel';
    no.style.cssText='min-height:44px;padding:0 18px;border:1px solid #94a3b8;border-radius:10px;background:#fff;color:#0f172a;font:700 16px system-ui;cursor:pointer';
    yes.addEventListener('click',()=>{yes.disabled=true;no.disabled=true;yes.textContent='Moving the lesson here…';void take()});
    no.addEventListener('click',close);
    row.append(yes,no);box.append(h,p,row);veil.append(box);document.body.append(veil);
    try{yes.focus()}catch{}
    return true;
  }
  // First in line, before the buttons' own handlers.
  window.addEventListener('click',event=>{
    if(!companion()||!event.target?.closest?.(TEACHES)||!ask())return;
    event.preventDefault();event.stopImmediatePropagation();
  },true);
  // Anything else that starts to show a board or a PDF to the boys from here (My files, a dropped file, ▶ Show to students).
  document.addEventListener('class-pointer-document-presentation',event=>{if(event.detail?.stream)ask()});
  window.ClassPointerTeachHere={ask};
})();
