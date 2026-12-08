import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Shorashim revamp: a wrong answer on a listening question shows the right Hebrew (with nekudos) and its meaning, marked without color alone, until Next; the placement intro and test; the teacher view still works.
// Fictional staging accounts and the session's OWN temporary class. Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-feedback-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || alef.length < 1 || !teacherAccount || !ownerAccount, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const WS = 'b3-2026';
const STUDENTS = ['test_student_alef'];
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const noScroll = async (p: Page, what: string) => {
  const r = await p.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, ih: innerHeight, iw: innerWidth }));
  expect(r.h, `${what}: the page must not scroll down (${r.h} > ${r.ih})`).toBeLessThanOrEqual(r.ih + 1);
  expect(r.w, `${what}: the page must not scroll sideways`).toBeLessThanOrEqual(r.iw + 1);
};
async function signInBoy(p: Page, acct: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(acct.name);
  await p.locator('#classPinInput').fill(acct.passcode);
  await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}

test('wrong answer on a listening question shows the right Hebrew and meaning until Next; placement intro text; teacher view intact', async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  let CLASS = '';
  try { tempClass('delete', 'TEST-SHORASHIM-FB'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'shorashim-fb', ...STUDENTS.flatMap(s => ['--student', s]), '--teacher', teacherAccount.uid);
  const view = { width: 1366, height: 768 };
  const tCtx = await browser.newContext({ viewport: view }), sCtx = await browser.newContext({ viewport: view }), ownerCtx = await browser.newContext({ viewport: view });
  const cleanData = async () => {
    try {
      const o = await ownerCtx.newPage();
      await signInAdult(o, ownerAccount, SITE);
      await o.goto(SITE + '/', { waitUntil: 'load' });
      await o.waitForFunction(() => !!(window as any).firebase?.auth?.().currentUser, null, { timeout: 30000 });
      await o.waitForTimeout(1500);
      await o.evaluate(async ([cls, ids]: any) => {
        const db = (window as any).firebase.database();
        for (const id of ids) await db.ref(`shorashimPath/b3-2026/${cls}/students/${id}`).remove().catch(() => undefined);
        await db.ref(`shorashimPath/b3-2026/${cls}/settings`).remove().catch(() => undefined);
      }, [CLASS, STUDENTS]);
      await o.close();
    } catch (e) { console.warn('cleanup of shorashimPath data failed', e); }
  };
  await cleanData();
  try {
    const t = await tCtx.newPage(), s = await sCtx.newPage();
    for (const p of [t, s]) p.on('dialog', d => d.accept().catch(() => undefined));
    await signInAdult(t, teacherAccount, SITE);
    await signInBoy(s, alef[0], CLASS);
    await t.goto(`${SITE}/shorashim/revamp/teacher.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    await t.locator('.slider').click();
    await expect(t.locator('#status')).toHaveText('Saved');

    // placement intro and test: new wording, and still no feedback or right/wrong marks during the test
    await s.goto(`${SITE}/shorashim/revamp/index.html`, { waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-pintro')).toBeVisible({ timeout: 45000 });
    await expect(s.locator('#v-pintro')).toContainText('This takes a few minutes.');
    await expect(s.locator('#v-pintro')).not.toContainText('About 5 minutes');
    await shot(s, 'placement-intro-new-wording');
    await s.locator('#pstartBtn').click();
    for (let g = 0; g < 40; g++) {
      if (await s.locator('#v-pdone:not(.hidden)').count()) break;
      if (!(await s.locator('#v-q:not(.hidden)').count())) { await s.waitForTimeout(150); continue; }
      await expect(s.locator('#unsureBtn')).toBeEnabled();
      await s.locator('#choices .choice').first().click();
      await expect(s.locator('#feedback')).toHaveText('');                    // the test shows no feedback
      expect(await s.locator('#choices .choice.right, #choices .choice.wrong').count()).toBe(0);
      await s.waitForTimeout(450);
    }
    await expect(s.locator('#v-pdone')).toBeVisible({ timeout: 20000 });
    await s.locator('#pgoBtn').click();
    await expect(s.locator('#v-home')).toBeVisible();

    // practice: answer until a listening question is answered wrongly
    await s.locator('#startBtn').click();
    let proved = false;
    for (let g = 0; g < 120 && !proved; g++) {
      if (await s.locator('#v-intro:not(.hidden)').count()) { await s.locator('#introGo').click(); continue; }
      await expect(s.locator('#v-q:not(.hidden)')).toBeVisible();
      const listening = (await s.locator('#qText').textContent() || '').startsWith('Listen');
      if (await s.locator('#matchBoard:not(.hidden)').count()) { await s.locator('#stopBtn').click(); break; }
      // wrong on purpose: try each tile until one is wrong (a right tap just moves on)
      const n = await s.locator('#choices .choice').count();
      await s.locator('#choices .choice').nth(g % n).click();
      const wrong = await s.locator('#feedback.wrong').count();
      if (listening) {   // the English word is on screen above the Hebrew choices, with Hear it beside it, before he answers (checked on the next listening question too)
        expect(await s.locator('#qPrompt .en').textContent()).toBeTruthy();
        await expect(s.locator('#qPrompt #again')).toBeVisible();
      }
      if (listening && wrong) {
        proved = true;
        const fb = s.locator('#feedback');
        await expect(fb.locator('.fbhe')).toHaveText(/[֐-׿]/);
        expect(await fb.locator('.fbhe').textContent()).toMatch(/[֑-ׇ]/);       // has nekudos
        await expect(fb.locator('.fben')).not.toHaveText('');
        const tile = s.locator('#choices .choice.right');
        await expect(tile).toHaveCount(1);
        expect(await tile.evaluate(el => getComputedStyle(el, '::after').content), 'a mark that is not color alone').toContain('correct');
        expect(await tile.textContent()).toBe(await fb.locator('.fbhe').textContent());   // the marked tile is the Hebrew word named in the feedback
        await s.waitForTimeout(2500);
        await expect(fb).toContainText('=');                                   // still there until Next
        await noScroll(s, 'listening question after a wrong answer');
        await shot(s, 'listening-wrong-answer-shows-the-right-hebrew');
      }
      await s.locator('#nextBtn').click();
    }
    expect(proved, 'a listening question was answered wrongly').toBe(true);

    // teacher view: class list, level and retake controls
    await t.reload({ waitUntil: 'domcontentloaded' });
    await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    await expect(t.locator('#listName')).toContainText('Vocab Level 1');
    await expect(t.locator('#tstudents tr, table tr').filter({ hasText: 'Test Student A1' })).toHaveCount(1);
    await expect(t.locator('.startsel')).toBeVisible();
    await expect(t.locator('.retake').or(t.getByText('retake asked'))).toBeVisible();
    await noScroll(t, 'teacher view');
    await shot(t, 'teacher-view-list-level-and-retake-controls');
  } finally {
    await cleanData();
    try { tempClass('delete', CLASS); } catch (e) { console.warn('class delete failed', e); }
    await Promise.all([tCtx, sCtx, ownerCtx].map(c => c.close().catch(() => undefined)));
  }
});
