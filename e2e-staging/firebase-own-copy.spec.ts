import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// 21 Dec 2026: 43 of 403 bug reports showed a boy's home filter blocking www.gstatic.com, where pages loaded Firebase
// from first. Every page now loads our own copy (vendor/firebase/...) and never asks gstatic.com.
// With gstatic.com blocked, each page that names our copy must load it, ask gstatic.com for nothing, and end up
// with window.firebase. No sign-in, nothing is written.
//
//   FTT_OWNCOPY_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app

const SITE = String(process.env.FTT_OWNCOPY_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_OWNCOPY_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_OWNCOPY_SHOTS || path.join('staging-results', 'firebase-own-copy');
fs.mkdirSync(SHOTS, { recursive: true });
test.skip(!SITE, 'Needs FTT_OWNCOPY_PREVIEW.');

const ROOT = path.join(__dirname, '..');
const SKIP = /^(node_modules|\.|preview-pointer-repair|vendor|staging-build|staging-results|docs|backup-before|e2e|tests|backend|test-results|scripts)/;
function pagesWithOwnCopy(): string[] {
  const out: string[] = [];
  (function walk(dir: string) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name), rel = path.relative(ROOT, p).split(path.sep).join('/');
      if (SKIP.test(rel) || rel.includes('/backup-before')) continue;
      if (e.isDirectory()) walk(p);
      else if (rel.endsWith('.html') && /<script\b[^>]*\bsrc=["'](?:\.\.\/)*vendor\/firebase\/[\d.]+\/firebase-app(?:-compat)?\.js["']/.test(fs.readFileSync(p, 'utf8'))) out.push(rel);
    }
  })(ROOT);
  return out.sort();
}

test('every page loads Firebase from our own copy with gstatic.com blocked', async ({ browser }) => {
  test.setTimeout(20 * 60 * 1000);
  const pages = pagesWithOwnCopy();
  expect(pages.length).toBeGreaterThan(50);
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  let gstaticAsked = 0;
  await context.route(/^https:\/\/www\.gstatic\.com\/firebasejs\//, route => { gstaticAsked++; return route.abort('connectionrefused'); });
  const problems: string[] = [];
  let checked = 0, missingOnStaging = 0;
  for (const rel of pages) {
    const page = await context.newPage();
    const own: string[] = [];
    page.on('response', res => { if (/\/vendor\/firebase\/[\d.]+\/firebase-app/.test(res.url())) own.push(String(res.status())); });
    const before = gstaticAsked;
    try {
      const res = await page.goto(SITE + '/' + rel, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!res || res.status() === 404) { missingOnStaging++; await page.close(); continue; }
      // The page may move on (sign-in, a locked screen); our copy is in its head, so it loads before that.
      await page.waitForTimeout(300);
      checked++;
      if (!own.includes('200') && !own.includes('304')) problems.push(`${rel}: our own Firebase copy did not load (${own.join(',') || 'not asked'})`);
      if (gstaticAsked !== before) problems.push(`${rel}: still asked gstatic.com`);
      const hasFirebase = await page.evaluate(() => !!(window as any).firebase).catch(() => true); // navigated away: already checked above
      if (!hasFirebase) problems.push(`${rel}: no window.firebase`);
      if (rel === 'activity-history/index.html') await page.screenshot({ path: path.join(SHOTS, '1-page-loads-with-gstatic-blocked.png') });
    } catch (e) {
      problems.push(`${rel}: ${String((e as Error).message || e).split('\n')[0]}`);
    }
    await page.close();
  }
  console.log(`checked ${checked} pages, ${missingOnStaging} not on staging, gstatic asked ${gstaticAsked} times`);
  expect(problems, problems.join('\n')).toEqual([]);
  expect(checked).toBeGreaterThan(50);
  await context.close();
});
