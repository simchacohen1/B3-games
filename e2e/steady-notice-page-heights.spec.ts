import { test, expect, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { pages, wire, BASE } from './helpers/synthetic-site';

// The permanent "may view your SOLS Tools screen" line (activity-share.js) keeps 26px at the bottom of every boys' page and makes <body>
// the part that scrolls. A page that sizes itself from the window (100vh, innerHeight, scrollY, body.offsetHeight) does not know that:
// Chazara's lists shrank to their smallest size (fixed in PR 1638). This opens every boys' page twice, with and without the line, at a laptop
// and a short window, and also opens the screens that need a click. The line may take only its own height:
//   - no box loses more than the strip;  - the page does not get longer by more than the strip;  - the line covers no control.
// Local stand-in site: no Firebase, no real classes.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough for this page sweep');
const ROOT = path.resolve(__dirname, '..'), STRIP = 26, SLACK = 3;
const SIZES = [{ width: 1366, height: 768 }, { width: 1366, height: 600 }];
const SHARE = 'class-pointer-prototype/activity-share.js';
// The class room page needs a live lesson (the boy's whiteboard is tested on staging: student-screens-steady-notice.spec.ts); the presentation view has no line.
const NOT_HERE = ['class-pointer-prototype/classroom.html', 'class-pointer-prototype/student-view.html'];
const boysPages = pages().filter(p => !NOT_HERE.includes(p) && !/teacher|admin/.test(p) && fs.readFileSync(path.join(ROOT, p), 'utf8').includes('activity-share.js'));
const CALLS = ['if(topPage)screenNotice.sync();', "if(topPage&&typeof setInterval==='function'){const timer=setInterval(screenNotice.sync,1000);timer?.unref?.()}"];

// Screens that open only after a click, opened here directly.
const OPEN: Record<string, Record<string, () => void>> = {
  'multiplayer/ice.html': { 'the game': () => { document.body.classList.add('ic-ingame'); document.getElementById('icGame')!.hidden = false; dispatchEvent(new Event('resize')); } },
  'shorashim/index.html': { 'learning screen': () => { document.getElementById('loginGate')!.classList.add('hidden'); document.getElementById('appShell')!.classList.remove('hidden'); document.querySelectorAll('.screen.active').forEach(e => e.classList.remove('active')); document.getElementById('learnScreen')!.classList.add('active'); document.body.classList.add('shorashim-learning-active'); } },
  'class-pointer-prototype/my-files.html': { 'file viewer': () => { document.getElementById('viewer')!.hidden = false; } },
  'class-gallery/index.html': { 'picture': () => { document.getElementById('masterBlockedOverlay')!.remove(); document.getElementById('lightbox')!.style.display = 'flex'; }, 'pop-up': () => { document.getElementById('masterBlockedOverlay')!.remove(); document.getElementById('overlay')!.style.display = 'flex'; } },
  'halacha/index.html': { 'print window': () => { document.getElementById('exportDlg')!.style.display = 'flex'; } },
  'mishnayos/student.html': { 'finished window': () => { document.getElementById('completionModal')!.style.display = 'flex'; } },
  'rashi-letters/student.html': { 'small game': () => { document.getElementById('miniGame')!.classList.remove('hidden'); } },
};

type Look = { line: boolean; cover: string; extra: number; boxes: Record<string, number>; under: string[] };
const look = (page: Page) => page.evaluate((): Look => {
  const note = document.getElementById('cpMirrorNote'), b = document.body, bodyScrolls = getComputedStyle(document.documentElement).overflowY !== 'visible' && getComputedStyle(b).overflowY !== 'visible', s = bodyScrolls ? b : document.scrollingElement!;
  const boxes: Record<string, number> = {}, under: string[] = [], n = note?.getBoundingClientRect();
  const where = (e: Element) => { const p: string[] = []; for (let x: Element | null = e; x && x !== b; x = x.parentElement) p.unshift(x.id ? '#' + x.id : x.tagName.toLowerCase() + ':' + Array.from(x.parentElement?.children || []).indexOf(x)); return p.join('>'); };
  for (const e of Array.from(b.querySelectorAll('*')) as HTMLElement[]) {
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || e.closest('.rr-block')) continue;
    const c = getComputedStyle(e); if (c.visibility === 'hidden') continue;
    if (r.height >= 60 && (/(auto|scroll|hidden)/.test(c.overflowY) || e.style.height || e.style.maxHeight)) boxes[where(e)] = Math.round(r.height);
    // The part of a control that is really drawn: cut by every box that clips it.
    if (n && e.matches('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]')) {
      let l = r.left, t = r.top, rr = r.right, bb = r.bottom;
      if (c.position !== 'fixed') for (let p = e.parentElement; p; p = p.parentElement) { const pc = getComputedStyle(p); if (pc.overflowY !== 'visible') { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); rr = Math.min(rr, q.right); bb = Math.min(bb, q.bottom); } if (pc.position === 'fixed') break; }
      if (Math.min(rr, n.right) - Math.max(l, n.left) > 1 && Math.min(bb, n.bottom) - Math.max(t, n.top) > 1) under.push(where(e) + ' "' + (e.textContent || '').trim().slice(0, 30) + '"');
    }
  }
  const cover = (b.innerText.match(/Please sign in again|Checking your class access|could not be verified/) || [''])[0];
  return { line: !!note, cover, extra: Math.max(0, s.scrollHeight - s.clientHeight), boxes, under };
});

