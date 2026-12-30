import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openMyLab, SITE } from './labs-stub';

// My lab (labs/manage.html): Start from an existing tool (labs/templates.js), starter ZIP, and preview before upload (labs/preview.js).
const SHOTS = path.join('test-results', 'labs-templates-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const frame = (page: any) => page.frameLocator('#previewFrame iframe');

test('make my own copy, name it, preview it as a boy and as the teacher, tick a class, upload it as a new tool', async ({ page }, info) => {
  const { sent } = await openMyLab(page);
  await page.getByRole('button', { name: 'Start from an existing tool' }).click();
  await expect(page.locator('[data-template="page-questions"]')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, info.project.name + '-1-gallery.png') });
  // The site's own top bar and staging line take 115 px above this page: the whole form must still fit at 1366x768.
  expect(await page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().bottom)).toBeLessThanOrEqual(768 - 115);
  await page.getByRole('button', { name: 'Make my own copy' }).click();
  await expect(page.locator('#name')).toHaveValue('My Page-by-page questions');
  await expect(page.locator('#warn')).toBeHidden();
  await expect(page.locator('#classes input')).not.toBeChecked();
  await page.locator('#name').fill('Parsha review');
  expect(await page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().bottom)).toBeLessThanOrEqual(768 - 115);

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await frame(page).getByLabel('Your answer').fill('Adam');
  await expect(frame(page).locator('#saved')).toHaveText('Saved', { timeout: 10000 });
  await page.screenshot({ path: path.join(SHOTS, info.project.name + '-2-preview.png') });
  await page.getByRole('button', { name: 'See it as a boy' }).click();
  await expect(frame(page).getByLabel('Your answer'), 'the pretend boy finds his work again').toHaveValue('Adam');
  await page.getByRole('button', { name: 'See it as the teacher' }).click();
  await expect(frame(page).getByLabel('Your answer')).toHaveValue('');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#previewFrame iframe')).toHaveCount(0);

  await page.locator('#save').click();
  await expect(page.locator('#err')).toHaveText('Tick at least one class.');
  expect(sent, 'nothing is sent before he presses Upload with a class').toEqual([]);
  await page.locator('#classes input').check();
  await page.locator('#save').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'upload', name: 'Parsha review', classIds: ['c1'] });
  expect(sent[0].id).toBeUndefined();
  expect(sent[0].html).toContain('content="page-questions@1"');
});

test('the starter ZIP can be downloaded and uploaded again', async ({ page }) => {
  const { sent } = await openMyLab(page);
  await page.getByRole('button', { name: 'Start from an existing tool' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download starter ZIP' }).click()]);
  expect(download.suggestedFilename()).toBe('my-page-questions.zip');
  await page.locator('#files').setInputFiles({ name: 'mine.zip', mimeType: 'application/zip', buffer: fs.readFileSync(await download.path()) });
  await expect(page.locator('#fileNote')).toContainText('Main page: index.html');
  await expect(page.locator('#fileNote')).toContainText('START-HERE.md');
  await expect(page.locator('#warn')).toBeHidden();
  expect(sent).toEqual([]);
});

test('a hostile tool in the preview gets nothing: no page around it, no storage, no network', async ({ page }) => {
  const { outside } = await openMyLab(page);
  await page.evaluate(() => { document.cookie = 'secret=teacher'; localStorage.setItem('secret', 'teacher'); });
  expect(await page.evaluate(() => document.cookie), 'the page itself has a cookie to steal').toContain('secret=teacher');
  const tool = `<!doctype html><head></head><body><pre id="out"></pre><script>
    (async function(){var r={};function t(k,f){try{r[k]=String(f())}catch(e){r[k]='blocked'}}
    t('parent',function(){return parent.document.title});t('cookie',function(){return document.cookie||'empty'});t('storage',function(){return localStorage.length});
    t('origin',function(){return self.origin});
    try{await fetch('${SITE}/labs/manage.html');r.fetch='open'}catch(e){r.fetch='blocked'}
    r.image=await new Promise(function(d){var i=new Image();i.onload=function(){d('open')};i.onerror=function(){d('blocked')};i.src='https://evil.example/x.png'});
    document.getElementById('out').textContent=JSON.stringify(r)})()</script></body>`;
  await page.locator('#files').setInputFiles({ name: 'index.html', mimeType: 'text/html', buffer: Buffer.from(tool) });
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(frame(page).locator('#out')).toContainText('image');
  const got = JSON.parse(await frame(page).locator('#out').textContent());
  expect(['blocked', 'empty'], 'Safari answers with nothing, the others refuse').toContain(got.cookie);
  expect(got).toEqual({ parent: 'blocked', cookie: got.cookie, storage: 'blocked', origin: 'null', fetch: 'blocked', image: 'blocked' });
  expect(outside).toEqual([]);
});
