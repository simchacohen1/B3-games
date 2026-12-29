import { test, expect, type Browser } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// While a teacher watches Student Screens, two small empty boxes stood at the bottom of the boy's Class Activity (found 24 Dec 2026).
// The recorder library adds a helper frame for a moment; in the locked activity frame it could not finish and left it there.
// This serves a made-up activity exactly as the server does (same inject(), same page policy, same sandbox) and asks it to record.
// No account and no class is used.
//   FTT_TILES_PREVIEW = the staging preview address (the "Staging browser tests" workflow sets it)
const SITE = String(process.env.FTT_TILES_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_TILES_PREVIEW must be a fun-torah-tools-staging address.');
test.skip(!SITE, 'NOT VERIFIED: needs FTT_TILES_PREVIEW.');
test.setTimeout(60000);
const SHOTS = process.env.FTT_TILES_SHOTS || path.join('staging-results', 'empty-boxes-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const { inject } = require('../backend/functions/class-activities-mirror.cjs');
const { pageHeaders } = require('../backend/functions/class-activities-core.cjs');
const ACTIVITY = '<!doctype html><html><head><title>Quiz</title></head><body style="margin:0;font:20px sans-serif"><h1>ACTIVITY-MARK</h1><p id="n">0</p><button id="b">Answer</button></body></html>';
const FIX = /catch\(a\)\{return f&&f\.remove\(\),t\}/g;

async function boxesLeft(browser: Browser, page: string, shot: string) {
  const context = await browser.newContext({ viewport: { width: 760, height: 520 } });
  try {
    const boy = await context.newPage();
    await boy.route('**/__box-activity', r => r.fulfill({ status: 200, headers: { ...pageHeaders([SITE]), 'Content-Type': 'text/html; charset=utf-8' }, body: page }));
    await boy.route('**/__box-boy', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body style="margin:0"><script>window.got=[];addEventListener('message',e=>got.push(JSON.stringify(e.data)))</script>
<iframe id="f" sandbox="allow-scripts allow-forms allow-modals" src="/__box-activity" style="width:740px;height:500px;border:0"></iframe></body>` }));
    await boy.goto(SITE + '/__box-boy');
    const frame = boy.frames().find(f => f.url().endsWith('/__box-activity'))!;
    await expect(frame.locator('#b')).toBeVisible();
    const height = () => frame.evaluate(() => document.body.scrollHeight);
    const before = await height();
    const ask = (level: string, restart = false) => boy.evaluate(m => (document.getElementById('f') as HTMLIFrameElement).contentWindow!.postMessage(m, '*'), { type: 'b3-mirror-ask', level, restart });
    // A tile, a fresh picture, the tile opened large; and the activity changes, scrolls and is tapped meanwhile.
    for (const [level, restart] of [['light', false], ['light', true], ['full', false]] as [string, boolean][]) {
      await ask(level, restart);
      await frame.evaluate(() => { const p = document.createElement('p'); p.textContent = 'NEW-LINE'; document.body.append(p); p.remove(); document.getElementById('n')!.textContent += '1'; });
      await frame.locator('#b').click();
      await boy.waitForTimeout(900);
    }
    const left = await frame.evaluate(() => document.querySelectorAll('iframe').length);
    const sent = await boy.evaluate(() => (window as any).got.join('\n') as string);
    await boy.screenshot({ path: path.join(SHOTS, shot + '.png') });
    console.log(`${shot}: ${left} empty boxes left, page height ${before} -> ${await height()}`);
    return { left, sent, grew: (await height()) - before };
  } finally { await context.close(); }
}

test('watching a boy leaves no empty boxes in his activity, and it is still recorded', async ({ browser }) => {
  const page = String(inject(ACTIVITY));
  expect((page.match(FIX) || []).length, 'both copies of the helper clean up').toBe(2);
  // The same page without the fix must still show the boxes, or this test proves nothing.
  const old = await boxesLeft(browser, page.replace(FIX, 'catch(a){return t}'), '1-before-the-fix');
  expect(old.left, 'without the fix the boxes are there').toBeGreaterThan(0);
  const now = await boxesLeft(browser, page, '2-after-the-fix');
  expect(now.left, 'no empty box is left in the activity').toBe(0);
  expect(now.grew, 'the activity did not get longer').toBe(0);
  expect(now.sent, 'the activity is still recorded').toContain('ACTIVITY-MARK');
});
