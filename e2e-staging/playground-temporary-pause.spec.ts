import { test, expect } from '@playwright/test';
import { expectStagingIsolation } from './staging-common';

const SITE = String(process.env.FTT_PGPAUSE_PREVIEW || '').replace(/\/$/, '');

test('both direct Playground links show the pause; modes reopen at Monday 8 a.m. Eastern', async ({ page }, testInfo) => {
  expect(SITE).toMatch(/^https:\/\/fun-torah-tools-staging--[a-z0-9-]+\.web\.app$/);
  await page.clock.setFixedTime(new Date('2026-12-21T12:59:59Z'));
  for (const game of ['tag', 'manhunt']) {
    await page.goto(SITE + '/multiplayer/playground.html?game=' + game);
    await expectStagingIsolation(page);
    await expect(page.locator('#pgTemporaryPause')).toBeVisible();
    await expect(page.locator('button[data-mode=tag]')).toBeDisabled();
    await expect(page.locator('button[data-mode=manhunt]')).toBeDisabled();
    await expect(page.locator('button[data-mode=reverse]')).toBeEnabled();
    await expect(page.locator('#pgCreate')).toBeDisabled();
  }
  await page.screenshot({ path: testInfo.outputPath('playground-pause.png') });
  await page.clock.setFixedTime(new Date('2026-12-21T13:00:00Z'));
  await expect(page.locator('#pgTemporaryPause')).toBeHidden();
  await expect(page.locator('button[data-mode=tag]')).toBeEnabled();
  await expect(page.locator('button[data-mode=manhunt]')).toBeEnabled();
});
