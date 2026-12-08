import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { loadCredentials } from './staging-common';

// Dec 7-8 bug reports, home page: (2) a wrong name/passcode says so plainly, (5) tapping a closed tile says why,
// (1) a class without a usable Rashi tile never asks the server for Rashi grades (that call was the 403s in the reports).
// Own temporary class, fictional staging boy only.   FTT_HOMEFIX_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_HOMEFIX_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HOMEFIX_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_HOMEFIX_SHOTS || path.join('staging-results', 'home-bug-fixes-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boy = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
test.skip(!SITE || !boy || !teacherAccount, 'NOT VERIFIED: set FTT_HOMEFIX_PREVIEW and the fictional staging credentials');
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const token = () => execSync('gcloud auth application-default print-access-token', { encoding: 'utf8' }).trim();
const rest = async (method: string, p: string, body?: unknown) => {
  const r = await fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(token())}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${p} ${r.status}`);
};
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test('home: wrong passcode message, closed tile message, no pointless Rashi 403', async ({ browser }) => {
  test.setTimeout(6 * 60 * 1000);
  let CLASS = '';
  try { tempClass('delete', 'TEST-BUG-REPORT-FIXES'); } catch (_) { /* nothing left over */ }
  CLASS = tempClass('create', '--name', 'bug-report-fixes', '--student', 'test_student_alef', '--teacher', teacherAccount.uid);
  const games = `b3Games/workspaces/b3-2026/siteSettings/classGames/${CLASS}`;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    const page = await ctx.newPage();
    const rashiCalls: string[] = [];
    const rewardRefusals: string[] = [];
    page.on('request', r => { if (/studentRewardsAutoAward/.test(r.url()) && /rashi-student-status/.test(r.postData() || '')) rashiCalls.push(r.url()); });
    page.on('response', r => { if (/studentRewardsAutoAward/.test(r.url()) && r.status() === 403) rewardRefusals.push(r.url()); });

    // (2) wrong passcode -> plain message
    await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('#studentNameInput').fill(boy!.name);
    await page.locator('#classPinInput').fill('0000-wrong');
    await page.locator('#studentSignInBtn').click();
    await expect(page.locator('#loginMsg')).toHaveText('Name or passcode is wrong. Ask your teacher.', { timeout: 45000 });
    await shot(page, 'wrong-passcode-message');

    // Sign in properly (this temporary class).
    await page.locator('#classPinInput').fill(boy!.passcode);
    await page.locator('#studentSignInBtn').click();
    const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5) });
    await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
    if (await pick.isVisible()) await pick.click();
    await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });

    // (5) the teacher closed two tools for this class: Gematria and Rashi Letters.
    await rest('PATCH', games, { 'gematria': false, 'rashi-letters': false });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    const tile = page.locator('a.game-card[data-game-id="gematria"]');
    await expect(tile).toHaveClass(/activity-closed/, { timeout: 45000 });
    await shot(page, 'closed-tile-before-tap');
    const before = page.url();
    await tile.click({ force: true });
    const note = tile.locator('.activity-closed-note');
    await expect(note).toHaveText('Your teacher has closed this for now');
    expect(page.url()).toBe(before);                         // still on the home page
    await shot(page, 'closed-tile-message');
    await expect(note).toHaveCount(0, { timeout: 8000 });    // goes away by itself

    // (1) Rashi is closed for this class: the home page must not ask the server for Rashi grades, so no 403.
    await page.waitForTimeout(6000);
    expect(rashiCalls, 'no rashi-student-status call while the Rashi tile is closed').toEqual([]);
    expect(rewardRefusals, 'no refused (403) rewards calls').toEqual([]);
    await shot(page, 'no-rashi-call-no-403');
  } finally {
    await ctx.close();
    try { await rest('DELETE', games); } catch (_) { /* best effort */ }
    try { tempClass('delete', CLASS); } catch (_) { /* best effort */ }
  }
});
