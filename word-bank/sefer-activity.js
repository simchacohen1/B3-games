(function(root){
 'use strict';
 const el=id=>document.getElementById(id);
 const host=el('vocabMatches'),status=el('vocabStatus'),celebrate=el('vocabCelebrate');let activeRef='',shownRef='',pairs=[],matched=new Set(),selected='';
 function collectDay(iso,refs){
  if(!root.FTTWordBank||!Array.isArray(refs))return;
  for(const ref of refs){const words=root.FTTSeferVocabulary.forRef(ref);root.FTTWordBank.collect({id:'sefer:'+ref,title:root.FTTSeferVocabulary.title(ref)+' · '+iso},words)}
 }
 function shuffle(list){const out=list.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
 function announce(text,good){status.textContent=text;status.classList.toggle('good',!!good)}
 function heading(title,intro){if(el('vocabTitle'))el('vocabTitle').textContent=title;if(el('vocabIntro'))el('vocabIntro').textContent=intro}
 // Three choices, the right one first in the list; mixed here. A wrong tap can be tried again.
 function showChoices(box,choices,done){
  const right=choices[0],buttons=[];
  for(const choice of shuffle(choices)){
   const b=document.createElement('button');b.type='button';b.className='answer-choice';b.textContent=choice;
   b.onclick=()=>{
    if(choice!==right){b.classList.add('bad');b.disabled=true;done(false);return}
    b.classList.add('good');for(const other of buttons)other.disabled=true;done(true);
   };
   buttons.push(b);box.append(b);
  }
 }
 function openQuestion(q){
  const box=el('understand');if(!box)return;
  if(root.FTTAudio)root.FTTAudio.stop();
  const result=el('understandStatus'),listen=el('understandListen'),choices=el('understandChoices');
  box.hidden=!q;choices.replaceChildren();if(!q)return;
  el('understandAsk').textContent=q.ask;result.textContent='';result.classList.remove('good');
  showChoices(choices,q.choices,right=>{result.textContent=right?'✓ That’s right! '+q.why:'Not quite. '+q.hint+' Try again.';result.classList.toggle('good',right)});
  // Reads the question and the choices in the order shown, so it never tells which one is right.
  listen.hidden=!(root.FTTAudio&&root.speechSynthesis);
  listen.onclick=()=>{if(!root.FTTAudio.speak([q.ask,...Array.from(choices.children,b=>b.textContent)].join('. '),{force:true}))result.textContent='Reading aloud is not available on this computer.'};
 }
 function open(ref){
  activeRef=ref||'';
  if(!host)return;
  pairs=activeRef?root.FTTSeferVocabulary.forRef(activeRef):[];
  if(pairs.length&&root.FTTWordBank)root.FTTWordBank.collect({id:'sefer:'+activeRef,title:root.FTTSeferVocabulary.title(activeRef)},pairs);
  if(activeRef&&activeRef===shownRef)return; // The page opens its first card twice: keep what he already answered.
  shownRef=activeRef;matched=new Set();selected='';celebrate.textContent='';
  const q=activeRef&&root.FTTSeferQuestions?root.FTTSeferQuestions.forRef(activeRef):null,oneWord=pairs.length===1&&!!q;
  openQuestion(q);
  host.replaceChildren();host.classList.toggle('one-word',oneWord);
  if(!pairs.length){announce(activeRef?'Vocabulary is being reviewed for this mitzvah.':'Choose a mitzvah card to see its words.',false);return}
  if(oneWord){openOneWord(pairs[0],q.words);return}
  heading('🎯 Match the Hebrew Words','Drag each English meaning to its Hebrew word, or tap an English meaning and then a Hebrew word.');
  // Two separately mixed columns: a row does not tell which words belong together.
  const hebrew=shuffle(pairs),english=shuffle(pairs);
  hebrew.forEach((word,i)=>{
   const he=document.createElement('button');he.type='button';he.className='vocab-he';he.lang='he';he.dir='rtl';he.textContent=word.hebrew;he.dataset.word=word.id;he.setAttribute('aria-label','Hebrew word '+word.hebrew+'; choose its English meaning');
   he.ondragover=e=>e.preventDefault();he.ondrop=e=>{e.preventDefault();match(e.dataTransfer.getData('text/plain'),word.id,he)};
   he.onclick=()=>{if(selected)match(selected,word.id,he)};
   const enWord=english[i],en=document.createElement('button');en.type='button';en.className='vocab-en';en.textContent=enWord.english;en.dataset.word=enWord.id;en.draggable=true;en.onclick=()=>{selected=enWord.id;host.querySelectorAll('.vocab-en').forEach(x=>x.classList.toggle('selected',x===en));announce('Now tap its Hebrew word.',false)};en.ondragstart=e=>e.dataTransfer.setData('text/plain',enWord.id);
   host.append(he,en);
  });
  announce('Match each English meaning to the Hebrew word.',false);
 }
 // One word: choose its meaning out of three. The other two are only shown, never collected into his Word Bank.
 function openOneWord(word,otherRefs){
  heading('🎯 What does this mean?','');
  const he=document.createElement('div');he.className='vocab-he';he.lang='he';he.dir='rtl';he.textContent=word.hebrew;host.append(he);
  const others=otherRefs.map(ref=>root.FTTSeferVocabulary.forRef(ref)[0].english);
  showChoices(host,[word.english,...others],right=>announce(right?'That’s right! ⭐':'Not quite. Try again.',right));
  announce('',false);
 }
 function match(englishId,hebrewId,target){
  if(!englishId||matched.has(hebrewId))return;
  const right=englishId===hebrewId,button=host.querySelector('.vocab-en[data-word="'+CSS.escape(englishId)+'"]');
  if(!right){if(button){button.classList.add('bad');setTimeout(()=>button.classList.remove('bad'),500)}announce('Not quite. Try another word.',false);return}
  matched.add(hebrewId);target.classList.add('good');target.disabled=true;if(button){button.classList.add('good');button.classList.remove('selected');button.disabled=true}selected='';
  if(matched.size===pairs.length){announce('Fantastic! You matched every word! 🎉',true);celebrate.textContent='🌟 ⭐ 🎉 ⭐ 🌟';}
  else announce('That’s right! Keep going! ✓',true);
 }
 root.FTTSeferWordActivity={open,collectDay};
 // On first load, collect the currently displayed study day's words. Later date
 // changes are collected by the showDate hook in the Sefer HaMitzvos page.
 setTimeout(()=>{try{const iso=root.FTTMitzvahCalendar.studyToday(new Date(),root.FTTSunTimes);const lesson=root.FTTMitzvahCalendar.lesson(iso,root.FTT_MITZVAH_DAYS);collectDay(iso,lesson.mitzvos);if(lesson.mitzvos.length)open(lesson.mitzvos[0])}catch(_){ }},0);
})(typeof window==='object'?window:globalThis);
