import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult, watchPage, type PageWatch } from './staging-common';

// "Show boys their Chayus level" (#1645), on two temporary fictional classes with the same boy in both:
// default shows levels; the teacher turns one class off and his open pages hide the level while the meter keeps
// counting; the other class is unchanged; turning it back on shows the levels again. Run on GitHub.
const SITE = String(process.env.FTT_CHLV_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_CHLV_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_CHLV_SHOTS || path.join('staging-results', 'chlv-shots');
const CLASS = String(process.env.FTT_CHLV_CLASS || ''), CLASS2 = String(process.env.FTT_CHLV_CLASS2 || '');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const boy = credentials?.studentAccounts.find(a => a.name === 'Test Student A1');
test.skip(!SITE || !CLASS.startsWith('TEST-') || !CLASS2.startsWith('TEST-') || !teacher || !boy, 'NOT VERIFIED: run on GitHub (Staging browser tests).');
test.setTimeout(8 * 60 * 1000);

const ET = '/davening_student_app_et/index.html', WT = '/davening_student_app_wt/index.html', ALONE = '/chayus-meter/index.html';
const contexts: BrowserContext[] = [], watches: PageWatch[] = [];
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png'), fullPage: true }); };
async function newPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(ctx);
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const a = new AudioContext(); await a.resume();
      const osc = a.createOscillator(), gain = a.createGain(), dest = a.createMediaStreamDestination();
      osc.frequency.value = 220; gain.gain.value = 0; osc.connect(gain); gain.connect(dest); osc.start();
      let tick = 0; setInterval(() => { gain.gain.value = (tick++ % 5 === 4) ? 0 : 0.1; }, 100);
      return dest.stream;
    };
  });
  watches.push(await watchPage(page));
  return page;
}
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  for (const w of watches) expect(w.productionRequests, 'requests to production').toEqual([]);
});

async function signInBoy(page: Page, classId: string) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#studentNameInput').fill(boy!.name);
  await page.locator('#classPinInput').fill(boy!.passcode);
  await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + classId.slice(5), exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
const open = (page: Page, p: string) => page.goto(SITE + p, { waitUntil: 'domcontentloaded' });
const LEVEL = ['#chayusLevelName', '#chayusPoints', '#chayusLevelNext'];
async function levelsShown(page: Page) {
  for (const id of LEVEL) await expect(page.locator(id)).toBeVisible({ timeout: 45000 });
}
async function levelsHidden(page: Page) {
  await expect(page.locator('html')).toHaveClass(/chayus-levels-off/, { timeout: 45000 });
  for (const id of [...LEVEL, '.chayus-level-bar', '#chayusCelebrate']) await expect(page.locator(id)).toBeHidden();
  for (const el of await page.locator('.chayus-level-copy').all()) await expect(el).toBeHidden();
  // No level, level countdown or point count anywhere in what he can read.
  expect(await page.locator('.chayus-panel').innerText()).not.toMatch(/Level \d|points today|to go until/i);
  // The microphone, its status and the privacy notice stay.
  for (const id of ['#chayusStatus', '#chayusControls button', '.chayus-privacy', '#chayusCircle']) await expect(page.locator(id).first()).toBeVisible();
}
const saved = (page: Page) => page.evaluate(async () => { const r = await (window as any).ChayusPoints.status(); return r && r.ok ? Number(r.countedSeconds) : -1; });
async function teacherBox(page: Page, classId: string) {
  await open(page, '/chayus-meter/teacher.html?class=' + encodeURIComponent(classId));
  const box = page.locator('#showLevels');
  await expect(box).toBeEnabled({ timeout: 60000 });
  return box;
}

test('one class hides levels, the other class and the saved time are unchanged', async ({ browser }) => {
  const t = await newPage(browser);
  await signInAdult(t, teacher!, SITE);
  const s = await newPage(browser);
  await signInBoy(s, CLASS);
  await open(s, ET);
  await expect(s.locator('body')).toHaveClass(/role-student/, { timeout: 45000 });
  await levelsShown(s);
  await shot(s, 'default-et-levels-shown');
  const before = await saved(s);
  expect(before).toBeGreaterThanOrEqual(0);

  const box = await teacherBox(t, CLASS);
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(t.locator('#showLevelsNote')).toContainText('Off:');
  await shot(t, 'teacher-turned-off');

  await levelsHidden(s); // his open page follows without a reload
  expect(await saved(s)).toBe(before);
  await s.getByRole('button', { name: /Turn on My Chayus Meter/ }).click();
  await expect(s.locator('#chayusCircle')).toHaveAttribute('data-state', 'on', { timeout: 45000 });
  await expect.poll(() => saved(s), { timeout: 120000, intervals: [5000] }).toBeGreaterThan(before);
  await shot(s, 'et-hidden-meter-on');
  await levelsHidden(s);
  await s.getByRole('button', { name: 'Turn microphone off' }).click();
  const after = await saved(s);
  for (const [p, name] of [[WT, 'wt-hidden'], [ALONE, 'standalone-hidden'], [ET, 'et-hidden-after-reload']]) {
    await open(s, p); await levelsHidden(s); await shot(s, name);
  }

  // The same boy signed in to his other class sees levels, and that class's box is still ticked.
  await expect(await teacherBox(t, CLASS2)).toBeChecked();
  const other = await newPage(browser);
  await signInBoy(other, CLASS2);
  await open(other, ET); await levelsShown(other); await shot(other, 'second-class-levels-shown');

  const again = await teacherBox(t, CLASS);
  await expect(again).not.toBeChecked();
  await again.check();
  await expect(t.locator('#showLevelsNote')).toContainText('On:');
  await levelsShown(s);
  expect(await saved(s)).toBeGreaterThanOrEqual(after);
  await shot(s, 'turned-back-on');
});
