'use strict';
// Class Pointer "🔤 Hebrew tiles": 🧱 Build the Word and ✂️ Break Down the Word in the three-step window (teacher only).
// It holds the pilot words of the picked pesukim (board-words-core.js), already ticked, and practice words that share a true part with
// them, not ticked, each with the reason. Every ticked word becomes a board of its own. The window shows the boards and sends them the
// same way as its other activities (activityChooser in student-boards.js). Loaded with the pesukim.
(function(){
  const W=window.ClassPointerWords;if(!W)return;
  // o: {el, button, styledMade(made,style), to:{send,live,demo,add}} (each gets the list of boards; '' or why nothing came of it).
  function mount(o){
    const {el,button}=o,root=el('div','boards-word');root.setAttribute('role','group');root.setAttribute('aria-label','Words for this activity');
    let items=[],refOf=()=>'',look=null,match=false,key='',open='build';const on=new Set(),kept=new Map();
    const mine=()=>items.filter(i=>!i.why),chosen=()=>items.filter(i=>on.has(i.word.word));
    // The boards that are shown are the very boards that are sent, so each is made once.
    function boardOf(kind,item){
      const id=[kind,kind==='break'&&match,item.word.word,item.why||'',refOf(item.pasuk)].join('|');
      if(!kept.has(id))kept.set(id,W.make(kind,item,{match,ref:refOf(item.pasuk)}));
      return o.styledMade(kept.get(id),look);
    }
    const boards=kind=>chosen().map(item=>({...boardOf(kind,item),title:item.word.word+' · '+refOf(item.pasuk),label:item.word.word,pasuk:item.pasuk}));
    function chip(item){
      const b=button('','',()=>{on.has(item.word.word)?on.delete(item.word.word):on.add(item.word.word);draw();[...root.querySelectorAll('.boards-word-chip')].find(x=>x.dataset.word===item.word.word)?.focus()},'boards-word-chip');
      const he=el('bdi',null,item.word.word);he.lang='he';b.dataset.word=item.word.word;
      b.append(he,el('span',null,item.word.meaning+' · '+(item.why||'shoresh '+item.word.shoresh)+(item.why?'\u200e · ':'')));if(item.why)b.append(el('bdi',null,refOf(item.pasuk)));
      b.setAttribute('aria-pressed',String(on.has(item.word.word)));return b;
    }
    function draw(){
      const more=items.filter(i=>i.why),line=(name,...nodes)=>{const row=el('div','boards-word-list');row.append(el('strong',null,name),...nodes);return row};
      root.replaceChildren(line('Words from here:',...mine().map(chip)));
      if(more.length)root.append(line('Related practice words (optional):',...more.map(chip)));
      if(open==='break'){
        const modes=el('div','boards-modes');modes.setAttribute('role','group');modes.setAttribute('aria-label','Meanings');
        for(const [label,title,value] of [['Show the meanings','Each box shows what that part means',false],['Boys match the meanings','No meanings are shown. Boys match them too',true]]){
          const b=button(label,title,()=>{match=value;draw();[...root.querySelectorAll('.boards-modes button')].find(x=>x.textContent===label)?.focus()});b.setAttribute('aria-pressed',String(match===value));modes.append(b);
        }
        root.append(line('Meanings:',modes));
      }
      root.append(el('p','boards-tiles-note',chosen().length?chosen().length+' board'+(chosen().length===1?'':'s')+', one word on each. Trial words, for you to review.':'Tick at least one word.'));
    }
    return{root,setStyle(style){look=style},
      // place {book,perek}, nums = the pesukim, words = the words of a phrase or null.
      use(place,nums,words,ref){
        const now=JSON.stringify([place.book,place.perek,nums,words]);refOf=ref;
        if(now===key)return;
        const found=W.inPesukim(place,nums,words);key=now;on.clear();kept.clear();items=[...found,...(found.length?W.related(found):[])];for(const i of found)on.add(i.word.word);
      },
      count:()=>mine().length,
      info(kind){const list=boards(kind),n=list.length;return{waiting:false,ok:n>0,boards:n,list,left:'',text:n+' word'+(n===1?'':'s')+', one on each board'}},
      check(kind){open=kind;draw();root.querySelector('button')?.focus()},keepWords(){},
      sample:kind=>boards(kind)[0]||null,
      run(kind,where){return Promise.resolve(o.to[where](boards(kind).map(({label,pasuk,...made})=>made))).then(why=>typeof why==='string'?why:'')}};
  }
  window.ClassPointerWordPicker={mount};
})();
