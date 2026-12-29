import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Student Screens with 12 boys: "Show" and "Pause" sat on each other on every small tile (28 Dec 2026). The real style sheet and the real
// button words, at every tile width a class of 2 to 30 gives, with and without the ✕ of a shared screen: no control may touch another one.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
const css = fs.readFileSync(path.join(__dirname, '..', 'class-pointer-prototype', 'student-boards.css'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '..', 'class-pointer-prototype', 'student-boards.js'), 'utf8');
const STATES = [
  { block: ['🚫 Pause', '🚫'], show: ['📺 Show', '📺'], ask: ['📣 Ask to share', '📣'] },
  { block: ['🚫 Pause', '🚫'], show: ['⏹ Stop', '⏹'], ask: ['✖ Stop asking', '✖'] },
  { block: ['✅ Allow', '✅'], show: null, ask: null },
];
const button = (cls: string, v: string[] | null) => `<button type="button" class="${cls}" ${v ? `data-icon="${v[1]}"` : 'hidden'}>${v ? v[0] : ''}</button>`;
const tile = (w: number, s: typeof STATES[number], x: boolean) => `<div class="board-tile screen" data-w="${w}" style="width:${w}px;height:${Math.floor(w * 9 / 16)}px"><span class="board-name">Test Boy</span>` +
  `<button type="button" class="board-stop-x" ${x ? '' : 'hidden'}>✕</button>${button('board-block', s.block)}${button('board-ask', x ? null : s.ask)}<button type="button" class="board-extra">⏱</button>${button('board-show', s.show)}</div>`;

test('the buttons on a tile never touch, at every tile size', async ({ page }) => {
  // The words tested here are the words the page uses.
  for (const s of STATES) for (const v of [s.block, s.show, s.ask]) if (v) for (const x of v) expect(js, 'student-boards.js still says ' + x).toContain(`'${x}'`);
  let html = '';
  for (let w = 130; w <= 460; w += 6) for (const s of STATES) for (const x of [false, true]) html += tile(w, s, x);
  await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{font-family:system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:10px}${css}</style>${html}`);
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const t of Array.from(document.querySelectorAll('.board-tile')) as HTMLElement[]) {
      const own = t.getBoundingClientRect(), list = (Array.from(t.children) as HTMLElement[]).filter(e => !e.hidden).map(e => ({ c: e.className, r: e.getBoundingClientRect() }));
      list.forEach((a, i) => {
        if (a.r.left < own.left || a.r.right > own.right) out.push(`${t.dataset.w}: ${a.c} leaves the tile`);
        if (a.c !== 'board-name' && (a.r.width < 26 || a.r.height < 26)) out.push(`${t.dataset.w}: ${a.c} is too small to press`);
        for (const b of list.slice(i + 1)) if (a.r.left < b.r.right + 3 && a.r.right + 3 > b.r.left && a.r.top < b.r.bottom && a.r.bottom > b.r.top) out.push(`${t.dataset.w}: ${a.c} touches ${b.c}`);
      });
    }
    return out;
  });
  expect(bad, bad.join('\n')).toEqual([]);
  // 12 boys on a 1366 x 768 laptop is a 218 px tile: the words are still there, not only pictures.
  const at12 = page.locator('.board-tile[data-w="220"]').first();
  expect(await at12.locator('.board-show').evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12);
});
