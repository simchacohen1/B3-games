#!/usr/bin/env node
/* Builds the private content of Yiddish Story 3 (issue 1591) from the illustrated package.
   Run: node scripts/yiddish-story3-build.cjs "<unpacked package folder>" "<private output folder>"
   This repository is public, so NOTHING of the story (text, timings, words, questions, pictures, recording) may be written in it:
   the script refuses an output folder inside any git checkout. The server reads the result from private storage (core.cjs, story3).
   It stops with an error if a word was already taught, is missing from its step, or a time, picture or question does not fit. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), {execFileSync} = require('node:child_process');

const letters = s => String(s).normalize('NFKD').replace(/[\u0591-\u05C7]/g, '').replace(/װ/g, 'וו').replace(/ױ/g, 'וי').replace(/ײ/g, 'יי').replace(/[^א-ת]/g, '');
const wordId = yi => 'yi3_' + crypto.createHash('sha256').update('story3:' + yi).digest('hex').slice(0, 16);

// Pure: the three package files and the words of Stories 1 and 2 in, the server's content out.
function build({manifest: m, timings: t, storyboard: b, words1, words2}) {
  const fail = why => { throw new Error('yiddish-story3-build: ' + why); };
  const old = new Map([...words1, ...words2].map(w => [w.id, w])), oldYi = new Set([...old.values()].map(w => letters(w.yi)));
  const steps = m.steps.map(s => ({first: s.first, last: s.last, start: s.start, end: s.end, title: s.title}));
  if (steps.length !== 8 || steps[0].first !== 0 || steps[7].last !== m.paraLast || t.source_paragraphs.length !== m.paraLast + 1) fail('the 8 steps must cover every paragraph');
  steps.forEach((s, i) => { if (s.last < s.first || s.end <= s.start || (i && (s.first !== steps[i - 1].last + 1 || s.start !== steps[i - 1].end))) fail('step ' + (i + 1) + ' is not continuous'); });

  // Text and times: the timed words, which are the source words in order (the package joins a loose dash to the word before it).
  const same = s => s.replace(/\s+/g, '');
  const paras = t.source_paragraphs.map((text, p) => ({p, w: [], t: [], ph: [], m: {}, text}));
  const place = []; let lastStart = 0;
  t.phrases.forEach((ph, i) => {
    const para = paras[ph.paragraph], from = para.w.length;
    if (!(ph.end > ph.start) || ph.start < lastStart) fail('phrase ' + i + ' has a bad time'); lastStart = ph.start;
    ph.words.forEach(w => {
      if (w.source_index !== place.length) fail('source word ' + place.length + ' is missing or out of order');
      place.push([ph.paragraph, para.w.length]); para.w.push(w.text);
      para.t.push(w.timing === 'word_match' && w.end > w.start ? [w.start, w.end] : 0);
    });
    para.ph.push([ph.start, ph.end, from, para.w.length]);
  });
  paras.forEach(x => {
    if (same(x.w.join('')) !== same(x.text)) fail('the text of paragraph ' + x.p + ' is not the source text');
    const s = steps.find(k => x.p >= k.first && x.p <= k.last); if (!x.ph.length || x.ph[0][0] < s.start || x.ph.at(-1)[1] > s.end + 0.01) fail('paragraph ' + x.p + ' is outside the times of its step');
    delete x.text;
  });

  const seen = new Set();
  const words = m.words.map(w => {
    if (w.id !== wordId(w.yi)) fail(w.id + ' is not the id of its word');
    if (seen.has(w.id)) fail(w.id + ' is used twice'); seen.add(w.id);
    if (old.has(w.id) || oldYi.has(letters(w.yi))) fail(w.id + ' was already taught in Story 1 or 2');
    if (letters(w.yiNikud) !== letters(w.yi)) fail(w.id + ': the nekudos spelling has other letters');
    const own = m.occurrences.filter(o => o.id === w.id && o.step === w.step && letters(o.surface) === letters(w.yi));
    if (!own.length) fail(w.id + ' is not in the text of its step');
    return {id: w.id, yi: w.yi, yiNikud: w.yiNikud, en: w.en, group: Math.floor(w.step / 2), step: w.step, paragraph: own[0].paragraph};
  });
  steps.forEach((s, i) => { if (words.filter(w => w.step === i).length !== 4) fail('step ' + (i + 1) + ' needs 4 new words'); });
  const stepOf = new Map(words.map(w => [w.id, w.step]));
  m.known.forEach((list, i) => list.forEach(id => { if (!old.has(id) && !(stepOf.get(id) < i)) fail('review word ' + id + ' of step ' + (i + 1) + ' was not taught before'); }));

  // Exactly the marked source words are colored: never by spelling, which would mix up words that only look the same.
  m.occurrences.forEach(o => {
    const at = place[o.source_index]; if (!at || paras[at[0]].w[at[1]] !== o.surface) fail('marked word ' + o.source_index + ' is not in the text');
    if (!old.has(o.id) && !stepOf.has(o.id)) fail('marked word ' + o.source_index + ' has an unknown id');
    paras[at[0]].m[at[1]] = o.id;
  });

  // Missing Word: a phrase of the story itself with the word taken out. Nothing is made up.
  const sentences = {};
  for (const w of words) {
    const options = [];
    paras.filter(x => x.p >= steps[w.step].first && x.p <= steps[w.step].last).forEach(x => x.ph.forEach(([, , from, to]) => {
      for (let k = from; k < to; k++) if (x.m[k] === w.id && letters(x.w[k]) === letters(w.yi)) {
        const list = x.w.slice(from, to), blank = x.w[k].replace(/[\u0591-\u05C7]/g, '').replace(/[א-תװױײ]+/, '___');
        if (list.filter(v => letters(v) === letters(w.yi)).length > 1) continue;
        options.push({text: list.map((v, i) => i === k - from ? blank : v).join(' '), score: Math.abs(list.length - 8) + list.filter(v => /[A-Za-z]/.test(v)).length * 3});
      }
    }));
    options.sort((a, c) => a.score - c.score); if (options.length) sentences[w.yi] = options[0].text;
  }

  const questions = m.steps.flatMap((s, step) => s.questions.map((q, i) => {
    if (q.source_paragraph < s.first || q.source_paragraph > s.last || new Set(q.choices).size !== q.choices.length || !q.choices[q.answer_index]) fail('question ' + (i + 1) + ' of step ' + (step + 1) + ' does not fit');
    return {step, p: q.source_paragraph, q: q.question, choices: q.choices, answer: q.answer_index};
  }));
  const pictures = b.pictures.map(p => ({src: path.posix.basename(p.src), at: p.at, para: p.para, caption: p.caption}));
  pictures.forEach((p, i) => { if ((i && p.at <= pictures[i - 1].at) || p.at >= m.audioEnd || !/^[\w.-]+$/.test(p.src)) fail('picture ' + (i + 1) + ' is out of order'); });
  const sections = [0, 1, 2, 3].map(g => ({start: steps[g * 2].start, end: steps[g * 2 + 1].end, first: steps[g * 2].first, last: steps[g * 2 + 1].last, verified: true, words: words.filter(w => w.group === g).map(w => w.id)}));
  return {story: 3, title: m.title, titleYi: m.titleYi, audioEnd: m.audioEnd, paraLast: m.paraLast, audio: steps.map((s, i) => 'step-' + (i + 1) + '.m4a'), steps, sections, known: m.known, words, sentences, questions, pictures, paras};
}
module.exports = {build, letters, wordId};

if (require.main === module) {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) { console.error('Usage: yiddish-story3-build.cjs <package folder> <private output folder>'); process.exit(1); }
  for (let d = path.resolve(to); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, '.git'))) { console.error('Refused: ' + d + ' is a git checkout. The story must stay out of the public repository.'); process.exit(1); } if (d === path.dirname(d)) break; }
  const read = f => JSON.parse(fs.readFileSync(path.join(from, 'source', f), 'utf8')), service = path.join(__dirname, '..', 'backend/functions/yiddish-service');
  const content = build({manifest: read('Holy_Tailor_Story3_Curriculum_Manifest.json'), timings: read('Holy_Tailor_Full_Read_Along_Timings.json'), storyboard: read('Holy_Tailor_Illustrated_Storyboard.json'),
    words1: require(path.join(service, 'words.json')), words2: require(path.join(service, 'story2.json')).words});
  fs.mkdirSync(path.join(to, 'media'), {recursive: true});
  for (const p of content.pictures) fs.copyFileSync(path.join(from, 'pictures', p.src), path.join(to, 'media', p.src));
  // One piece of the recording for each step, so a class can only be given the sound of its open steps. Cut without encoding again (needs ffmpeg).
  content.steps.forEach((s, i) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(from, 'audio', 'story.m4a'), '-ss', String(s.start), '-to', String(s.end), '-map', '0:a', '-map_metadata', '-1', '-c', 'copy', '-movflags', '+faststart', path.join(to, 'media', content.audio[i])]));
  fs.writeFileSync(path.join(to, 'story3.json'), JSON.stringify(content));
  console.log('Story 3: ' + content.words.length + ' words, ' + content.paras.length + ' paragraphs, ' + content.pictures.length + ' pictures, ' + content.questions.length + ' questions, ' + Object.keys(content.sentences).length + ' Missing Word sentences, ' + content.paras.reduce((n, x) => n + Object.keys(x.m).length, 0) + ' marked words.');
}
