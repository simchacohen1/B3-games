// A made-up Story 3 for tests. The real one is private and never in this public repository (issue 1591).
const {build, wordId} = require('../../scripts/yiddish-story3-build.cjs');
const words1 = require('../../backend/functions/yiddish-service/words.json'), words2 = require('../../backend/functions/yiddish-service/story2.json').words;
const A = 'אבגדהזחטיכלמנסעפצקרשת';
const made = i => 'בל' + A[i % 21] + 'ק' + A[Math.floor(i / 21) + 3] + 'ט';   // not a real word
// The package files in the shape of the real ones. 8 steps of 2 paragraphs; each paragraph is one phrase of 8 seconds.
function pack() {
  const words = Array.from({length: 32}, (_, i) => ({id: wordId(made(i)), yi: made(i), yiNikud: made(i), en: 'made-up ' + (i + 1), step: Math.floor(i / 4)}));
  const paras = [], occurrences = [], phrases = []; let index = 0;
  for (let p = 0; p < 16; p++) {
    const step = Math.floor(p / 2), mine = words.slice(step * 4 + (p % 2) * 2, step * 4 + (p % 2) * 2 + 2);
    // An earlier word (Story 1, Story 2, an earlier step), this paragraph's two new words, and a word of a later step.
    const list = [['דער'], [words1[p].yi, words1[p].id], ['און'], [mine[0].yi, mine[0].id], [words2[p].yi, words2[p].id], ['איז'], [mine[1].yi + '.', mine[1].id], ...(step ? [[words[step * 4 - 1].yi, words[step * 4 - 1].id]] : []), ...(step < 7 ? [[words[step * 4 + 4].yi, words[step * 4 + 4].id]] : [])];
    paras.push(list.map(x => x[0]).join(' '));
    phrases.push({start: p * 10, end: p * 10 + 8, paragraph: p, words: list.map(([text, id], k) => {
      if (id) occurrences.push({id, source_index: index, step, paragraph: p, surface: text});
      return {text, start: p * 10 + k * 0.8, end: p * 10 + k * 0.8 + 0.7, timing: k === 2 ? 'phrase_only' : 'word_match', source_index: index++};
    })});
  }
  const steps = Array.from({length: 8}, (_, i) => ({first: i * 2, last: i * 2 + 1, start: i * 20, end: (i + 1) * 20, title: 'Made-up part ' + (i + 1),
    questions: [0, 1].map(k => ({question: 'Made-up question ' + (i * 2 + k + 1) + '?', choices: ['Right ' + i + k, 'Wrong ' + i + k, 'Other ' + i + k], answer_index: 0, source_paragraph: i * 2 + k}))}));
  return {manifest: {title: 'Made-up Story', titleYi: 'א מעשה', audioEnd: 160, paraLast: 15, steps, words, occurrences,
    known: steps.map((_, i) => [words1[i * 2].id, words2[i * 2].id, ...(i ? [words[i * 4 - 1].id] : [])])},
    timings: {source_paragraphs: paras, phrases}, storyboard: {pictures: steps.flatMap((_, i) => [0, 1].map(k => ({src: 'pictures/scene-' + i + k + '.webp', at: i * 20 + k * 10, para: i * 2 + k, caption: 'Made-up picture ' + (i * 2 + k + 1)})))}, words1, words2};
}
module.exports = {pack, content: () => build(pack())};
