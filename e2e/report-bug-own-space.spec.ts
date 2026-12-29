import { test, expect, type Page } from '@playwright/test';
import { wire, BASE } from './helpers/synthetic-site';

// "Report a bug" and "Suggest an idea" must not sit on a game or a worksheet (28 Dec 2026): on a phone they covered a game's Left / Jump / Right.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
const box = async (page: Page) => (await page.locator('#b3-report-bug-root').boundingBox())!;
const asStudent = (context: any) => context.addInitScript(() => {
  const fb = (window as any).firebase, user = fb?.auth?.().currentUser;
  if (user) user.getIdTokenResult = async () => ({ token: 't', claims: { b3StudentRole: 'student' } });
});

test('a Class Activity: the buttons are in the top bar, never on the activity, at every window size', async ({ context }, info) => {
  await wire(context, 'student'); await asStudent(context);
  const page = await context.newPage();
  for (const [w, h] of [[1366, 768], [1024, 768], [390, 740]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(BASE + '/class-activities/view.html?id=ad_x', { waitUntil: 'load' });
    await expect(page.locator('#b3-report-bug-root')).toBeVisible();
    await expect(page.locator('#b3-report-bug-root .b3rb-idea')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1200);
    const b = await box(page), bar = (await page.locator('header.bar').boundingBox())!;
    expect(b.y, `${w}: inside the bar`).toBeGreaterThanOrEqual(bar.y);
    expect(b.y + b.height, `${w}: above the activity`).toBeLessThanOrEqual(bar.y + bar.height);
    const hits = await page.evaluate(r => (Array.from(document.querySelectorAll('header.bar button, header.bar a, header.bar .name, header.bar .note')) as HTMLElement[])
      .map(e => ({ t: e.textContent, q: e.getBoundingClientRect() })).filter(({ q }) => q.width && q.left < r.x + r.width && q.right > r.x && q.top < r.y + r.height && q.bottom > r.y).map(x => x.t), b);
    expect(hits, `${w}: on nothing in the bar`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${w}: no sideways scrolling`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`activity-${w}.png`) });
  }
});

test('a phone: a game or a card in the page is left alone when there is room beside it, and the button never disappears', async ({ context }) => {
  await wire(context, 'student'); await asStudent(context);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto(BASE + '/e2e/fixtures/report-bug-page.html', { waitUntil: 'load' });
  const layout = (html: string) => page.evaluate(html => { for (const n of Array.from(document.body.children)) if (n.id !== 'b3-report-bug-root' && n.tagName !== 'SCRIPT') n.remove(); const d = document.createElement('div'); d.innerHTML = html; document.body.style.margin = '0'; document.body.append(d); window.dispatchEvent(new Event('resize')); }, html);
  await layout('<div style="height:60px"></div><iframe id="g" style="display:block;border:0;width:390px;height:680px" srcdoc="<button>Left</button>"></iframe>');
  await page.waitForTimeout(1200);
  expect((await box(page)).y + (await box(page)).height, 'above the game').toBeLessThanOrEqual(60);
  await layout('<div style="height:640px"></div><div id="g" style="height:300px;margin:0 16px;border-top:8px solid green;background:#fff"></div>');
  await page.waitForTimeout(1200);
  const b = await box(page), g = (await page.locator('#g').boundingBox())!;
  expect(b.y + b.height <= g.y || (b.y >= g.y && b.x >= g.x && b.x + b.width <= g.x + g.width), 'not on the edge of the card').toBe(true);
  // Room beside the game for one small button only: a boy still gets both.
  await layout('<iframe style="display:block;border:0;margin-left:50px;width:340px;height:740px" srcdoc="x"></iframe>');
  await page.waitForTimeout(1200);
  await expect(page.locator('#b3-report-bug-root .b3rb-idea')).toBeVisible();
  await layout('<iframe style="display:block;border:0;width:390px;height:740px" srcdoc="x"></iframe>');
  await page.waitForTimeout(1200);
  await expect(page.locator('#b3-report-bug-root')).toBeVisible();
});
