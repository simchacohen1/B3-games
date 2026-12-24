'use strict';
// A boy's old answers never move to new questions: every question has its own id (record_pesukim/student.html, Chumash Chidon).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ids = require('../shared/question-id-core.js');

test('the server copy is the same file', () => {
  assert.equal(fs.readFileSync('backend/functions/question-id-core.js', 'utf8'), fs.readFileSync('shared/question-id-core.js', 'utf8'));
});
test('an answer saved before ids existed finds its own question, wherever it now stands', () => {
  const answer = { question: 'Who made it?', questionIndex: 0, posukNum: 1 };
  assert.equal(ids.indexOfSaved(answer, [{ question: 'Where?', posukNum: 1 }, { question: 'Who made it?', posukNum: 1 }]), 1);
  assert.equal(ids.textId('What did God say?'), ids.textId('What did Hashem say?'));
});
test('an old answer is not put on a new question, not by place and not by the same words', () => {
  const answer = { question: 'Who made it?', questionIndex: 0, posukNum: 1 };
  assert.equal(ids.indexOfSaved(answer, [{ id: 'q0011223344556677', question: 'What was made?', posukNum: 1 }]), -1);
  assert.equal(ids.indexOfSaved(answer, [{ id: 'q0011223344556677', question: 'Who made it?', posukNum: 1 }]), -1);
  assert.equal(ids.indexOfSaved({ ...answer, questionId: 'q0011223344556677' }, [{ id: 'q9911223344556677', question: 'Who made it?', posukNum: 1 }]), -1);
  assert.equal(ids.indexOfSaved({ questionIndex: 0 }, [{ question: '' }]), -1);
});
test('the same words on another posuk are another question', () => {
  assert.equal(ids.indexOfSaved({ question: 'Who?', posukNum: 1 }, [{ question: 'Who?', posukNum: 2 }]), -1);
});
test('the page matches saved answers by id and saves the id', () => {
  const page = fs.readFileSync('record_pesukim/student.html', 'utf8');
  const restore = page.slice(page.indexOf('async function restoreSavedQuestionResults'), page.indexOf('function resetComprehensionQuestionState'));
  assert.match(restore, /B3QuestionIds\.indexOfSaved\(r, comprehensionQuestions\)/);
  assert.doesNotMatch(restore, /idx=savedIndex|r\.questionIndex/);
  assert.match(page, /questionId: comprehensionQuestions\[i\]\.id/);
});

// The real function from the page: he answered both old questions, then the teacher redid the second one.
test('after Redo, a boy keeps his answer to the question that stayed and starts the new one fresh', async () => {
  const vm = require('node:vm');
  const page = fs.readFileSync('record_pesukim/student.html', 'utf8').replace(/\r\n/g, '\n');
  const cut = name => { const at = page.search(new RegExp('^(async )?function ' + name + '\\(', 'm')); return page.slice(at, at + page.slice(at).search(/^\}/m) + 1); };
  const saved = { a1: { timestamp: 5, questionTotal: 2, questionResults: [
    { question: 'Kept?', questionIndex: 0, posukNum: 1, verdict: 'correct', transcript: 'one' },
    { question: 'Replaced?', questionIndex: 1, posukNum: 1, verdict: 'correct', transcript: 'two' }] } };
  const c = { B3QuestionIds: ids, console, studentId: 's', currentPosukKey: 'k', comprehensionQIndex: 0, comprehensionQResults: {}, questionTryCounts: {},
    comprehensionQuestions: [{ id: ids.textId('Kept?'), question: 'Kept?', posukNum: 1 }, { id: 'q0011223344556677', question: 'New one?', posukNum: 1 }],
    renderComprehensionQuestionUI() {}, db: { ref: () => ({ once: async () => ({ val: () => saved }) }) } };
  vm.runInNewContext(['savedResultEntries', 'questionResultEntriesStudent', 'restoreSavedQuestionResults'].map(cut).join('\n'), c);
  await c.restoreSavedQuestionResults();
  assert.deepEqual(Object.keys(c.comprehensionQResults), ['0']);
  assert.equal(c.comprehensionQResults[0].transcript, 'one');
  assert.equal(c.comprehensionQIndex, 1);
  c.comprehensionQuestions = [{ id: 'q1111111111111111', question: 'New a?', posukNum: 1 }, { id: 'q2222222222222222', question: 'New b?', posukNum: 1 }];
  c.comprehensionQResults = {};
  assert.equal(await c.restoreSavedQuestionResults(), false);
  assert.deepEqual(Object.keys(c.comprehensionQResults), []);
});
