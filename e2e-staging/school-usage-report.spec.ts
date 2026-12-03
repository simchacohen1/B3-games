import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// School usage report (owner only): sidebar link, summary numbers, detailed tab, CSV download, teacher refused.
// Runs on the session's own temporary class and fictional accounts, staging only:
//   node scripts/staging-test-class.mjs create --student test_student_alef --student test_student_alef2
//   FTT_USAGE_PREVIEW=<preview url> FTT_USAGE_CLASS=<class id> (and the fictional credentials) -> run this spec.
// It seeds one Daily Points award for the first student today (and removes it again). The second student does nothing.
const SITE = String(process.env.FTT_USAGE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_USAGE_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_USAGE_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_USAGE_SHOTS || path.join('staging-results', 'school-usage');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const owner = credentials?.adultAccounts.find(a => a.role === 'owner');
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher');
const BUSY = 'test_student_alef';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const today = new Date().toISOString().slice(0, 10);
const seed = `studentRewards/dailyAwards/${BUSY}/${CLASS}/${today}`;

test.skip(!SITE || !CLASS || !owner, 'NOT VERIFIED: set FTT_USAGE_PREVIEW, FTT_USAGE_CLASS and the fictional credentials');
test.setTimeout(4 * 60 * 1000);

async function patch(values: Record<string, unknown>) {
  const token = process.env.ACCESS_TOKEN || execSync('gcloud auth application-default print-access-token', { encoding: 'utf8' }).trim();
  const r = await fetch(`${DB}/.json?access_token=${encodeURIComponent(token)}`, { method: 'PATCH', body: JSON.stringify(values) });
  if (!r.ok) throw new Error('seed failed ' + r.status);
}
test.beforeAll(async () => {
  await patch({ [seed]: { points: 3, savedAt: Date.now(), byCategory: { davening: { category: 'Davening', rating: 'Great', points: 3 } } } });
});
test.afterAll(async () => { await patch({ [seed]: null }); });

const shot = (p: Page, name: string) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });

test('owner: sidebar link opens the report; summary, detailed tab and download work', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, owner!, SITE);
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    const btn = page.locator('#b3OwnerSidebar button', { hasText: 'School usage report' });
    await expect(btn).toBeVisible({ timeout: 45000 });
    await shot(page, '1-owner-sidebar-has-school-usage-report');
    await btn.click();
    const frame = page.frameLocator('#b3OwnerPane iframe');
    await expect(frame.locator('#kpis .kpi').first()).toBeVisible({ timeout: 120000 });
    await expect(frame.locator('#status')).toContainText('activities', { timeout: 120000 });

    // Summary: my temporary class is in the table, 1 of 2 students active, flagged amber classes exist elsewhere.
    const row = frame.locator('#schoolRows tr.class', { hasText: 'Temp Test ' + CLASS.slice(5) });
    await expect(row).toBeVisible({ timeout: 60000 });
    // The fictional students may already have staging history of their own, so: 2 students, at least the seeded activity.
    await expect(row.locator('td').nth(1)).toHaveText(/^[12] \/ 2$/);
    expect(Number((await row.locator('td').nth(2).innerText()).replace(/,/g, ''))).toBeGreaterThanOrEqual(1);
    await expect(row).toContainText('Daily Points');
    await expect(frame.locator('#toolChart .lbl').first()).toBeVisible();
    await expect(frame.locator('#notRecorded')).toContainText('Class Pointer lessons');
    await shot(page, '2-summary-this-week-with-my-test-class');

    // Periods: last week has no activity for my class, custom dates work again.
    await frame.locator('#periods button[data-p="lastweek"]').click();
    await expect(frame.locator('#schoolRows tr.class', { hasText: 'Temp Test ' + CLASS.slice(5) }).locator('td').nth(1)).toHaveText(/^[012] \/ 2$/);
    await frame.locator('#periods button[data-p="custom"]').click();
    await expect(frame.locator('#dates')).toBeVisible();
    await shot(page, '3-summary-last-week-and-custom-dates');
    await frame.locator('#periods button[data-p="week"]').click();

    // Progress tab: classes side by side, inside-a-class view with my two students, two downloads.
    await frame.locator('#tabs button[data-t="progress"]').click();
    await expect(frame.locator('#progressNote')).toContainText('Last 6 weeks');
    await expect(frame.locator('#gradeBlocks table.cmp').first()).toBeVisible({ timeout: 30000 });
    await frame.locator('#progClass').selectOption(CLASS.toLowerCase().startsWith('test-') ? { index: 0 } : { index: 0 });
    const ids = await frame.locator('#progClass option').evaluateAll(o => o.map(x => (x as HTMLOptionElement).value));
    expect(ids).toContain(CLASS);
    await frame.locator('#progClass').selectOption(CLASS);
    await expect(frame.locator('#classBlock tbody tr')).toHaveCount(2);
    await expect(frame.locator('#classBlock')).toContainText('Too little data to judge this class');
    await shot(page, '3b-progress-classes-side-by-side-and-inside-a-class');
    const [dl1] = await Promise.all([page.waitForEvent('download'), frame.locator('#dlProgStudents').click()]);
    const f1 = path.join(SHOTS, 'progress-students.csv'); await dl1.saveAs(f1);
    expect(fs.readFileSync(f1, 'utf8')).toContain('Falling behind');
    const [dl2] = await Promise.all([page.waitForEvent('download'), frame.locator('#dlProgClasses').click()]);
    const f2 = path.join(SHOTS, 'progress-classes.csv'); await dl2.saveAs(f2);
    expect(fs.readFileSync(f2, 'utf8')).toContain('Enough data to judge');

    // Detailed tab: one row per student, with the download.
    await frame.locator('#tabs button[data-t="detail"]').click();
    await frame.locator('#q').fill('Temp Test ' + CLASS.slice(5));
    await expect(frame.locator('#studentRows tr')).toHaveCount(2);
    await expect(frame.locator('#studentRows tr', { hasText: 'Daily Points' })).not.toHaveCount(0);
    await shot(page, '4-detailed-by-student');
    const [download] = await Promise.all([page.waitForEvent('download'), frame.locator('#download').click()]);
    const file = path.join(SHOTS, 'school-usage-download.csv');
    await download.saveAs(file);
    const csv = fs.readFileSync(file, 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('Student,School,Grade,Class,Tools used,Activities in period,Last active');
    expect(csv).toContain('Daily Points');
    expect(csv).toContain('Temp Test ' + CLASS.slice(5));
  } finally { await ctx.close(); }
});

