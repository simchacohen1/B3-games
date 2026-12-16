import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Student Screens while an Interactive is open, with the owner's real Chayei Sarah workbook (4.3 MB; only in the fictional staging
// teacher's My files). Owner, 16 Dec 2026: with own copies every boy's tile stayed on "Connecting to their page…" for ever.
// Two fresh boys, one tab each, both modes: every tile gets a live picture WITH the workbook in it, not an empty box under the
// banner; with own copies, a boy who turns to page 2 is seen on page 2 in his tile.
// Run on GitHub (Staging browser tests, students=5): FTT_IASCREENS_PREVIEW / _BOYS / _CLASS / _SHOTS are filled in by the run.
const SITE = String(process.env.FTT_IASCREENS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_IASCREENS_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_IASCREENS_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_IASCREENS_BOYS, 'utf8')) as { classId: string; className?: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_IASCREENS_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_IASCREENS_SHOTS || path.join('staging-results', 'interactive-screens-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const boys = FRESH ? FRESH.boys.slice(0, 2) : [];
test.skip(!SITE || !teacher || boys.length < 2 || !CLASS, 'NOT VERIFIED: needs the preview, the staging credentials and 2 fresh boys in a temporary class (students=5).');
test.setTimeout(20 * 60 * 1000);
test.use({ actionTimeout: 60000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts.splice(0)) await c.close().catch(() => undefined); });

// The staging sign-in function lost the preview-address CORS on 2026-12-14 (see class-pointer-auto-open.spec.ts): relay only it.
async function relaySignIn(page: Page) {
  const origin = new URL(SITE).origin;
  await page.route(/^https:\/\/us-central1-fun-torah-tools-staging\.cloudfunctions\.net\/funTorahStudentAuth/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await route.fetch({ headers: { ...req.headers(), origin: 'https://fun-torah-tools-staging.web.app' } });
    await route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
  });
}
async function newPage(browser: Browser, size = { width: 1366, height: 768 }) {
  const ctx = await browser.newContext({ viewport: size });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => undefined));
  await relaySignIn(page);
  return page;
}
async function signInBoy(page: Page, boy: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 60000 });
  await page.locator('#studentNameInput').fill(boy.name);
  await page.locator('#classPinInput').fill(boy.passcode);
  await page.locator('#studentSignInBtn').click();
  const bar = page.locator('#studentBar:not(.hidden)');
  const pick = FRESH?.className ? page.getByRole('button', { name: FRESH.className }) : bar;
  await pick.or(bar).first().waitFor({ timeout: 90000 });
  if (await pick.isVisible() && FRESH?.className) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 60000 });
}

const FILE = { id: 'iaChayeiSarahReal', name: 'Chayei Sarah Interactive SOLS' };
// My files downloads on a preview address: the staging bucket allows only the main staging address (not a preview channel).
async function relayStorageDownloads(page: Page) {
  const origin = new URL(SITE).origin;
  await page.route(/firebasestorage\.googleapis\.com\/v0\/b\/fun-torah-tools-staging[^/]*\/o\/[^?]+\?alt=media/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET, OPTIONS', vary: 'Origin' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const res = await route.fetch({ headers: { ...req.headers(), origin: 'https://fun-torah-tools-staging.web.app' } });
    await route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
  });
}

// What a tile's live picture holds: the text of the boy's page and of every frame in it.
const picture = (screens: Page, name: string) => screens.evaluate(who => {
  const tile = Array.from(document.querySelectorAll('.board-tile')).find(x => (x.textContent || '').includes(who));
  const frame = tile?.querySelector('.board-mirror .replayer-wrapper iframe') as HTMLIFrameElement | null;
  if (!frame?.contentDocument) return { live: false, text: '' };
  const read = (d: Document, depth: number): string => (d.body?.innerText || '') + (depth > 4 ? '' : Array.from(d.querySelectorAll('iframe')).map(f => { try { return f.contentDocument ? ' [frame] ' + read(f.contentDocument, depth + 1) : ' [closed frame]'; } catch { return ' [closed frame]'; } }).join(''));
  return { live: true, text: read(frame.contentDocument, 0).replace(/\s+/g, ' ') };
}, name);

test('Student Screens shows the workbook on every boy’s tile, watching and with own copies', async ({ browser }) => {
  const t = await newPage(browser); await relayStorageDownloads(t);
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  const classroom = `${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`;
  await t.goto(classroom, { waitUntil: 'domcontentloaded' });
  await expect(t.locator('[data-source="openWhiteboard"]')).toBeVisible({ timeout: 60000 });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 180000 }).toBe(true);
  const pages: Page[] = [];
  for (const boy of boys) { const p = await newPage(browser); await relayStorageDownloads(p); await signInBoy(p, boy); pages.push(p); }
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 300000, message: 'both boys join' }).toBeGreaterThanOrEqual(2);

  for (const mode of ['own', 'watch'] as const) {
    const opening = t.evaluate(f => (window as any).ClassPointerInteractive.openSaved(f).then((ok: unknown) => String(ok), (e: Error) => 'error: ' + e.message), FILE);
    const d = t.locator('#cpiaChoose'); await expect(d).toBeVisible({ timeout: 30000 });
    await d.locator(`[data-mode="${mode}"]`).click();
    expect(await opening, mode + ': opened from My files').toBe('true');
    await expect(t.locator('#cpiaSee')).toHaveText('✓ 2/2 see it', { timeout: 120000 });

    const screens = await t.context().newPage(); screens.on('dialog', x => x.accept().catch(() => undefined));
    await screens.goto(classroom, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => screens.evaluate(() => (window as any).ClassPointerTeacherTabs?.isCompanion?.()), { timeout: 60000 }).toBe(true);
    await expect(async () => {
      await screens.getByRole('button', { name: /^Student Screens/ }).click({ timeout: 5000 });
      await expect(screens.locator('.board-tile').first()).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 90000 });
    const opened = Date.now();
    await screens.waitForTimeout(20000);
    await shot(screens, mode + '-student-screens-after-20-seconds');
    for (const boy of boys) {
      const p = await picture(screens, boy.name);
      console.log(mode, boy.name, JSON.stringify({ live: p.live, text: p.text.slice(0, 400) }));
      expect.soft(p.live, `${mode}: ${boy.name} has a live picture, not "Connecting…"`).toBe(true);
      expect.soft(p.text, `${mode}: ${boy.name}'s picture holds the workbook`).toMatch(/Interactive Workbook/);
    }
    if (mode === 'own') {
      await pages[0].frameLocator('#cpIaOwnFrame').getByRole('button', { name: /Next/ }).click();
      await expect.configure({ soft: true }).poll(async () => (await picture(screens, boys[0].name)).text, { timeout: 30000, message: 'own: his tile follows him to page 2' }).toMatch(/2 ?\/ ?79/);
      await shot(pages[0], 'own-boy1-on-page-2'); await shot(screens, 'own-student-screens-boy1-on-page-2');
    }
    await screens.locator('.board-tile').filter({ hasText: boys[0].name }).locator('.board-mirror').click({ timeout: 10000 }).catch(() => undefined);
    await screens.waitForTimeout(6000);
    await shot(screens, mode + '-student-screens-boy1-opened-large');
    console.log(mode, 'seconds', Math.round((Date.now() - opened) / 1000), JSON.stringify(await screens.evaluate(() => (window as any).ClassPointerLiveMirror?.stats?.())));
    await screens.close();
    await t.locator('.cpia-bar .cpia-stop').click();
    await expect(t.locator('#cpInteractive')).toBeHidden({ timeout: 30000 });
    await t.waitForTimeout(3000);
  }
});
