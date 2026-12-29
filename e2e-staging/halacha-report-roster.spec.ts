import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { findOverlaps } from '../e2e/helpers/overlap-detector';

// Halacha teacher report: every boy of the chosen class is listed; completed, saved with none completed, nothing saved and could-not-be-read
// are four different answers; a boy in two classes is listed once; the class stays chosen after a scrapbook; nothing is written.
// Staging preview only, fictional accounts, made-up boys, the run's OWN temporary class plus two made here. All of it is removed at the end.
const SITE = String(process.env.FTT_HALROS_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HALROS_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_HALROS_CLASS || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class.');
const SHOTS = process.env.FTT_HALROS_SHOTS || path.join('staging-results', 'halacha-report-roster');
fs.mkdirSync(SHOTS, { recursive: true });
const creds = loadCredentials();
const owner = creds?.adultAccounts.find(a => a.role === 'owner'), teacher = creds?.adultAccounts.find(a => a.role === 'teacher');
test.skip(!SITE || !CLASS || !owner || !teacher, 'NOT VERIFIED: set FTT_HALROS_PREVIEW, FTT_HALROS_CLASS and the fictional credentials');
test.setTimeout(6 * 60 * 1000);

const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com', WS = 'b3Games/workspaces/b3-2026';
const token = () => process.env.ACCESS_TOKEN || execSync('gcloud auth application-default print-access-token', { encoding: 'utf8' }).trim();
async function patch(values: Record<string, unknown>) {
  const r = await fetch(`${DB}/.json?access_token=${encodeURIComponent(token())}`, { method: 'PATCH', body: JSON.stringify(values) });
  if (!r.ok) throw new Error('staging write failed ' + r.status);
}
async function read(p: string): Promise<any> { const r = await fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(token())}`); if (!r.ok) throw new Error('staging read failed ' + r.status); return r.json(); }

const slug = CLASS.toLowerCase().replace(/[^a-z0-9]+/g, '_'), id = (n: string) => `spec_hal_${n}_${slug}`;
const SHARED = id('shared'), ZERO = id('zero'), NONE = id('none'), DENIED = id('denied'), SECONDBOY = id('second'), OTHERBOY = id('other');
const SECOND = CLASS + '-SECOND', SECOND_NAME = 'Spec Second Class', OTHER = CLASS + '-OTHER', OTHER_NAME = 'Spec Not This Teacher';
const book = (s: string) => `b3Games/students/${s}/halacha/siman1`;
// The loading cover must be gone before a picture is taken (and it must really go).
const shot = async (p: Page, n: string) => { await expect(p.locator('html')).not.toHaveAttribute('aria-busy', 'true'); await p.screenshot({ path: path.join(SHOTS, n) }); };
// Makes reads of ONE address fail in this browser only (sessionStorage.specFail). Nothing on staging changes.
const canFail = (p: Page) => p.addInitScript(() => {
  let v: any;
  Object.defineProperty(window, 'B3HalachaReport', { configurable: true, get: () => v, set: x => {
    v = x; const proto = (window as any).firebase.database.Reference.prototype, once = proto.once;
    proto.once = function (...a: any[]) { const at = sessionStorage.getItem('specFail'); return at && String(this).endsWith('/' + at) ? Promise.reject(new Error('refused by the spec')) : once.apply(this, a); };
  } });
});
const open = async (p: Page, q: string) => { await p.goto(`${SITE}/halacha/teacher.html${q}`, { waitUntil: 'domcontentloaded' }); await expect(p.locator('#fClass')).toBeVisible({ timeout: 90000 }); };

test('every boy of the class, four different answers, class kept, nothing written', async ({ browser }) => {
  const errors: string[] = [], size = { viewport: { width: 1366, height: 768 }, timezoneId: 'America/New_York' };
  const tctx = await browser.newContext(size), octx = await browser.newContext(size), p = await tctx.newPage(), op = await octx.newPage();
  for (const x of [p, op]) { x.on('pageerror', e => errors.push(String(e))); x.setDefaultTimeout(45000); await canFail(x); }
  let undo: Record<string, unknown> | null = null;
  try {
    await signInAdult(p, teacher!, SITE);
    const uid = await p.evaluate(() => (window as any).firebase.auth().currentUser.uid as string);
    const cls = (await read(`${WS}/classes/${CLASS}`)) || {}, t = Date.now(), school = cls.schoolId ? { schoolId: cls.schoolId } : {};
    const own = Object.values(cls.members || {}).filter((m: any) => !m || m.active !== false).length;
    const extra = (cid: string, name: string, members: Record<string, unknown>) => ({ [`${WS}/classes/${cid}`]: { name, active: true, ...school, toolGrants: { halacha: true }, halachaAccess: { maxSiman: 'ב' }, members } });
    const boy = (name: string) => ({ name, active: true });
    const add: Record<string, unknown> = {
      [`${WS}/classes/${CLASS}/toolGrants/halacha`]: true,
      [`${WS}/classes/${CLASS}/members/${SHARED}`]: boy('Spec Boy Two Classes'), [`${WS}/classes/${CLASS}/members/${ZERO}`]: boy('Spec Boy Started'),
      [`${WS}/classes/${CLASS}/members/${NONE}`]: boy('Spec Boy Nothing Saved'), [`${WS}/classes/${CLASS}/members/${DENIED}`]: boy('Spec Boy Not Readable'),
      ...extra(SECOND, SECOND_NAME, { [SHARED]: boy('Spec Boy Two Classes'), [SECONDBOY]: boy('Spec Boy Second Class') }),
      ...extra(OTHER, OTHER_NAME, { [OTHERBOY]: boy('Spec Boy Other Teacher') }),
      [book(SHARED)]: { version: 1, updatedAt: t - 60000, state: { a_done: true, b_done: true, a_theme: 'sky' } },
      [book(ZERO)]: { version: 1, updatedAt: t - 120000, state: { a_theme: 'sky' } },
      [book(DENIED)]: { version: 1, updatedAt: t - 120000, state: { a_done: true } },
      [book(SECONDBOY)]: { version: 1, updatedAt: t - 180000, state: { a_done: true } },
      [book(OTHERBOY)]: { version: 1, updatedAt: t - 180000, state: { a_done: true } }
    };
    for (const c of [CLASS, SECOND]) { add[`${WS}/teachers/${uid}/classIds/${c}`] = true; if (c === CLASS) add[`${WS}/classes/${c}/teacherIds/${uid}`] = true; }
    for (const s of [SHARED, ZERO, NONE, DENIED, SECONDBOY]) add[`${WS}/teacherStudentIndex/${uid}/${s}`] = true;
    undo = Object.fromEntries(Object.keys(add).map(k => [k, null]));
    await patch(add);
    const books = () => Promise.all([SHARED, ZERO, NONE, DENIED, SECONDBOY].map(s => read(book(s))).concat([CLASS, SECOND].map(c => read(`${WS}/classes/${c}/halachaAccess`))));
    const before = await books();
    const row = (s: string) => p.locator(`#grid [data-student="${s}"]`);
    const four = async (r: (s: string) => ReturnType<Page['locator']>) => {
      await expect(r(SHARED)).toContainText('2 of 32 sections completed'); await expect(r(SHARED)).toContainText('Last saved');
      await expect(r(ZERO)).toContainText('Saved work · 0 of 32 sections completed');
      await expect(r(NONE)).toContainText('No saved work'); await expect(r(NONE)).not.toContainText('Last saved');
      await expect(r(DENIED)).toContainText('Could not be read'); await expect(r(DENIED)).not.toContainText('No saved work');
      for (const s of [SHARED, ZERO]) await expect(r(s).locator('button')).toHaveText('Open scrapbook');
      for (const s of [NONE, DENIED]) await expect(r(s).locator('button')).toHaveCount(0);
    };

    // ---- One class: all of its boys, and nobody else.
    await p.evaluate(x => sessionStorage.setItem('specFail', x), book(DENIED));
    await open(p, `?class=${CLASS}`);
    await four(row);
    await expect(p.locator('#grid [data-student]')).toHaveCount(own + 4);
    await expect(row(SECONDBOY)).toHaveCount(0);
    await expect(p.locator('#status')).toContainText(`${own + 4} boys`);
    await expect(p.locator('#status')).toContainText('1 could not be read');
    await expect(p.locator('#accessRows')).toContainText('א');
    await expect(row(SHARED).locator('button'), 'the boys are on the first screen').toBeInViewport();
    await expect(p.locator('#accessBox')).toBeInViewport();
    await shot(p, '1-one-class-every-boy.png');

    // ---- The other class, then a scrapbook and back: the class stays.
    await p.locator('#fClass').selectOption(SECOND);
    await expect(p.locator('#grid [data-student]')).toHaveCount(2);
    await expect(row(SHARED)).toHaveCount(1);
    await expect(p).toHaveURL(new RegExp('class=' + SECOND));
    await row(SHARED).locator('button').click();
    await p.waitForURL(/teacherView=/);
    await expect(p.locator('#cloudSaveStatus')).toBeAttached();
    await p.waitForTimeout(3000);
    await expect(p.locator('#b3-gate-overlay'), 'no "Choose your class" in between').toBeHidden();
    await expect(p.locator('body')).toContainText('Teacher view');
    await shot(p, '2-scrapbook-opened-read-only.png');
    await p.locator('#b3NavBack').click();
    await p.waitForURL(/halacha\/teacher\.html/);
    await expect(p.locator('#fClass')).toHaveValue(SECOND);
    await expect(p.locator('#grid [data-student]')).toHaveCount(2);
    await shot(p, '3-back-to-the-same-class.png');

    // ---- All classes: the shared boy once, with both his classes; the class of another teacher is never shown.
    await p.locator('#fClass').selectOption('');
    await expect(row(SECONDBOY)).toHaveCount(1); await expect(row(SHARED)).toHaveCount(1);
    await expect(row(SHARED)).toContainText(SECOND_NAME);
    await expect(row(OTHERBOY)).toHaveCount(0);
    expect(await p.locator('body').innerText()).not.toContain(OTHER_NAME);
    await shot(p, '4-all-classes-shared-boy-once.png');
    for (const [w, h] of [[1024, 768], [1280, 720], [1366, 768]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(800); expect(await findOverlaps(p), `nothing overlaps at ${w}`).toEqual([]); }
    await open(p, `?class=${OTHER}`);
    await expect(row(OTHERBOY)).toHaveCount(0);
    await expect(p.locator('#fClass')).not.toHaveValue(OTHER);

    // ---- A class that cannot be read is said to be not known.
    await p.evaluate(x => sessionStorage.setItem('specFail', x), `${WS}/classes/${SECOND}`);
    await open(p, `?class=${SECOND}`);
    await expect(p.locator('#status')).toContainText('could not be read, so its boys and their work are not known');
    await expect(p.locator('#grid [data-student]')).toHaveCount(0);
    await shot(p, '5-class-could-not-be-read.png');
    await p.locator('#fClass').selectOption(CLASS);
    await expect(p.locator('#grid [data-student]')).toHaveCount(own + 4);
    await p.locator('#fClass').selectOption('');
    await expect(p.locator('#status')).toContainText('could not be read, so those boys are not listed here');

    // ---- Inside Class Reports: the same boys and answers, the shared boy filter, and back to all boys.
    await p.evaluate(x => sessionStorage.setItem('specFail', x), book(DENIED));
    await p.goto(`${SITE}/class-reports/index.html?class=${CLASS}&tool=halacha`, { waitUntil: 'domcontentloaded' });
    const f = p.frameLocator('#view iframe'), inner = (s: string) => f.locator(`#grid [data-student="${s}"]`);
    await expect(inner(SHARED)).toBeVisible({ timeout: 90000 });
    await four(inner as any);
    await expect(f.locator('#grid [data-student]')).toHaveCount(own + 4);
    await expect(inner(SECONDBOY)).toHaveCount(0);
    await expect(f.locator('#accessBox')).toBeHidden(); await expect(f.locator('#classPick')).toBeHidden();
    await shot(p, '6-inside-class-reports.png');
    await p.locator('#fText').fill('Spec Boy Nothing');
    await expect(f.locator('#grid [data-student]')).toHaveCount(1); await expect(inner(NONE)).toBeVisible();
    await p.locator('#fClear').click();
    await expect(f.locator('#grid [data-student]')).toHaveCount(own + 4);
    await inner(SHARED).locator('button').click();
    await expect(p.locator('#backAll')).toBeVisible();
    await p.waitForTimeout(3000);
    await expect(f.locator('#b3-gate-overlay')).toBeHidden();
    await shot(p, '6b-scrapbook-inside-class-reports.png');
    await p.locator('#backAll').click();
    await expect(f.locator('#grid [data-student]')).toHaveCount(own + 4, { timeout: 90000 });
    await expect(p.locator('#fClass')).toHaveValue(CLASS);
    await p.locator('#fClass').selectOption(SECOND);
    await expect(inner(SECONDBOY)).toBeVisible({ timeout: 90000 });
    await expect(f.locator('#grid [data-student]')).toHaveCount(2);

    // ---- Smaller windows.
    await open(p, `?class=${CLASS}`);
    for (const [w, h] of [[1280, 720], [1024, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `no side scroll at ${w}`).toBeLessThanOrEqual(1);
      await shot(p, `7-window-${w}.png`);
    }

    // ---- The owner: the same class, the same boys.
    await signInAdult(op, owner!, SITE);
    await open(op, `?class=${SECOND}`);
    await expect(op.locator('#grid [data-student]')).toHaveCount(2);
    await shot(op, '8-owner-one-class.png');

    expect(await books(), 'saved work and Siman access are exactly as before').toEqual(before);
    expect(errors, 'no page errors').toEqual([]);
  } finally {
    if (undo) await patch(undo);
    await tctx.close(); await octx.close();
  }
});
