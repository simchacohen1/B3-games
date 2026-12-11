import type { Page } from '@playwright/test';

/* trace the ksav letters one by one along the page's own letter masks (the same way a boy follows the letters) */
export async function traceIt(p: Page) {
  const ok = await p.waitForFunction(() => !!(window as any).__shorashimTrace && (window as any).__shorashimTrace.letterMasks, null, { timeout: 4000 }).then(() => true, () => false);   // the card may already be gone (it moves on by itself)
  if (!ok) return;
  const strokes: { x: number; y: number }[][] = await p.evaluate(() => {
    const t = (window as any).__shorashimTrace, ink = document.getElementById('trInk') as HTMLCanvasElement | null, out: { x: number; y: number }[][] = [];
    if (!t || !t.letterMasks || !ink || (t.finished && t.finished())) return out;   // the card finished or moved on between the two checks
    const r = ink.getBoundingClientRect();
    t.letterMasks.forEach((mask: Uint8Array) => { for (let y = 0; y < Math.round(t.height * t.scale); y += 5) { let x = 0; while (x < t.smallW) { if (mask[y * t.smallW + x]) { const x0 = x; while (x < t.smallW && mask[y * t.smallW + x]) x++; const pts = []; for (let xx = x0; xx < x; xx += 4) pts.push({ x: r.left + (xx / t.scale) * r.width / t.width, y: r.top + (y / t.scale) * r.height / t.height }); out.push(pts); } else x++; } } });
    return out;
  });
  for (const s of strokes) { if (s.length < 2) continue; if (!(await p.locator('#trInk').count())) return; await p.mouse.move(s[0].x, s[0].y); await p.mouse.down(); for (const q of s) await p.mouse.move(q.x, q.y, { steps: 2 }); await p.mouse.up(); }
}

