'use strict';
// Class Pointer "🔤 Hebrew tiles", word activities: 🧱 Build the Word and ✂️ Break Down the Word.
//
// PILOT: eight words of Bereishis 23 the owner agreed to try on staging (December 27, 2026). It is not the longer word list for the perek, which is still a draft: a word is here only when its place, pieces, shoresh and meaning are clear.
// The pieces were compared with the open Hebrew grammar data of the Open Scriptures Hebrew Bible; meanings are our own.
//
// Each word makes one board, with the same tiles and boxes as the other activities (board-tiles-core.js):
//   build  the English is shown; the pieces, mixed with some that do not belong, go into boxes in order. The main piece is called
//          Base, because it has the nekudos of this word (דַבֵּר); the shoresh is only its letters (דבר)
//   break  the word is shown; its letters go into Prefix, Shoresh and Ending (a box may stay empty)
// Only the teacher's picker loads this file (loadPosukParts in student-boards.js). The answers are returned beside the activity and never sent. No DOM, no network.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ClassPointerWords=api;
})(typeof window!=='undefined'?window:null,function(){
  const W=(word,pesukim,prefixes,base,baseMeaning,endings,shoresh,meaning)=>({word,book:'Bereishis',perek:23,pesukim,prefixes,base,baseMeaning,endings,shoresh,meaning});
  const WORDS=[
    W('בְּאֶרֶץ',[2,19],[['בְּ','in']],'אֶרֶץ','land',[],'ארץ','in the land of'),
    W('וַיְדַבֵּר',[3,8,13],[['וַ','and'],['יְ','he']],'דַבֵּר','spoke',[],'דבר','and he spoke'),
    W('שְׁמָעֵנוּ',[6],[],'שְׁמָעֵ','listen to',[['נוּ','us']],'שמע','listen to us'),
    W('קִבְרוֹ',[6],[],'קִבְר','grave',[['וֹ','his']],'קבר','his grave'),
    W('הָאָרֶץ',[7,12,13],[['הָ','the']],'אָרֶץ','land',[],'ארץ','the land'),
    W('לִקְבֹּר',[8],[['לִ','to']],'קְבֹּר','bury',[],'קבר','to bury'),
    W('שְׁמָעֵנִי',[11,13,15],[],'שְׁמָעֵ','listen to',[['נִי','me']],'שמע','listen to me'),
    W('הַכֶּסֶף',[16],[['הַ','the']],'כֶּסֶף','silver',[],'כסף','the silver')
  ];
  const ch=String.fromCharCode,range=(a,b)=>ch(a)+'-'+ch(b);
  const MARK=new RegExp('['+range(0x591,0x5bd)+range(0x5bf,0x5c7)+']'),MARKS=new RegExp(MARK.source,'g');
  const FINAL={ך:'כ',ם:'מ',ן:'נ',ף:'פ',ץ:'צ'};
  const bare=text=>text.replace(MARKS,'').replace(/[ךםןףץ]/g,c=>FINAL[c]);
  // A word as its letters, each with its own nekudos.
  function letters(word){const out=[];for(const c of word)if(MARK.test(c)&&out.length)out[out.length-1]+=c;else out.push(c);return out}
  // The same word with its marks in any order, with or without the trop of the pasuk.
  const TROP=new RegExp('['+range(0x591,0x5af)+ch(0x5bd)+ch(0x5bf)+ch(0x5be)+ch(0x5c0)+range(0x5c3,0x5c6)+']','g');
  const same=(a,b)=>a.replace(TROP,'').normalize('NFD')===b.replace(TROP,'').normalize('NFD');

  // The pilot words of the picked pesukim, in the order of the pesukim, each once. list = the words of a phrase, when only a phrase was picked.
  function inPesukim(place,nums,list=null){
    const out=[];
    for(const pasuk of nums)for(const w of WORDS){
      if(w.book!==place.book||w.perek!==place.perek||!w.pesukim.includes(pasuk)||out.some(x=>x.word===w))continue;
      if(!list||list.some(t=>same(t,w.word)))out.push({word:w,pasuk});
    }
    return out;
  }
  // Practice words for the words that were picked: only other words of the list, each with the true part they share. Never made up.
  // A beginning or an ending must have the same letters and the same meaning.
  function related(picked){
    const out=[],near=w=>Math.min(...picked.flatMap(p=>w.pesukim.map(n=>Math.abs(n-p.pasuk))));
    const shared=(a,b,key)=>{for(const [he,en] of a[key])for(const [he2,en2] of b[key])if(bare(he)===bare(he2)&&en===en2)return[bare(he),en];return null};
    for(const w of WORDS){
      if(picked.some(p=>p.word===w))continue;
      let why='';
      for(const {word:p} of picked){
        const start=shared(w,p,'prefixes'),end=shared(w,p,'endings');
        why=w.shoresh===p.shoresh?'same shoresh: '+w.shoresh:start?'same prefix: '+start[0]+' ('+start[1]+')':end?'same ending: '+end[0]+' ('+end[1]+')':'';
        if(why)break;
      }
      if(why)out.push({word:w,pasuk:w.pesukim.slice().sort((a,b)=>Math.min(...picked.map(p=>Math.abs(a-p.pasuk)))-Math.min(...picked.map(p=>Math.abs(b-p.pasuk))))[0],why});
    }
    return out.sort((a,b)=>near(a.word)-near(b.word));
  }

  function mix(list,rand){const out=list.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
  // Pieces that do not belong to this word. None has the same letters as a right piece (הַ and הָ, or two forms of one shoresh),
  // so there is never a second right way to build it.
  function others(w,rand){
    const mine=new Set([...w.prefixes.map(p=>p[0]),w.base,...w.endings.map(p=>p[0])].map(bare));
    const take=(list,n)=>{const out=[];for(const t of mix(list,rand))if(out.length<n&&!mine.has(bare(t))){out.push(t);mine.add(bare(t))}return out};
    // Nor a piece whose English is in the meaning ("the" in "in the land of").
    const said=new Set(w.meaning.split(' ')),free=key=>WORDS.flatMap(x=>x[key]).filter(p=>!said.has(p[1])).map(p=>p[0]);
    return[...take(WORDS.map(x=>x.base),1),...take(free('prefixes'),1),...take(free('endings'),1)];
  }
  function build(w,rand=Math.random){
    const many=w.prefixes.length>1,right=[...w.prefixes.map((p,i)=>[p[0],many?'Prefix '+(i+1):'Prefix']),[w.base,'Base'],...w.endings.map(p=>[p[0],'Ending'])];
    let pool;const all=[...right.map(r=>r[0]),...others(w,rand)];
    for(let i=0;i<12;i++){pool=mix(all.map((text,n)=>({text,n})),rand);if(pool.some((t,at)=>at<right.length&&t.n!==at))break}
    const tiles=pool.map((t,i)=>({id:'t'+(i+1),text:t.text})),answers={};
    const boxes=right.map(([,label],i)=>{answers['b'+(i+1)]=[tiles[pool.findIndex(t=>t.n===i)].id];return{id:'b'+(i+1),label}});
    return{activity:{kind:'tiles',word:'build',cue:w.meaning,say:w.meaning,tiles,boxes,instruction:'Build the word'},answers};
  }
  // match: the boys also match what each part means. Otherwise the meaning is written on each box as a hint.
  function breakDown(w,{match=false}={},rand=Math.random){
    const count=list=>list.reduce((n,p)=>n+letters(p[0]).length,0),all=letters(w.word),a=count(w.prefixes),b=all.length-count(w.endings);
    const parts=[['Prefix',w.prefixes.map(p=>p[1]).join(' + '),all.slice(0,a)],['Shoresh',w.baseMeaning,all.slice(a,b)],['Ending',w.endings.map(p=>p[1]).join(' + '),all.slice(b)]];
    const tiles=all.map((text,i)=>({id:'t'+(i+1),text})),boxes=[],answers={};let at=0;
    parts.forEach(([name,means,list],i)=>{
      const id='b'+(i+1);boxes.push({id,label:name+(means&&!match?': '+means:''),many:true});
      answers[id]={all:list.map(()=>'t'+(++at))};
    });
    if(match){
      const english=mix(parts.map(([,means],i)=>({text:means||'(nothing)',i})),rand);
      english.forEach((t,n)=>tiles.push({id:'t'+(all.length+n+1),text:t.text}));
      parts.forEach(([name,means],i)=>{const id='b'+(i+4);boxes.push({id,label:name+' means'});answers[id]=english.flatMap((t,n)=>t.text===(means||'(nothing)')?['t'+(all.length+n+1)]:[])});
    }
    return{activity:{kind:'tiles',word:'break',cue:w.word,...(match?{}:{say:w.meaning}),tiles,boxes,instruction:'Put each letter in its place'},answers};
  }
  // One board. item = {word,pasuk,why?}; ref = the place in the sefer, written small at the top.
  function make(kind,item,{match=false,ref='',rand=Math.random}={}){
    const made=kind==='build'?build(item.word,rand):breakDown(item.word,{match},rand);
    made.activity.instruction=(item.why?'Practice word · ':'')+(ref?ref+' · ':'')+made.activity.instruction;
    made.name=(kind==='build'?'🧱 Build ':'✂️ Break down ')+item.word.word;
    return made;
  }
  return{WORDS,letters,bare,same,inPesukim,related,make};
});
