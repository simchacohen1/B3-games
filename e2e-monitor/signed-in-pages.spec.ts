import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openHomeSignedOut } from './helpers';

// Opens the pages boys use most, signed in as the FICTIONAL test student (see test-student.spec.ts), through both web
// addresses, and checks that each really settles: no "Loading…" screen left on top, no hidden page, no reload or redirect loop.
// The read-only guard (fixtures.ts) stops every save. A page that is locked for the Testing class may say so: that is a
// teacher's setting, not a fault. The passcode must never appear in the report: no recorded "fill", and traces are off.
const NAME = process.env.FTT_TEST_STUDENT_NAME || '';
const PASSCODE = process.env.FTT_TEST_STUDENT_PASSCODE || '';
test.use({ trace: 'off', video: 'off' });

const PAGES = [
  ['home', ''], ['arcade', 'multiplayer/index.html'], ['tag game', 'multiplayer/playground.html'],
  ['class activities', 'class-activities/index.html'], ['posuk practice', 'record_pesukim/student.html'], ['game show', 'game-show/player.html'],
];

async function signIn(page: Page) {
  await openHomeSignedOut(page);
  await page.locator('#studentNameInput').fill(NAME);
  await page.evaluate(value => {
    const box = document.getElementById('classPinInput') as HTMLInputElement;
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    (document.getElementById('studentSignInBtn') as HTMLButtonElement).click();
  }, PASSCODE);
  await page.locator('#gamesArea').waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
  await page.locator('#classPinInput').evaluate((box: HTMLInputElement) => { box.value = ''; }).catch(() => {});
  await expect(page.locator('#gamesArea'), 'the tool map should open after sign-in').toBeVisible({ timeout: 1_000 });
}

test.describe('Signed-in pages settle', () => {
  test.skip(!NAME || !PASSCODE, 'No test student secrets set; signed-in checks are off.');
  test.describe.configure({ retries: 0, mode: 'parallel' });

  for (const host of ['https://sols.tools', 'https://funtorahtools.com']) {
    test(`through ${new URL(host).hostname}`, async ({ page }) => {
      test.setTimeout(300_000);
      await signIn(page);
      for (const [name, path] of PAGES) {
        await test.step(name, async () => {
          const opened: string[] = [], errors: string[] = [];
          const onNav = (frame: any) => { if (frame === page.mainFrame()) opened.push(new URL(frame.url()).pathname); };
          const onError = (error: Error) => errors.push(error.message.slice(0, 160));
          page.on('framenavigated', onNav); page.on('pageerror', onError);
          const response = await page.goto(`${host}/${path}`, { waitUntil: 'load', timeout: 60_000 });
          await page.waitForTimeout(9_000);
          const now = await page.evaluate(() => ({
            address: location.origin + location.pathname,
            loadingScreen: !!document.getElementById('b3-slow-load'), feature: !!(window as any).B3SlowLoad,
            hiddenByGate: !!document.getElementById('b3-gate-hide-style'), retries: sessionStorage.getItem('b3SlowLoadTries'),
            text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140),
          }));
          page.off('framenavigated', onNav); page.off('pageerror', onError);
          console.log('LIVE ' + JSON.stringify({ via: host, name, status: response?.status(), opened, ...now, errors }));
          await page.screenshot({ path: `monitor-results/signed-in/${new URL(host).hostname}-${name.replace(/ /g, '-')}.png` });
          expect.soft(response?.status(), name).toBe(200);
          expect.soft(now.address.startsWith('https://sols.tools/'), `${name} ends on sols.tools`).toBe(true);
          expect.soft(now.loadingScreen, `${name}: the Loading screen is gone`).toBe(false);
          expect.soft(now.hiddenByGate, `${name}: the page is not left hidden`).toBe(false);
          expect.soft(now.retries, `${name}: it did not have to retry`).toBeNull();
          expect.soft(opened.length, `${name}: no reload or redirect loop (${opened.join(' > ')})`).toBeLessThanOrEqual(3);
          expect.soft(now.text, `${name} shows something`).not.toBe('');
          expect.soft(errors, `${name}: script errors`).toEqual([]);
        });
      }
    });
  }
});
