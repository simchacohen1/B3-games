import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from './helpers/overlap-detector';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { school, FILE, me, teacher } = require('../tests/helpers/class-activities-campaign-world.cjs');

// One activity for all 23 B2-B6 sections and its one report (issue #1683): the real pages with the real server code on a pretend database.
const ROOT = path.join(__dirname, '..'), SITE = 'https://sols.test', REAL = /^\/(class-activities\/|site-class\.js)/;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
async function open(page: Page, w: any, who: any, file: string) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (u.pathname.endsWith('/firebase-app-compat.js')) return route.fulfill({ contentType: 'text/javascript', body: `(function(){var A={currentUser:{uid:'x',getIdToken:async()=>'x'}};window.firebase={apps:[1],auth:()=>A,database:()=>({})}})()` });
    if (u.origin === SITE) {
      const f = path.join(ROOT, u.pathname);
      return REAL.test(u.pathname) && fs.existsSync(f) ? route.fulfill({ contentType: TYPES[path.extname(f)] || 'text/plain', body: fs.readFileSync(f) }) : route.fulfill({ contentType: 'text/javascript', body: '' });
    }
    if (u.pathname !== '/classActivities') return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    try { return await route.fulfill({ headers: cors, json: await w.run(who, route.request().postDataJSON()) }); } catch (e: any) { return route.fulfill({ status: e.code || 500, headers: cors, json: { error: e.message } }); }
  });
  await page.goto(SITE + '/class-activities/' + file);
}
const shot = (p: Page, name: string) => p.screenshot({ path: test.info().outputPath(name + '.png') });
const fits = (p: Page) => p.evaluate(() => { const b = document.getElementById('box')!; return { page: document.documentElement.scrollHeight <= innerHeight, box: b.scrollHeight <= b.clientHeight + 1 }; });

test('one upload for all 23 sections, by grade, with every class named first', async ({ page }) => {
  const { w, ids } = await school(); await open(page, w, me, 'teacher.html'); await expect(page.locator('#app')).toBeVisible();
  await page.locator('#openUpload').click();
  await page.locator('#title').fill('Kind acts'); await page.locator('#file').setInputFiles({ name: 'a.html', mimeType: 'text/html', buffer: Buffer.from(FILE) });
  await page.getByRole('button', { name: 'Other grades and classes' }).click();
  const dlg = page.locator('#dlg'); await expect(dlg.locator('.sharesum')).toContainText('up to 40');
  for (const id of ids) await dlg.locator(`[data-class="${id}"] input`).check();
  await expect(dlg.locator('.sharesum')).toContainText('23 classes chosen'); await shot(page, '01-23-chosen');
  await dlg.getByRole('button', { name: 'Use these classes' }).click();
  for (const box of await page.locator('#classes label:not(.extra) input').all()) await box.uncheck();
  await page.locator('#upload').click(); await expect(dlg).toContainText('Upload for 23 classes?'); await shot(page, '02-confirm-23');
  expect(w.data.teacherAddons.profile).toBeUndefined();
  await dlg.getByRole('button', { name: 'Upload' }).click(); await expect(page.locator('#uploadErr')).toContainText('Uploaded');
  expect(Object.keys((Object.values(w.data.teacherAddons.profile)[0] as any).classIds).sort()).toEqual(ids);
  await expect(page.locator('#uploadDlg')).toBeHidden();
  await page.getByRole('button', { name: 'More actions' }).click(); await page.getByRole('menuitem', { name: 'All classes report' }).click();
  await expect(page).toHaveURL(/campaign-report\.html\?id=ad_/); await expect(page.locator('.tile')).toHaveCount(23);
});

test('the report: all classes at a glance, one class, the file, and a class that cannot be read', async ({ page }) => {
  const { w, give, send, decide, breakClass } = await school(), id = await give();
  await send(id, 'a0', 'sec01', 'e1', 'I helped'); await send(id, 'a0', 'sec01', 'e2', 'I helped'); await send(id, 'b0', 'sec01', 'e3', 'I shared <b>snack</b>'); await send(id, 'a22', 'sec23', 'e1', 'I called my Zaidy');
  await decide(id, 'sec01', 'a0', 'e1', 'approve'); await decide(id, 'sec01', 'a0', 'e2', 'approve'); await decide(id, 'sec01', 'b0', 'e3', 'sendBack', 'r0', 1, 'With whom?');
  await w.set('b3Games/workspaces/b3-2026/classes/sec20/toolGrants', null);
  await open(page, w, me, 'campaign-report.html?id=' + id);
  await expect(page.locator('.tile')).toHaveCount(23); await expect(page.locator('.grade')).toHaveCount(5);
  await expect(page.locator('#totals')).toContainText('2approved acts'); await expect(page.locator('#totals')).toContainText('1waiting'); await expect(page.locator('#totals')).toContainText('1possible repeat to check');
  await expect(page.locator('[data-class=sec20]')).toContainText('Class Activities is off'); await expect(page.locator('[data-class=sec07]')).toContainText('0 approved');
  await expect(page.locator('body')).not.toContainText('Ari'); await shot(page, '03-report-all');
  expect(await fits(page)).toEqual({ page: true, box: true });
  expect(await overlapsAtEverySize(page)).toEqual([]); await page.setViewportSize({ width: 1366, height: 768 });

  await page.locator('[data-class=sec01]').click(); await expect(page.locator('.item')).toHaveCount(2); await expect(page.locator('.item').first()).toContainText('Ari 0'); await shot(page, '04-report-class');
  await expect(page.getByRole('button', { name: /approve$/i })).toHaveCount(0);
  expect(await overlapsAtEverySize(page)).toEqual([]); await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Sent back (1)' }).click(); await expect(page.locator('.item')).toContainText('I shared b snack /b'); await expect(page.locator('.item')).toContainText('With whom?');
  await page.getByRole('button', { name: 'All classes', exact: false }).click();

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download for a spreadsheet' }).click()]);
  const text = fs.readFileSync(await file.path(), 'utf8'); expect(text.split('\r\n')).toHaveLength(5); expect(text).toContain('Zaidy');

  const fix = breakClass('sec05'); await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.locator('#warn')).toContainText('B3 ET. The totals are not complete.'); await expect(page.locator('[data-class=sec05]')).toContainText('Could not be read'); await expect(page.locator('#totals')).toContainText('at least 2'); await shot(page, '05-one-class-not-read');
  expect(await overlapsAtEverySize(page)).toEqual([]);
  let got = false; page.on('download', () => { got = true; });
  await page.getByRole('button', { name: 'Download for a spreadsheet' }).click(); await expect(page.locator('#status')).toContainText('Not downloaded'); expect(got).toBe(false); fix();
});

test('a rebbi gets no report and no menu entry', async ({ page }) => {
  const { w, give } = await school(), id = await give();
  await open(page, w, teacher('r0'), 'campaign-report.html?id=' + id); await expect(page.locator('#msg')).toContainText('not available'); await expect(page.locator('#app')).toBeHidden();
  await w.run(teacher('r0'), { action: 'upload', name: 'Mine', classIds: ['sec01'], html: FILE });
  await page.goto(SITE + '/class-activities/teacher.html'); await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Which classes' })).toBeVisible(); await expect(page.getByRole('menuitem', { name: 'All classes report' })).toHaveCount(0);
});
