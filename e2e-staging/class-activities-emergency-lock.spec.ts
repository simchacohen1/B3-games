import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { branchBuild } from './branch-build';

// The mivtza (issue #1683) and the real emergency lock. IT CLOSES THE WHOLE STAGING SITE FOR EVERY SESSION for about a minute, so it does nothing
// unless the owner said yes to it by name and every other session was told: then put the end of the agreed time (New York offset, at most two hours
// ahead) in APPROVED_UNTIL, commit, run it alone, and empty it again. A date that has passed switches it off by itself.
const APPROVED_UNTIL = '2026-12-31T09:20:00-05:00';
// The value from before is put back three ways: at the end of the test, after a failure, and by the database itself if this browser disappears.
const until = APPROVED_UNTIL ? Date.parse(APPROVED_UNTIL) : 0, allowed = until > Date.now() && until < Date.now() + 2 * 3600000;
const SITE = String(process.env.FTT_ACTEMERG_PREVIEW || '').replace(/\/$/, ''), CLASS = String(process.env.FTT_ACTEMERG_CLASS || '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_ACTEMERG_PREVIEW must be a fun-torah-tools-staging address.');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const SHOTS = process.env.FTT_ACTEMERG_SHOTS || path.join('staging-results', 'class-activities-emergency-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boyAccount = credentials?.studentAccounts.find(s => s.name === 'Test Student A2');
const adults = credentials?.adultAccounts || [], ownerAccount = adults.find(a => a.role === 'owner'), rebbi = adults.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const contexts: BrowserContext[] = [], KEY = 'b3Games/siteSettings/siteEnabled', HTML = fs.readFileSync(path.join(__dirname, 'fixtures', 'class-activity-approval.html'), 'utf8');
let owner: Page, teacher: Page, boy: Page, id = '', before: boolean | null | undefined;
const call = (page: Page, body: Record<string, unknown>) => page.evaluate(async b => {
  const auth = (window as any).firebase.auth(); await auth.authStateReady?.();
  for (let i = 0; !auth.currentUser && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await auth.currentUser.getIdToken() }, body: JSON.stringify(b) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}, body);
const readSwitch = () => owner.evaluate(async k => (await (window as any).firebase.database().ref(k).once('value')).val(), KEY);
const inside = (p: Page) => p.frameLocator('iframe[sandbox]');
const state = async () => { const d = (await call(boy, { action: 'approvalState', id })).data; return [d.counts, d.mivtza.mine, d.mivtza.classTotal]; };
async function putBack() {
  if (before === undefined) return;
  await owner.evaluate(async ([k, v]) => { const r = (window as any).firebase.database().ref(k as string); await r.set(v); await r.onDisconnect().cancel(); }, [KEY, before] as [string, boolean | null]);
  expect(await readSwitch(), 'the emergency switch is as it was').toBe(before); before = undefined;
}

test.describe.configure({ mode: 'serial', retries: 0 });
test.setTimeout(5 * 60 * 1000);
test.skip(!allowed || !SITE || !CLASS || !boyAccount || !ownerAccount || !rebbi, 'NOT VERIFIED: the emergency lock test needs the owner\'s own approval and APPROVED_UNTIL');

test.beforeAll(async ({ browser: plain }) => {
  const browser = await branchBuild(plain, SITE);
  [owner, teacher, boy] = await Promise.all([1, 2, 3].map(async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; }));
  await signInAdult(owner, ownerAccount!, SITE); await signInAdult(teacher, rebbi!, SITE);
  await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await boy.locator('#studentNameInput').fill(boyAccount!.name, { timeout: 30000 }); await boy.locator('#classPinInput').fill(boyAccount!.passcode); await boy.locator('#studentSignInBtn').click();
  const pick = boy.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true }); await pick.or(boy.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(boy.locator('#studentBar')).toBeVisible({ timeout: 45000 });
});
test.afterAll(async () => { try { await putBack(); } finally { try { if (id) await call(owner, { action: 'delete', id }); } finally { for (const c of contexts) await c.close(); } } });

test('the emergency lock closes the mivtza, nothing opens it, and afterwards everything is as it was', async () => {
  const up = await call(owner, { action: 'upload', name: 'Emergency sample ' + CLASS.slice(5), classIds: [CLASS], html: HTML }); expect(up.status, JSON.stringify(up.data)).toBe(200); id = up.data.id;
  const save = () => call(owner, { action: 'mivtzaSave', id, on: true, title: 'Yud Shevat Mivtza', day: '2027-01-18', classes: [CLASS] }); expect((await save()).status).toBe(200);
  await boy.goto(`${SITE}/class-activities/mivtza.html`, { waitUntil: 'domcontentloaded' }); await expect(inside(boy).locator('#counts')).toHaveText('0 approved, 0 waiting, 0 sent back', { timeout: 60000 });
  for (const t of ['I helped', 'I shared']) { await inside(boy).locator('#text').fill(t); await inside(boy).locator('#send').click(); await expect(inside(boy).locator('li', { hasText: t })).toBeVisible({ timeout: 30000 }); }
  const s = (await call(teacher, { action: 'approvals', classId: CLASS })).data.activities.find((a: any) => a.id === id).students[0], e = s.entries.find((x: any) => x.text === 'I helped');
  expect((await call(teacher, { action: 'approvalDecide', id, classId: CLASS, studentId: s.studentId, entryId: e.id, rev: e.rev, decision: 'approve' })).status).toBe(200);
  const kept = await state(); expect(kept).toEqual([{ pending: 1, approved: 1, sentBack: 0 }, 1, 1]);

  const was = await readSwitch(); expect(was, 'staging is already in an emergency lock: someone else is using it').not.toBe(false); before = was;
  // The way back is registered in the database BEFORE anything is closed.
  await owner.evaluate(async ([k, v]) => { const r = (window as any).firebase.database().ref(k as string); await r.onDisconnect().set(v); await r.set(false); }, [KEY, was] as [string, boolean | null]);
  try {
    await expect(boy.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 30000 }); await expect(boy.locator('iframe')).toHaveCount(0); await boy.screenshot({ path: path.join(SHOTS, '01-boy-closed.png') });
    const shut = async (what: string) => {
      for (const action of ['open', 'approvalState', 'approvalSubmit']) { const r = await call(boy, { action, id, entry: { id: 'late', date: '2026-12-30', text: 'late' } }); expect(r.status, what + ': ' + action).toBe(403); }
      expect((await call(boy, { action: 'mivtza' })).data.mivtza ?? null, what + ': home').toBeNull();
    };
    await shut('locked'); await save(); await shut('the owner saved the mivtza again');
    await call(teacher, { action: 'mivtzaPause', id, classId: CLASS, paused: false }); await shut('the rebbi pressed Open it again');
    await boy.goto(SITE + '/', { waitUntil: 'domcontentloaded' }); await boy.waitForTimeout(5000); await expect(boy.locator('#mivtzaPanel')).toBeHidden(); await boy.screenshot({ path: path.join(SHOTS, '02-home-emergency.png') });
  } finally { await putBack(); }
  await expect(boy.locator('#mivtzaPanel')).toBeVisible({ timeout: 45000 });
  await boy.goto(`${SITE}/class-activities/mivtza.html`, { waitUntil: 'domcontentloaded' }); await expect(inside(boy).locator('#counts')).toHaveText('1 approved, 1 waiting, 0 sent back', { timeout: 60000 }); expect(await state()).toEqual(kept);
  await boy.screenshot({ path: path.join(SHOTS, '03-open-again.png') });
});
