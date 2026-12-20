import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Screenshots for the teachers' guide "How to open and close sols.tools for your boys" (owner, 20 Dec 2026). Not a check of
// behaviour beyond what the guide shows: it takes the pictures as the fictional teacher (teacher.alef) on this run's own temporary
// class, and writes where each thing is (boxes.json) so the guide can point at it with arrows.
// The new lock is switched on ONLY for this run's fictional class (oneLockSwitch/testClasses/<TEST-...>), so the page shows what
// teachers will see once it is on. Everything is removed afterwards. Staging only, fictional accounts only.
const SITE = String(process.env.FTT_GUIDE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_GUIDE_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_GUIDE_SHOTS || path.join('staging-results', 'guide-shots');
const CLASS = String(process.env.FTT_GUIDE_CLASS || '');
const TOKEN = String(process.env.ACCESS_TOKEN || '');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const WS = 'b3-2026';
const SWITCH = `b3Games/workspaces/${WS}/oneLockSwitch/testClasses/${CLASS}`;
const REC = `b3Games/workspaces/${WS}/oneLock/${CLASS}`;
const SCHED = `multiplayerCenter/workspaces/${WS}/classes/${CLASS}/schedule`;
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS.startsWith('TEST-') || !TOKEN || !teacher, 'NOT VERIFIED: run on GitHub (Staging browser tests) with the preview address.');
test.setTimeout(8 * 60 * 1000);

const rest = (p: string, init?: RequestInit) => fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(TOKEN)}`, init);
const put = async (p: string, v: unknown) => expect((await rest(p, { method: 'PUT', body: JSON.stringify(v) })).ok).toBe(true);
const clear = async () => { if (TOKEN && CLASS.startsWith('TEST-')) for (const p of [SWITCH, REC, SCHED]) await rest(p, { method: 'DELETE' }); };
const contexts: BrowserContext[] = [];
test.beforeAll(clear);
test.afterAll(async () => { await clear(); for (const c of contexts.splice(0)) await c.close().catch(() => undefined); });

const nyNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { day: String(p.weekday).toLowerCase().slice(0, 3), minute: Number(p.hour) * 60 + Number(p.minute) };
};
const hhmm = (m: number) => { m = Math.max(0, Math.min(1439, m)); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

const boxes: Record<string, Record<string, { x: number; y: number; width: number; height: number } | null>> = {};
async function shot(page: Page, name: string, marks: Record<string, string>) {
  boxes[name] = {};
  for (const [key, sel] of Object.entries(marks)) boxes[name][key] = await page.locator(sel).first().boundingBox().catch(() => null);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
  fs.writeFileSync(path.join(SHOTS, 'boxes.json'), JSON.stringify(boxes, null, 2));
}

test('pictures for the teachers\' guide', async ({ browser }) => {
  // A class time running now, so the page says "until your class ends"; the new lock on for this fictional class only.
  const now = nyNow();
  await put(SCHED, { days: { [now.day]: { a: { start: hhmm(now.minute - 10), end: hhmm(now.minute + 50) } } } });
  await put(SWITCH, { on: true, at: Date.now(), by: 'Guide pictures' });

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.dismiss().catch(() => undefined));
  await signInAdult(page, teacher!, SITE);

  // 1. Teacher Home: the link in the sidebar, and the ⚡ button in the top bar.
  await page.goto(`${SITE}/teacher-home.html?class=${encodeURIComponent(CLASS)}`, { waitUntil: 'domcontentloaded' });
  const gate = page.locator('#b3ClassGate');
  for (let i = 0; i < 16; i++) {
    if (await gate.isVisible().catch(() => false)) {
      await gate.locator('select').selectOption(CLASS);
      await gate.getByRole('button', { name: 'Open this class' }).click();
      await gate.waitFor({ state: 'detached', timeout: 30000 });
      i = 8;
    }
    await page.waitForTimeout(500);
  }
  const link = page.locator('#thSide [data-side]').first();
  await expect(link).toContainText("What's open, when", { timeout: 45000 });
  const bolt = page.locator('#fttTeacherQuickLock, #fttHomeBoysBtn').filter({ hasText: '⚡' }).first();
  await expect(bolt).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot(page, '1-teacher-home', { link: '#thSide [data-side]', bolt: '#fttTeacherQuickLock:visible, #fttHomeBoysBtn:visible' });
  // The ⚡ button opens the same page in a window.
  await bolt.click();
  await expect(page.getByText("⚡ What's open, when").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(3000);
  await shot(page, '1b-bolt-opens-the-page', {});
  await page.keyboard.press('Escape');

  // 2. The page: everything closed (red).
  await page.goto(`${SITE}/one-lock.html?class=${encodeURIComponent(CLASS)}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#bannerTitle')).toHaveText('The site is CLOSED for your boys right now', { timeout: 60000 });
  await expect(page.locator('#bannerPreview')).toBeHidden();
  await shot(page, '2-closed', { banner: '#banner', rows: '#rows', recess: '#rows [data-cat=recess]', some: '#pickOne' });

  // 3. One tap opens Recess games (green).
  await page.locator('#rows [data-cat=recess]').click();
  await expect(page.locator('#rows [data-cat=recess]')).toHaveAttribute('data-state', 'open', { timeout: 60000 });
  await expect(page.locator('#bannerTitle')).toHaveText('The site is OPEN for your boys right now');
  await page.waitForTimeout(800);
  await shot(page, '3-open', { banner: '#banner', recess: '#rows [data-cat=recess]', status: '#status' });

  // 4. Tap again: closed.
  await page.locator('#rows [data-cat=recess]').click();
  await expect(page.locator('#rows [data-cat=recess]')).toHaveAttribute('data-state', 'closed', { timeout: 60000 });
  await expect(page.locator('#bannerTitle')).toHaveText('The site is CLOSED for your boys right now');
  await page.waitForTimeout(800);
  await shot(page, '4-closed-again', { banner: '#banner', recess: '#rows [data-cat=recess]', status: '#status' });

  // 5. One game for some boys.
  await page.getByRole('button', { name: 'Open one game for some boys…' }).click();
  await page.locator('#oneCats').getByRole('tab', { name: 'Recess games' }).click();
  await page.locator('#oneItems').getByRole('button', { name: 'Checkers', exact: true }).click();
  await expect(page.locator('#oneBoys .chip').first()).toBeVisible({ timeout: 30000 });
  await page.locator('#oneBoys .chip').first().click();
  await page.waitForTimeout(500);
  await shot(page, '5-some-boys', { game: '#oneItems [aria-pressed=true]', boy: '#oneBoys [aria-pressed=true]', go: '#oneGo button' });
  await page.locator('#oneGo').getByRole('button', { name: 'Cancel' }).click();
});
