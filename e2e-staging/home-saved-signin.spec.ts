import { test, expect, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInStudent } from './staging-common';

// Home page stuck on "Loading…" for boys who are already signed in (bug reports of 14-15 Dec 2026).
// One fictional staging boy: a normal return to Home uses ONE sign-in call; a slow connection says so; no connection shows
// "Can't reach the server" with Try again, and he gets in without typing his passcode again.
//   FTT_HOMELOADING_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app
const SITE = String(process.env.FTT_HOMELOADING_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HOMELOADING_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_HOMELOADING_SHOTS || path.join('staging-results', 'home-loading-shots');
fs.mkdirSync(SHOTS, { recursive: true });
test.skip(!SITE, 'Needs FTT_HOMELOADING_PREVIEW.');
const AUTH = /\/funTorahStudentAuth$/;
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

test('a signed-in boy comes back to Home: one call, a slow message, and a retry', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const boy = loadCredentials()?.studentAccounts?.[0];
  test.skip(!boy, 'No staging student credentials.');
  await signInStudent(page, boy!, SITE);
  const bar = page.locator('#studentBar'), msg = page.locator('#loginMsg'), form = page.locator('#studentNameInput');

  let calls = 0;
  page.on('request', r => { if (AUTH.test(r.url()) && r.method() === 'POST') calls++; });
  const started = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(bar).toBeVisible({ timeout: 30000 });
  console.log('Back on Home after ' + (Date.now() - started) + ' ms, sign-in calls: ' + calls);
  expect(calls).toBe(1);
  await shot(page, '1-back-on-home');

  const slow = async (route: Route) => { await new Promise(r => setTimeout(r, 9000)); await route.continue().catch(() => undefined); };
  await page.route(AUTH, slow);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(msg).toContainText('Your internet is slow', { timeout: 15000 });
  await expect(form).toBeHidden();
  await shot(page, '2-slow-internet-message');
  await expect(bar).toBeVisible({ timeout: 40000 });
  await page.unroute(AUTH, slow);

  const block = (route: Route) => route.abort('connectionrefused');
  await page.route(AUTH, block);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loginCard h2')).toHaveText("Can't reach the server", { timeout: 20000 });
  await expect(page.locator('#restoreRetryBtn')).toBeVisible();
  await expect(form).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
  await shot(page, '3-cannot-reach-server');
  await page.unroute(AUTH, block);
  await page.locator('#restoreRetryBtn').click();
  await expect(bar).toBeVisible({ timeout: 40000 });
  await expect(form).toBeHidden();
  await shot(page, '4-in-after-try-again');
});
