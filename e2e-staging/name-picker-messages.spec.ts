import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadCredentials, signInAdult } from './staging-common';

// Name Picker Display tab (Dec 8 report: "Open Display" / "Reset this round" did nothing for a teacher): an empty roster and a roster
// where everyone has been picked each say so in plain words. Own two temporary classes, fictional staging teacher only.
//   FTT_HOMEFIX_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_HOMEFIX_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HOMEFIX_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_HOMEFIX_SHOTS || path.join('staging-results', 'home-bug-fixes-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
test.skip(!SITE || !teacherAccount, 'NOT VERIFIED: set FTT_HOMEFIX_PREVIEW and the fictional staging credentials');
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
let n = 10;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test('Name Picker: empty roster and everyone picked both say so', async ({ browser }) => {
  test.setTimeout(5 * 60 * 1000);
  const made: string[] = [];
  let ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    for (const name of ['np-empty', 'np-one']) { try { tempClass('delete', 'TEST-' + name.toUpperCase()); } catch (_) { /* none */ } }
    const empty = tempClass('create', '--name', 'np-empty', '--teacher', teacherAccount.uid); made.push(empty);
    const one = tempClass('create', '--name', 'np-one', '--student', 'test_student_alef', '--teacher', teacherAccount.uid); made.push(one);
    let page = await ctx.newPage();
    await signInAdult(page, teacherAccount, SITE);
    // The page first asks "Which class?" (once per class). Pick one class, then continue.
    const openClass = async (id: string) => {
      await page.goto(SITE + '/name-picker/index.html', { waitUntil: 'domcontentloaded' });
      const gate = page.getByRole('button', { name: 'Open this class' });
      if (await gate.isVisible({ timeout: 20000 }).catch(() => false)) {
        const sel = page.locator('select').first();
        await expect.poll(async () => (await sel.locator('option').allTextContents()).length, { timeout: 30000 }).toBeGreaterThan(1);
        await sel.selectOption({ value: id });
        await gate.click();
      }
    };
    await openClass(empty);
    await expect(page.locator('#openDisplayBtn')).toBeVisible({ timeout: 60000 });

    // Empty roster.
    let note = page.locator('#displayFairnessNote');
    await expect(page.locator('#openDisplayBtn')).toBeVisible({ timeout: 60000 });
    await page.locator('#openDisplayBtn').click();
    await expect(note).toContainText('no names in this list yet');
    await expect(page.locator('#spinBtn')).toBeDisabled();
    await shot(page, 'name-picker-empty-roster');

    // One boy: spin once, then everyone has had a turn; Reset answers.
    // A fresh browser (the class choice is remembered per browser), signed in again.
    await ctx.close();
    ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    page = await ctx.newPage();
    await signInAdult(page, teacherAccount, SITE);
    note = page.locator('#displayFairnessNote');
    await openClass(one);
    await expect(page.locator('#openDisplayBtn')).toBeVisible({ timeout: 60000 });
    await page.locator('#openDisplayBtn').click();
    await page.locator('#resetCycleBtn').click();   // nothing picked yet
    await expect(note).toContainText('Nothing to reset yet');
    await shot(page, 'name-picker-nothing-to-reset');
    await page.locator('#spinBtn').click();
    await page.locator('#winnerOverlay').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('#winnerOverlay').click();
    await expect(note).toContainText('Everyone has had a turn this round', { timeout: 10000 });
    await shot(page, 'name-picker-everyone-picked');
    await page.locator('#resetCycleBtn').click();
    await expect(note).toContainText('Round reset. 1 of 1 still need a turn.');
    await shot(page, 'name-picker-round-reset');
  } finally {
    await ctx.close();
    for (const c of made) { try { tempClass('delete', c); } catch (_) { /* best effort */ } }
  }
});
