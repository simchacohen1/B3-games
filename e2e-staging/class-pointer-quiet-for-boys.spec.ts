import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';

// Which messages do boys get only because the teacher opened Class Pointer, started a lesson or opened Student Screens?
// Four fictional boys: Home page, Davening page, the Class Pointer page, and a Home page whose connection to the lesson is blocked (a school filter).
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

  // 1. The teacher opens Class Pointer. Nothing is shared.
  step('teacher opens Class Pointer');
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 90000 }).toBe(true);
  const joined = () => t.evaluate(() => new Set(Array.from((window as any).ClassPointerBridge.presence().values()).map((m: any) => m.studentId)).size);
  await pages[3].locator('#fttConnectionSign').waitFor({ state: 'visible', timeout: 20000 }).catch(() => undefined);
  await all('opened-bar', ['blocked']);
  await expect.poll(joined, { timeout: 90000 }).toBeGreaterThanOrEqual(3);
  await all('opened', ['home', 'davening', 'class-pointer-page']);
  await pages[3].locator('#fttJoinCard').waitFor({ state: 'visible', timeout: 45000 }).catch(() => undefined);
  await all('opened-card', ['blocked']);
  await shot(t, 'teacher-class-pointer-open');

  // 2. He opens Student Screens.
  step('teacher opens Student Screens');
  await t.getByRole('button', { name: /^Student Screens/ }).first().click();
  await pages[0].locator('#cpMirrorNote').waitFor({ state: 'visible', timeout: 30000 }).catch(() => undefined);
  await t.waitForTimeout(5000);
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
  await pages[0].locator('#fttConnectionSign').waitFor({ state: 'visible', timeout: 25000 }).catch(() => undefined);
  await all('teacher-left', ['home', 'davening', 'class-pointer-page']);
  step('teacher opens Class Pointer again');
  await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
  await t.waitForTimeout(12000);
  await all('opened-again', ['home', 'davening', 'class-pointer-page']);

  const seen = await Promise.all(pages.map(p => p.evaluate(() => (window as any).__seen)));
  const findings = { steps: log, boys: Object.fromEntries(seen.map((s, i) => [WHERE[i][0], s])) };
  fs.writeFileSync(path.join(SHOTS, 'findings.json'), JSON.stringify(findings, null, 2));
  console.log('FINDINGS ' + JSON.stringify(findings));
});