async function open(browser: Browser, rel: string, size: { width: number; height: number }, line: boolean, act?: () => void) {
  const context = await browser.newContext({ viewport: size }); await wire(context, 'student');
  // The boy is a member of his class, so the site gate opens and the real page is measured, not the "Please sign in again" card.
  const json = (body: unknown) => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await context.route(/\/memberships\.json/, r => r.fulfill(json({ et: { active: true, workspaceId: 'b3-2026', classId: 'et' } })));
  await context.route(/\/members\/test_student\.json/, r => r.fulfill(json({ active: true, name: 'Test Student' })));
  if (!line) await context.route(u => u.origin === BASE && u.pathname.endsWith('/' + SHARE), route => {
    let js = fs.readFileSync(path.join(ROOT, SHARE), 'utf8'); for (const c of CALLS) { expect(js.includes(c), 'the line is started by: ' + c).toBe(true); js = js.replace(c, ''); }
    return route.fulfill({ contentType: 'text/javascript', body: js });
  });
  const page = await context.newPage(); await page.goto(BASE + '/' + rel, { waitUntil: 'load', timeout: 20_000 }).catch(() => undefined); await page.waitForTimeout(900);
  if (act) { await page.evaluate(act); await page.waitForTimeout(500); }
  const seen = await look(page); if (line && process.env.FTT_LINE_SHOTS) await page.screenshot({ path: path.join(process.env.FTT_LINE_SHOTS, `${rel.replace(/\W+/g, '-')}-${act ? 'opened-' : ''}${size.height}.png`) });
  await context.close(); return seen;
}

test.describe('the line takes only its own height on every boys\' page', () => {
  test.describe.configure({ mode: 'parallel' });
  test('the list of boys\' pages is not empty', () => { expect(boysPages.length).toBeGreaterThan(30); for (const p of Object.keys(OPEN)) expect(boysPages, p).toContain(p); });
  for (const rel of boysPages) for (const [what, act] of [['as it opens', undefined], ...Object.entries(OPEN[rel] || {})] as [string, (() => void) | undefined][]) test(`${rel}: ${what}`, async ({ browser }) => {
    test.setTimeout(90_000); const problems: string[] = [];
    for (const size of SIZES) {
      const [off, on] = await Promise.all([open(browser, rel, size, false, act), open(browser, rel, size, true, act)]), at = `${size.width}x${size.height}: `;
      if (off.line) problems.push(at + 'the comparison page has the line too');
      if (!on.line) { test.info().annotations.push({ type: 'no line here', description: at + rel }); continue; }
      if (on.cover) { test.info().annotations.push({ type: 'covered page', description: `${at}${rel} ${on.cover}` }); if (act) problems.push(at + 'the page is covered: ' + on.cover); }
      for (const [k, h] of Object.entries(off.boxes)) if (k in on.boxes && h - on.boxes[k] > STRIP + SLACK) problems.push(`${at}${k} is ${on.boxes[k]}px tall with the line, ${h}px without`);
      if (on.extra - off.extra > STRIP + SLACK) problems.push(`${at}the page is ${on.extra - off.extra}px longer than its room with the line`);
      if (!off.extra && on.extra) test.info().annotations.push({ type: 'scrolls a little', description: `${at}${rel} ${on.extra}px` });
      for (const u of on.under) problems.push(at + 'the line covers ' + u);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
