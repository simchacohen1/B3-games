import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Quick Marking (#1710): every boy's typed answer to one question in one list, marked right there. Runs in YOUR OWN temporary class with a
// teacher and SIX fresh fictional boys (students=6). The tries and answers are written the way the page and the quiz function save them.
// Nigri is an in-page stand-in that records anything sent: it must stay empty.
//  gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="quiz-quick-marking.spec.ts" -f students=6
const SITE = String(process.env.FTT_QUICKM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_QUICKM_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_QUICKM_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_QUICKM_BOYS, 'utf8')) as { classId: string; boys: { name: string }[] } : null;
const CLASS = String(FRESH?.classId || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary TEST-… class, never the shared fixtures.');
const SHOTS = process.env.FTT_QUICKM_SHOTS || path.join('staging-results', 'quiz-quick-marking');
fs.mkdirSync(SHOTS, { recursive: true });
const names = (FRESH?.boys || []).slice(0, 6).map(b => b.name);
const teacherAccount = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.describe.configure({ mode: 'serial' });
test.setTimeout(6 * 60 * 1000);
test.skip(!SITE || !CLASS || names.length < 6 || !teacherAccount, 'NOT VERIFIED: run on GitHub with students=6 and the staging preview address.');

const QROOT = 'b3Quiz/classes/' + CLASS, LONG = 'He wanted to do chesed with every guest, and he ran to them even though it was very hot and he was not feeling well at all.';
let teacher: Page, n = 0, ids: string[] = [];
const shot = async (name: string) => { n += 1; await teacher.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const run = <T,>(fn: (a: any) => T | Promise<T>, arg?: any) => teacher.evaluate(fn as any, arg) as Promise<T>;
const read = (p: string) => run(async q => (await (window as any).firebase.database().ref(q).once('value')).val(), QROOT + '/' + p) as Promise<any>;
const write = (p: string, v: any) => run(async ({ q, v }) => { await (window as any).firebase.database().ref(q).set(v); }, { q: QROOT + '/' + p, v });
const answer = (b: number, text: string, extra: any = {}) => ({ type: 'freetext', answer: { text }, choiceIndex: -1, points: 0, originalPoints: 0, correct: false, originalCorrect: false, pending: true, name: names[b], submittedAt: 1700000000000 + b, ...extra });
const row = (b: number) => teacher.locator('#quickMarkList .qm-row:not(.qm-group)', { hasText: names[b] });
const group = () => teacher.locator('#quickMarkList .qm-group');
const points = async (l: string, b: number, i: number) => { const r = await read(`responses/${l}/${ids[b]}/${i}`); return [r.points, r.pending === true]; };
const left = (text: string) => expect(teacher.locator('#quickMarkLeft')).toHaveText(text, { timeout: 20000 });

test.beforeAll(async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => {
    (window as any).__nigriSent = []; (window as any).B3NigriGate = { ready: Promise.resolve({ allowed: true, reason: 'teacher' }) };
    (window as any).NigriConnect = { ready: Promise.resolve({ role: 'teacher', saved: true }), state: { role: 'teacher', saved: true, ready: true }, cannotSync: async () => null, ensureConnected: async () => null, onChange: () => {},
      sendMarks: async (b: any) => { (window as any).__nigriSent.push(b); return { via: 'teacher', response: { ok: true, status: 200, json: async () => ({ status: 'success', test_id: 'MOCK', results: [] }) } }; } };
  });
  teacher = await ctx.newPage();
  teacher.on('dialog', d => { console.log('DIALOG:', d.message().slice(0, 300)); d.accept().catch(() => undefined); });
  teacher.on('pageerror', e => console.log('PAGE-JS-ERROR', String(e).slice(0, 300)));
  await signInAdult(teacher, teacherAccount!, SITE);
  await teacher.goto(`${SITE}/weekly-quiz/teacher.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#giveSettings, #panelLive').first()).toBeAttached({ timeout: 60000 });
  await expect.poll(async () => (ids = await teacher.evaluate(`${JSON.stringify(names)}.map(n => Object.keys(roster).find(k => roster[k] && roster[k].name === n) || '')`) as string[]).filter(Boolean).length, { timeout: 60000 }).toBe(6);
  const now = Date.now(), qs = [{ type: 'freetext', q: 'Why did Avraham run to greet the guests?', modelAnswer: 'He loved doing chesed.', skillType: 'comprehension' },
    { type: 'mc', q: 'How many guests came?', choices: ['Two', 'Three'], correctIndex: 1, skillType: 'comprehension' }, { type: 'freetext', q: 'מַה פֵּירוּשׁ הַמִּלָּה וַיָּרׇץ?', modelAnswer: '', skillType: 'translation' }];
  const launch = (id: string, at: number, extra: any) => ({ quizId: 'quick1', quizSnapshot: { title: 'Quick Marking test', skillType: 'comprehension', questions: qs }, classId: CLASS, createdAt: at, started: false, endedAt: at + 1000, mode: 'self', showScore: false, attemptGroupId: id, attemptNumber: 1, ...extra });
  const fin = (b: number) => ({ completedAt: now, name: names[b], correct: 0, answered: 2, total: 3, pct: 0 });
  // Boys 0 and 1: letter-for-letter the same. 2: long. 3: already marked half with a note. 4: answered only in a make-up. 5: has not answered; 0 also has a finished retake of question 3.
  await write('launches/quick-orig', launch('quick-orig', now - 9e5, {}));
  await write('responses/quick-orig', { [ids[0]]: { 0: answer(0, 'To do chesed'), 2: answer(0, 'old try') }, [ids[1]]: { 0: answer(1, 'To do chesed'), 2: answer(1, 'and he ran') }, [ids[2]]: { 0: answer(2, LONG), 2: answer(2, 'והוא רץ') },
    [ids[3]]: { 0: answer(3, 'To do chesed', { pending: null, points: 0.5, adjusted: true, adjustmentNote: 'Explain more' }) } });
  await write('completions/quick-orig', { [ids[0]]: fin(0), [ids[1]]: fin(1), [ids[2]]: fin(2), [ids[3]]: fin(3) });
  await write('launches/quick-makeup', launch('quick-makeup', now - 8e5, { targetStudents: { [ids[4]]: true }, deliveryType: 'makeup', makeupOf: 'quick-orig', note: 'Make-up' }));
  await write('responses/quick-makeup', { [ids[4]]: { 0: answer(4, 'He was happy') } }); await write('completions/quick-makeup', { [ids[4]]: fin(4) });
  await write('launches/quick-retake', launch('quick-retake', now - 7e5, { targetStudents: { [ids[0]]: true }, retakeOf: 'quick-orig', attemptGroupId: 'quick-orig', attemptNumber: 2 }));
  await write('responses/quick-retake', { [ids[0]]: { 0: answer(0, 'To do chesed'), 2: answer(0, 'he ran') } }); await write('completions/quick-retake', { [ids[0]]: fin(0) });
  await teacher.reload({ waitUntil: 'domcontentloaded' });
  await teacher.waitForFunction(`typeof allLaunches === 'object' && !!allLaunches['quick-retake'] && typeof roster === 'object' && !!roster[${JSON.stringify(ids[5])}]`, null, { timeout: 60000 });
});
test.afterAll(async () => { await teacher?.context().close().catch(() => undefined); });   // the class and all it wrote are deleted by the caller

test('1. Results: Quick Marking (7 left) opens one list, with make-up and retake named, and the send stays stopped by the same number', async () => {
  await teacher.evaluate(`showTab('results');openResultsLaunch('quick-orig')`);
  await expect(teacher.locator('#quickMarkResultsBtn')).toHaveText('Quick Marking (7 left)', { timeout: 30000 });
  await expect(teacher.locator('#resultsNigriBtn')).toHaveAttribute('title', /7 typed answers left to mark/);
  await shot('results-banner-with-Quick-Marking');
  await teacher.locator('#quickMarkResultsBtn').click();
  await left('7 left');
  await expect(teacher.locator('#quickMarkList .qm-row')).toHaveCount(4);
  await expect(row(0)).toContainText('Retake 2'); await expect(row(4)).toContainText('Make-Up'); await expect(row(2)).toContainText(LONG);
  await expect(teacher.locator('#quickMarkInfo')).toContainText('5 answers · 4 left · 1 point each · 1 boy has not answered');
  await shot('one-list-of-every-boy-left');
});

test('2. it fits at every window size: nothing covered, nothing outside, no page scrolling', async () => {
  for (const [w, h] of [[1366, 768], [1280, 720], [1024, 600], [390, 780]]) {
    await teacher.setViewportSize({ width: w, height: h });
    const bad = await run(() => {
      const box = document.getElementById('quickMarkBox')!, list = document.getElementById('quickMarkList')!, r = (e: Element) => e.getBoundingClientRect(), b = r(box), l = r(list), out: string[] = [];
      if (b.top < 0 || b.left < 0 || b.bottom > innerHeight + 1 || b.right > innerWidth + 1) out.push('window off screen');
      if (box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1) out.push('window spills'); if (list.scrollWidth > list.clientWidth + 1) out.push('list scrolls sideways'); if (l.height < 120) out.push('list too short: ' + l.height);
      const ctl = [...box.querySelectorAll('button,input,select,h2,.qm-count')].filter(e => (e as HTMLElement).offsetParent && (!list.contains(e) || r(e).bottom <= l.bottom)).map(e => [e.textContent || e.id || 'input', r(e), e] as [string, DOMRect, Element]);
      ctl.forEach(([x, p, e], i) => { const t = document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2); if (!t || !(e === t || e.contains(t))) out.push(x + ' is covered'); ctl.slice(i + 1).forEach(([y, q]) => { if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(x + ' over ' + y); }); });
      return out;
    });
    await shot(`fits-${w}x${h}`); expect(bad, `${w}x${h}`).toEqual([]);
  }
  await teacher.setViewportSize({ width: 1366, height: 768 });
});

test('3. the same answer for two boys at once; the one already marked keeps his half point and note', async () => {
  await teacher.locator('#quickMarkGroup').check(); await teacher.locator('#quickMarkAll').check();
  await expect(group()).toContainText('3 boys, same answer'); await expect(group()).toContainText('2 to mark (1 already marked, not changed)');
  await shot('same-answer-group-says-how-many');
  await group().getByRole('button', { name: '✓ 2 Correct' }).click();
  await left('5 left'); await expect(group()).toContainText('All marked');
  expect([await points('quick-retake', 0, 0), await points('quick-orig', 1, 0), await points('quick-orig', 3, 0)]).toEqual([[1, false], [1, false], [0.5, false]]);
  expect((await read(`responses/quick-orig/${ids[3]}/0`)).adjustmentNote).toBe('Explain more');
  expect(await points('quick-orig', 0, 0), 'the replaced try is not touched').toEqual([0, true]);
  await shot('group-marked'); await teacher.locator('#quickMarkGroup').uncheck(); await teacher.locator('#quickMarkAll').uncheck();
});

test('4. half a point with a note, an answer arriving meanwhile, and the keys C and I', async () => {
  await row(2).getByRole('button', { name: /Note about/ }).click(); await row(2).locator('.qm-note').fill('Good, but shorter');
  await write(`responses/quick-orig/${ids[5]}/0`, answer(5, 'Just now')); await run(() => (window as any).eval("refreshQuizLaunch('quick-orig')"));
  await expect(row(5)).toContainText('Just now'); await left('6 left'); await expect(row(2).locator('.qm-note')).toHaveValue('Good, but shorter');
  await row(2).locator('input[type=number]').fill('0.5'); await row(2).getByRole('button', { name: /Give these points/ }).click();
  await left('5 left'); await expect(row(2)).toContainText('0.5 of 1 point');
  const r = await read(`responses/quick-orig/${ids[2]}/0`); expect([r.points, r.adjustmentNote, r.answer.text]).toEqual([0.5, 'Good, but shorter', LONG]);
  await row(4).locator('.qm-ans').click(); await teacher.keyboard.press('c'); await teacher.keyboard.press('i');
  await expect(teacher.locator('#quickMarkStatus')).toHaveText('✓ This question is done.', { timeout: 20000 });
  expect([await points('quick-makeup', 4, 0), await points('quick-orig', 5, 0)]).toEqual([[1, false], [0, false]]);
  await shot('question-done-next-question-offered');
});

test('5. a mark that cannot be saved says so, and pressing again saves it', async () => {
  await teacher.locator('#quickMarkGo').click();
  await expect(teacher.locator('#quickMarkQuestion')).toContainText('וַיָּרׇץ'); await expect(row(0)).toContainText('he ran'); await expect(row(0)).not.toContainText('old try'); await left('3 left');
  await teacher.evaluate(`window.__save = saveAnswerMark; saveAnswerMark = async () => 'failed'`);
  await row(1).getByRole('button', { name: '✓ Correct' }).click();
  await expect(row(1)).toContainText('Not saved. Check your connection'); await left('3 left'); await shot('not-saved-says-so-on-the-row');
  await teacher.evaluate(`saveAnswerMark = window.__save`);
  await row(1).getByRole('button', { name: '✓ Correct' }).click(); await left('2 left'); await expect(row(1)).toContainText('✓ Correct');
});

test('6. the last ones: all marked, back to the same quiz, totals right, the send opens, and nothing was sent', async () => {
  await row(0).getByRole('button', { name: '✓ Correct' }).click(); await row(2).getByRole('button', { name: '✗ Incorrect' }).click();
  await left('All marked ✓'); await shot('every-typed-answer-marked');
  await teacher.keyboard.press('Escape'); await expect(teacher.locator('#quickMarkModal')).toBeHidden();
  await expect(teacher.locator('#resultsQuizTitle')).toHaveText('Quick Marking test'); await expect(teacher.locator('#resultsNigriBtn')).toBeEnabled({ timeout: 20000 });
  expect([(await read(`completions/quick-retake/${ids[0]}`)).correct, (await read(`completions/quick-orig/${ids[1]}`)).correct, (await read(`completions/quick-orig/${ids[2]}`)).correct, (await read(`completions/quick-orig/${ids[3]}`)).correct]).toEqual([2, 2, 0.5, 0]);
  expect(Object.values(await read(`audit/quick-orig/${ids[1]}`)).length, 'one history line for each mark').toBe(2);
  expect(await run(() => (window as any).__nigriSent.length)).toBe(0);
  await shot('back-in-the-same-quiz');
  await teacher.locator('#resultsMenu summary').click(); await teacher.locator('#quickMarkMoreBtn').click(); await expect(row(3)).toContainText('0.5 of 1 point'); await shot('review-from-the-More-menu');
});
