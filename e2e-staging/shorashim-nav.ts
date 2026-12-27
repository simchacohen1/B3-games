import { expect, type Page } from '@playwright/test';

/* Shorashim home since the guided redesign (owner 2026-12-26): one Continue Learning button. The level card, the games, rewards, friends,
   speed run, My Words Wall and "Test my level again" are on the More screen. Opens it from home; does nothing when it is already open. */
export async function openMore(p: Page) {
  if (await p.locator('#v-more').isVisible()) return;
  await p.locator('#moreActs').click(); await expect(p.locator('#v-more')).toBeVisible();
}
