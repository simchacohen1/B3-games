import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCredentials, signInAdult } from './staging-common';

// Issue 1580: the teacher's open steps alone decide who may use Yiddish Story 2; finishing Story 1 is not needed.
// Staging has no Yiddish server (yiddish/api.js plays a stand-in), so the real teacher page and the real boys' pages talk here to
// THIS BRANCH'S server code (backend/functions/yiddish-service/core.cjs), running inside the test with made-up records in memory.
const require_ = createRequire(path.resolve('package.json'));
const { makeService, defaults } = require_('./backend/functions/yiddish-service/core.cjs');
const words1 = require_('./backend/functions/yiddish-service/words.json') as { id: string }[];
const SITE = String(process.env.FTT_YACCESS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging--[a-z0-9-]+\.web\.app$/.test(SITE)) throw new Error('FTT_YACCESS_PREVIEW must be a fun-torah-tools-staging preview address.');
const CLASS = String(process.env.FTT_YACCESS_CLASS || '');
const SHOTS = process.env.FTT_YACCESS_SHOTS || path.join('staging-results', 'yiddish-access-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boys = ['A1', 'A2'].map(k => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name.endsWith(k)));
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
test.skip(!SITE || !CLASS || !boys[0] || !boys[1] || !teacherAccount, 'NOT VERIFIED: needs the staging preview, the run\'s own class and the fictional staging credentials.');
test.setTimeout(5 * 60 * 1000);

let n = 0;
// Nothing may cover or hide the page: the sign-in cover (game-gate.js) and the loading cover (b3-loading.js) are gone.
const uncovered = (page: Page) => expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).visibility + (document.documentElement.classList.contains('b3-loading') ? ' loading' : '')), { timeout: 45000 }).toBe('visible');
const shot = async (page: Page, name: string) => { await uncovered(page); n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts.splice(0)) await c.close().catch(() => undefined); });
const errors: string[] = [];

