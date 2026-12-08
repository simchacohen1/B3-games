import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// My files with MANY saved files (and the lesson note + Share My Screen button on the page): nothing may overlap, at every window size.
// A temporary fictional boy and class on a staging preview; both are deleted afterwards.
//   FTT_TILES_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_TILES_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_TILES_PREVIEW must be a fun-torah-tools-staging address.');
const BOYS_FILE = path.join('staging-results', 'myfilesmany-boys.local.json');
const FILES = 45;
test.skip(!SITE, 'Needs FTT_TILES_PREVIEW.');
test.setTimeout(600000);
const run = (script: string, ...args: string[]) => execFileSync('node', [script, ...args], { encoding: 'utf8' }).trim();
let CLASS = '';
test.afterAll(() => {
  if (CLASS) { try { run('scripts/staging-test-class.mjs', 'delete', CLASS); } catch { console.error('Could not delete ' + CLASS); } }
  try { run('scripts/staging-test-boys.mjs', 'delete', '--prefix', 'myfilesmany'); } catch { console.error('Could not delete the boy'); }
});

test(`My files with ${FILES} saved files: nothing overlaps at any window size`, async ({ browser }) => {
  run('scripts/staging-test-boys.mjs', 'create', '1', '--prefix', 'myfilesmany');
  const boy = JSON.parse(fs.readFileSync(BOYS_FILE, 'utf8')).boys[0];
  CLASS = run('scripts/staging-test-class.mjs', 'create', '--name', 'myfiles-many', '--student', boy.id).split(/\s+/).pop()!;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await page.locator('#studentNameInput').fill(boy.name);
  await page.locator('#classPinInput').fill(boy.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 60000 });
  if (await pick.isVisible()) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  await page.goto(SITE + '/class-pointer-prototype/my-files.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('header h1')).toContainText('My files', { timeout: 45000 });
  await page.waitForFunction(() => !!(window as any).FTTSavedWork?.store?.saveBoard, null, { timeout: 45000 });
  // Save many whiteboards, some with very long names, through the page's own saving code (the boy's own storage only).
  const saved = await page.evaluate(async (n) => {
    const store = (window as any).FTTSavedWork.store;
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const name = i % 5 === 0 ? 'A very long whiteboard name about the parsha of the week number ' + i + ' with many extra words' : 'Whiteboard ' + i;
      try { await store.saveBoard({ id: undefined, name, data: { pages: [{ strokes: [] }] }, subject: i % 3 ? 'Chumash' : 'Gemara' }); ok++; } catch (e) { /* counted below */ }
    }
    return ok;
  }, FILES);
  expect(saved, 'the boy saved most of the files').toBeGreaterThanOrEqual(FILES - 3);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.getByText(/Whiteboard \d+/).count(), { timeout: 60000 }).toBeGreaterThan(20);
  // Let the lesson note and Share My Screen button appear, as they do while a teacher is looking.
  await page.evaluate(() => (window as any).ClassPointerLiveMirrorStudent?.ask?.('light', () => undefined));
  await page.waitForTimeout(1500);
  const problems = await overlapsAtEverySize(page);
  await page.screenshot({ path: path.join('staging-results', 'my-files-many.png') });
  expect(problems, 'Things overlap on My files:\n  ' + problems.join('\n  ')).toEqual([]);
  await ctx.close();
});
