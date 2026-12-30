import { test as base, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

// Staging allows about 50 preview channels. When they are all taken, a spec can still test ITS OWN branch: give the run the main staging
// address as preview_url, and this test's browsers get every page file from this checkout's own staging build (the same packaging as a
// preview). Only the test's browsers see it: nothing is deployed, the shared staging site is not changed. Data and functions are staging's.
const MAIN = 'https://fun-torah-tools-staging.web.app';
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', mp3: 'audio/mpeg' };
const MARK = 'x-ftt-branch-build';
let ROOT = '';                                             // the branch build, while one is in use
const STATS = { served: 0, network: [] as string[] };      // page files from the branch build / from the (older) staging site

// The branch build's file for an address on the main staging site, or null. Clean addresses (/teacher-home) find teacher-home.html.
function buildFile(url: string): string | null {
  if (!ROOT) return null;
  const u = new URL(url);
  if (u.origin !== MAIN) return null;
  const p = decodeURIComponent(u.pathname);
  if (p.startsWith('/__/')) return null;
  for (const f of [path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p), path.join(ROOT, p + '.html')])
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  return null;
}
const typeOf = (file: string) => TYPES[path.extname(file).slice(1)] || 'application/octet-stream';

/** For a spec's own route that edits a page file: the branch build's copy when a branch build is in use (never the older staging
 *  site), otherwise what the network gives, exactly as route.fetch() did. */
export async function fetchBranchFirst(route: Route): Promise<{ status: number; contentType: string; body: Buffer }> {
  const f = buildFile(route.request().url());
  if (f) { STATS.served++; return { status: 200, contentType: typeOf(f), body: fs.readFileSync(f) }; }
  const r = await route.fetch();
  return { status: r.status(), contentType: r.headers()['content-type'] || 'application/octet-stream', body: await r.body() };
}

export async function branchBuild(browser: Browser, site: string): Promise<Browser> {
  if (site !== MAIN) return browser;   // a preview: it already is the branch
  const text = await (await fetch(MAIN + '/staging/firebase-config.generated.js')).text(), m = /Object\.freeze\((\{.*?\})\)/.exec(text);
  const cfg = m && JSON.parse(m[1]);
  if (!cfg || cfg.projectId !== 'fun-torah-tools-staging') throw new Error('could not read the staging settings');
  if (!ROOT) {   // one build per worker, each in its own folder: workers building into one shared folder broke each other
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ftt-branch-build-'));
    process.on('exit', () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ } });
    execFileSync(process.execPath, ['staging/package-site.cjs', process.cwd(), root], { env: { ...process.env, B3_STAGING_FIREBASE_API_KEY: cfg.apiKey, B3_STAGING_FIREBASE_AUTH_DOMAIN: cfg.authDomain, B3_STAGING_FIREBASE_DATABASE_URL: cfg.databaseURL, B3_STAGING_FIREBASE_PROJECT_ID: cfg.projectId, B3_STAGING_FIREBASE_STORAGE_BUCKET: cfg.storageBucket, B3_STAGING_FIREBASE_MESSAGING_SENDER_ID: cfg.messagingSenderId, B3_STAGING_FIREBASE_APP_ID: cfg.appId } });
    if (/b3-games/i.test(fs.readFileSync(path.join(root, 'firebase-config.js'), 'utf8'))) throw new Error('the build does not point at staging');
    ROOT = root;
  }
  const newContext = async (o?: Parameters<Browser['newContext']>[0]): Promise<BrowserContext> => {
    const c = await browser.newContext({ ...o, serviceWorkers: 'block' });
    await c.route(MAIN + '/**', route => {
      const p = decodeURIComponent(new URL(route.request().url()).pathname);
      if (p.startsWith('/__/')) return route.fallback();
      const file = buildFile(route.request().url());
      if (!file) return route.fulfill({ status: 404, body: 'not in this build' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: typeOf(file), headers: { 'cache-control': 'no-store', [MARK]: '1' } });
    });
    // Which build each page file really came from: ours carries the mark; the staging site's hosting answers with x-served-by.
    c.on('response', r => {
      const u = new URL(r.url()), kind = r.request().resourceType();
      if (u.origin !== MAIN || u.pathname.startsWith('/__/') || !['document', 'script', 'stylesheet'].includes(kind)) return;
      const h = r.headers();
      if (h[MARK]) STATS.served++;
      else if (h['x-served-by']) STATS.network.push(u.pathname);
    });
    return c;
  };
  const newPage = async (o?: Parameters<Browser['newPage']>[0]): Promise<Page> => {
    const c = await newContext(o), p = await c.newPage();
    p.on('close', () => { c.close().catch(() => undefined); });
    return p;
  };
  return new Proxy(browser, { get: (t, k) => { if (k === 'newContext') return newContext; if (k === 'newPage') return newPage; const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v; } });
}

/** A `test` whose browser is this branch's own build when the run was given the main staging address (no free preview place), and
 *  which then fails any passing test that got a page file from the older staging site, or no page file from the branch build at all.
 *  With a preview address it is the plain Playwright test. Use it in place of `test`: `const test = branchTest(SITE);` */
export function branchTest(site: string) {
  return base.extend<{ branchBuildCheck: void }>({
    browser: [async ({ browser }: { browser: Browser }, use: (b: Browser) => Promise<void>) => { await use(await branchBuild(browser, site)); }, { scope: 'worker' }] as any,
    branchBuildCheck: [async ({}, use, testInfo) => {
      STATS.served = 0; STATS.network = [];
      await use();
      if (site !== MAIN || testInfo.status !== 'passed') return;
      if (STATS.network.length) throw new Error('page files came from the older staging site, not this branch: ' + [...new Set(STATS.network)].join(', '));
      if (!STATS.served) throw new Error('no page file came from this branch\'s own build');
    }, { auto: true }],
  });
}
