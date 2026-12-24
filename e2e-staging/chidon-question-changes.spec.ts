import { test, expect, type Browser, type Page } from '@playwright/test';
import { credentials, teacher, shooter, studentPage, VIEW } from './posuk-smaller-common';
import { signInAdult } from './staging-common';
import { findOverlaps, OVERLAP_SIZES } from '../e2e/helpers/overlap-detector';

// Chumash Chidon, teacher view: Redo this question, Make new questions and Undo, for the teacher's own class; "All classes" for the
// owner only. A boy's old answers stay with the questions he answered. Uses the real staging function (and a little real AI), the run's
// own temporary class, and one posuk whose shared questions are put back afterwards.
const SITE = (process.env.FTT_CHIDONQ_SITE || '').replace(/\/$/, '');
const CLASS = process.env.FTT_CHIDONQ_CLASS || '';
const shot = shooter(process.env.FTT_CHIDONQ_SHOTS || '');
const TOKEN = process.env.ACCESS_TOKEN || '';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const KEY = 'Bereishis_1_5_phrases_v7';
const SHARED = 'posukPractice/generatedQuestions/' + KEY, OWN = `posukPractice/generatedQuestions/classSets/${KEY}/${CLASS}`;
test.skip(!SITE || !CLASS || !credentials || !TOKEN, 'NOT VERIFIED: FTT_CHIDONQ_SITE, FTT_CHIDONQ_CLASS, ACCESS_TOKEN and credentials are required');
test.setTimeout(600000);

const item = (question: string, words: number[]) => ({ question, expectedAnswer: 'test', sourceFact: 'test', answerHebrewPhrases: ['אלקים'], answerWordSets: [words] });
const SEED = { generatedAt: 1, items: [item('Test: who called?', [1]), item('Test: what was called day?', [2])] };
async function db(method: string, where: string, value?: unknown) {
  const r = await fetch(`${DB}/${where}.json?access_token=${encodeURIComponent(TOKEN)}`, { method, body: value === undefined ? undefined : JSON.stringify(value) });
  if (!r.ok) throw new Error(`staging ${method} ${where} failed: ${r.status}`);
  return r.json();
}
let before: unknown = null, attempts = '';
test.beforeAll(async () => {
  before = await db('GET', SHARED);
  await db('PUT', SHARED, SEED);
  await db('PUT', `b3Games/workspaces/b3-2026/classes/${CLASS}/posukPracticeLimit`, { startSefer: 'Bereishis', startPerek: 1, startPosuk: 1, endSefer: 'Bereishis', endPerek: 1, endPosuk: 31 });
});
test.afterAll(async () => {
  await db('PUT', SHARED, before);
  for (const p of [OWN, 'b3Private/questionUndo/' + KEY, 'b3Private/questionArchive/' + KEY, attempts]) if (p) await db('DELETE', p);
});