test('the teacher opens and closes Story 2; boys with none and part of Story 1 follow it, on the page and on the server', async ({ browser }) => {
  const memory: Record<string, any> = {}, base = 'yiddishPrivate/classes/b3-2026/' + CLASS;
  const service = makeService({
    get: async (p: string) => structuredClone(memory[p] ?? null),
    set: async (p: string, v: any) => { memory[p] = v; },
    tx: async (p: string, f: (v: any) => any) => { const v = f(structuredClone(memory[p] ?? null)); if (v !== undefined) memory[p] = v; },
  }, async () => ({ uid: 'teacher', email: 'teacher@test', email_verified: true }));
  const config = defaults(); config.unlocked = { [CLASS]: 4 }; config.unlockedSteps = { [CLASS]: 8 }; config.sections.forEach((s: any) => { s.verified = true; });
  memory[base + '/config'] = config;
  memory['b3Games/workspaces/b3-2026/contentGrants/' + CLASS + '/yiddishWineMerchant'] = true;
  memory['b3Games/workspaces/b3-2026/teachers/teacher'] = { active: true, classIds: { [CLASS]: true } };
  const classRow: any = memory['b3Games/workspaces/b3-2026/classes/' + CLASS] = { active: true, members: {}, toolGrants: { yiddish: true } };

  const newPage = async (b: Browser, who: string) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(ctx);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(who + ': ' + e.message));
    await page.exposeFunction('__realYiddish', async (body: any) => { try { return { value: await service(body, who) }; } catch (e: any) { return { error: String(e.message), status: e.code || 500, details: e.details }; } });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'YiddishStagingFixture', { set() { /* the page's stand-in is not used here */ }, get: () => async (action: string, data: any) => {
        const r = await (window as any).__realYiddish({ action, token: sessionStorage.getItem('yiddishSession'), ...data });
        if (r.error) throw Object.assign(new Error(r.error), { status: r.status, details: r.details });
        return r.value;
      } });
    });
    return page;
  };
  const [teacher, none, part] = [await newPage(browser, 'teacher'), await newPage(browser, 'boy-none'), await newPage(browser, 'boy-part')];
  const signInBoy = async (page: Page, i: number) => {
    const boy = boys[i]!;
    await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await page.locator('#studentNameInput').fill(boy.name); await page.locator('#classPinInput').fill(boy.passcode); await page.locator('#studentSignInBtn').click();
    const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
    await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
    if (await pick.isVisible().catch(() => false)) await pick.click();
    await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    const id = await page.evaluate(() => sessionStorage.getItem('b3Games_studentId') || ''); expect(id).not.toBe('');
    memory['b3Games/students/' + id + '/profile'] = { name: boy.name, passcode: boy.passcode, active: true };
    memory['b3Games/students/' + id + '/memberships'] = { a: { workspaceId: 'b3-2026', classId: CLASS, active: true } };
    classRow.members[id] = { name: boy.name, active: true };
    return id;
  };
  const [, idNone, idPart] = await Promise.all([signInAdult(teacher, teacherAccount!, SITE), signInBoy(none, 0), signInBoy(part, 1)]);
  memory[base + '/students/' + idPart] = { words: Object.fromEntries(words1.slice(0, 6).map(w => [w.id, { credits: 1, rounds: 1 }])) };
  const before = structuredClone(memory[base + '/students/' + idPart]);

  const story2 = (page: Page) => page.locator('#storyPath .story-chip').nth(1);
  const setSteps = async (steps: number) => { await teacher.locator('#s2et').selectOption(String(steps)); await expect(teacher.locator('#notice')).toContainText('Saved and confirmed by the server: Story 2', { timeout: 20000 }); };
  const direct = (page: Page, data: any) => page.evaluate(async d => { try { await (window as any).YiddishAPI.call('start', { story: 2, ...d }); return 'started'; } catch (e: any) { return e.status + ' ' + e.message; } }, data);
  const library = async (page: Page) => { await page.goto(SITE + '/yiddish/index.html', { waitUntil: 'domcontentloaded' }); await expect(page.locator('#lesson')).toBeVisible({ timeout: 60000 }); };
  const reader = (page: Page, p: number) => page.goto(SITE + '/yiddish/story2/index.html?part=' + p, { waitUntil: 'domcontentloaded' });

  // Nothing open: locked in the library, in the reader and on the server.
  await teacher.goto(SITE + '/yiddish/teacher.html?class=' + CLASS, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#notice')).toHaveText('Progress loaded.', { timeout: 60000 });
  await expect(teacher.locator('#roster')).toContainText('🔒 Closed');
  await Promise.all([library(none), library(part)]);
  for (const p of [none, part]) { await expect(story2(p)).toContainText('🔒'); expect(await direct(p, { group: 0, part: 0 })).toBe('403 Your teacher has not opened Story 2 yet.'); }
  await shot(none, 'closed-library');
  await reader(none, 0);
  await uncovered(none); await expect(none.locator('.locked-note')).toBeVisible();
  await expect(none.locator('.locked-note')).toContainText('Your teacher has not opened Story 2 yet.', { timeout: 30000 }); await expect(none.locator('#text')).toBeHidden();
  await shot(none, 'closed-reader');

  // The teacher opens steps 1-3: the reader opens by itself, and both boys can read and practice, steps 1-3 only.
  await setSteps(3);
  await expect(teacher.locator('#roster')).toContainText('Open, not started'); await teacher.locator('#roster').scrollIntoViewIfNeeded(); await shot(teacher, 'teacher-opened-3-steps');
  await expect(none.locator('#text')).toBeVisible({ timeout: 30000 });
  expect(await none.$$eval('#lessonSelect option', a => a.map(o => (o as HTMLOptionElement).disabled))).toEqual([false, false, false, true, true, true, true, true]);
  await reader(none, 7); await expect(none.locator('#lessonCount')).toHaveText('Step 3 of 8', { timeout: 30000 }); await expect(none.locator('#lessonNext')).toBeDisabled(); await uncovered(none); await expect(none.locator('#text')).toBeVisible();
  await shot(none, 'boy-with-no-story1-practice-reads-step3');
  await library(none); await library(part);
  for (const p of [none, part]) {
    await expect(story2(p)).not.toContainText('🔒'); await story2(p).click();
    expect(await p.$$eval('#segments button:not(:disabled)', a => a.length)).toBe(3);
    expect(await direct(p, { group: 1, part: 1 })).toBe('403 This step is not open yet.');
    expect(await direct(p, { group: 1 })).toBe('403 This step is not open yet.');
  }
  await shot(part, 'boy-with-some-story1-practice-story2-open');
  // A whole practice round, on the page, is saved.
  await none.locator('#segments button').first().click(); await none.locator('#start').click();
  for (let i = 0; i < 20 && !(await none.getByText('Round complete!').isVisible()); i++) {
    const id = await none.evaluate(() => (0, eval)('round && round.question && round.question.wordId') as string | null);
    if (id && await none.locator(`#answers button[data-answer="${id}"]:not(:disabled)`).count()) await none.locator(`#answers button[data-answer="${id}"]`).click();
    await none.waitForTimeout(700);
  }
  await expect(none.getByText('Round complete!')).toBeVisible({ timeout: 20000 });
  expect(Object.keys(memory[base + '/story2/students/' + idNone].words)).toHaveLength(8);
  await shot(none, 'boy-with-no-story1-practice-finished-a-round');
  expect(memory[base + '/students/' + idPart], 'Story 1 progress is unchanged').toEqual(before);

  // Closed again while one boy is in Story 2 and the other is reading: both close by themselves, and the server refuses.
  await reader(part, 0); await expect(part.locator('#text')).toBeVisible({ timeout: 30000 });
  await setSteps(0);
  await uncovered(part); await expect(part.locator('.locked-note')).toBeVisible({ timeout: 30000 }); await expect(part.locator('.locked-note')).toContainText('Your teacher has not opened Story 2 yet.', { timeout: 30000 }); await expect(part.locator('#text')).toBeHidden();
  expect(await direct(part, { group: 0, part: 0 })).toMatch(/^403/);
  await library(none); await expect(story2(none)).toContainText('🔒');
  // And opened again: his saved round is still there.
  await setSteps(1);
  await expect(part.locator('#text')).toBeVisible({ timeout: 30000 });
  expect(Object.keys(memory[base + '/story2/students/' + idNone].words)).toHaveLength(8);
  await shot(teacher, 'teacher-reopened-1-step');
  expect(errors).toEqual([]);
});
