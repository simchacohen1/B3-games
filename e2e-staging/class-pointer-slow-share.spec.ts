import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { loadCredentials } from './staging-common';

// A workbook-sized Interactive over a SLOW internet connection (B3 ET, 15 Dec 2026: 9 boys connected, 0 saw it, all "no answer").
// The whole workbook used to be one message: nothing else (keep-alive, heartbeat answers) could reach a boy until it was through. After
// 16 seconds his page closed the activity, after 20 it dropped the lesson connection, and then the workbook was sent again, for ever.
// The teacher's sending is held to SPEED bytes a second for each boy. The boys sit on different pages: Home, Davening, Class Pointer.
// Run on GitHub (Staging browser tests, students=5): the FTT_IASLOW_* variables are filled in by the run.
const SITE = String(process.env.FTT_IASLOW_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_IASLOW_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_IASLOW_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_IASLOW_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_IASLOW_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_IASLOW_SHOTS || path.join('staging-results', 'slow-share-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const boys = FRESH ? FRESH.boys.slice(0, 3) : [];
test.skip(!SITE || !teacher || boys.length < 3 || !CLASS, 'Needs the preview, the staging credentials and fresh boys in a temporary class (students=5).');
test.setTimeout(1200000);
test.use({ actionTimeout: 60000, viewport: { width: 1366, height: 768 } });

const SPEED = 90 * 1024;
const WHERE = ['/', '/davening_student_app_et/index.html', '/class-pointer-prototype/student-view.html'];
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });

const STAMP = 'Slow workbook ' + Date.now().toString(36);
const PICTURES = Array.from({ length: 6 }, (_, i) => `<img alt="page ${i + 1}" style="display:block;width:300px;height:30px;background:#ddd" src="data:image/png;base64,${randomBytes(Math.floor(4 * 1024 * 1024 * 0.74 / 6)).toString('base64')}">`).join('');
const ACTIVITY = `<!doctype html><html><head><title>${STAMP}</title></head><body style="font:28px system-ui;margin:30px">
<h1>Workbook page 1: which letter is Beis?</h1><button>Alef</button><button>Beis</button>${PICTURES}</body></html>`;

// Holds every data channel on the teacher's page to `speed` bytes a second, in order, like a slow upload.
const slowUpload = (speed: number) => {
  const proto = RTCDataChannel.prototype as any, realSend = proto.send, realAmount = Object.getOwnPropertyDescriptor(proto, 'bufferedAmount')!;
  const queues = new Map<any, { list: any[]; bytes: number; credit: number }>();
  const size = (d: any) => typeof d === 'string' ? d.length : d.byteLength ?? d.size ?? 0;
  proto.send = function (d: any) {
    let q = queues.get(this); if (!q) { q = { list: [], bytes: 0, credit: 0 }; queues.set(this, q); }
    q.list.push(d); q.bytes += size(d);
  };
  Object.defineProperty(proto, 'bufferedAmount', { configurable: true, get() { return realAmount.get!.call(this) + (queues.get(this)?.bytes || 0); } });
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), add = (now - last) / 1000 * speed; last = now;
    for (const [channel, q] of queues) {
      if (channel.readyState !== 'open') { if (channel.readyState !== 'connecting') queues.delete(channel); continue; }
      q.credit = Math.min(q.credit + add, speed);
      while (q.list.length && q.credit > 0) { const d = q.list.shift(), s = size(d); q.credit -= s; q.bytes -= s; try { realSend.call(channel, d); } catch { /* closed */ } }
    }
  }, 20);
};
const seen = (p: Page) => p.evaluate(() => String((window as any).ClassPointerInteractiveView?.seen?.() || '')).catch(() => '');

test('a 4 MB workbook on a slow connection reaches every boy, whatever page he is on', async ({ browser }) => {
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const t = await mk();
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  await t.addInitScript(slowUpload, SPEED);
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect(t.locator('[data-source="openWhiteboard"]')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 180000 }).toBe(true);

  const pages: Page[] = [];
  for (let i = 0; i < 3; i++) {
    const p = await mk();
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(p.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await p.locator('#studentNameInput').fill(boys[i].name); await p.locator('#classPinInput').fill(boys[i].passcode); await p.locator('#studentSignInBtn').click();
    await expect(p.locator('#studentBar:not(.hidden)')).toBeVisible({ timeout: 60000 });
    if (WHERE[i] !== '/') await p.goto(SITE + WHERE[i], { waitUntil: 'domcontentloaded' });
    pages.push(p);
  }
  const joined = () => t.evaluate(() => new Set(Array.from((window as any).ClassPointerBridge.presence().values()).map((m: any) => m.studentId)).size);
  await expect.poll(joined, { timeout: 300000 }).toBeGreaterThanOrEqual(3);

  const results: Record<string, unknown> = {};
  for (const mode of ['watch', 'own'] as const) {
    const chooser = t.waitForEvent('filechooser');
    await t.locator('#openInteractive').evaluate((e: HTMLElement) => e.click());
    await (await chooser).setFiles({ name: STAMP + '.html', mimeType: 'text/html', buffer: Buffer.from(ACTIVITY) });
    const d = t.locator('#cpiaChoose'); await expect(d).toBeVisible({ timeout: 30000 });
    await d.locator(`[data-mode="${mode}"]`).click();
    await expect(t.locator('#cpInteractive')).toBeVisible({ timeout: 60000 });
    const started = Date.now(), track: unknown[] = [];
    let all = false, shots = 0;
    while (!all && Date.now() - started < 150000) {
      const s = await Promise.all(pages.map(seen));
      const bar = await t.evaluate(() => ((document.getElementById('cpiaSee')?.textContent || '') + ' | ' + (document.getElementById('cpiaSeeText')?.textContent || '')));
      track.push([Math.round((Date.now() - started) / 1000), ...s, bar]);
      all = s.every(x => x === 'shown');
      if (!shots && Date.now() - started > 18000) { shots = 1; await shot(t, mode + '-teacher-at-18s'); await shot(pages[1], mode + '-davening-boy-at-18s'); }
      if (!all) await t.waitForTimeout(4000);
    }
    results[mode] = { all, seconds: Math.round((Date.now() - started) / 1000), track };
    console.log(mode + ':', JSON.stringify(results[mode]));
    if (all) await expect(t.locator('#cpiaSee')).toHaveText('✓ 3/3 see it', { timeout: 15000 });
    await shot(t, mode + '-teacher-end');
    for (let i = 0; i < 3; i++) await shot(pages[i], mode + '-boy-' + ['home', 'davening', 'class-pointer'][i] + '-end');
    expect.soft(all, mode + ': all three boys see the workbook').toBe(true);
    await t.locator('.cpia-bar .cpia-stop').click();
    await expect(t.locator('#cpInteractive')).toBeHidden({ timeout: 30000 });
    await t.waitForTimeout(all ? 3000 : 45000);
  }
  fs.writeFileSync(path.join(SHOTS, 'findings.json'), JSON.stringify(results, null, 2));
});
