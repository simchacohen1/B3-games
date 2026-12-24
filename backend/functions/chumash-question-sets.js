'use strict';
/**
 * regenerateComprehensionQuestions — the teacher tools for the Chumash Chidon questions of ONE posuk.
 *
 * POST JSON { action, setKey, ... }; setKey is the page's key for the posuk, e.g. "Vayeira_18_2_phrases_v7".
 *   state { classId? }                         -> { owner, ownSet, undoClass, undoAll }   changes nothing
 *   new   { scope, classId?, <posuk fields> }  -> a brand new set (AI)
 *   redo  { scope, classId?, questionId, <posuk fields> } -> replaces that one question (AI)
 *   undo  { scope, classId? }                  -> puts back what the last change replaced
 *   check { classId?, questionId, posukText, selectionIndices } -> a boy's answer, checked with no AI
 * scope: "class" (a class of this teacher) or "all" (the owner only). Teachers sign in with "Authorization: Bearer <Firebase ID token>".
 * <posuk fields>: posukText, posukTranslation, classroomReferenceTranslation?, sefer, perekNum, posukNum, questionLimit?
 * Pages from before Dec 2026 send questionCacheKey instead of setKey; they are told to refresh, because they would change every class.
 */
const admin = require('firebase-admin');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { paidHandler, ALLOWED_ORIGINS, paidCacheKey, validQuestionMirrorKey } = require('./paid-api');
const { generateComprehensionItems } = require('./comprehension-generator.cjs');
const core = require('./chumash-question-sets-core.cjs');

const OWNER_EMAIL = 'simcha5770@gmail.com';
const TEACHER_PROVIDERS = ['google.com'];
// index.js holds the Torah Umesorah classroom translations and hands its lookup over here, so new and redone questions use them too.
let classroomReference;
exports.setClassroomReference = lookup => { classroomReference = lookup; };
const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const store = () => ({ get: async p => (await admin.database().ref(p).get()).val(), update: u => admin.database().ref().update(u) });

// Boys' answers go through the same sign-in check and limits as every other answer check.
const check = paidHandler('checkChumashAnswer', 'grading', async (req, res) => res.status(200).json(await core.checkAnswer(store(), req.body)));

exports.regenerateComprehensionQuestions = onRequest(
  { secrets: [ANTHROPIC_API_KEY], cors: ALLOWED_ORIGINS, maxInstances: 5, minInstances: 0, region: 'us-central1', memory: '512MiB', timeoutSeconds: 120 },
  async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
    const body = req.body || {};
    if (!body.setKey && body.questionCacheKey) return res.status(409).json({ error: 'This page is out of date. Refresh it and try again.' });
    if (!validQuestionMirrorKey(body.setKey)) return res.status(400).json({ error: 'setKey is required' });
    if (body.action === 'check') return check(req, res);
    try {
      const bearer = /^Bearer (.+)$/i.exec((req.headers || {}).authorization || '');
      if (!bearer) return res.status(401).json({ error: 'Sign in as a teacher first.' });
      let token;
      try { token = await admin.auth().verifyIdToken(bearer[1], true); }
      catch (_) { return res.status(401).json({ error: 'Please sign in again.' }); }
      res.status(200).json(await core.teacherAction({
        store: store(), ownerEmail: OWNER_EMAIL, providers: TEACHER_PROVIDERS,
        cacheKey: ask => paidCacheKey('generateComprehensionQuestions', ask),
        generate: (ask, opts) => generateComprehensionItems(ask, { ...opts, apiKey: ANTHROPIC_API_KEY.value(), reference: classroomReference })
      }, token, body));
    } catch (err) {
      const code = Number.isInteger(err.code) ? err.code : 500;
      if (code === 500) console.error('regenerateComprehensionQuestions error:', err);
      res.status(code).json({ error: code === 500 ? 'Could not change the questions.' : err.message });
    }
  }
);