// Staging functions allow the main staging address only; previews go through here (as in posuk-question-taps-reset.spec.ts).
async function relay(page: Page) {
  const origin = new URL(SITE).origin;
  await page.route(/cloudfunctions\.net|\.run\.app/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type, authorization, x-b3-student-id, x-b3-student-pin', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await route.fetch({ headers: { ...req.headers(), origin: 'https://fun-torah-tools-staging.web.app' }, timeout: 120000 });
    await route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
  });
}
// Screenshots with the teacher's buttons (or the boy's question) in the middle of the screen.
async function see(page: Page, name: string, at = '#questionText') {
  await page.locator(at).evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  await shot(page, name);
}
const url = (extra = '') => `${SITE}/record_pesukim/student.html?sefer=Bereishis&perek=1&posuk=5&mode=quiz${extra}`;
async function adultPage(browser: Browser, account: ReturnType<typeof teacher>) {
  const page = await (await browser.newContext({ viewport: VIEW })).newPage();
  await signInAdult(page, account, SITE);
  await relay(page);
  await page.goto(url('&class=' + CLASS), { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#teacherRegenBtn')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#teacherRegenBtn')).toBeEnabled({ timeout: 60000 });
  return page;
}
async function change(page: Page, button: string, done: RegExp, name: string, all = false) {
  await page.locator(button).click();
  const box = page.locator('#teacherQuestionDialog');
  await expect(box).toBeVisible();
  if (all) await box.getByLabel('All classes').check();
  await shot(page, name);
  // Wait for the server's own answer: after two Undos in a row the message from the first one is still on the page.
  const reply = page.waitForResponse(r => /regeneratecomprehensionquestions/i.test(r.url()) && /"action":"(new|redo|undo)"/.test(r.request().postData() || ''), { timeout: 150000 });
  await page.locator('#teacherQuestionGo').click();
  expect((await reply).status()).toBe(200);
  await expect(page.locator('#teacherQuestionNote')).toHaveText(done, { timeout: 150000 });
}
const words = (page: Page) => page.locator('#questionWordChoices .word-choice');
async function answer(page: Page, picks: number[], address: RegExp) {
  for (const i of picks) await words(page).nth(i).click();
  const reply = page.waitForResponse(r => address.test(r.url()) && r.request().method() === 'POST' && /selectionIndices/.test(r.request().postData() || ''), { timeout: 60000 });
  await page.locator('#checkWordSelectionBtn').click();
  expect((await reply).status()).toBe(200);
  await expect(page.locator('#comprehensionResult')).toContainText('Got it!', { timeout: 20000 });
}
// The page shows every Divine name as Hashem, whatever the AI wrote.
const shown = (q: string) => q.replace(/\b(?:Elohim|Elokim|Adonai|Adonoy|God)\b/gi, 'Hashem').replace(/\bthe\s+LORD\b/gi, 'Hashem');
const saved = (page: Page) => page.locator('#questionAnsweredHistory');

test('redo, new and undo change one class, and a boy never gets old answers on new questions', async ({ browser }) => {
  const boy = await studentPage(browser, SITE, CLASS);
  await relay(boy);
  await boy.goto(url(), { waitUntil: 'domcontentloaded' });
  await expect(words(boy).first()).toBeVisible({ timeout: 60000 });
  await expect(boy.locator('#teacherQuestionTools')).toBeHidden();
  attempts = `posukPractice/attempts/${await boy.evaluate('studentId')}/Bereishis_1_5`;
  await db('DELETE', attempts);
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#questionText')).toHaveText('Test: who called?', { timeout: 60000 });
  await answer(boy, [1], /gradequestionanswer/i);
  await expect(boy.locator('#questionText')).toHaveText('Test: what was called day?', { timeout: 20000 });

  // The teacher redoes only the second question, for this class.
  const t = await adultPage(browser, teacher());
  await expect(t.locator('#teacherUndoBtn')).toBeDisabled();
  await t.locator('#questionNextBtn').click();
  await expect(t.locator('#questionText')).toHaveText('Test: what was called day?');
  await see(t, 'chidon-1-teacher-three-buttons', '#teacherQuestionTools');
  await t.locator('#teacherRegenBtn').click();
  await expect(t.locator('#teacherQuestionAllRow')).toBeHidden();
  await t.getByRole('button', { name: 'Cancel' }).click();
  await change(t, '#teacherRedoBtn', /^This question was replaced for Class/, 'chidon-2-redo-asks-first');
  await expect(t.locator('#questionText')).not.toHaveText('Test: what was called day?');
  await see(t, 'chidon-3-one-question-replaced', '#teacherQuestionTools');
  // The buttons and their message sit on nothing else, at a laptop, a small laptop and a Chromebook size.
  for (const size of OVERLAP_SIZES) {
    await t.setViewportSize({ width: size.width, height: size.height });
    await t.locator('#teacherQuestionTools').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await t.waitForTimeout(300);
    await expect(t.locator('#teacherUndoBtn')).toBeInViewport({ ratio: 1 });
    expect((await findOverlaps(t, true)).map(o => `${size.name}: ${o.a} ON ${o.b}`)).toEqual([]);
  }
  await t.setViewportSize(VIEW);
  const own = await db('GET', OWN);
  expect(own.items.map((i: any) => i.question)[0]).toBe('Test: who called?');
  expect(own.items).toHaveLength(2);
  expect(own.items[1].id).toMatch(/^q/);
  expect((await db('GET', SHARED)).items.map((i: any) => i.question)).toEqual(SEED.items.map(i => i.question));

  // The boy, still on the old second question, finishes it. After a refresh he keeps answer 1, and the new question 2 is empty.
  await answer(boy, [2], /gradequestionanswer/i);
  await expect.poll(async () => JSON.stringify(await db('GET', attempts)), { timeout: 20000 }).toContain('what was called day');
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#questionText')).toHaveText(shown(own.items[1].question), { timeout: 60000 });
  await expect(saved(boy)).toContainText('Test: who called?');
  await expect(saved(boy)).not.toContainText('Question 2');
  await see(boy, 'chidon-4-boy-new-question-is-empty-old-answer-kept');

  // A whole new set while he is on the page: his question is still checked, by its own id.
  await change(t, '#teacherRegenBtn', /^New questions are ready for Class/, 'chidon-5-make-new-asks-first');
  await answer(boy, own.items[1].answerWordSets[0], /regeneratecomprehensionquestions/i);
  await expect.poll(async () => JSON.stringify(await db('GET', attempts)), { timeout: 20000 }).toContain(own.items[1].id);
  await boy.reload({ waitUntil: 'domcontentloaded' });
  const fresh = await db('GET', OWN);
  await expect(boy.locator('#questionText')).toHaveText(shown(fresh.items[0].question), { timeout: 60000 });
  await boy.waitForTimeout(3000);
  await expect(saved(boy)).toBeEmpty();
  await see(boy, 'chidon-6-boy-new-set-starts-empty');

  // Undo twice: back to the shared questions, and his old answers are there again.
  await change(t, '#teacherUndoBtn', /^The old questions are back for Class/, 'chidon-7-undo-asks-first');
  await change(t, '#teacherUndoBtn', /^The old questions are back for Class/, 'chidon-8-undo-again');
  expect(await db('GET', OWN)).toBeNull();
  await expect(t.locator('#teacherUndoBtn')).toBeDisabled();
  await see(t, 'chidon-9-old-questions-back', '#teacherQuestionTools');
  await boy.reload({ waitUntil: 'domcontentloaded' });
  await expect(saved(boy)).toContainText('Test: who called?', { timeout: 60000 });
  await expect(saved(boy)).toContainText('Test: what was called day?');
  await see(boy, 'chidon-10-boy-old-answers-back');

  // A teacher cannot change every class, also not by going around the page.
  const status = await t.evaluate(async key => {
    const w = window as any;
    const r = await fetch((0, eval)('CHANGE_QUESTIONS_URL'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await w.firebase.auth().currentUser.getIdToken() },
      body: JSON.stringify({ action: 'undo', scope: 'all', setKey: key }) });
    return r.status;
  }, KEY);
  expect(status).toBe(403);
});

test('the owner can choose all classes, and undo it', async ({ browser }) => {
  await db('PUT', SHARED, SEED);
  const o = await adultPage(browser, credentials!.adultAccounts.find(a => a.email === 'owner@funtorahtools-staging.test')!);
  await change(o, '#teacherRegenBtn', /^New questions are ready for all classes/, 'chidon-11-owner-can-choose-all-classes', true);
  expect((await db('GET', SHARED)).items[0].id).toMatch(/^q/);
  await change(o, '#teacherUndoBtn', /^The old questions are back for all classes/, 'chidon-12-owner-undo', true);
  expect((await db('GET', SHARED)).items.map((i: any) => i.question)).toEqual(SEED.items.map(i => i.question));
});
