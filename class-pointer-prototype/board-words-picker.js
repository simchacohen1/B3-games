'use strict';
// Class Pointer "🔤 Hebrew tiles": the part of the window for 🧱 Build the Word and ✂️ Break Down the Word (teacher only).
// It shows the pilot words of the picked pesukim (board-words-core.js), already ticked, and practice words that share a true part
// with them, not ticked, each with the reason. Every ticked word becomes a board of its own. Loaded with the pesukim.
// Two buttons stand under the pesukim; the words open on a screen of their own in the same window, as 🎨 Style does.
(function(){
  const W=window.ClassPointerWords;if(!W)return;
  // o: {el, button, send(list), demo(list), add(made), styledMade(made,style)}
  function mount(o){
    const {el,button}=o,root=el('div','boards-tiles-row'),view=el('div','boards-style boards-word');view.setAttribute('role','group');view.setAttribute('aria-label','Word activities');
    let items=[],refOf=()=>'',look=null,kind='build',match=false,key='',listing=false;const on=new Set();
    const chosen=()=>items.filter(i=>on.has(i.word.word));
    const make=()=>chosen().map(i=>o.styledMade(W.make(kind,i,{match,ref:refOf(i.pasuk)}),look));
    function toggle(list,name){
      const group=el('div','boards-modes');group.setAttribute('role','group');group.setAttribute('aria-label',name);
      for(const [label,title,now,go] of list){const b=button(label,title,()=>{go();draw();[...view.querySelectorAll('.boards-modes button')].find(x=>x.textContent===label)?.focus()});b.setAttribute('aria-pressed',String(now));group.append(b)}
      return group;
    }
    function chip(item){
      const b=button('','',()=>{on.has(item.word.word)?on.delete(item.word.word):on.add(item.word.word);draw();[...view.querySelectorAll('.boards-word-chip')].find(x=>x.dataset.word===item.word.word)?.focus()},'boards-word-chip');
      const he=el('bdi',null,item.word.word);he.lang='he';b.dataset.word=item.word.word;
      b.append(he,el('span',null,item.word.meaning+' · '+(item.why||'shoresh '+item.word.shoresh)+(item.why?'\u200e · ':'')));if(item.why)b.append(el('bdi',null,refOf(item.pasuk)));
      b.setAttribute('aria-pressed',String(on.has(item.word.word)));return b;
    }
    let from=null;
    function open(which,button){
      const panel=root.closest('.boards-tiles-panel');if(!panel)return;
      kind=which;from=button;panel.classList.add('styling');panel.append(view);draw();view.querySelector('button')?.focus();
    }
    function close(){view.parentElement?.classList.remove('styling');view.remove();from?.focus()}
    view.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close()}});
    function draw(){
      const mine=items.filter(i=>!i.why),more=items.filter(i=>i.why),n=chosen().length,row=el('div','boards-tiles-row'),go=el('div','boards-tiles-row');
      row.append(button('◀ Back','Back to the pesukim',close),toggle([['🧱 Build the word','The English is shown. Boys put the Hebrew pieces in order',kind==='build',()=>{kind='build'}],['✂️ Break down the word','Boys put each letter in Prefix, Shoresh or Ending',kind==='break',()=>{kind='break'}]],'Word activity'));
      if(kind==='break')row.append(toggle([['Show the meanings','Each box shows what that part means',!match,()=>{match=false}],['Boys match the meanings','No meanings are shown. Boys match them too',match,()=>{match=true}]],'Meanings'));
      const words=el('div','boards-word-list');words.append(el('strong',null,'Words from here:'),...mine.map(chip));
      view.replaceChildren(row,words);
      if(more.length){const extra=el('div','boards-word-list');extra.append(el('strong',null,'Related practice words (optional):'),...more.map(chip));view.append(extra)}
      const boards=n+' board'+(n===1?'':'s'),act=(label,title,run,cls)=>{const b=button(label,title,run,cls);b.disabled=!n;return b};
      const ready=!o.studentsReady||o.studentsReady(),send=act('✓ Send '+boards+' to students'+(ready?'':'…'),ready?'Every student gets a fresh copy, one word on each board':'Asks first, then opens a whiteboard on every student’s screen',()=>o.send(make()),ready?'main':'');
      const tryIt=act('👁 Try '+(n===1?'it':'them'),'Do it yourself first, on your own practice board. No student sees it',()=>o.demo(make()),ready?'':'main');
      go.append(...(listing?[tryIt]:ready?[send,tryIt]:[tryIt,send]),
        act('＋ Add to list','Put these with your other boards, one after the other',()=>{const list=make();close();if(o.add(list)!==false)key='';}));
      go.append(el('span','boards-tiles-note','Trial words, for you to review.'));view.append(go);
    }
    return{root,setStyle(style){look=style},
      // place {book,perek}, nums = the pesukim, words = the words of a phrase or null. False when none of these words is there.
      use(place,nums,words,ref,onList){
        const found=W.inPesukim(place,nums,words),now=JSON.stringify([place.book,place.perek,nums,words]);refOf=ref;listing=onList;
        if(now!==key){key=now;on.clear();items=[...found,...W.related(found)];for(const i of found)on.add(i.word.word)}
        if(!found.length)return false;
        const buttons=[['build','🧱 Build the word'],['break','✂️ Break down the word']].map(([which,name])=>{const b=button(name,'Pick the words first, then try it or send it',()=>open(which,b));return b});
        root.replaceChildren(el('strong',null,'Or one word on each board:'),...buttons,el('span','boards-tiles-count',found.length+' word'+(found.length===1?'':'s')+' here'));
        if(view.isConnected)draw();return true;
      }};
  }
  window.ClassPointerWordPicker={mount};
})();
