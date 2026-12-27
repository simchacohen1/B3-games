import { test, expect } from '@playwright/test';
import { classAccess, freshBoys, signInFreshBoy, stagingDb, stagingSite } from './fresh-boys';
import { createRequire } from 'node:module';
import path from 'node:path';
// Measures what a boy's first Student Screens picture is made of, and what could be left out. No teacher, nothing is sent to anyone.
const SITE = stagingSite(process.env.FTT_PROBE_PREVIEW), fresh = freshBoys(process.env.FTT_PROBE_BOYS);
test.skip(!SITE || !fresh || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: workflow only (students=5).');
test.setTimeout(400000);
test('what the first picture is made of', async ({ page }) => {
  const policy = createRequire(path.resolve('package.json'))('./arcade-open-policy.js'), open: Record<string, boolean> = {};
  for (const item of policy.ITEMS) if (!item.exempt) open[item.id] = true;
  await stagingDb('PUT', `${classAccess(fresh!.classId)}/defaultOn`, open);
  page.on('dialog', d => d.accept().catch(() => undefined)); await page.setViewportSize({ width: 1366, height: 768 });
  await signInFreshBoy(page, SITE, fresh!, fresh!.boys[0]);
  for (const where of ['/halacha/index.html', '/', '/shorashim/revamp/index.html', '/multiplayer/index.html', '/record_pesukim/student.html', '/yiddish/index.html', '/rashi-letters/student.html', '/davening_student_app_et/index.html', '/weekly-quiz/index.html', '/chazara/index.html']) {
    await page.goto(SITE + where, { waitUntil: 'load' }); await page.waitForTimeout(2500);
    await page.addScriptTag({ url: SITE + '/class-pointer-prototype/vendor/rrweb.umd.min.js' });
    const r = await page.evaluate(async () => {
      const w = window as any, ev: any[] = [], t0 = performance.now();
      const stop = w.rrweb.record({ emit: (e: any) => ev.push(e), inlineStylesheet: true, slimDOMOptions: { script: true, comment: true, headFavicon: true, headWhitespace: true, headMetaSocial: true, headMetaRobots: true, headMetaHttpEquiv: true, headMetaAuthorship: true, headMetaVerification: true } });
      const snapMs = performance.now() - t0, full = ev.find(e => e.type === 2), mirror = w.rrweb.record.mirror; stop();
      const gz = async (o: any) => { const t = typeof o === 'string' ? o : JSON.stringify(o); return Math.round((await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()).byteLength / 100) / 10; };
      const t1 = performance.now(), all = await gz(full), packMs = performance.now() - t1, raw = JSON.stringify(full).length;
      const KEEP = /^(style|link|iframe|canvas|symbol|defs|lineargradient|radialgradient|filter|clippath|mask|pattern)$/i;
      const has = (n: any): boolean => KEEP.test(n.tagName || '') || (n.childNodes || []).some(has);
      let nodes = 0, hiddenRoots = 0; const t2 = performance.now(), bigs: number[] = [];
      const strip = (n: any): any => { n.childNodes = (n.childNodes || []).filter(has).map((c: any) => KEEP.test(c.tagName || '') ? c : strip(c)); return n; };
      const walk = (n: any) => { nodes++; const el = mirror.getNode(n.id); if (el && el.nodeType === 1 && el.closest('body') && el.tagName !== 'BODY' && !KEEP.test(el.tagName) && getComputedStyle(el).display === 'none') { const s = JSON.stringify(n.childNodes || []).length; if (s > 2000) { hiddenRoots++; bigs.push(Math.round(s / 1000)); strip(n); } return; } for (const c of n.childNodes || []) walk(c); };
      walk(full.data.node); const pruneMs = performance.now() - t2, pruned = await gz(full);
      let links = 0, cssLink = '', cssStyle = 0, imgs = 0, imgKB = 0; const pics: string[] = [];
      const css = (n: any) => { const a = n.attributes || {}; if (typeof a._cssText === 'string') { if (n.tagName === 'link') { links++; cssLink += a._cssText; a._cssText = ''; } else cssStyle += a._cssText.length; } if (typeof a.src === 'string' && a.src.startsWith('data:') && a.src.length > 8000) { imgs++; imgKB += a.src.length / 1000; pics.push(a.src); a.src = ''; } for (const c of n.childNodes || []) css(c); };
      css(full.data.node); const noCssNoPics = await gz(full);
      return { rawKB: Math.round(raw / 1000), gzKB: all, snapMs: Math.round(snapMs), packMs: Math.round(packMs), pruneMs: Math.round(pruneMs), visitedNodes: nodes, hiddenRoots, bigs: bigs.sort((a, b) => b - a).slice(0, 8), prunedGzKB: pruned, linkCss: links, linkCssGzKB: await gz(cssLink), styleCssKB: Math.round(cssStyle / 1000), shownPictures: imgs, shownPicturesKB: Math.round(imgKB), picsGzKB: await gz(pics.join('')), restGzKB: noCssNoPics, allNodes: document.querySelectorAll('*').length };
    });
    console.log('PROBE ' + where + ' ' + JSON.stringify(r)); expect(r.gzKB).toBeGreaterThan(0);
  }
});
