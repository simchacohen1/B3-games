import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// The Admin section of the owner's Teacher Home sidebar lists ONLY real admin tools; teacher tools stay as tiles on the page.
// Staging preview channel + fictional owner account + the session's OWN temporary class only.
//   FTT_OWNERSB_PREVIEW = the preview address, FTT_OWNERSB_CLASS = the temporary class id (TEST-...),
//   FTT_STAGING_CREDENTIALS_FILE = the ignored credentials file.
const SITE = String(process.env.FTT_OWNERSB_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_OWNERSB_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_OWNERSB_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<BRANCH>), never a shared one.');
const SHOTS = process.env.FTT_OWNERSB_SHOTS || path.join('staging-results', 'owner-sidebar-admin-only');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const owner = credentials?.adultAccounts.find(a => a.role === 'owner');
const INVITE = 'b3Games/workspaces/b3-2026/teacherInvites/owner_funtorahtools_staging_test';
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test.skip(!SITE || !CLASS || !owner, 'Needs FTT_OWNERSB_PREVIEW, FTT_OWNERSB_CLASS and the staging credentials file.');
test.describe.configure({ mode: 'serial' });

<<<<<<< HEAD
// Class Activities is a tile only (never an Admin item).
const ADMIN_TOOLS = ['Owner Admin', 'Tool access overview', 'Class Access', 'Students & passcodes', 'School usage report', 'Bug reports'];
=======
const ADMIN_TOOLS = ['Owner Admin', 'Class Access', 'Students & passcodes', 'Class Activities', 'Games & tools defaults', 'School usage report', 'Bug reports'];
>>>>>>> origin/main
const TEACHER_TOOLS = /Daily Points|Game Show|Teacher Dashboard|Quiz Center|Halacha|Class Dashboard|Davening|Fewer admin tools|More admin tools/;

let page: Page;
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  page = await context.newPage();
  await signInAdult(page, owner!, SITE);
  await page.evaluate(async ({ invite, cls }) => {
    await (window as any).firebase.database().ref(invite).set({
      email: 'owner@funtorahtools-staging.test', name: 'Test Staging Owner', role: 'teacher', active: true, classIds: { [cls]: true }
    });
  }, { invite: INVITE, cls: CLASS });
});
test.afterAll(async () => {
  try { await page.evaluate(async invite => { await (window as any).firebase.database().ref(invite).remove(); }, INVITE); } catch (_) { /* best effort */ }
  await page.context().close();
});

test('Admin section lists only the real admin tools, no Fewer/More admin fold, no teacher tools', async () => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#thSide')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#homeClassPick option')).toHaveCount(1, { timeout: 30000 });
  await expect(page.locator('.th-sec').first()).toBeVisible({ timeout: 30000 });
  const labels = await page.evaluate(() => Array.from(document.querySelectorAll('#thSide [data-admin]')).map(e => (e.textContent || '').trim()));
  expect(labels.length).toBe(ADMIN_TOOLS.length);
  ADMIN_TOOLS.forEach((t, i) => expect(labels[i]).toContain(t));
  // Order inside the sidebar: Teacher Home, Admin heading, View as teacher, then the admin tools.
  const top = await page.evaluate(() => Array.from(document.querySelectorAll('#thSide .th-side-scroll > *')).slice(0, 3).map(e => (e.textContent || '').trim()));
  expect(top[0]).toMatch(/Teacher Home/);
  expect(top[1]).toBe('Admin');
  expect(top[2]).toMatch(/View as teacher/);
  expect(labels.join(' | ')).not.toMatch(TEACHER_TOOLS);
  await expect(page.locator('#b3AdminMore, #b3AdminMoreBtn')).toHaveCount(0);
  await page.waitForTimeout(4000); // the floating Report a bug pill moves itself clear of the sidebar
  await shot(page, 'sidebar-only-admin-tools-1366x768');
});

test('teacher tools are tiles on Teacher Home, like for any teacher', async () => {
  const tiles = await page.locator('#thHomeBox').innerText();
  expect(tiles).toMatch(/Name Picker|Chavrusa|Class Activities/);
  // The admin-only teacher tools the owner used from the sidebar are tiles now (the owner only).
  for (const t of ['Game Show', 'Quiz Center', 'Class Dashboard', 'Halacha', 'Davening Player', 'Gematria', 'Chazara']) expect(tiles, t).toContain(t);
  await page.waitForTimeout(800);
  await shot(page, 'teacher-tools-are-tiles-on-teacher-home');
  // Daily Points is off the home screen by default: it waits in the All tools drawer of edit mode.
  await page.click('#thEditBtn');
  await page.click('#thAllTools');
  await expect(page.locator('[data-chip="daily-points"]')).toHaveCount(1);
  await page.click('#thDone');
});

test('one screen at 1366x768: no page scroll, tiles need no scrolling, nothing overlaps the page', async () => {
  const m = await page.evaluate(() => {
    const sb = document.querySelector('#thSide') as HTMLElement;
    const box = document.getElementById('thHomeBox') as HTMLElement;
    const main = document.getElementById('thMain') as HTMLElement;
    const a = sb.getBoundingClientRect(), b = main.getBoundingClientRect();
    return {
      pageOverflow: document.documentElement.scrollHeight - window.innerHeight,
      homeOverflow: box.scrollHeight - box.clientHeight,
      overlap: a.right > b.left + 0.5 && a.left < b.right && a.bottom > b.top && a.top < b.bottom
    };
  });
  // The sidebar list may scroll inside its own box (Admin + class tools); the page and the tiles never do.
  expect(m.pageOverflow).toBeLessThanOrEqual(0);
  expect(m.homeOverflow).toBeLessThanOrEqual(1);
  expect(m.overlap).toBe(false);
});

test('each admin tool still opens in the panel', async () => {
  for (const [id, t] of [['class-access', 'Class Access'], ['school-usage-report', 'School usage report'], ['bug-reports', 'Bug reports'], ['owner-admin', 'Owner Admin']]) {
    await page.locator('#thSide [data-admin="' + id + '"]').click();
    await expect(page.locator('#thBody')).toHaveClass(/pane-open/);
    await expect(page.locator('#thPane')).toBeVisible();
    await expect(page.locator('#thSide [data-admin].on')).toContainText(t);
    await page.waitForTimeout(3000);
    await shot(page, 'opens-' + t.toLowerCase().replace(/[^a-z]+/g, '-'));
  }
  await page.locator('#thHomeBtn').click();
  await expect(page.locator('#thBody')).not.toHaveClass(/pane-open/);
});

test('a removed teacher-tool panel id opens nothing', async () => {
  await page.goto(SITE + '/teacher-home.html?adminPanel=quiz-dash', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#thSide')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#thBody')).not.toHaveClass(/pane-open/);
});
