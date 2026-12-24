import { test, expect, type Page } from '@playwright/test';
import { wire, BASE } from './helpers/synthetic-site';

// Owner, 24 Dec 2026: "← Back" really goes to the page before, on the real pages, one after another. Synthetic and local.
test.skip(({ browserName }) => browserName !== 'chromium', 'The history API used here is Chrome\'s; the fallback has its own unit test');
const PAIRS = [['word-bank/index.html', 'gematria/index.html'], ['gematria/index.html', 'word-bank/index.html'], ['whats-new/index.html', 'class-reports/index.html'], ['chazara-cycle/index.html', 'shorashim/revamp/index.html'], ['class-reports/index.html', 'class-activities/teacher.html']];
const open = async (page: Page, rel: string) => { await page.goto(`${BASE}/${rel}`, { waitUntil: 'domcontentloaded' }); await expect(page.locator('#b3NavBack')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(3000); };
for (const [first, second] of PAIRS) test(`Back on ${second} goes to ${first}`, async ({ context }) => {
  test.setTimeout(90_000);
  await wire(context, 'teacher');
  const page = await context.newPage(), went: string[] = [];
  page.on('framenavigated', f => { if (f === page.mainFrame()) went.push(f.url().replace(BASE, '')); });
  await open(page, first); await open(page, second);
  const before = await page.evaluate(() => ({ list: (window as any).navigation.entries().map((e: any) => e.url), locked: sessionStorage.getItem('b3NavLocked') }));
  await page.locator('#b3NavBack').click(); await page.waitForTimeout(4000);
  expect(new URL(page.url()).pathname, JSON.stringify({ went, before })).toBe('/' + first);
});

for (const width of [375, 640, 900, 1024]) test(`teacher bar ${width}px wide: Back and Home are in the bar and on the screen`, async ({ context }) => {
  test.setTimeout(60_000);
  await wire(context, 'teacher');
  const page = await context.newPage(); await page.setViewportSize({ width, height: 800 });
  await open(page, 'class-activities/teacher.html');
  await expect(page.locator('#fttTeacherQuickStrip #b3BackNav')).toBeVisible();
  const at = await page.evaluate(() => { const n = document.getElementById('b3BackNav')!.getBoundingClientRect(), p = document.getElementById('fttTeacherQuickBar')!.getBoundingClientRect();
    return { scroll: scrollY, left: n.left, right: n.right, top: n.top, clash: !(n.right <= p.left || n.bottom <= p.top || p.bottom <= n.top) }; });
  expect(at.scroll).toBe(0); expect(at.top).toBeGreaterThanOrEqual(0); expect(at.left).toBeGreaterThanOrEqual(0); expect(at.right).toBeLessThanOrEqual(width); expect(at.clash).toBe(false);
  if (process.env.FTT_NAV_SHOTS) await page.screenshot({ path: `${process.env.FTT_NAV_SHOTS}/bar-${width}.png` });
});
