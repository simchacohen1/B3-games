import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Shorashim revamp, Level 1 pilot: the teacher switch, the one-screen student page and the small teacher view.
// Fictional staging accounts and the session's OWN temporary class. Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-revamp-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const alef = credentials?.studentAccounts.filter(s => s.classId === 'TEST-ALEF') || [];
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || alef.length < 2 || !teacherAccount || !ownerAccount, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const WS = 'b3-2026';
const STUDENTS = ['test_student_alef', 'test_student_alef2'];
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const exact = (t: string) => new RegExp('^\\s*' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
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

/* Answers whatever is on screen. `wrongOn` = question numbers to get wrong on purpose. */
async function playSession(p: Page, bank: any, wrongOn: number[]) {
  const byHe = new Map<string, any>(bank.entries.map((e: any) => [e.he, e]));
  const byEn = new Map<string, any>(bank.entries.map((e: any) => [e.en, e]));
  let asked = 0, wrongDone = 0, wrongLeft = wrongOn.length;
  for (let guard = 0; guard < 60; guard++) {
    if (await p.locator('#v-done:not(.hidden)').count()) break;
    if (await p.locator('#v-intro:not(.hidden)').count()) { if (asked === 0) await shot(p, 'new-word-intro'); await p.locator('#introGo').click(); continue; }
    await expect(p.locator('#v-q:not(.hidden)')).toBeVisible();
    asked++;
    const matchBoard = p.locator('#matchBoard:not(.hidden)');
    if (asked === 1) await shot(p, 'first-question');
    if (await matchBoard.count()) {
      await noScroll(p, 'match question');
      const heb = await p.locator('#matchHe .choice').allTextContents();
      for (const he of heb) {
        const en = byHe.get(he)!.en;
        await p.locator('#matchHe .choice:not(.done)').filter({ hasText: exact(he) }).first().click();
        await p.locator('#matchEn .choice:not(.done)').filter({ hasText: exact(en) }).first().click();
      }
      if (asked <= 6) await shot(p, 'match-question-done');
    } else {
      await noScroll(p, 'question');
      const heText = (await p.locator('#qPrompt .he').allTextContents())[0];
      const enText = (await p.locator('#qPrompt .en').allTextContents())[0];
      const labels = await p.locator('#choices .choice').allTextContents();
      let want = labels[0];
      if (heText) want = byHe.get(heText)?.en;
      else if (enText) want = byEn.get(enText)?.he;
      const goWrong = wrongLeft > 0 && asked >= wrongOn[0] && !!(heText || enText); // a listen-only question has no visible answer for the test to avoid
      const pickLabel = goWrong ? labels.find(l => l !== want)! : want;
      if (goWrong) { wrongDone++; wrongLeft--; }
      await p.locator('#choices .choice').filter({ hasText: exact(pickLabel) }).first().click();
      if (goWrong) { await expect(p.locator('#choices .choice.wrong')).toHaveCount(1); await expect(p.locator('#choices .choice.right')).toHaveCount(1); await shot(p, 'wrong-answer-shows-the-right-one'); }
      else if (asked === 2) await shot(p, 'right-answer');
    }
    await expect(p.locator('#nextBtn')).toBeEnabled();
    await p.locator('#nextBtn').click();
  }
  await expect(p.locator('#v-done:not(.hidden)')).toBeVisible();
  return { asked, wrongDone };
}

test('Shorashim Level 1: teacher switch, boy plays a day, teacher sees it, boys cannot read each other', async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  const bank = JSON.parse(fs.readFileSync('shorashim/revamp/bank.json', 'utf8'));
  let CLASS = '';
  try { tempClass('delete', 'TEST-SHORASHIM-L1'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'shorashim-l1', ...STUDENTS.flatMap(s => ['--student', s]), '--teacher', teacherAccount.uid);
  const view = { width: 1366, height: 768 };
  const tCtx = await browser.newContext({ viewport: view });
  const sCtx = await browser.newContext({ viewport: view });
  const s2Ctx = await browser.newContext({ viewport: view });
  const ownerCtx = await browser.newContext({ viewport: view });
  try {
    const t = await tCtx.newPage(), s = await sCtx.newPage(), s2 = await s2Ctx.newPage();
    for (const p of [t, s, s2]) p.on('dialog', d => d.accept().catch(() => undefined));
    await signInAdult(t, teacherAccount, SITE);
    await signInBoy(s, alef[0], CLASS);

    // 1. Switch is off: the boy is told, nothing else shows
    await s.goto(`${SITE}/shorashim/revamp/index.html`, { waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-blocked')).toBeVisible({ timeout: 45000 });
    await expect(s.locator('#blockedMsg')).toContainText('has not turned on');
    await noScroll(s, 'boy page, switch off');
    await shot(s, 'boy-sees-teacher-has-not-turned-it-on');

    // 2. The teacher turns it on
    await t.goto(`${SITE}/shorashim/revamp/teacher.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    await expect(t.locator('#enabledLabel')).toHaveText('Off');
    await noScroll(t, 'teacher page');
    await shot(t, 'teacher-view-switch-off');
    await t.locator('.slider').click();
    await expect(t.locator('#enabledLabel')).toHaveText('On');
    await expect(t.locator('#status')).toHaveText('Saved');
    await shot(t, 'teacher-view-switch-on');

    // 3. The boy now sees his home screen and plays a day (one question wrong on purpose)
    await s.reload({ waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-home')).toBeVisible({ timeout: 45000 });
    await expect(s.locator('#tiles .tile')).toHaveCount(10);
    await noScroll(s, 'boy home');
    await shot(s, 'boy-home-start-button');
    await s.locator('#startBtn').click();
    const result = await playSession(s, bank, [1]);
    expect(result.wrongDone).toBe(1);
    await noScroll(s, 'done screen');
    await shot(s, 'day-finished');
    await expect(s.locator('#doneText')).toContainText('right');

    // 4. It was saved: his words are in the new node and the home screen remembers them after a refresh
    await s.reload({ waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-home')).toBeVisible({ timeout: 45000 });
    await expect(s.locator('#tiles .tile.l, #tiles .tile.m, #tiles .tile.n').first()).toBeVisible();
    await shot(s, 'boy-home-after-refresh-words-remembered');
    const saved = await s.evaluate(async cls => {
      const db = (window as any).firebase.database(); const sid = sessionStorage.getItem('b3Games_studentId');
      const v = (await db.ref(`shorashimPath/b3-2026/${cls}/students/${sid}/words`).once('value')).val() || {};
      const old = (await db.ref(`posukPractice/shorashimLearning`).once('value').catch(() => ({ val: () => 'unreadable' }))).val();
      return { words: Object.keys(v).length, oldTouched: false, old: old === null ? 'empty' : typeof old };
    }, CLASS);
    expect(saved.words).toBeGreaterThanOrEqual(3);

    // 5. Another boy cannot read this boy's words
    await signInBoy(s2, alef[1], CLASS);
    await s2.goto(`${SITE}/shorashim/revamp/index.html`, { waitUntil: 'domcontentloaded' });
    await expect(s2.locator('#v-home')).toBeVisible({ timeout: 45000 });
    const peek = await s2.evaluate(async ([cls, other]) => {
      try { await (window as any).firebase.database().ref(`shorashimPath/b3-2026/${cls}/students/${other}`).once('value'); return 'allowed'; } catch (e: any) { return String(e.code || e.message); }
    }, [CLASS, STUDENTS[0]]);
    expect(peek).toMatch(/permission/i);
    await shot(s2, 'second-boy-has-his-own-empty-screen');

    // 6. The teacher's view shows the first boy
    await t.reload({ waitUntil: 'domcontentloaded' });
    await expect(t.locator('#boysBody tr')).toHaveCount(2, { timeout: 45000 });
    await expect(t.locator('#boysBody')).toContainText('Test Student A1');
    await expect(t.locator('#boysBody tr', { hasText: 'Test Student A1' })).toContainText('right');
    await noScroll(t, 'teacher page with data');
    await shot(t, 'teacher-view-with-boys-and-missed-words');

    // 6b. A smaller laptop window (1280x720): both pages still fit on one screen
    await s.setViewportSize({ width: 1280, height: 720 });
    await t.setViewportSize({ width: 1280, height: 720 });
    await s.reload({ waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-home')).toBeVisible({ timeout: 45000 });
    await noScroll(s, 'boy home at 1280x720');
    await t.reload({ waitUntil: 'domcontentloaded' });
    await expect(t.locator('#boysBody tr')).toHaveCount(2, { timeout: 45000 });
    await noScroll(t, 'teacher page at 1280x720');
    await s.setViewportSize({ width: 1366, height: 768 });

    // 7. Switch off again: the boy is stopped on his next open
    await t.locator('.slider').click();
    await expect(t.locator('#enabledLabel')).toHaveText('Off');
    await s.reload({ waitUntil: 'domcontentloaded' });
    await expect(s.locator('#v-blocked')).toBeVisible({ timeout: 45000 });
  } finally {
    // clean up: the boys' new-node data (as owner), then the temporary class
    try {
      const o = await ownerCtx.newPage();
      await signInAdult(o, ownerAccount, SITE);
      await o.goto(SITE + '/', { waitUntil: 'load' });
      await o.waitForFunction(() => !!(window as any).firebase?.auth?.().currentUser, null, { timeout: 30000 });
      await o.waitForTimeout(1500);
      await o.evaluate(async ([cls, ids]) => {
        const db = (window as any).firebase.database();
        for (const id of ids) await db.ref(`shorashimPath/b3-2026/${cls}/students/${id}`).remove().catch(() => undefined);
        await db.ref(`shorashimPath/b3-2026/${cls}/settings`).remove().catch(() => undefined);
      }, [CLASS, STUDENTS] as const);
    } catch (e) { console.warn('cleanup of shorashimPath data failed', e); }
    try { tempClass('delete', CLASS); } catch (e) { console.warn('class delete failed', e); }
    await Promise.all([tCtx, sCtx, s2Ctx, ownerCtx].map(c => c.close().catch(() => undefined)));
  }
});
