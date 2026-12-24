import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { studentPage } from './posuk-smaller-common';
import { findOverlaps } from '../e2e/helpers/overlap-detector';

// Owner, 24 Dec 2026: from Dec 27 the daily cards use our own drawings; a card without one shows no picture, never the older company ones.
// Fictional boy and owner, the run's own temporary class.
const SITE = String(process.env.FTT_SEFEROWN_SITE || '').replace(/\/$/, ''), CLASS = process.env.FTT_SEFEROWN_CLASS || '', SHOTS = process.env.FTT_SEFEROWN_SHOTS || '';
const credentials = loadCredentials();
test.skip(!SITE || !CLASS || !credentials, 'NOT VERIFIED: FTT_SEFEROWN_SITE, FTT_SEFEROWN_CLASS and credentials are required');
test.setTimeout(240000);
const shot = async (p: Page, name: string) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const watch = (p: Page) => { const old: string[] = []; p.on('request', r => { if (/sefer-hamitzvos\/(coloring|original)\//.test(r.url())) old.push(r.url()); }); return old; };
const loaded = (p: Page) => p.locator('#outline').evaluate(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 1000);

test('a boy on Dec 27 gets our drawing and can color it; a day without one has no picture', async ({ browser }) => {
  const boy = await studentPage(browser, SITE, CLASS), old = watch(boy);
  await boy.goto(SITE + '/sefer-hamitzvos/', { waitUntil: 'domcontentloaded' });
  await expect(boy.locator('#dayCards button').first()).toBeVisible({ timeout: 45000 });
  await boy.clock.setFixedTime(new Date('2026-12-27T17:00:00Z'));
  await boy.locator('#today').click();
  await expect(boy.locator('#outline')).toHaveAttribute('src', 'coloring-v2/577.png?v=20261227-own', { timeout: 20000 });
  await expect.poll(() => loaded(boy)).toBe(true);
  await expect(boy.locator('#notice')).toHaveText('', { timeout: 30000 });
  await expect(boy.locator('#accountSaveStatus')).not.toContainText('Checking', { timeout: 30000 });
  const box = (await boy.locator('#paint').boundingBox())!;
  await boy.locator('#paint').click({ position: { x: box.width * .9, y: box.height * .72 } });
  await expect.poll(() => boy.evaluate(() => { const c = document.getElementById('fillPaint') as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })).toBeGreaterThan(2000);
  await shot(boy, '1-boy-dec-27-our-drawing-one-tap-colored');
  await boy.locator('#undo').click();
  expect.soft(await findOverlaps(boy)).toEqual([]);
  await boy.clock.setFixedTime(new Date('2026-12-28T17:00:00Z'));
  await boy.locator('#today').click();
  await boy.locator('#dayCards [data-card="579"]').click();
  await expect(boy.locator('#notice')).toContainText('coming soon');
  await expect(boy.locator('#artFrame')).toBeHidden(); await expect(boy.locator('#colorControls')).toBeHidden();
  await expect(boy.locator('#mitzvahVocabulary')).toBeVisible();
  await shot(boy, '2-boy-card-without-a-drawing-no-picture');
  expect.soft(await findOverlaps(boy)).toEqual([]);
  await boy.locator('#dayCards [data-card="578"]').click();
  await expect.poll(() => loaded(boy), { timeout: 20000 }).toBe(true);
  await expect(boy.locator('#artFrame')).toBeVisible();
  expect(old, 'no older company picture is ever loaded').toEqual([]);
});
test('the owner sees the four samples', async ({ page }) => {
  const old = watch(page);
  await signInAdult(page, credentials!.adultAccounts.find(a => a.role === 'owner')!, SITE);
  await page.goto(SITE + '/sefer-hamitzvos/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#teacherBrowse')).toBeVisible({ timeout: 45000 });
  for (const card of [577, 578, 584, 587]) {
    await page.locator('#card').fill(String(card)); await page.locator('#card').press('Enter'); await page.locator('#card').blur();
    await expect(page.locator('#outline')).toHaveAttribute('src', new RegExp('coloring-v2/' + card), { timeout: 20000 });
    await expect.poll(() => loaded(page)).toBe(true);
    await expect(page.locator('#notice')).toHaveText('', { timeout: 30000 });
  }
  expect(old).toEqual([]);
});
