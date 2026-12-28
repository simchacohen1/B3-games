/* Every Chumash Chidon question has its own id, so a boy's old answer stays with the question he answered and never moves to a
   new one. New questions get a random id ("q..."). Questions saved before ids existed get one worked out from their words
   ("t..."), the same way for the question and for the answers saved to it.
   The server uses an exact copy: backend/functions/question-id-core.js (tests/chumash-question-ids.test.cjs keeps them the same). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.B3QuestionIds = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VALID = /^[qt][a-z0-9]{6,40}$/;
  function plain(text) {   // the page shows every Divine name as Hashem, so both spellings are the same question
    return String(text || '').replace(/\b(?:Elohim|Elokim|Adonai|Adonoy)\b/gi, 'Hashem').replace(/\bthe\s+LORD\b/gi, 'Hashem')
      .replace(/\bGod\b/gi, 'Hashem').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function textId(text) {
    const s = plain(text);
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 't' + (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  // item: a question { id?, question }. result: a saved answer { questionId?, question }.
  const idOf = item => item && VALID.test(String(item.id || '')) ? item.id : textId(item && item.question);
  const savedIdOf = result => result && VALID.test(String(result.questionId || '')) ? result.questionId : textId(result && result.question);
  // Which question on screen a saved answer belongs to, or -1 when that question is no longer here.
  function indexOfSaved(result, questions) {
    if (!result || !(result.questionId || result.question)) return -1;
    const id = savedIdOf(result), posuk = Number(result.posukNum);
    return (questions || []).findIndex(q => q && idOf(q) === id && (!posuk || !Number(q.posukNum) || Number(q.posukNum) === posuk));
  }
  return { VALID, textId, idOf, savedIdOf, indexOfSaved };
});
