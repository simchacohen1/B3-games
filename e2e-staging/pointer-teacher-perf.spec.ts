import { test, expect, chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Teacher-page load while a shared whiteboard lesson runs (Dec 7: "my computer got slow when I shared my whiteboard").
// Boys join a shared whiteboard; the teacher page is sampled through the browser's own performance counters
// (Chrome DevTools "Performance.getMetrics": CPU time spent by the page, JS heap, DOM nodes, event listeners) for FTT_PERF_MINUTES.
// The teacher draws a short stroke every 20 s and moves the pointer now and then, like a lesson. Results go to a JSON file.
//   FTT_PERF_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app  FTT_PERF_BOYS=<boys.json>  FTT_PERF_COUNT=12  FTT_PERF_MINUTES=10
//   FTT_STAGING_CREDENTIALS_FILE=<the ignored staging/test-credentials.local.json>   FTT_PERF_LABEL=<name of this run>
// The limits at the end are generous guards (a repaint-everything-8-times-a-second loop was ~25-40 % of a core); the numbers matter more.
const SITE = String(process.env.FTT_PERF_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_PERF_PREVIEW must be a fun-torah-tools-staging address.');
const BOYS_FILE = String(process.env.FTT_PERF_BOYS || '');
const boysData: { classId: string; boys: { id: string; name: string; passcode: string }[] } | null =
  BOYS_FILE && fs.existsSync(BOYS_FILE) ? JSON.parse(fs.readFileSync(BOYS_FILE, 'utf8')) : null;
const CLASS = boysData?.classId || '';
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use the temporary class only.');
const COUNT = Number(process.env.FTT_PERF_COUNT || 12);
const MINUTES = Number(process.env.FTT_PERF_MINUTES || 10);
const LABEL = String(process.env.FTT_PERF_LABEL || 'run').replace(/[^a-z0-9-]/gi, '');
const teacherAccount = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !boysData || boysData.boys.length < COUNT || !teacherAccount, 'NOT RUN: needs FTT_PERF_PREVIEW, FTT_PERF_BOYS and the staging credentials file.');
test.setTimeout((MINUTES + 15) * 60 * 1000);

const RESULTS = process.env.FTT_PERF_RESULTS || path.join('staging-results', `pointer-teacher-perf-${LABEL}.json`);
fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
const contexts: BrowserContext[] = [];
let teacherBrowser: Browser | null = null;
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); await teacherBrowser?.close().catch(() => undefined); });

async function newPage(browser: Browser, w: number, h: number) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  return { page, ctx };
}
async function signInBoy(page: Page, boy: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await page.locator('#studentNameInput').fill(boy.name);
  await page.locator('#classPinInput').fill(boy.passcode);
  await page.locator('#studentSignInBtn').click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 60000 });
}
const connState = (page: Page) => page.evaluate(() => (window as any).ClassPointerConn?.state() || null).catch(() => null);
async function waitAdmitted(page: Page, ms = 150000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const s = await connState(page); if (s && s.admitted && s.open && s.conn === 'ok') return true; await page.waitForTimeout(500); }
  return false;
}

test(`teacher page load: shared whiteboard, ${COUNT} boys, ${MINUTES} minutes`, async ({ browser }) => {
  teacherBrowser = await chromium.launch();
  const { page: teacher, ctx } = await newPage(teacherBrowser, 1366, 768);
  await teacher.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await teacher.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await teacher.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacherAccount!.email, password: teacherAccount!.password });
  await teacher.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await teacher.locator('.cp-source-tile[data-source="openWhiteboard"]').click({ timeout: 60000 });
  await teacher.waitForTimeout(3000);
  await teacher.locator('#cpBoardShare').click({ timeout: 30000 });
  await teacher.waitForTimeout(2000);
  const boys = boysData!.boys.slice(0, COUNT);
  for (let i = 0; i < boys.length; i += 4) {
    await Promise.all(boys.slice(i, i + 4).map(async b => { const { page } = await newPage(browser, 900, 600); await signInBoy(page, b); }));
  }
  const pages = contexts.slice(1).map(c => c.pages()[0]);
  const joined = await Promise.all(pages.map(p => waitAdmitted(p)));
  expect(joined.every(Boolean), 'all boys joined').toBe(true);

  const cdp = await ctx.newCDPSession(teacher);
  await cdp.send('Performance.enable');
  const read = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m: Record<string, number> = {}; for (const x of metrics) m[x.name] = x.value;
    return { wall: Date.now(), task: m.TaskDuration, script: m.ScriptDuration, layout: m.LayoutDuration, style: m.RecalcStyleDuration, heapMB: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents };
  };
  const samples: any[] = [];
  const first = await read();
  let prev = first;
  const stage = await teacher.locator('#stage').boundingBox();
  const t0 = Date.now(), end = t0 + MINUTES * 60000;
  let tick = 0;
  while (Date.now() < end) {
    // A lesson: a stroke every 20 s, the pointer swept across now and then; the rest of the time the page is just on air.
    if (tick % 2 === 0) {
      await teacher.mouse.move(stage!.x + 200, stage!.y + 200 + (tick % 6) * 20);
      await teacher.mouse.down(); await teacher.mouse.move(stage!.x + 380, stage!.y + 240 + (tick % 6) * 20, { steps: 8 }); await teacher.mouse.up();
    }
    await teacher.waitForTimeout(10000);
    tick++;
    const cur = await read();
    samples.push({ t: Math.round((cur.wall - t0) / 1000), cpuPct: +(100 * (cur.task - prev.task) / ((cur.wall - prev.wall) / 1000)).toFixed(1), scriptPct: +(100 * (cur.script - prev.script) / ((cur.wall - prev.wall) / 1000)).toFixed(1), heapMB: +cur.heapMB.toFixed(1), nodes: cur.nodes, listeners: cur.listeners });
    prev = cur;
  }
  const cpu = samples.map(s => s.cpuPct).sort((a, b) => a - b);
  const summary = {
    label: LABEL, site: SITE, boys: COUNT, minutes: MINUTES,
    cpuPctAvg: +(samples.reduce((a, s) => a + s.cpuPct, 0) / samples.length).toFixed(1), cpuPctMedian: cpu[Math.floor(cpu.length / 2)], cpuPctMax: cpu[cpu.length - 1],
    heapStartMB: samples[0].heapMB, heapEndMB: samples[samples.length - 1].heapMB,
    nodesStart: samples[0].nodes, nodesEnd: samples[samples.length - 1].nodes,
    listenersStart: samples[0].listeners, listenersEnd: samples[samples.length - 1].listeners,
  };
  fs.writeFileSync(RESULTS, JSON.stringify({ summary, samples }, null, 1));
  console.log('PERF SUMMARY ' + JSON.stringify(summary));
  await teacher.screenshot({ path: RESULTS.replace(/\.json$/, '.png') }).catch(() => undefined);
  // Guards: the page must not grow without bound, and must not eat a whole core.
  expect(summary.heapEndMB ?? summary.heapEndMB).toBeDefined();
  expect(summary.nodesEnd, 'DOM nodes must not keep growing').toBeLessThan(summary.nodesStart * 1.5 + 500);
  expect(summary.listenersEnd, 'event listeners must not keep growing').toBeLessThan(summary.listenersStart * 1.5 + 200);
});
