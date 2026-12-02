import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Class Activities must be reachable by clicking: Teacher Home tile + Teacher Tools card, the owner sidebar,
// the Class Pointer Menu, and the student home tile. Fictional staging accounts and the session's OWN temporary class only.
//   FTT_ACTIVITIES_PREVIEW, FTT_ACTIVITIES_CLASS (temporary class with the Class Activities grant), FTT_STAGING_CREDENTIALS_FILE.
const SITE = String(process.env.FTT_ACTIVITIES_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ACTIVITIES_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_ACTIVITIES_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const CLASS_LABEL = 'Temp Test ' + CLASS.slice(5);
const SHOTS = process.env.FTT_ACTIVITIES_SHOTS || path.join('staging-results', 'class-activities-nav');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const student = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF');
const teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const ownerAccount = credentials?.adultAccounts.find(a => a.role === 'owner');
test.skip(!SITE || !CLASS || !student || !teacherAccount, 'NOT VERIFIED: set FTT_ACTIVITIES_PREVIEW, FTT_ACTIVITIES_CLASS and the fictional credentials');
test.setTimeout(4 * 60 * 1000);
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const onUploadPage = async (page: Page) => {
  await expect(page).toHaveURL(/class-activities\/teacher\.html/, { timeout: 30000 });
  await expect(page.getByRole('heading', { name: /Class Activities/ })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#upload')).toBeVisible({ timeout: 45000 });
};

test('teacher: the Teacher Home tile (in every class) and the Teacher Tools card open the upload page', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, teacherAccount!, SITE);
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.class-card').first()).toBeVisible({ timeout: 45000 });
    const cards = await page.locator('.class-card').count();
    expect(cards).toBeGreaterThan(0);
    for (let i = 0; i < cards; i++) await expect(page.locator('.class-card').nth(i).locator('a.game-card[data-game-id="class-activities"]'), 'tile in class card ' + i).toBeVisible();
    await shot(page, '01-teacher-home-class-activities-tile');
    await page.locator('.class-card').first().locator('a.game-card[data-game-id="class-activities"]').click();
    await onUploadPage(page);
    await shot(page, '02-teacher-tile-opens-upload-page');
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    const toolCard = page.locator('.class-card').first().locator('.teacher-tools-container a.teacher-tool-card', { hasText: 'Class Activities' });
    await expect(toolCard).toBeVisible({ timeout: 45000 });
    await toolCard.scrollIntoViewIfNeeded();
    await shot(page, '03-teacher-tools-menu-class-activities-card');
    await toolCard.click();
    await onUploadPage(page);
  } finally { await ctx.close(); }
});

test('teacher: the Class Pointer Menu has Class Activities and opens the upload page in a new tab', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, teacherAccount!, SITE);
    await page.goto(SITE + '/class-pointer-prototype/dashboard.html?teacher=1', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#cpTopMenuBtn')).toBeVisible({ timeout: 60000 });
    await page.locator('#cpTopMenuBtn').click();
    const item = page.getByRole('menuitem', { name: 'Class Activities' });
    await expect(item).toBeVisible();
    await shot(page, '04-class-pointer-menu-open');
    const popup = page.waitForEvent('popup');
    await item.click();
    const tab = await popup;
    await onUploadPage(tab);
    await shot(tab, '05-class-pointer-menu-opens-upload-page');
    await expect(page.locator('#cpTopMenuBtn')).toBeVisible();   // the class itself stays open in its own tab
  } finally { await ctx.close(); }
});

test('owner: the sidebar on Teacher Home has Class Activities', async ({ browser }) => {
  test.skip(!ownerAccount, 'NOT VERIFIED: no fictional owner account in the credentials file');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await signInAdult(page, ownerAccount!, SITE);
    await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
    const btn = page.locator('#b3OwnerSidebar button', { hasText: 'Class Activities' });
    await expect(btn).toBeVisible({ timeout: 45000 });
    await shot(page, '06-owner-sidebar-class-activities');
    await btn.click();
    const frame = page.frameLocator('#b3OwnerPane iframe');
    await expect(frame.locator('#upload')).toBeVisible({ timeout: 45000 });
    await shot(page, '07-owner-sidebar-opens-upload-page');
  } finally { await ctx.close(); }
});

test('student: the Class Activities tile on the home page opens the list', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  try {
    await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('#studentNameInput').fill(student!.name);
    await page.locator('#classPinInput').fill(student!.passcode);
    await page.locator('#studentSignInBtn').click();
    const pick = page.getByRole('button', { name: CLASS_LABEL });
    await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
    if (await pick.isVisible()) await pick.click();
    await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    const tile = page.locator('a.game-card[data-game-id="class-activities"]');
    await expect(tile).toBeVisible({ timeout: 45000 });
    await tile.scrollIntoViewIfNeeded();
    await shot(page, '08-student-home-class-activities-tile');
    await tile.click();
    await expect(page).toHaveURL(/class-activities\/index\.html/, { timeout: 30000 });
    await expect(page.locator('#msg, #cards .card').first()).toBeVisible({ timeout: 45000 });
    await shot(page, '09-student-class-activities-list');
  } finally { await ctx.close(); }
});
