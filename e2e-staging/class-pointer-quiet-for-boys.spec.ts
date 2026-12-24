import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// Boys get no message only because the teacher opened Class Pointer, started a lesson or opened Student Screens (24 Dec 2026).
// What stays: "Class Pointer is open — tap to join." for a page that cannot connect, the ask to share, and one quiet line on Home, always the same.
// Four fictional boys: Home page, Davening page, the Class Pointer page, and a Home page whose connection to the lesson is blocked (a school filter).
// Run it on its own: another spec in the same run would share the class and take the lesson over.
// Everything that newly appears on a boy's page is written down with the moment it appeared (findings.json) and photographed.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="class-pointer-quiet-for-boys.spec.ts" -f students=5
const SITE = String(process.env.FTT_QUIET_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_QUIET_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_QUIET_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_QUIET_BOYS, 'utf8')) as { classId: string; boys: { name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || process.env.FTT_QUIET_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_QUIET_SHOTS || path.join('staging-results', 'quiet-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const teacher = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const boys = FRESH ? FRESH.boys.slice(0, 4) : [];
test.skip(!SITE || !CLASS || !teacher || boys.length < 4, 'NOT VERIFIED: run it with the workflow "Staging browser tests" and students=5.');
test.setTimeout(600000);
test.use({ actionTimeout: 60000 });

const WHERE = [['home', '/'], ['davening', '/davening_student_app_et/index.html'], ['class-pointer-page', '/class-pointer-prototype/student-view.html'], ['blocked', '/']] as const;
const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

// Writes down every piece of the page (children of <body> and <html>) that is on screen now and was not before, with its words.
const recorder = () => {
  const w = window as any; w.__seen = []; let known: Set<string> | null = null;
  const now = () => Array.from(document.querySelectorAll('body > *, html > *:not(head):not(body)')).filter(e => {
    if (/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(e.tagName)) return false;
    const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (e as any).checkVisibility({ visibilityProperty: true, opacityProperty: true });
  }).map(e => (e.id || e.className || e.tagName) + ' | ' + ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160));
  w.__baseline = () => { known = new Set(now()); };
  setInterval(() => { if (!known) return; for (const s of now()) if (!known.has(s)) { known.add(s); w.__seen.push({ at: new Date().toISOString().slice(11, 19), what: s }); } }, 250);
};

test('what boys see when the teacher only opens Class Pointer and Student Screens', async ({ browser }) => {
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const t = await mk(); await signInAdult(t, teacher!, SITE);
  const pages = await Promise.all(boys.map(async (boy, i) => {
    const p = await mk(); await p.addInitScript(recorder);
    if (WHERE[i][0] === 'blocked') await p.addInitScript(() => { (window as any).RTCPeerConnection = function () { throw new Error('blocked for the test'); }; });
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(p.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await p.locator('#studentNameInput').fill(boy.name); await p.locator('#classPinInput').fill(boy.passcode); await p.locator('#studentSignInBtn').click();
    await expect(p.locator('#studentBar:not(.hidden)')).toBeVisible({ timeout: 60000 });
    if (WHERE[i][1] !== '/') await p.goto(SITE + WHERE[i][1], { waitUntil: 'domcontentloaded' });
    return p;
  }));
  const log: { step: string; at: string }[] = [], step = (s: string) => log.push({ step: s, at: new Date().toISOString().slice(11, 19) });
  const all = async (name: string, only?: string[]) => { for (let i = 0; i < pages.length; i++) if (!only || only.includes(WHERE[i][0])) await shot(pages[i], name + '-' + WHERE[i][0]); };
  await t.waitForTimeout(12000);
  for (const p of pages) await p.evaluate(() => (window as any).__baseline());
  await all('before');
  // The quiet line on Home: there before the teacher does anything, readable at once, over nothing, at every window size.
  const line = pages[0].locator('#teacherViewLine');
  const lineNow = async (when: string) => {
    await expect(line, when).toHaveText('Your teachers can view your sols.tools page during class.');
    await expect(line, when).toBeInViewport({ ratio: 1 });
    return JSON.stringify(await line.evaluate(e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.x, r.y, r.width, r.height, c.color, c.fontSize, e.className]; }));
  };
  const lineBefore = await lineNow('before the teacher opens anything');
  const silent = async (when: string, which: Page[]) => { for (const p of which) await expect(p.locator('#cpMirrorNote, #cpMirrorReserve, #fttConnectionSign:visible, #fttJoinCard'), when).toHaveCount(0); };
  const connected = pages.slice(0, 3);

  // 1. The teacher opens Class Pointer. Nothing is shared.
  step('teacher opens Class Pointer');
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 90000 }).toBe(true);
  const joined = () => t.evaluate(() => new Set(Array.from((window as any).ClassPointerBridge.presence().values()).map((m: any) => m.studentId)).size);
  await expect.poll(joined, { timeout: 90000 }).toBeGreaterThanOrEqual(3);
  await silent('Class Pointer is open', connected);
  await all('opened', ['home', 'davening', 'class-pointer-page']);
  await expect(pages[3].locator('#fttJoinCard h2')).toHaveText('Class Pointer is open — tap to join.', { timeout: 60000 });
  expect(await pages[3].locator('#fttJoinCard').innerText()).not.toMatch(/watch|screen|shar|see/i);
  await expect(pages[3].locator('#fttConnectionSign:visible'), 'no bar behind it').toHaveCount(0);
  await all('opened-card', ['blocked']);
  await shot(t, 'teacher-class-pointer-open');

  // 2. He opens Student Screens.
  step('teacher opens Student Screens');
  await t.getByRole('button', { name: /^Student Screens/ }).first().click();
  // Student Screens really is looking at them (their pages are being sent) before "no message" means anything.
  for (const p of pages.slice(0, 2)) await expect.poll(() => p.evaluate(() => (window as any).ClassPointerLiveMirrorStudent?.state?.().recording || false), { timeout: 60000 }).toBe(true);
  await t.waitForTimeout(8000);
  await silent('Student Screens is open', connected);
  expect(await lineNow('while the teacher looks'), 'the line is exactly the same while he is looked at').toBe(lineBefore);
  await all('student-screens', ['home', 'davening', 'class-pointer-page']);
  await shot(t, 'teacher-student-screens');

  // 3. He asks one boy to share: this message stays.
  step('teacher asks to share');
  await t.locator('#askAllShareScreen').click();
  await pages[0].locator('#fttAskShareDialog').waitFor({ state: 'visible', timeout: 30000 });
  await shot(pages[0], 'asked-to-share-home');
  await t.locator('#askAllShareScreen').click();
  await expect(pages[0].locator('#fttAskShareDialog')).toBeHidden({ timeout: 30000 });

  // 4. He leaves Class Pointer and opens it again.
  step('teacher leaves Class Pointer');
  await t.goto(SITE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
  // Longer than the 20 seconds after which a page asks to join: Class Pointer is closed, so nobody may be told that it is open.
  await t.waitForTimeout(40000);
  // (Not the Class Pointer page itself: a boy who opened it may read there that it is waiting for his teacher.)
  await silent('the teacher closed Class Pointer', connected.slice(0, 2));
  await expect(pages[3].locator('#fttJoinCard'), 'it is not open any more').toHaveCount(0);
  expect(await lineNow('after he left')).toBe(lineBefore);
  await all('teacher-left', ['home', 'davening', 'class-pointer-page']);
  step('teacher opens Class Pointer again');
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(joined, { timeout: 90000 }).toBeGreaterThanOrEqual(3);
  await silent('opened again', connected);
  await all('opened-again', ['home', 'davening', 'class-pointer-page']);
  // "Join" opens the Class Pointer page.
  await expect(pages[3].locator('#fttJoinGo')).toBeVisible({ timeout: 60000 });
  await pages[3].locator('#fttJoinGo').click();
  await pages[3].waitForURL(/student-view\.html/, { timeout: 60000 });

  // Home, with the new line, at every window size: nothing on top of anything.
  expect(await overlapsAtEverySize(pages[0])).toEqual([]);
  // Another notice put right under the name bar ("Your grades are in!") does not make the line go away.
  await pages[0].evaluate(() => { const b = document.createElement('div'); b.textContent = 'Another notice'; document.getElementById('studentBar')!.after(b); });
  await expect(line).toBeVisible();
  // The teacher's own look at the home page does not say it.
  await t.goto(SITE + '/?boys=1', { waitUntil: 'domcontentloaded' });
  await expect(t.locator('#studentBar:not(.hidden)')).toBeVisible({ timeout: 60000 });
  await expect(t.locator('#teacherViewLine')).toBeHidden();

  const seen = await Promise.all(pages.slice(0, 3).map(p => p.evaluate(() => (window as any).__seen)));
  const findings = { steps: log, boys: Object.fromEntries(seen.map((s, i) => [WHERE[i][0], s])) };
  fs.writeFileSync(path.join(SHOTS, 'findings.json'), JSON.stringify(findings, null, 2));
  console.log('FINDINGS ' + JSON.stringify(findings));
});
