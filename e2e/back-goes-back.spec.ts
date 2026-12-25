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

// Class Pointer tidies its old header link away. On a slow load the shared pair is there first, and Home went with it (found on staging, 24 Dec 2026).
for (const [size, width, height] of [['laptop', 1366, 768], ['phone', 390, 844]] as const) test(`Class Pointer keeps Home when its own bar comes late, also in a live lesson (${size})`, async ({ context }) => {
  await wire(context, 'teacher');
  let let_go = () => {}; const held = new Promise<void>(r => { let_go = r; });
  await context.route(/teacher-dashboard\.js/, async route => { await held; await route.fallback(); });
  const page = await context.newPage(); await page.setViewportSize({ width, height });
  await page.goto(BASE + '/class-pointer-prototype/classroom.html?class=et&dashboard=teacher', { waitUntil: 'commit' });
  // Deferred scripts wait for the held one, so the pair is put in the old header by hand, as it is on a slow load.
  await page.waitForFunction(() => !!document.querySelector('header'));
  await page.evaluate(() => { const a = document.createElement('a'); a.id = 'early'; a.className = 'b3-nav-btn'; a.href = '../teacher-home.html'; a.textContent = 'Home'; document.querySelector('header')!.prepend(a); });
  let_go();
  await expect(page.locator('.cp-topbar')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => { const a = document.getElementById('early'); return a ? { hiddenBox: !!a.closest('.cp-topbar-holder'), oldLink: a.classList.contains('cp-topbar-back') } : 'gone'; })).toEqual({ hiddenBox: false, oldLink: false });
  await page.evaluate(() => { document.getElementById('early')!.remove(); document.body.classList.add('cp-is-live'); });
  await expect(page.locator('.cp-topbar #b3NavBack')).toBeVisible({ timeout: 15_000 }); await expect(page.locator('.cp-topbar #b3NavHome')).toBeVisible();
});
