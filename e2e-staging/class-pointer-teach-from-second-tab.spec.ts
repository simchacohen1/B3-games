import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Live bug 17 Dec 2026: the teacher taught from his SECOND Class Pointer tab, and no boy saw the whiteboard or the Interactive ("0/9 see it").
//   1. second tab: Whiteboard asks first; "Teach from this tab" moves the lesson, and both boys follow without touching anything;
//   2. both boys see the whiteboard he opens there, then the Interactive (2/2 see it);
//   3. the first tab says the lesson moved, and can be used as the Student Screens window;
//   4. a boy on a closed activity sees the lock, and the teacher's page knows it is closed.
// Run on GitHub (Staging browser tests): FTT_TEACHHERE_PREVIEW / _BOYS / _CLASS / _SHOTS are filled in by the run.
const SITE = String(process.env.FTT_TEACHHERE_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_TEACHHERE_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_TEACHHERE_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_TEACHHERE_BOYS, 'utf8')) as { classId: string; className?: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_TEACHHERE_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_TEACHHERE_SHOTS || path.join('staging-results', 'teach-here-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacher = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const boys = FRESH ? FRESH.boys.slice(0, 2) : [];
test.skip(!SITE || !teacher || boys.length < 2 || !CLASS, 'NOT VERIFIED: needs the preview, the staging credentials and 2 fresh boys in a temporary class.');
test.setTimeout(15 * 60 * 1000);
test.use({ actionTimeout: 60000 });

let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts.splice(0)) await c.close().catch(() => undefined); });

// The staging sign-in function does not answer a preview address (see class-pointer-auto-open.spec.ts): relay only it.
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
  const ctx = await browser.newContext({ viewport: size }); contexts.push(ctx);
  const page = await ctx.newPage(); page.on('dialog', d => d.accept().catch(() => undefined));
  await relaySignIn(page); return page;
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
const owns = (p: Page) => p.evaluate(() => { const w = window as any; return w.ClassPointerBridge?.started?.() === true && w.ClassPointerTeacherTabs?.isCompanion?.() === false; }).catch(() => false);
const companion = (p: Page) => p.evaluate(() => (window as any).ClassPointerTeacherTabs?.isCompanion?.() === true).catch(() => false);
const joined = (p: Page) => p.evaluate(() => new Set(Array.from((window as any).ClassPointerBridge?.presence?.().values() || []).filter((m: any) => m.connection?.open).map((m: any) => m.studentId)).size).catch(() => 0);
// The teacher's picture is really on the boy's screen: the lesson is up and its video has a picture.
const seesLesson = (p: Page) => p.evaluate(() => { const o = document.getElementById('fttTeacherLessonOverlay'), v = o?.querySelector('video'); return !!o && o.getBoundingClientRect().width > 0 && !!v && v.videoWidth > 0; }).catch(() => false);

test('teaching from the second tab: the lesson moves there and every boy sees it', async ({ browser }) => {
  const a = await newPage(browser);
  await a.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await a.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await a.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  const classroom = `${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`;
  await a.goto(classroom, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => owns(a), { timeout: 180000 }).toBe(true);
  const kids: Page[] = [];
  for (const boy of boys) { const s = await newPage(browser, { width: 1280, height: 720 }); await signInBoy(s, boy); kids.push(s); }
  await expect.poll(() => joined(a), { timeout: 300000, message: 'both boys join' }).toBe(2);

  // 1. The second tab, opened as Teacher Home's Student Screens button opens it.
  const b = await a.context().newPage(); b.on('dialog', d => d.accept().catch(() => undefined));
  await b.goto(classroom + '&view=screens', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => companion(b), { timeout: 60000 }).toBe(true);
  await expect.poll(() => joined(b), { timeout: 60000 }).toBe(2);
  const ask = b.locator('#cpTeachHere');
  await b.locator('[data-source="openWhiteboard"]').click();
  await expect(ask).toBeVisible();
  await shot(b, 'second-tab-asks-before-teaching');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(await owns(a), 'Cancel: the first tab goes on teaching').toBe(true);
  await b.locator('[data-source="openWhiteboard"]').click();
  await b.locator('#cpTeachHereYes').click();
  await expect.poll(() => owns(b), { timeout: 60000, message: 'the second tab teaches now' }).toBe(true);
  await expect(a.locator('#cpTakenOverNotice')).toContainText('Your lesson moved to your other tab');
  await shot(a, 'first-tab-says-the-lesson-moved');
  const from = Date.now();
  await expect.poll(() => joined(b), { timeout: 120000, message: 'both boys follow by themselves' }).toBe(2);
  console.log('both boys followed after', Math.round((Date.now() - from) / 1000), 'seconds');

  // 2. What he opens here now reaches both boys.
  await b.locator('[data-source="openWhiteboard"]').click();
  await b.getByRole('button', { name: /Show to students/ }).first().click();
  for (const [i, s] of kids.entries()) await expect.poll(() => seesLesson(s), { timeout: 90000, message: 'boy ' + (i + 1) + ' sees the whiteboard' }).toBe(true);
  await shot(b, 'second-tab-teaching-whiteboard'); await shot(kids[0], 'boy1-sees-the-whiteboard'); await shot(kids[1], 'boy2-sees-the-whiteboard');
  await b.evaluate(() => { void (window as any).ClassPointerInteractive.open({ html: '<!doctype html><title>Pesukim</title><body><h1>Parsha workbook test page</h1><button>Next</button></body>', name: 'Workbook test', mode: 'own' }); });
  await expect(b.locator('#cpiaSee')).toHaveText('✓ 2/2 see it', { timeout: 120000 });
  await shot(b, 'second-tab-interactive-2-of-2-see-it'); await shot(kids[0], 'boy1-sees-the-interactive');

  // 3. The first tab becomes the Student Screens window of the lesson.
  await a.getByRole('button', { name: 'Use this tab for Student Screens' }).click();
  await expect.poll(() => companion(a), { timeout: 60000 }).toBe(true);
  expect(await owns(b), 'the lesson stays in the second tab').toBe(true);

  // 4. An activity that is closed for the class: the boy is behind the lock and the teacher's page knows.
  await b.evaluate(() => (window as any).ClassPointerInteractive.stop(true));
  await kids[0].goto(SITE + '/shorashim/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => kids[0].evaluate(() => (window as any).B3GameGate?.isLocked?.()), { timeout: 60000, message: 'Shorashim is closed for this class' }).toBe(true);
  await expect.poll(() => b.evaluate(() => Array.from((window as any).ClassPointerBridge.presence().values()).some((m: any) => m.closed === true && /Shorashim/i.test(m.activity))), { timeout: 60000 }).toBe(true);
  await shot(kids[0], 'boy1-closed-shorashim-shows-the-lock');
});
