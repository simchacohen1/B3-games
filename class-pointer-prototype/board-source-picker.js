'use strict';
// Class Pointer whiteboards: the "Pick a pasuk" and "Pick a Mishnah" window (teacher's page only).
// Grids, no typing: Chumash → perek → pesukim, or maseches → perek → mishnayos. One or many can be picked, by tapping or as a
// range; one pasuk can be cut to a phrase. "Just show text" puts the words on the teacher's own whiteboard (private until Show to
// students) or sends every student a fresh copy. The logic is in board-source-core.js; the pesukim are the ones Posuk Practice and
// Chazara use, and the Mishnayos are the Hebrew text of Record Mishnayos. No translation or answer key is ever loaded here.
(function(){
  const S=window.ClassPointerSource;
  if(!S)return;
  const here=document.currentScript?.src||location.href,STORE='classPointer_source_v1';
  const data=file=>fetch(new URL('../record-mishnayos/data/'+file,here).href).then(r=>{if(!r.ok)throw Error('Could not load '+file);return r.json()});
  let catalog=null;const sefarim=new Map();
  function mishnayos(file){
    if(!sefarim.has(file)){const job=data(file);sefarim.set(file,job);job.catch(()=>sefarim.delete(file))}
    return sefarim.get(file);
  }
  let pen=null;
  // How wide a line is in the look of its board. When lines are cut (safe), also as wide as it would be in the font a computer without
  // the Hebrew fonts uses, so a line never runs off a student's board.
  function measure(line,look,safe){
    pen=pen||document.createElement('canvas').getContext('2d');
    const font=look?.font||S.FONT,weight=look?.bold?'bold ':'normal ',stack=window.ClassPointerCore?.fontStack?.(font)||'"David","David CLM","Times New Roman",serif';
    const wide=family=>{pen.font=weight+'100px '+family;return pen.measureText(line).width/100};
    return safe?Math.max(wide(stack),wide(font==='miriam'||font==='sans'?'Arial, sans-serif':'"Times New Roman", serif')):wide(stack);
  }

  // Small line drawings for the window (decoration only, never read out).
  const DRAW={
    tiles:'<rect x="13" y="3" width="14" height="14" rx="3"/><rect x="3" y="21" width="14" height="14" rx="3"/><rect x="23" y="21" width="14" height="14" rx="3"/>',
    text:'<path d="M11 4h13l7 7v23a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M24 4v7h7M15 19h10M15 26h10"/>',
    meaning:'<rect x="1" y="11" width="15" height="18" rx="3"/><rect x="24" y="11" width="15" height="18" rx="3"/><path d="M16 20h8M5 17h7M5 23h5M28 17h7M28 23h5"/>',
    mine:'<rect x="4" y="6" width="32" height="22" rx="3"/><path d="M20 28v7M12 35h16"/>',
    students:'<circle cx="14" cy="14" r="5"/><circle cx="27" cy="14" r="5"/><path d="M4 32c0-6 4-9 10-9s10 3 10 9M27 23c6 0 9 3 9 9"/>',
    list:'<path d="M20 5l16 9-16 9-16-9zM4 21l16 9 16-9M4 28l16 9 16-9"/>'
  };
  function icon(name){
    const span=document.createElement('span');span.className='ht-icon '+name;span.setAttribute('aria-hidden','true');
    if(name==='shoresh')span.textContent='א ב ג';else span.innerHTML='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">'+DRAW[name]+'</svg>';
    return span;
  }
  const STEPS=['Pesukim','Activity','Destination'];
  const ACTS={text:'Show Text',meaning:'Match the Meaning',shoresh:'Find the Shoresh'};
  // The Board List stays while this page is open, also when the window is closed. It is only on the teacher's page.
  const shelf=[];

  // Three screens, one after the other: pesukim → activity → where it goes. Nothing is made or sent before the last button.
  // o: {root, el, button, parts() -> the pesukim, chooser (activityChooser), toTeacher(make), toStudents(make), demo(boards), studentsReady(),
  //     paste() opens Paste or type, head: where the Board List button goes, panel: the window}
  // style(options) opens the 🎨 Style view, styledMade(made,style) gives an activity a look.
  // make(aspect) gives the pages for that board. Both senders resolve '' when done or the reason nothing was sent.
  function mount(o){
    const {el,button}=o,say=text=>{note.textContent=text||''};
    const st={kind:'pasuk',book:null,perek:0,nums:[],texts:{},total:0,ranging:false,from:0,part:null,partFrom:-1,together:true,list:shelf,style:{},
      view:'pesukim',level:'books',act:'text',dest:'mine'};
    let hebNum=String,turn=0,sending=false;
    const track=el('ol','ht-steps'),head=el('div','ht-title'),body=el('div','ht-body'),note=el('p','boards-tiles-note ht-note'),foot=el('div','ht-foot');
    const shelfBtn=button('','Open the boards you prepared',()=>go('list'),'ht-shelf');
    track.setAttribute('aria-label','Steps');note.setAttribute('role','status');
    o.root.append(track,head,body,note,foot);o.head.append(shelfBtn);
    const remember=()=>{try{localStorage.setItem(STORE,JSON.stringify({kind:st.kind,book:st.book?.id||'',perek:st.perek}))}catch(_){}};
    const recall=()=>{try{return JSON.parse(localStorage.getItem(STORE)||'{}')||{}}catch(_){return{}}};
    const pick=()=>({kind:st.kind,book:st.book.id,bookHebrew:st.book.hebrew,perek:st.perek,nums:st.nums,texts:st.texts,part:st.nums.length===1?st.part:null});
    const one=()=>st.kind==='mishnah'?'mishnah':'pasuk',many=()=>st.kind==='mishnah'?'mishnayos':'pesukim';
    const counted=()=>st.nums.length+' '+(st.nums.length===1?one():many());
    const clearPick=()=>{st.nums=[];st.from=0;st.ranging=false;st.part=null;st.partFrom=-1};
    const dressed=(board,style)=>{const {style:_old,...rest}=board,look=S.cleanStyle(style);return look?{...rest,style:look}:rest};
    const current=()=>st.nums.length?S.boardsOf(pick(),hebNum,st.together).map(b=>dressed(b,st.style)):[];
    let made=0;const marksOf=page=>S.boardMarks(page,{width:measure,hebNum,id:()=>'t'+Date.now().toString(36)+'-'+(++made).toString(36)});
    const pagesOf=board=>S.pagesOf(board,{width:measure,aspect:16/9})||[];
    const pagesNote=board=>{const n=pagesOf(board).length;return n>1?'In this size the words go on to '+n+' boards.':''};
    const LATER='Words you show as text can still be changed on the board, with its own tools.',CHECKS='Red and green are left for wrong and right.';
    // The look of what is picked now, or of one board on the list.
    function styleNow(){
      const boards=current(),sample=st.kind==='pasuk'?o.chooser.sample():null;if(!boards.length)return;
      o.style({style:st.style,text:true,tiles:!!sample,items:style=>[{marks:marksOf(pagesOf(dressed(boards[0],style))[0])},...(sample?[{made:o.styledMade(sample,style)}]:[])],
        note:style=>[pagesNote(dressed(boards[0],style)),sample&&/large/.test(style.size||'')?'On tiles, Large is as large as the boxes have room for.':'',sample&&CHECKS,LATER].filter(Boolean).join(' '),
        done:style=>{st.style=style;draw()}});
    }
    function styleOne(i){
      const b=st.list[i],tiles=!!b.made;
      o.style({style:tiles?b.made.activity.style:b.style,text:!tiles,tiles,title:b.title,items:style=>[tiles?{made:o.styledMade(b.made,style)}:{marks:marksOf(pagesOf(dressed(b,style))[0])}],
        note:style=>[tiles?(style.size?'Large is as large as the boxes have room for. ':'')+CHECKS:pagesNote(dressed(b,style)),!tiles&&LATER].filter(Boolean).join(' '),
        done:style=>{st.list[i]=tiles?{...b,made:o.styledMade(b.made,style)}:dressed(b,style);draw()}});
    }

    // ---------- The frame: steps on top, one heading, one large button ----------
    const at=()=>({pesukim:0,activity:1,words:1,destination:2})[st.view];
    const ready=()=>st.act==='text'?st.nums.length>0:st.nums.length>0&&o.chooser.info(st.act).ok;
    function go(view){st.view=view;say('');draw();head.querySelector('h2')?.focus()}
    function drawFrame(){
      const now=at();track.hidden=now===undefined;track.replaceChildren();
      STEPS.forEach((label,i)=>{
        const name=i===0&&st.kind==='mishnah'?'Mishnayos':label,li=el('li',i<now?'done':i===now?'now':''),b=button('','',()=>go(['pesukim','activity','destination'][i]));
        b.append(el('b',null,String(i+1)),el('span',null,name));b.setAttribute('aria-label','Step '+(i+1)+': '+name);
        b.disabled=i>=now;if(i===now)b.setAttribute('aria-current','step');li.append(b);track.append(li);
      });
      o.panel.classList.toggle('broad',st.view==='pesukim'&&st.level==='books'&&st.kind==='mishnah'||st.view==='words');
      const n=st.list.length;shelfBtn.hidden=!n||st.view==='list';shelfBtn.textContent='Board List · '+n;
    }
    function title(text,...more){const h=el('h2',null,text);h.tabIndex=-1;head.replaceChildren(h,...more)}
    function footer(next,act,back,off){
      foot.replaceChildren();
      if(back)foot.append(button(back[0],'',back[1],'ht-back'));
      const b=button(next,'',act,'ht-next');b.disabled=!!off;foot.append(b);
    }
    // One of several choices, as a large card. A real radio button, so the arrow keys work.
    function choice(group,value,{art,name,sub,picked,pick:chosen}){
      const card=el('label','ht-card'+(picked?' on':'')),input=el('input'),words=el('span','ht-words');
      input.type='radio';input.name='ht-'+group;input.value=value;input.checked=picked;input.setAttribute('aria-label',name);
      input.addEventListener('change',()=>{chosen();draw();body.querySelector('input[name="ht-'+group+'"]:checked')?.focus()});
      words.append(el('strong',null,name));if(sub)words.append(el('span','ht-sub',sub));
      card.append(icon(art),words,input);return card;
    }
    const radios=(label,cards)=>{const g=el('div','ht-cards');g.setAttribute('role','radiogroup');g.setAttribute('aria-label',label);g.append(...cards);return g};

    // ---------- 1. Choose pesukim ----------
    const wait=(box,text,again)=>{box.replaceChildren(el('p','boards-tiles-note',text));if(again)box.append(button('Try again','Load it again',again))};
    // Up to 20 in rows of five, as large as they go. A longer perek has more in a row, so all of it is still seen at once.
    function grid(cls,label,cells){
      const g=el('div','boards-src-grid '+cls),n=cells.length;g.setAttribute('role','group');g.setAttribute('aria-label',label);
      if(cls==='nums'||cls==='perakim'){g.style.setProperty('--cols',n<=20?5:n<=42?7:10);g.classList.toggle('dense',n>20)}
      g.append(...cells);return g;
    }
    async function load(box,job,mine){
      wait(box,'Loading…');
      try{const got=await job();if(got?.cycle)hebNum=got.cycle.hebNum;return got}
      catch(_){if(mine===turn)wait(box,'Could not load this now. Try again, or use Paste or type.',()=>draw());return null}
    }
    function sourceTabs(){
      const tabs=el('div','boards-modes ht-source');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Where the words are from');
      for(const [kind,label,go2] of [['pasuk','Chumash',()=>void show('pasuk')],['mishnah','Mishnah',()=>void show('mishnah')],['paste','Paste or type',o.paste]]){
        const b=button(label,'',go2);b.setAttribute('aria-pressed',String(kind===st.kind));tabs.append(b);
      }
      return tabs;
    }
    const placeName=()=>!st.book?(st.kind==='mishnah'?'Choose a masechta':'Choose a sefer'):st.book.hebrew+(st.perek?' • פרק '+hebNum(st.perek):'');
    function drawPesukim(){
      title(st.kind==='mishnah'?'Choose mishnayos':'Choose pesukim',sourceTabs());
      const field=button('','Change the sefer or the perek',()=>{st.level=st.level==='nums'?'perakim':'nums';draw()},'ht-field'),name=el('bdi',null,placeName()),box=el('div','ht-pick');
      field.append(name,el('span','ht-arrow',''));field.setAttribute('aria-expanded',String(st.level!=='nums'));field.disabled=!st.book||!st.perek;
      const sum=el('div','ht-sum');body.replaceChildren(field,box,sum);
      const next=()=>footer('Next',()=>go('activity'),null,!st.nums.length);
      sum.hidden=st.level!=='nums';next();
      if(st.level==='books')void drawBooks(box);else if(st.level==='perakim')drawPerakim(box);else void drawNums(box,sum,next);
    }
    async function drawBooks(box){
      const mine=++turn,use=book=>{st.book=book;st.perek=0;st.texts={};st.total=0;clearPick();st.level='perakim';draw()};
      if(st.kind==='pasuk'){
        const cycle=(await load(box,o.parts,mine))?.cycle;if(!cycle||mine!==turn)return;
        box.replaceChildren(grid('books','Chumash',cycle.SEFORIM.map(s=>button(s.hebrew,s.id,()=>use({id:s.id,hebrew:s.hebrew,perakim:s.perakim,sefaria:s.sefaria})))));
        return;
      }
      const list=await load(box,async()=>{const [p,c]=await Promise.all([o.parts(),catalog||data('masechtos.json')]);hebNum=p.cycle.hebNum;return catalog=c},mine);
      if(!list||mine!==turn)return;
      const rows=[];
      for(const seder of [...new Set(list.map(m=>m.sederHebrew))]){
        const row=el('div','boards-src-seder');
        row.append(el('strong',null,seder),grid('masechtos',seder,list.filter(m=>m.sederHebrew===seder).map(m=>button(m.hebrew,m.english,()=>use({id:m.key,hebrew:m.hebrew,perakim:m.perakim,file:m.file})))));
        rows.push(row);
      }
      box.replaceChildren(...rows);
    }
    function drawPerakim(box){
      turn++;
      const other=button(st.kind==='mishnah'?'◀ Other masechtos':'◀ Other sefarim','Choose another one',()=>{st.level='books';draw()},'ht-small');
      box.replaceChildren(other,grid('perakim','Perek',Array.from({length:st.book.perakim},(_,i)=>{
        const b=button(hebNum(i+1),'פרק '+hebNum(i+1),()=>{if(st.perek!==i+1){st.perek=i+1;st.texts={};st.total=0;clearPick()}st.level='nums';draw()});
        b.setAttribute('aria-label','Perek '+(i+1));b.setAttribute('aria-pressed',String(st.perek===i+1));return b;
      })));
    }
    async function drawNums(box,sum,next){
      const mine=++turn,book=st.book,perek=st.perek;
      if(!st.total){
        const texts=await load(box,async()=>{
          const parts=await o.parts();hebNum=parts.cycle.hebNum;
          if(st.kind==='pasuk')return parts.text.loadPerek(book.id,perek,{sefariaName:book.sefaria});
          const sefer=await mishnayos(book.file);
          return sefer.perakim.find(p=>p.perek===perek).mishnayos.map(m=>m.text);
        },mine);
        if(!texts||mine!==turn)return;
        texts.forEach((t,i)=>{st.texts[i+1]=t});st.total=texts.length;remember();
        body.querySelector('.ht-field bdi').textContent=placeName();
      }
      const name=st.kind==='mishnah'?'Mishnah':'Posuk',hebrew=st.kind==='mishnah'?'משנה ':'פסוק ';
      box.replaceChildren(grid('nums',name,Array.from({length:st.total},(_,i)=>{
        const n=i+1,b=button(hebNum(n),hebrew+hebNum(n),()=>{
          if(st.ranging&&st.from){st.nums=S.tap(st.nums,n,st.from);st.ranging=false;st.from=0}
          else if(st.ranging){st.from=n;st.nums=S.order(st.nums.concat(n))}
          else st.nums=S.tap(st.nums,n);
          st.part=null;st.partFrom=-1;say('');mark();
        });
        b.dataset.n=String(n);b.setAttribute('aria-label',name+' '+n);return b;
      })));
      // Only what changed is drawn again, so the button that was pressed keeps its place for the keyboard.
      function mark(){
        for(const b of box.querySelectorAll('[data-n]')){const n=Number(b.dataset.n);b.setAttribute('aria-pressed',String(st.nums.includes(n)));b.classList.toggle('range-start',st.ranging&&st.from===n)}
        const n=st.nums.length,count=el('strong','boards-src-count',st.ranging?(st.from?'Now tap the last one':'Tap the first one'):n?counted()+' selected':'Tap the '+many()+' you want');count.setAttribute('role','status');
        const range=button('Pick a range','Tap the first and the last, and everything between is picked',()=>{st.ranging=!st.ranging;st.from=0;mark();sum.querySelector('button')?.focus()},'ht-small');range.setAttribute('aria-pressed',String(st.ranging));
        const all=button('All','Pick the whole perek',()=>{clearPick();st.nums=Array.from({length:st.total},(_,i)=>i+1);mark()},'ht-small');
        const clear=button('Clear','Take away everything that is picked',()=>{clearPick();mark()},'ht-small');clear.disabled=!n;
        sum.replaceChildren(icon('list'),count,range,all,clear);next();
      }
      mark();
    }

    // ---------- 2. Choose activity ----------
    // Each pasuk by itself, with its whole text: a phrase that was chosen is marked in it. A word can mean something else in another pasuk.
    function tell(){
      if(st.kind!=='pasuk'||!st.nums.length)return;
      o.chooser.setStyle(st.style);
      const from=pick(),list=S.passagesOf(from,hebNum),nums=list.map(p=>p.place.pasuk);
      o.chooser.usePassages(list,{together:st.together,title:ps=>S.refOf(from,hebNum,ps.map(p=>nums[p])),name:ps=>'פסוק '+ps.map(p=>hebNum(nums[p])).join(', ')});
    }
    function drawActivity(){
      if(!st.nums.length){go('pesukim');return}
      title('Choose activity');tell();
      if(st.kind!=='pasuk')st.act='text';
      const card=(act,sub)=>choice('activity',act,{art:act,name:ACTS[act],sub,picked:st.act===act,pick:()=>{st.act=act}});
      const cards=[card('text','The words, to read and mark')];
      if(st.kind==='pasuk')for(const act of ['meaning','shoresh'])cards.push(card(act,o.chooser.info(act).text));
      const tools=el('div','ht-tools');
      if(st.nums.length>1){
        const how=el('select');how.setAttribute('aria-label','How many boards');
        for(const [value,label] of [['together','All on one board'],['each','One board per '+one()]]){const x=el('option',null,label);x.value=value;how.append(x)}
        how.value=st.together?'together':'each';how.addEventListener('change',()=>{st.together=how.value==='together';draw();body.querySelector('select')?.focus()});tools.append(how);
      }
      const info=st.act==='text'?null:o.chooser.info(st.act);
      if(info){const b=button('✎ Check words','See every word first, fill in what is missing or change it',()=>{o.chooser.check(st.act);go('words')},'ht-small');b.disabled=info.waiting;tools.append(b)}
      if(info?.ok)tools.append(button('👁 Try it','Do it yourself first, on your own practice board. No student sees it',()=>void run('demo'),'ht-small'));
      body.replaceChildren(radios('Activity',cards),...(tools.childNodes.length?[tools]:[]),preview());
      if(info?.left)say(info.left);
      footer('Next',()=>go('destination'),['Back',()=>go('pesukim')],!ready());
    }
    // The real words, whole. With one pasuk they are buttons: tap the first and the last word to use only a phrase.
    function preview(){
      const box=el('section','ht-preview'),bar=el('div','ht-preview-bar'),n=st.nums.length,text=el('div','boards-src-text');
      const styled=Object.keys(st.style).length>0,name=el('span',null,'Preview '),where=el('bdi',null,S.refOf(pick(),hebNum,st.nums));name.append(where);box.setAttribute('aria-label','Preview');
      bar.append(name);text.lang='he';text.dir='rtl';text.setAttribute('role','group');text.setAttribute('aria-label','The words');
      if(n===1){
        const list=S.words(st.texts[st.nums[0]]),ends=st.part?[Math.min(...st.part),Math.max(...st.part)]:[0,list.length-1];
        list.forEach((w,i)=>{
          const b=button(w,'Tap the first and the last word of a phrase to use only that part',()=>{
            if(st.partFrom<0){st.partFrom=i;st.part=[i,i]}else{st.part=[st.partFrom,i];st.partFrom=-1}
            draw();body.querySelectorAll('.boards-src-word')[i]?.focus();
          },'boards-src-word');
          b.setAttribute('aria-pressed',String(i>=ends[0]&&i<=ends[1]));text.append(b);
        });
        if(st.part)bar.append(button('Whole '+one(),'Use every word again',()=>{st.part=null;st.partFrom=-1;draw()},'ht-small'));
      }else for(const k of st.nums){const line=el('p');line.append(el('b',null,hebNum(k)+' '),st.texts[k]);text.append(line)}
      bar.append(button('🎨 Style'+(styled?' ✓':''),'Font, size, color and place of the words, before you send them',styleNow,'ht-small boards-style-open'+(styled?' changed':'')));
      box.append(bar,text);
      if(n===1)box.append(el('p','ht-hint',st.partFrom>=0?'Now tap the last word of the phrase.':'For only a phrase, tap its first word and then its last word.'));
      return box;
    }
    function drawWords(){
      title('Check words');body.replaceChildren(o.chooser.root);
      footer('Use these words',()=>{o.chooser.keepWords();go('activity')},['Back',()=>go('activity')]);
    }

    // ---------- 3. Where should it go? ----------
    function drawDestination(){
      if(!ready()){go('activity');return}
      title('Where should it go?');
      const open=o.studentsReady(),card=(dest,name,sub)=>choice('where',dest,{art:dest,name,sub,picked:st.dest===dest,pick:()=>{st.dest=dest}});
      const info=st.act==='text'?null:o.chooser.info(st.act),n=info?info.boards:current().length,sum=el('div','ht-sum');
      sum.append(icon(st.act),el('strong',null,counted()+' • '+ACTS[st.act]+(n>1?' • '+n+' boards':'')));
      const hint=el('p','ht-hint',{mine:open?'The student whiteboards close while you use yours. Students see yours only when you press Show to students.':'Only you see it, until you press Show to students.',
        students:open?'Every student gets a fresh copy now.':'Asks you first. Then a whiteboard opens on every student’s screen.',list:'Nothing opens now. The list stays until you close or reload this page.'}[st.dest]);
      body.replaceChildren(radios('Where should it go?',[card('mine','My Whiteboard','Private teacher demonstration'),card('students','Student Whiteboards','One copy for each boy'),card('list','Add to Board List','Prepare for later')]),hint,sum);
      footer({mine:'Open My Whiteboard',students:'Send to Students'+(open?'':'…'),list:'Add to Board List'}[st.dest],finish,['Back',()=>go('activity')]);
    }
    async function finish(){
      if(st.dest==='list'){if(st.act==='text')add(current());else void run('add');return}
      if(st.act==='text')await send(st.dest==='mine'?o.toTeacher:o.toStudents,current());else await run(st.dest==='mine'?'live':'send');
    }
    // An activity, made and handed on by the chooser. Says why when nothing came of it.
    async function run(where){
      if(sending)return;
      sending=true;if(where==='live')say('Making the board…');
      try{const why=await o.chooser.run(st.act,where);if(where!=='add')say(why||'')}
      catch(error){say(error?.message||'That did not work. Try again.')}
      finally{sending=false}
    }
    // On the Board List every board is one of its own.
    function add(list){
      if(st.list.length+list.length>20){say('That is more than 20 boards. Send the ones on your list first.');return}
      st.list.push(...list);clearPick();go('pesukim');say('Added to your Board List. Pick the next one, or open the list.');
    }
    const addActivity=list=>add(list.map(made=>({title:(ACTS[st.act]||made.name)+' · '+made.title,made})));

    // ---------- The Board List ----------
    function drawList(){
      if(!st.list.length){go('pesukim');return}
      title('Board List');
      const rows=el('ol','ht-list');rows.setAttribute('aria-label','Boards, in this order');
      st.list.forEach((b,i)=>{
        const chip=el('li','boards-src-chip'),name=el('bdi',null,(i+1)+'. '+b.title);
        const move=(to,label,text)=>{const m=button(label,text,()=>{const [x]=st.list.splice(i,1);st.list.splice(to,0,x);draw()});m.disabled=to<0||to>=st.list.length;m.setAttribute('aria-label',text+': board '+(i+1));return m};
        const gone=button('✕','Take this board off the list',()=>{st.list.splice(i,1);draw()});gone.setAttribute('aria-label','✕ Take board '+(i+1)+' off the list');
        const look=button('🎨','How the words of this board look',()=>styleOne(i));look.setAttribute('aria-label','Style of board '+(i+1));look.classList.toggle('changed',!!(b.style||b.made?.activity.style));
        chip.append(name,look,move(i-1,'▲','Earlier'),move(i+1,'▼','Later'),gone);rows.append(chip);
      });
      // Activities open on the teacher's practice board; words go on the teacher's own whiteboard.
      const acts=st.list.some(b=>b.made),open=o.studentsReady(),row=el('div','ht-tools');
      row.append(acts?button('👁 Try these boards','Do them yourself first, on your own practice board. No student sees it',()=>void send(async make=>{const got=make(16/9);if(!got)return'That is too much for one list. Take a board off.';o.demo(got.pages.map(p=>p.made?{made:p.made}:{marks:marksOf(p)}));return''},st.list),'ht-small')
        :button('On my whiteboard','Add them to your own whiteboard as new pages. Nothing already there changes, and students see it only when you show it',()=>void send(o.toTeacher,st.list,true),'ht-small'),
        button('Clear the list','Take every board off the list',()=>{st.list.length=0;draw()},'ht-small'));
      body.replaceChildren(rows,row);
      footer('Send to Students'+(open?'':'…'),()=>void send(o.toStudents,st.list,true),['Add more',()=>go('pesukim')]);
    }
    // used: the list is empty again after its boards were sent.
    async function send(where,boards,used){
      if(sending||!boards.length)return;
      sending=true;say('Making the board…');
      try{
        const why=await where(aspect=>{
          const width=measure,pages=[];
          for(const b of boards){if(b.made){pages.push({made:b.made});continue}const got=S.pagesOf(b,{width,aspect});if(!got)return null;pages.push(...got)}
          return{pages,width,hebNum};
        });
        if(used&&!why)st.list.length=0;
        say(why||'');
      }catch(error){say(error?.message||'That did not work. Try again.')}
      finally{sending=false}
    }
    function draw(){
      drawFrame();
      ({pesukim:drawPesukim,activity:drawActivity,words:drawWords,destination:drawDestination,list:drawList})[st.view]();
    }
    // The word lists load a moment after the window: what the cards say changes then.
    o.chooser.onReady(()=>{if(st.view==='activity')draw()});
    // Opens on the perek used last time (kind: 'pasuk' or 'mishnah').
    async function show(kind){
      if(st.kind===kind&&st.book){draw();return}
      const mine=++turn,last=recall();
      st.kind=kind;st.book=null;st.perek=0;st.texts={};st.total=0;st.level='books';st.view='pesukim';clearPick();say('');draw();
      if(last.kind!==kind||!last.book)return;
      try{
        const parts=await o.parts();hebNum=parts.cycle.hebNum;let book=null;
        if(kind==='pasuk'){const s=parts.cycle.seferInfo(last.book);if(s)book={id:s.id,hebrew:s.hebrew,perakim:s.perakim,sefaria:s.sefaria}}
        else{catalog=catalog||await data('masechtos.json');const m=catalog.find(x=>x.key===last.book);if(m)book={id:m.key,hebrew:m.hebrew,perakim:m.perakim,file:m.file}}
        if(!book||st.book||st.kind!==kind||turn>mine+1)return;
        st.book=book;st.perek=last.perek>=1&&last.perek<=book.perakim?Number(last.perek):0;st.level=st.perek?'nums':'perakim';draw();
      }catch(_){/* the grid says what went wrong */}
    }
    return{add:addActivity,show};
  }
  window.ClassPointerSourcePicker={mount,icon};
})();
