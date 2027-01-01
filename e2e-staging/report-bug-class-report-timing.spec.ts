import { test, expect, type Page } from '@playwright/test';
import { teacher, credentials, shooter, VIEW } from './posuk-smaller-common';
import { signInAdult } from './staging-common';
import { overlapsAtEverySize, OVERLAP_SIZES } from '../e2e/helpers/overlap-detector';

// Issue 1675: "Report a bug" on the text of the teacher's Posuk Practice Class Report after the window changes size. The button looks for a free
// spot again a moment after every change, so this measures HOW LONG it covers text: a flash is not the fault, staying there is.
// Reads only: the run's own temporary class and the fictional Test Teacher Alef. Staging only.
const SITE = (process.env.FTT_BUGTIME_SITE || '').replace(/\/$/, ''), CLASS = process.env.FTT_BUGTIME_CLASS || '';
const shot = shooter(process.env.FTT_BUGTIME_SHOTS || '');
const TOO_LONG = 1000;
test.skip(!SITE || !/^TEST-[A-Z0-9-]+$/.test(CLASS) || !credentials, 'NOT VERIFIED: the run\'s own class and the fictional credentials are required');
test.setTimeout(4 * 60 * 1000);

// Looks at every frame. Only text that is really under the button counts (elementsFromPoint), not a hidden or scrolled-away line.
const watch = (page: Page) => page.evaluate(() => {
  const w = window as any; w.__eps = []; let from = 0, info = '';
  const hitNow = () => {
    const r = document.getElementById('b3-report-bug-root'), area = document.querySelector('.cr'); if (!r || !area || r.style.display === 'none') return '';
    const b = r.getBoundingClientRect(), it = document.createTreeWalker(area, NodeFilter.SHOW_TEXT), g = document.createRange(); let n: Node | null;
    while ((n = it.nextNode())) {
      if (!n.nodeValue!.trim()) continue; g.selectNodeContents(n);
      for (const q of Array.from(g.getClientRects())) {
        const l = Math.max(b.left, q.left), t = Math.max(b.top, q.top), x = Math.min(b.right, q.right) - l, y = Math.min(b.bottom, q.bottom) - t;
        if (x > 2 && y > 2 && document.elementsFromPoint(l + x / 2, t + y / 2).includes(n.parentElement!)) return `${innerWidth}x${innerHeight}, button at ${Math.round(b.left)},${Math.round(b.top)} on "${n.nodeValue!.trim().slice(0, 40)}"`;
      }
    }
    return '';
  };
  const tick = () => {
    const hit = hitNow(), t = performance.now();
    if (hit && !from) { from = t; info = hit; }
    if (!hit && from) { w.__eps.push({ ms: Math.round(t - from), info }); from = 0; }
    w.__still = from ? { ms: Math.round(t - from), info } : null; requestAnimationFrame(tick);
  };
  tick();
});

for (const settled of [true, false]) test('Class Report: "Report a bug" never stays on the text after the window changes size, ' + (settled ? 'page at rest' : 'right after it opens'), async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: VIEW })).newPage(); await signInAdult(page, teacher(), SITE);
  await page.goto(`${SITE}/record_pesukim/teacher.html?class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#gradeList, .cr')).toBeVisible({ timeout: 90000 }); if (settled) await page.waitForTimeout(3000);
  await page.locator('#overviewTabBtn').click(); await expect(page.locator('#crTbody tr.cr-row').first()).toBeVisible({ timeout: 90000 }); if (settled) await page.waitForTimeout(2000);
  if (!settled) await watch(page); else console.log('#cpMirrorNote on this page: ' + await page.locator('#cpMirrorNote').count());
  if (settled) await watch(page);
  for (let i = 0; i < 2; i++) console.log(`site-wide check, pass ${i + 1}: ${(await overlapsAtEverySize(page)).join(' | ') || 'no overlap'}`);
  for (const s of [...OVERLAP_SIZES, { name: 'laptop-768', ...VIEW }]) { await page.setViewportSize({ width: s.width, height: s.height }); await page.waitForTimeout(3000); await shot(page, `bugtime-${settled ? 'rest' : 'open'}-${s.width}x${s.height}`); }
  const eps = await page.evaluate(() => [...(window as any).__eps, ...((window as any).__still ? [{ ...(window as any).__still, info: 'STILL THERE: ' + (window as any).__still.info }] : [])] as { ms: number; info: string }[]);
  console.log((settled ? 'AT REST' : 'JUST OPENED') + ', times the button was on text:\n' + (eps.map(e => `${e.ms} ms: ${e.info}`).join('\n') || 'none'));
  expect(eps.filter(e => e.ms > TOO_LONG), 'it stayed on the text').toEqual([]);
});
