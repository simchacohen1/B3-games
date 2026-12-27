'use strict';
// Class Pointer "🔤 Hebrew tiles": the base word (the dictionary form) of each word, nouns included: הַשָּׂדֶה → שָׂדֶה, בְּאָזְנֵי → אֹזֶן,
// שְׁמָעֵנִי → שָׁמַע. A verb's base word is "he did" in the past. The base word and the shoresh are two different things, so each has a
// place of its own: מֵתִי has the base word מֵת and the shoresh מות.
//
// TRIAL LIST, for the teacher to review. It starts with Bereishis 23. Every entry was compared, in its own pasuk, with the Open
// Scriptures Hebrew Bible grammar data (which dictionary word it is); the spelling of the base word is ours. A word that is not on the
// list is not guessed. Only the teacher's picker loads this file. No DOM, no network.
//
//   base    'word|pesukim|base word|shoresh'    (an empty shoresh = the word is a plain noun, or its shoresh is not decided)
//   same    the word is already its base word, so there is nothing to find
//   small   small words, numbers and names: they have no base word to teach
//   review  a teacher still has to decide (the review sheet), so the word is left out and only suggested
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ClassPointerBaseWords=api;
})(typeof window!=='undefined'?window:null,function(){
  const LISTS=[{book:'Bereishis',perek:23,
    base:`וַיִּהְיוּ|1|הָיָה|היה
חַיֵּי|1|חַיִּים|חיה
שָׁנִים|1|שָׁנָה|
וַתָּמָת|2|מֵת|מות
בְּאֶרֶץ|2,19|אֶרֶץ|ארץ
וַיָּבֹא|2|בָּא|בוא
לִסְפֹּד|2|סָפַד|ספד
וְלִבְכֹּתָהּ|2|בָּכָה|בכה
וַיָּקָם|3,7|קָם|קום
מֵתוֹ|3|מֵת|מות
וַיְדַבֵּר|3,8,13|דִּבֵּר|דבר
לֵאמֹר|3,5,8,10,13,14|אָמַר|אמר
וְתוֹשָׁב|4|תּוֹשָׁב|ישב
תְּנוּ|4|נָתַן|נתן
אֲחֻזַּת|4|אֲחֻזָּה|אחז
מֵתִי|4,8,13|מֵת|מות
וַיַּעֲנוּ|5|עָנָה|ענה
שְׁמָעֵנוּ|6|שָׁמַע|שמע
בְּמִבְחַר|6|מִבְחָר|בחר
קְבָרֵינוּ|6|קֶבֶר|קבר
קְבֹר|6,11,15|קָבַר|קבר
מֵתֶךָ|6,11|מֵת|מות
קִבְרוֹ|6|קֶבֶר|קבר
מִקְּבֹר|6|קָבַר|קבר
הָאָרֶץ|7,12,13|אֶרֶץ|ארץ
לִקְבֹּר|8|קָבַר|קבר
שְׁמָעוּנִי|8|שָׁמַע|שמע
וְיִתֶּן|9|נָתַן|נתן
מְעָרַת|9,19|מְעָרָה|
בִּקְצֵה|9|קָצֶה|קצה
שָׂדֵהוּ|9|שָׂדֶה|
בְּכֶסֶף|9|כֶּסֶף|כסף
יִתְּנֶנָּה|9|נָתַן|נתן
לַאֲחֻזַּת|9,20|אֲחֻזָּה|אחז
קָבֶר|9,20|קֶבֶר|קבר
יֹשֵׁב|10|יָשַׁב|ישב
וַיַּעַן|10,14|עָנָה|ענה
בְּאָזְנֵי|10,13,16|אֹזֶן|
בָּאֵי|10,18|בָּא|בוא
עִירוֹ|10,18|עִיר|
שְׁמָעֵנִי|11,13,15|שָׁמַע|שמע
הַשָּׂדֶה|11,13,17,20|שָׂדֶה|
נָתַתִּי|11,13|נָתַן|נתן
וְהַמְּעָרָה|11,17,20|מְעָרָה|
נְתַתִּיהָ|11|נָתַן|נתן
לְעֵינֵי|11,18|עַיִן|
קַח|13|לָקַח|לקח
מֵתְךָ|15|מֵת|מות
וַיִּשְׁמַע|16|שָׁמַע|שמע
וַיִּשְׁקֹל|16|שָׁקַל|שקל
הַכֶּסֶף|16|כֶּסֶף|כסף
דִּבֶּר|16|דִּבֵּר|דבר
לַסֹּחֵר|16|סוֹחֵר|סחר
שְׂדֵה|17,19|שָׂדֶה|
בַּשָּׂדֶה|17|שָׂדֶה|
גְּבֻלוֹ|17|גְּבוּל|
לְמִקְנָה|18|מִקְנָה|קנה`,
    same:'גֵּר 4,קֶבֶר 4,אִישׁ 6,מָלֵא 9,שַׁעַר 10 18,כֶּסֶף 13 15 16,אֶרֶץ 15,שֶׁקֶל 15 16,קָבַר 19',
    small:'שָׂרָה 1 2 19,מֵאָה 1,וְעֶשְׂרִים 1,וְשֶׁבַע 1,בְּקִרְיַת 2,אַרְבַּע 2 15 16,הִוא 2 15 19,חֶבְרוֹן 2 19,כְּנָעַן 2 19,אַבְרָהָם 2 3 5 7 10 12 14 16 19,לְשָׂרָה 2,מֵעַל 3,אֶל 3 13 16 19,חֵת 3 5 7 10 16 18 20,אָנֹכִי 4,עִמָּכֶם 4,לִי 4 8 9,מִלְּפָנָי 4,אֶת 5 6 8 9 10 13 14 16 19,לוֹ 5 9 14,אֱלֹהִים 6,אַתָּה 6 13,בְּתוֹכֵנוּ 6,לֹא 6 11,מִמְּךָ 6,אִתָּם 8,אִם 8 13,יֵשׁ 8,מִלְּפָנַי 8,בְּעֶפְרוֹן 8,צֹחַר 8,אֲשֶׁר 9 11 16 17 20,בְּתוֹכְכֶם 9,וְעֶפְרוֹן 10,בְּתוֹךְ 10,עֶפְרוֹן 10 13 14 16 17,הַחִתִּי 10,לָךְ 11,בּוֹ 11 17 20,לְךָ 11,לִפְנֵי 12 17,אַךְ 13,לוּ 13,מִמֶּנִּי 13,שָׁמָּה 13,מֵאֹת 15,מַה 15,וְאֶת 15,לְעֶפְרֹן 16,מֵאוֹת 16,מַמְרֵא 17 19,וְכָל 17,בְּכָל 17,סָבִיב 17,לְאַבְרָהָם 18 20,בְּכֹל 18,וְאַחֲרֵי 19,כֵן 19,עַל 19,מֵאֵת 20',
    review:'שָׁנָה 1 שָׁנָה,שְׁנֵי 1 שָׁנָה,וַיָּקָם 17 20 קָם,פְּנֵי 3 19 פָּנִים,בְּנֵי 3 10 20 בֵּן,וְאֶקְבְּרָה 4 13 קָבַר,בְנֵי 5 10 11 16 18 בֵּן,אֲדֹנִי 6 11 15 אָדוֹן,נְשִׂיא 6 נָשִׂיא,מִמֶּנּוּ 6 ,יִכְלֶה 6 כָּלָא,וַיִּשְׁתַּחוּ 7 12 הִשְׁתַּחֲוָה,לְעַם 7 עַם,לִבְנֵי 7 בֵּן,נַפְשְׁכֶם 8 נֶפֶשׁ,וּפִגְעוּ 8 פָּגַע,בֶּן 8 בֵּן,הַמַּכְפֵּלָה 9 19 ,לְכֹל 10 ,עַמִּי 11 עַם,עַם 12 13 עַם,בֵּינִי 15 ,וּבֵינְךָ 15 ,עֹבֵר 16 עָבַר,בַּמַּכְפֵּלָה 17 ,הָעֵץ 17 עֵץ,אִשְׁתּוֹ 19 אִשָּׁה'}];

  const lists=norm=>{
    const all=new Map();
    for(const list of LISTS){
      const at=new Map(),put=(word,pasuk,info)=>at.set(pasuk+' '+norm(word),{word,...info});
      for(const line of list.base.split('\n')){
        const [word,pesukim,base,shoresh]=line.trim().split('|');
        for(const p of pesukim.split(','))put(word,p,{kind:'base',base,shoresh});
      }
      for(const kind of ['same','small','review'])for(const entry of list[kind].split(',')){
        const parts=entry.trim().split(' ').filter(Boolean),pesukim=parts.filter(x=>/^\d+$/.test(x)),words=parts.filter(x=>!/^\d+$/.test(x));
        for(const p of pesukim)put(words[0],p,{kind,base:'',shoresh:'',maybe:words[1]||''});
      }
      all.set(list.book+' '+list.perek,at);
    }
    return all;
  };
  // make(norm) -> {has(place), find(word,place)}. place = {book,perek,pasuk}. find() is null when the word was never looked at.
  function make(norm){
    const all=lists(norm),of=place=>place?all.get(place.book+' '+place.perek):null;
    return{has:place=>!!of(place),find:(word,place)=>of(place)?.get(place.pasuk+' '+norm(word))||null};
  }
  return{make};
});
