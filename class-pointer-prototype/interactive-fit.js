'use strict';
/* Class Pointer "Interactive": a workbook page fills the width of its window, like "fit to width" in a PDF (owner, 15 Dec 2026).
   A workbook file often limits its own page (the Chayei Sarah one: 840 px), so on a big or full screen the page stayed small with
   empty space beside it. The activity's frame is made narrower and then scaled up to fill the same place. The browser itself turns
   every tap, drag and key into the right spot of a scaled frame, so nothing inside the activity changes. Boys who WATCH get the
   picture at the teacher's frame width (interactive-view.js), so their copy fills too; boys with their OWN copy use this same file.
   Two halves:
   - frameAgent runs INSIDE the locked frame. It only measures: how wide the page is, and tells the page around it (numbers only).
   - mount() runs on the teacher's or boy's page: it decides the scale (next) and sizes the frame.
   An activity that fits itself to the window (its own "Fit page"), or already fills the width, is left alone.
   Anything placed over the frame by position must divide by scaleOf(frame) to get a position inside the activity. */
(function(root){
  const MIN=.4,MAX=5;

  // ---------- Inside the activity ----------
  function frameAgent(){
    if(window.parent===window||window.__b3Fit)return;window.__b3Fit=true;
    const up=window.parent,session=String(window.__b3IaSession||''),doc=document.documentElement;
    let page=null,last='',timer=0,ro=null;
    const media=el=>/^(IMG|CANVAS|VIDEO|svg)$/.test(el.tagName);
    // The whole width, edge to edge: the window itself, not a page in it.
    const spans=r=>r.left<=2&&r.right>=doc.clientWidth-2;
    function shaped(el,r){
      if(r.width<300||r.height<200)return false;
      if(r.height>=r.width*1.1)return true;
      // A wide (landscape) page counts only when it is a picture of a page.
      return r.height>=r.width*.5&&(media(el)||Array.from(el.children).some(c=>{if(!media(c))return false;const k=c.getBoundingClientRect();return k.width*k.height>=r.width*r.height*.8}));
    }
    function surface(el,cs){
      if(media(el)||Array.from(el.children).some(media))return true;
      return (cs.backgroundColor!=='transparent'&&!/, 0\)$/.test(cs.backgroundColor))||cs.boxShadow!=='none'||parseFloat(cs.borderTopWidth)>0;
    }
    const shown=(el,cs)=>cs.visibility!=='hidden'&&cs.position!=='fixed';
    function pick(){
      if(page&&page.isConnected){const r=page.getBoundingClientRect();if(r.width>=100&&r.height>=100&&shown(page,getComputedStyle(page)))return page}
      let best=null,score=0;
      const all=document.body?document.body.getElementsByTagName('*'):[];
      for(let i=0;i<all.length&&i<6000;i++){
        const el=all[i],r=el.getBoundingClientRect();
        if(spans(r)||!shaped(el,r))continue;
        const cs=getComputedStyle(el);if(!shown(el,cs))continue;
        // A sheet with its own color, edge or picture is the page; a plain box around it is only a holder.
        const s=r.width*r.height*(surface(el,cs)?1e6:1);
        if(s>score){score=s;best=el}
      }
      if(page!==best){page=best;if(ro){ro.disconnect();ro.observe(doc);if(page)ro.observe(page)}}
      return page;
    }
    const n=v=>parseFloat(v)||0,small=v=>{v=n(v);return v>0&&v<=40?v:0};
    function measure(){
      timer=0;
      const el=pick(),m={w:innerWidth,h:innerHeight,page:null,need:0,over:1};
      if(el){
        const r=el.getBoundingClientRect(),own=getComputedStyle(el);
        // What the window must hold for this page: the page, the space its holders keep around it, and the scroll bars.
        let need=r.width+small(own.marginLeft)+small(own.marginRight)+(innerWidth-doc.clientWidth),over=doc.scrollWidth/Math.max(1,doc.clientWidth);
        for(let a=el.parentElement;a&&a!==doc;a=a.parentElement){
          const cs=getComputedStyle(a);
          need+=n(cs.paddingLeft)+n(cs.paddingRight)+small(cs.marginLeft)+small(cs.marginRight)+Math.max(0,a.offsetWidth-a.clientWidth);
          if(/auto|scroll/.test(cs.overflowX)&&a.clientWidth)over=Math.max(over,a.scrollWidth/a.clientWidth);
        }
        m.page={w:r.width,h:r.height};m.need=need;m.over=over;
      }
      const now=JSON.stringify(m);if(now===last)return;last=now;
      try{up.postMessage({type:'b3-ia-fit',session,m},'*')}catch(_){}
    }
    const soon=ms=>{if(!timer)timer=setTimeout(measure,ms)};
    function start(){
      try{ro=new ResizeObserver(()=>soon(60));ro.observe(doc)}catch(_){}
      try{new MutationObserver(()=>soon(250)).observe(doc,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden']})}catch(_){}
      soon(0);
    }
    window.addEventListener('resize',()=>soon(60));
    window.addEventListener('load',()=>soon(30));
    document.addEventListener('load',()=>soon(60),true);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
  }

  // ---------- The decision (no browser needed; tests/class-pointer-interactive-fit-width.test.cjs) ----------
  // phase: new = not decided; try = scaled, waiting to see that the page kept its size; on = scaled and right;
  //        fills = nothing to do; own = the activity sizes its page by itself (Fit page), so it is left as it made it.
  const fresh=(keep)=>({z:1,phase:'new',base:0,ratio:0,need:0,natural:0,hold:0,tries:keep&&keep.tries||0,fixes:0});
  const clamp=z=>Math.max(MIN,Math.min(MAX,z));
  const near=z=>Math.abs(z-1)<.04;
  function cleanMeasure(m){
    const ok=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<1e6;
    if(!m||typeof m!=='object'||!ok(m.w)||!ok(m.h)||m.w<1||!ok(m.need)||!ok(m.over))return null;
    if(!m.page)return {w:m.w,h:m.h,page:null,need:0,over:m.over};
    if(!ok(m.page.w)||!ok(m.page.h)||m.page.w<1||m.page.h<1||m.need<m.page.w)return null;
    return {w:m.w,h:m.h,page:{w:m.page.w,h:m.page.h},need:m.need,over:m.over};
  }
  // s: the state now, m: what the frame measured, W: the width there is. -> the new state (the same object when nothing changes).
  function next(s,m,W){
    if(!m||!W||Math.abs(m.w-Math.round(W/s.z))>2)return s;   // measured before the last change of size
    if(!m.page)return s;
    const p=m.page.w,ratio=m.page.h/p,newShape=s.ratio&&Math.abs(ratio/s.ratio-1)>.05&&Math.abs(p/s.base-1)>.03;
    if(s.phase==='own'){
      // His own Fit page: until the page is back at its full size (or, if that was never seen, taller than the window).
      const back=s.natural?p>=s.natural*.97:p>s.hold*1.03&&m.page.h>m.h&&s.tries<3;
      if(!back)return s;
    }else if(s.phase==='on'){
      if(p<s.base*.97&&m.page.h<=m.h&&!newShape)return {...fresh(s),phase:'own',natural:s.base,hold:p,ratio};
      return newShape?fresh(s):s;
    }else if(s.phase==='try'){
      // The page shrank with its window: the activity fits it by itself, so leave it as it was.
      if(p<s.base*.97)return {...fresh(s),phase:'own',hold:s.base,ratio,tries:s.tries+1};
      if(m.over>1.005&&s.fixes<3){const z=clamp(s.z/m.over);return near(z)?{...s,z:1,phase:'fills'}:{...s,z,need:W/z,fixes:s.fixes+1}}
      return {...s,phase:'on'};
    }else if(s.phase==='fills'){
      return newShape?fresh(s):s;
    }
    const z=clamp(W/m.need);
    return near(z)||(s.phase==='own'&&z<1)?{...fresh(s),phase:'fills',base:p,ratio}:{...fresh(s),z,phase:'try',base:p,ratio,need:m.need};
  }
  // The window around the frame got another width (full screen, the Answers list, a resized window).
  function resized(s,W){
    if(s.phase==='on'||s.phase==='try'){const z=clamp(W/s.need);return near(z)?{...fresh(s)}:{...s,z}}
    return s.phase==='fills'?fresh(s):s;
  }

  // ---------- Around the frame ----------
  const scales=new WeakMap();
  const scaleOf=frame=>scales.get(frame)||1;
  // Puts the frame in its place (first in `holder`) and keeps its page as wide as that place. Remove it with unmount(frame).
  function mount(holder,frame,session){
    const box=document.createElement('div');box.className='cpia-fit';
    box.style.cssText='position:relative;flex:1;min-width:0;min-height:0;width:100%;height:100%;overflow:hidden;background:#fff';
    let s=fresh(),W=0,latest=null;
    function paint(){
      const w=box.clientWidth,h=box.clientHeight;if(!w||!h)return;
      const iw=Math.max(1,Math.round(w/s.z)),z=s.z===1?1:w/iw;
      frame.style.position='absolute';frame.style.inset='auto';frame.style.left='0';frame.style.top='0';frame.style.flex='none';
      frame.style.width=z===1?'100%':iw+'px';frame.style.height=z===1?'100%':h/z+'px';
      frame.style.transformOrigin='0 0';frame.style.transform=z===1?'none':'scale('+z+')';
      scales.set(frame,z);frame.dataset.fit=s.phase;
    }
    function settle(state){if(state===s)return;s=state;paint()}
    const onMessage=event=>{
      const d=event.data;
      if(event.source!==frame.contentWindow||!d||typeof d!=='object'||d.type!=='b3-ia-fit'||d.session!==session)return;
      latest=cleanMeasure(d.m);
      let state=next(s,latest,box.clientWidth);
      // Another kind of page, and the frame keeps its size (so it will not measure again by itself): decide now.
      if(state!==s&&state.phase==='new'&&state.z===s.z)state=next(state,latest,box.clientWidth);
      settle(state);
    };
    const ro=new ResizeObserver(()=>{
      const w=box.clientWidth;if(!w)return;
      if(w!==W){W=w;s=resized(s,w)}
      paint();
    });
    window.addEventListener('message',onMessage);
    box.append(frame);holder.prepend(box);ro.observe(box);paint();
    frame.__b3Unfit=()=>{window.removeEventListener('message',onMessage);ro.disconnect();box.remove()};
    return frame;
  }
  function unmount(frame){if(!frame)return;if(frame.__b3Unfit)frame.__b3Unfit();else frame.remove()}

  const api={fresh,next,resized,cleanMeasure,frameAgent,frameCode:()=>'\n;('+frameAgent.toString()+')();',mount,unmount,scaleOf};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ClassPointerInteractiveFit=api;
})(typeof window==='undefined'?globalThis:window);
