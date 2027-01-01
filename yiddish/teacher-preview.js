/* Local demonstration state. Only teacherLoad reads the server; demo work stays here.
   A teacher demonstration has every story open; Guest Mode has Story 1, Step 1 only. */
(function () {
  'use strict';
  const api = window.YiddishAPI, liveCall = api.call.bind(api);
  let state = null, state2 = null, state3 = null;
  const rounds = {1:null, 2:null, 3:null};
  const shuffle = items => items.map(value => ({value, n:Math.random()})).sort((a,b)=>a.n-b.n).map(x=>x.value);
  const snapshot = round => round && ({id:round.id, group:round.group, part:round.part,
    index:round.index, total:round.items.length, finished:round.index===round.items.length,
    question:round.items[round.index] || null});
  function story2State(classId) {
    const S2 = window.YIDDISH_STORY_2_CONTENT;
    if (!S2) return null;
    return {config:{version:0, unlocked:{[classId]:4}, sections:structuredClone(S2.sections)}, progress:{}};
  }
  api.ready = (async function () {
    // Guest Mode: sample Step 1 of the story, built here; no server, nothing saved.
    if (window.B3Guest && window.B3Guest.isGuest()) {
      const C = window.YIDDISH_CONTENT;
      const sections = [0,1,2,3].map(g => ({start:g*300, end:g===3?1194:(g+1)*300,
        first:[0,10,17,26][g], last:[9,16,25,35][g], verified:g===0,
        words:C.words.filter(w => w.group===g).map(w => w.id)}));
      state = {student:{id:'guest_preview', name:'Guest preview', classId:'demo'},
        config:{version:0, unlocked:{demo:1}, unlockedSteps:{demo:1}, sections}, progress:{}, noStory:false, storyTimes:null, story1Done:false};
      api.preview = true;
      return;
    }
    const account = await window.B3TeacherAccountReady;
    if (!account.user || !account.authorized || B3SiteSettings.getActingStudent()) return;
    const requested = new URLSearchParams(location.search).get('class');
    const validClass = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
    const classId = validClass(requested) ? requested : (account.access?.classIds || []).find(validClass) || 'et';
    const loaded = await liveCall('teacherLoad', {classId, idToken:await account.user.getIdToken()});
    const config = structuredClone(loaded.config);
    config.unlocked[classId] = 4;
    delete config.unlockedSteps;
    config.sections.forEach(section => section.verified = true);
    state = {student:{id:'teacher_preview', name:'Teacher demonstration', classId},
      config, progress:{}, noStory:loaded.storyGranted===false, storyTimes:loaded.storyTimes, story1Done:true};
    state2 = story2State(classId);
    // Story 3 comes from the server (it is private); a server without it leaves it out.
    if (loaded.story3) {
      const {config:c3, students, teacherOnly, ...content} = loaded.story3;
      state3 = {config:{version:0, unlocked:{[classId]:4}, sections:structuredClone(c3.sections)}, progress:{}, content};
    }
    api.preview = true;
  })();
  api.call = async function (action, data = {}) {
    await api.ready;
    if (!state) return liveCall(action, data);
    // As in api.js, but not taken from there: a page may still have an older copy of that file.
    const n = data.story === undefined ? 1 : data.story;
    if (n !== 1 && n !== 2 && n !== 3) throw Object.assign(Error('Unknown story.'), {status:400});
    if (n === 3 && !state3) {
      if (action === 'status') return {student:state.student, story:3, locked:true, notReady:true};
      throw Object.assign(Error('Story 3 is not ready yet.'), {status:404});
    }
    if (n === 3 && action === 'status') return {student:state.student, story:3, locked:false, story1Done:state.story1Done, config:state3.config, content:state3.content, progress:state3.progress, story1Progress:state.progress, round:snapshot(rounds[3])};
    if (n === 2 && action === 'status') {
      if (!state2) return {student:state.student, story:2, locked:true, story1Done:false, config:state2?.config || null, progress:{}, story1Progress:state.progress, round:null};
      return {student:state.student, story:2, locked:false, story1Done:state.story1Done, config:state2.config, progress:state2.progress, story1Progress:state.progress, round:snapshot(rounds[2])};
    }
    if (n === 2 && !state2) throw Error('Your teacher has not opened Story 2 yet.');
    const cur = n === 3 ? state3 : n === 2 ? state2 : state;
    if (action === 'status') return {...state, ...(state3 ? {story3Open:true} : {}), round:snapshot(rounds[1])};
    if (action === 'storyAnswer') return {ok:true};
    if (action === 'start') {
      if (state.noStory) throw Error('Your class does not have a Yiddish story yet.');
      const section = cur.config.sections[data.group];
      if (!section) throw Error('Choose a story section.');
      const part = data.part || 0;
      const fresh = section.words.slice(part*4, part*4+4);
      const previous = [...cur.config.sections.slice(0,data.group).flatMap(s=>s.words), ...section.words.slice(0,part*4)];
      const step = cur.config.sections.slice(0,data.group).reduce((k,s)=>k+Math.ceil(s.words.length/4),0)+part;
      const review = [];
      const add = list => { for (const x of list) if (review.length < 4 && !review.includes(x)) review.push(x); };
      if (n > 1) add(shuffle((n === 3 ? state3.content : window.YIDDISH_STORY_2_CONTENT).known[step] || []));
      add(shuffle(previous));
      if (n > 1) add(shuffle([...state.config.sections, ...(n === 3 && state2 ? state2.config.sections : [])].flatMap(s=>s.words)));
      const words = [...window.YIDDISH_CONTENT.words, ...(n > 1 ? window.YIDDISH_STORY_2_CONTENT.words : []), ...(n === 3 ? state3.content.words : [])];
      const yi = id => words.find(w => w.id === id)?.yi;
      const items = shuffle([...fresh,...review]).map(wordId => ({wordId,
        choices:shuffle([wordId,...shuffle(words.filter(w=>w.id!==wordId&&w.yi!==yi(wordId)).map(w=>w.id)).slice(0,3)])}));
      rounds[n] = {id:'demo-'+Date.now(), group:data.group, part, index:0, items, missed:new Set()};
      return {round:snapshot(rounds[n])};
    }
    if (action === 'answer') {
      const round = rounds[n], question = round?.items[round.index];
      if (!question || data.roundId !== round.id || data.index !== round.index) throw Error('Start a new demonstration round.');
      const correct = data.answer === question.wordId;
      if (!correct) round.missed.add(question.wordId);
      const firstTry = !round.missed.has(question.wordId);
      if (correct) {
        const old = cur.progress[question.wordId] || {credits:0, rounds:0};
        cur.progress[question.wordId] = {credits:Math.min(2,old.credits+(firstTry?1:0)),rounds:old.rounds+1};
        round.index++;
      }
      return {correct, firstTry, round:snapshot(round), progress:cur.progress};
    }
    throw Error('This action is unavailable in teacher demonstration mode.');
  };
})();
