import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { BASE } from './helpers/synthetic-site';
import { principal } from './helpers/principal-school';
import { findOverlaps } from './helpers/overlap-detector';

// A principal in Posuk Practice goes from class to class with the class button (issue 347): the tab, the period and the pesukim stay, a boy of the
// class before does not. Made-up school (helpers/principal-school.ts). Recordings are not played here; that needs staging.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
const SHOTS = process.env.FTT_SHOTS || '';
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const ready = (page: Page) => expect(page.locator('html')).not.toHaveClass(/b3-loading/, { timeout: 9000 });   // the loading cover is gone: this is what he really sees
const open = async (context: BrowserContext, query: string, type: 'principal' | 'teacher' = 'principal') => {
  await principal(context, type); const page = await context.newPage(); await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(BASE + '/record_pesukim/teacher.html?' + query, { waitUntil: 'domcontentloaded' }); await ready(page); return page;
};
const pick = async (page: Page, id: string) => {
  await page.locator('#fttTeacherClassBtn').click(); await page.locator(`#fttTeacherClassMenu [data-pick-class=${id}]`).click();
  await page.waitForURL(new RegExp('class=' + id + '(&|$)')); await expect(page.locator('#fttTeacherClassBtn')).toBeVisible({ timeout: 9000 }); await ready(page);
};

test('the tab, the period and the pesukim stay in the next class; the boy does not', async ({ context }) => {
  const page = await open(context, 'class=k0');
  await expect(page.locator('#crTbody tr').first()).toBeVisible({ timeout: 9000 }); await expect(page.locator('#overviewTabBtn')).toHaveClass(/active/);   // the Class Report, not Marking
  await shot(page, 'p1-class-report');
  await page.selectOption('#crPeriod', 'month'); await pick(page, 'k3');
  await expect(page.locator('#crPeriod')).toHaveValue('month', { timeout: 9000 }); await expect(page.locator('#fttTeacherClassBtn')).toContainText('B4 ET 2');
  await page.locator('#whoTabBtn').click(); await page.locator('[data-perek]').selectOption('45'); await expect(page.locator('.wdi-grid table .wdi-done').first()).toBeVisible();
  await shot(page, 'p2-who-did-it');
  await pick(page, 'k5'); await expect(page.locator('#whoTabBtn')).toHaveClass(/active/, { timeout: 9000 }); await expect(page.locator('[data-perek]')).toHaveValue('45');
  await page.locator('.wdi-t [data-boyname]').first().click(); await page.locator('.wdi-foot [data-open]').click(); await expect(page.locator('#studentTabBtn')).toBeVisible();
  await pick(page, 'k7'); await expect(page.locator('#whoTabBtn')).toHaveClass(/active/, { timeout: 9000 }); await expect(page.locator('#studentTabBtn')).toBeHidden();
});

test('a link to a boy opens him, and the next class starts without him', async ({ context }) => {
  const page = await open(context, 'class=k0&student=s0_1');
  await expect(page.locator('#gradeTabBtn')).toHaveClass(/active/, { timeout: 9000 });   // his recordings, nobody else's
  await expect(page.locator('#mainContent')).toContainText('Berel Pretend', { timeout: 9000 }); await expect(page.locator('#mainContent')).toContainText('Perek 45 · Posuk 1'); await expect(page.locator('#mainContent')).not.toContainText('Avi Example · ');
  await page.waitForTimeout(400); await shot(page, 'p3-boy');
  await pick(page, 'k1'); expect(page.url()).not.toContain('student='); await expect(page.locator('#crTbody tr').first()).toBeVisible({ timeout: 9000 });
});

test('a class without Posuk Practice says so, and the next class opens where he was', async ({ context }) => {
  const page = await open(context, 'class=k0'); await expect(page.locator('#crTbody tr').first()).toBeVisible({ timeout: 9000 });
  await page.locator('#rosterTabBtn').click(); await pick(page, 'k6');
  await expect(page.locator('#posukNotHere')).toContainText('Posuk Practice is not turned on for B5 WT', { timeout: 9000 }); await expect(page.locator('.tab-bar')).toBeHidden(); await shot(page, 'p4-not-turned-on');
  await pick(page, 'k8'); await expect(page.locator('#rosterTabBtn')).toHaveClass(/active/, { timeout: 9000 });
});

test('a class he does not supervise is refused, and nothing is read or written', async ({ context }) => {
  const page = await open(context, 'class=other'); await page.waitForTimeout(1500);
  await expect(page.locator('#dashboard')).toBeHidden(); await expect(page.locator('body')).not.toContainText('Hidden Boy');
  expect(await page.evaluate(() => (window as any).__reads.filter((p: string) => /classes\/other$|submissions\/x1/.test(p)))).toEqual([]);
  expect(await page.evaluate(() => (window as any).__writes)).toEqual([]);
});

test('a teacher is not changed: opens on Marking when recordings wait', async ({ context }) => {
  const page = await open(context, 'class=k0', 'teacher'); await expect(page.locator('#gradeTabBtn')).toHaveClass(/active/, { timeout: 9000 });
  expect(await page.evaluate(() => sessionStorage.getItem('posukPractice_principalView'))).toBeNull();
});

test('nothing overlaps at every window size', async ({ context }) => {
  const page = await open(context, 'class=k0'); await expect(page.locator('#crTbody tr').first()).toBeVisible({ timeout: 9000 }); const bad: string[] = [];
  for (const tab of ['overviewTabBtn', 'whoTabBtn']) for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768]]) {
    await page.setViewportSize({ width, height }); await page.locator('#' + tab).click(); await page.waitForTimeout(500);
    (await findOverlaps(page)).forEach(o => bad.push(`${tab} ${width}: ${JSON.stringify(o)}`));
    if (await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight) > 1) bad.push(`${tab} ${width}: the page scrolls`);
  }
  expect(bad).toEqual([]);
});