test('teacher: never sees the sidebar link, and the report page refuses and shows no data', async ({ browser }) => {
  test.skip(!teacher, 'NOT VERIFIED: no fictional teacher account in the credentials file');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, teacher!, SITE);
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.class-card').first()).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#b3OwnerSidebar')).toHaveCount(0);
    await expect(page.getByText('School usage report')).toHaveCount(0);
    await shot(page, '5-teacher-home-no-report-link');
    await page.goto(SITE + '/school-usage/index.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#gate')).toContainText('owner and school principals only', { timeout: 60000 });
    await expect(page.locator('#app')).toBeHidden();
    await shot(page, '6-teacher-opens-report-directly-refused');
  } finally { await ctx.close(); }
});

test('principal: link on the principal home, opens the report for their own school only', async ({ browser }) => {
  const principal = credentials?.adultAccounts.find(a => a.role === 'principal');
  test.skip(!principal, 'NOT VERIFIED: no fictional principal account in the credentials file');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, principal!, SITE);
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    // Every teacher page first asks "Which class?" once; pick one so the page underneath can be used.
    const sel = page.getByLabel('Choose a class');
    const ready = page.locator('a.principal-report-link, .class-card').first();
    await sel.or(ready).first().waitFor({ timeout: 60000 });
    if (await sel.isVisible()) {
      await sel.selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Open this class' }).click();
    }
    const link = page.locator('a.principal-report-link');
    await expect(link).toBeVisible({ timeout: 60000 });
    await shot(page, '7-principal-home-has-report-link');
    expect(await link.getAttribute('href')).toBe('school-usage/index.html');
    await page.goto(SITE + '/school-usage/index.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#kpis .kpi').first()).toBeVisible({ timeout: 120000 });
    await expect(page.locator('#gate')).toBeHidden();
    await expect(page.locator('#schoolRows tr.school')).toHaveCount(1);          // exactly one school
    await expect(page.locator('#schoolRows')).not.toContainText('Temp Test ' + CLASS.slice(5)); // the owner's temp class is another school/teacher
    await shot(page, '8-principal-summary-own-school-only');
    await page.locator('#tabs button[data-t="progress"]').click();
    await expect(page.locator('#gradeBlocks')).toBeVisible();
    await shot(page, '9-principal-progress-tab');
  } finally { await ctx.close(); }
});
