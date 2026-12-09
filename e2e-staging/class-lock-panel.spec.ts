import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// The simple 🔒 panel (class-lock-panel.html): shows a SCHEDULED lock, lets the teacher unlock now / lock now / follow the
// schedule, and open a single item (Prize Store / Student Rewards) during the lock. Staging only, fictional owner account.
// Runs on staging class "wt" site settings; the original wt settings are put back at the end, also on failure.
// FTT_LOCKPANEL_PREVIEW = preview address (the Actions workflow passes it); FTT_STAGING_CREDENTIALS_* = fictional accounts.
const SITE = String(process.env.FTT_LOCKPANEL_PREVIEW || process.env.FTT_STAGING_SITE || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('Use a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_LOCKPANEL_SHOTS || path.join('staging-results', 'class-lock-panel-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const owner = credentials?.adultAccounts.find(a => a.role === 'owner');
test.skip(!SITE || !owner, 'NOT VERIFIED: needs a staging preview address and the fictional credentials');
test.setTimeout(4 * 60 * 1000);

const CLASS = 'wt';
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const stateBox = (p: Page) => p.locator('#state');

async function readWt(page: Page) {
  return page.evaluate(async cls => {
    const s = await (window as any).B3SiteSettings.readOnce();
    return { access: s.classAccess[cls], locked: s.classLockedGameOverride?.[cls] || '', until: s.classLockedGameOverrideUntil?.[cls] || {} };
  }, CLASS);
}

test('scheduled lock: unlock now, lock now, follow schedule, open Prize Store alone', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  await signInAdult(page, owner!, SITE);
  await page.goto(`${SITE}/class-lock-panel.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app')).toBeVisible({ timeout: 60000 });
  const original = await readWt(page);
  try {
    // Put wt in a scheduled lock that covers right now (every day, a window around the current New York time).
    await page.evaluate(async cls => {
      const api = (window as any).B3SiteSettings;
      const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      const m = Number(p.find(x => x.type === 'hour')!.value) * 60 + Number(p.find(x => x.type === 'minute')!.value);
      const t = (x: number) => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
      const start = Math.max(0, m - 5), end = Math.min(23 * 60 + 59, m + 120);
      const windows: Record<string, { start: string; end: string }[]> = {};
      ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach(d => { windows[d] = [{ start: t(start), end: t(end) }]; });
      await api.updateClassLockWindows(cls, windows);
      await api.updateClassMode(cls, 'auto');
      await api.setClassLockedGame(cls, 'student-rewards', false);
    }, CLASS);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(stateBox(page)).toContainText('Locked by the schedule', { timeout: 45000 });
    await shot(page, 'scheduled-lock-shown-with-end-time');

    // Unlock now (15 min) beats the scheduled lock.
    await page.locator('#unlock15').click();
    await expect(stateBox(page)).toContainText('Open until', { timeout: 30000 });
    const timed = await readWt(page);
    expect(Number(timed.access.openUntil)).toBeGreaterThan(Date.now());
    expect(await page.evaluate(cls => { const a = (window as any).B3SiteSettings; return a.readOnce().then((s: any) => a.isClassOpen(s, cls)); }, CLASS)).toBe(true);
    await shot(page, 'unlocked-15-minutes-during-scheduled-lock');

    // Back to the schedule: locked again.
    await page.locator('#followSchedule').click();
    await expect(stateBox(page)).toContainText('Locked by the schedule', { timeout: 30000 });

    // Open just the Prize Store / Student Rewards while the class stays locked.
    const row = page.locator('[data-item="student-rewards"]');
    await row.getByRole('button', { name: 'Open' }).click();
    await expect(row).toContainText('Open until', { timeout: 30000 });
    await expect(stateBox(page)).toContainText('Locked by the schedule');
    const starred = await readWt(page);
    expect(starred.locked.split(',')).toContain('student-rewards');
    expect(await page.evaluate(cls => { const a = (window as any).B3SiteSettings; return a.readOnce().then((s: any) => a.isClassOpen(s, cls)); }, CLASS)).toBe(false);
    await shot(page, 'only-prize-store-open-class-still-locked');
    await row.getByRole('button', { name: 'Close' }).click();
    await expect(row).not.toContainText('Open until', { timeout: 30000 });

    // Lock now.
    await page.locator('#lockNow').click();
    await expect(stateBox(page)).toContainText('Locked', { timeout: 30000 });
    expect((await readWt(page)).access.mode).toBe('locked');
    await shot(page, 'lock-now');
    await expect(page.locator('#fullLink')).toBeVisible();

    // The 🔒 in the teacher bar opens this panel (not the old Class Access page).
    await page.goto(`${SITE}/teacher-home.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    const lock = page.locator('#fttTeacherQuickLock');
    await expect(lock).toBeVisible({ timeout: 60000 });
    await lock.click();
    await expect(page.locator('iframe[title="Class Access"]')).toHaveAttribute('src', /class-lock-panel\.html/, { timeout: 30000 });
    await shot(page, 'teacher-bar-lock-opens-simple-panel');
  } finally {
    const cleaner = await ctx.newPage();
    await cleaner.goto(`${SITE}/class-lock-panel.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await cleaner.waitForFunction(() => !!(window as any).B3SiteSettings && !!(window as any).firebase?.auth?.().currentUser, null, { timeout: 60000 }).catch(() => undefined);
    await cleaner.evaluate(async o => {
      const api = (window as any).B3SiteSettings;
      await api.updateClassLockWindows('wt', o.access.lockWindows);
      await api.updateClassMode('wt', o.access.mode || 'auto');
      await api.setClassLockedGame('wt', 'student-rewards', false);
    }, original).catch(() => undefined);
    await ctx.close();
  }
});
