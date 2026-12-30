import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, watchPage, signInAdult, FORBIDDEN_HOSTS } from './staging-common';
import { branchBuild } from './branch-build';

// #1663 Who did it? with #1662's class fix, on the REAL staging homework server with TWO temporary fictional classes made for
// this run (class 1: test_student_alef and test_student_alef2; class 2: test_student_alef only). The sign-in token is made slow on
// purpose (2 s), so the switches land inside the wait, as on a slow school connection. Checked, in the grid:
//   - A -> B -> A: the grid ends with class 1's boys and homework only, and the load for B asked for B;
//   - Mark done from a grid cell, then a switch inside the wait: saved on class 1 only (server checked); class 2's grid shows only
//     its own boy and homework; back on class 1 the cell shows Done;
//   - every request names one of this run's classes; nothing goes to a live server.
// Only the fictional teacher's own test homework is made (and deleted). No rules, functions, permissions or real records.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="homework-who-did-it-classes.spec.ts" -f students=2
const SITE = String(process.env.FTT_HWWDC_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HWWDC_PREVIEW must be a fun-torah-tools-staging address.');
const HW_SITE = 'https://fun-torah-tools-staging.web.app';
const C1 = String(process.env.FTT_HWWDC_CLASS || ''), C2 = String(process.env.FTT_HWWDC_CLASS2 || ''), TOKEN = String(process.env.ACCESS_TOKEN || '');
for (const c of [C1, C2]) if (c && (!/^TEST-[A-Z0-9-]+$/.test(c) || ['TEST-ALEF', 'TEST-BEIS'].includes(c))) throw new Error('Use the run\'s own temporary classes.');
const SHOTS = process.env.FTT_HWWDC_SHOTS || path.join('staging-results', 'hwwdc-shots');
const teacherAccount = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && /^teacher\.alef@/.test(a.email));
test.skip(!SITE || !C1 || !C2 || !TOKEN || !teacherAccount, 'NOT VERIFIED: needs the FTT_HWWDC_* variables (two temporary classes), ACCESS_TOKEN and the fictional teacher');
test.setTimeout(300000);

const SHARED = 'test_student_alef', ONLY1 = 'test_student_alef2';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
async function patch(values: Record<string, unknown>) {
  const r = await fetch(`${DB}/.json?access_token=${encodeURIComponent(TOKEN)}`, { method: 'PATCH', body: JSON.stringify(values) });
  if (!r.ok) throw new Error('staging seed failed ' + r.status);
}
const shot = async (page: Page, name: string) => { await page.mouse.move(2, 2); await page.waitForTimeout(500); return page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const LIVE_SERVERS = FORBIDDEN_HOSTS.filter(h => /firebaseio|cloudfunctions|firebaseapp|firebasestorage/.test(h));
const namesLiveServer = (text: string) => { const t = text.toLowerCase(); return LIVE_SERVERS.some(h => t.includes(h)); };
async function serveBranch(page: Page) {
  if (SITE === HW_SITE) return;   // no free preview place: branchBuild already gives this browser the branch's own pages
  await page.route(u => u.origin === HW_SITE, async r => {
    if (r.request().method() !== 'GET') return r.continue();
    const u = new URL(r.request().url());
    const resp = await r.fetch({ url: SITE + u.pathname + u.search }).catch(() => null);
    if (!resp || !resp.ok()) return r.continue();
    const type = resp.headers()['content-type'] || '';
    let body: Buffer;
    try { body = await resp.body(); } catch { return r.continue().catch(() => undefined); }
    if (!u.pathname.startsWith('/staging/') && /text|javascript|json/.test(type) && namesLiveServer(body.toString('utf8'))) throw new Error(u.pathname + ' on the branch preview still names a live server; refusing to serve it.');
    return r.fulfill({ status: 200, headers: { 'content-type': type, 'cache-control': 'no-store' }, body }).catch(() => undefined);
  });
}

test('Who did it?: a quick class switch during a slow sign-in shows, asks for and saves only the right class', async ({ browser: real }) => {
  const browser = await branchBuild(real, SITE);   // a preview address: unchanged; the main staging address: this branch's own build
  fs.mkdirSync(SHOTS, { recursive: true });
  const tag = Date.now().toString(36).slice(-5);
  const grants: Record<string, unknown> = {};
  for (const c of [C1, C2]) grants[`b3Games/workspaces/b3-2026/classes/${c}/toolGrants/homework`] = true;
  await patch(grants);

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const t = await ctx.newPage();
  const tw = await watchPage(t);
  await serveBranch(t);
  const sent: { action: string; classId: string }[] = [];
  t.on('request', r => {
    if (r.method() !== 'POST' || !/\/homeworkPortal$/.test(new URL(r.url()).pathname)) return;
    try { const b = JSON.parse(r.postData() || '{}'); sent.push({ action: String(b.action || ''), classId: String(b.classId || '') }); } catch { /* not JSON */ }
  });
  const made: { cls: string; id: string }[] = [];
  const api = (cls: string, body: any) => t.evaluate(async b => (window as any).HomeworkCommon.call(b, await (window as any).firebase.auth().currentUser.getIdToken()), { classId: cls, ...body });
  const statusOf = async (cls: string, aid: string, sid: string) => {
    const r: any = await api(cls, { action: 'teacherList' });
    const a = (r.assignments || []).find((x: any) => x.id === aid);
    return a && a.students && a.students[sid] ? String(a.students[sid].status) : '';
  };
  async function openTeacher(cls: string) {
    for (let tries = 0; tries < 3; tries++) {
      await t.goto(HW_SITE + '/assignment-center/teacher.html?class=' + cls, { waitUntil: 'domcontentloaded' });
      if (await t.locator('#app').waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)) break;
    }
    await expect(t.locator('#app')).toBeVisible({ timeout: 15000 });
  }
  const cell = (aid: string, boy: string) => t.locator(`#wdTable [data-assignment-id="${aid}"][data-boy="${boy}"]`);
  const row = (boy: string) => t.locator(`#wdTable tbody tr[data-boy="${boy}"]`);
  const slowToken = () => t.evaluate(() => {
    const u = (window as any).firebase.auth().currentUser, orig = u.getIdToken.bind(u);
    if (u.__slow) return; u.__slow = true;
    u.getIdToken = async (...a: unknown[]) => { await new Promise(r => setTimeout(r, 2000)); return orig(...a); };
  });
  let A1 = '', B2 = '';
  try {
    await signInAdult(t, teacherAccount!, HW_SITE);
    await t.getByText('Teacher Home').first().waitFor({ timeout: 30000 }).catch(() => undefined);
    await openTeacher(C1);
    await t.evaluate(() => { try { localStorage.removeItem('hwReportView'); } catch (e) { /* none */ } });
    A1 = (await api(C1, { action: 'create', title: 'Alef one · ' + tag, details: 'Fictional test homework.', studentIds: [SHARED, ONLY1],
      items: [{ type: 'other', note: 'Fictional' }], publishNow: true })).id;
    made.push({ cls: C1, id: A1 });
    B2 = (await api(C2, { action: 'create', title: 'Beis two · ' + tag, details: 'Fictional test homework.', studentIds: [SHARED],
      items: [{ type: 'other', note: 'Fictional' }], publishNow: true })).id;
    made.push({ cls: C2, id: B2 });

    await openTeacher(C1);
    expect(await t.evaluate(() => fetch('/assignment-center/teacher.html', { cache: 'no-store' }).then(r => r.text()))).toContain('id="viewMatrix"');   // this branch's page
    await t.locator('#openAssignments').click();
    await expect(t.locator('#viewMatrix')).toHaveAttribute('aria-pressed', 'true');
    await expect(cell(A1, ONLY1)).toBeVisible({ timeout: 30000 });
    await shot(t, '01-grid-class-one');

    // ---------- A -> B -> A inside a slow sign-in ----------
    await slowToken();
    const mark = sent.length;
    await t.locator('#cls').selectOption(C2);
    await t.waitForTimeout(400);
    await t.locator('#cls').selectOption(C1);
    await expect.poll(() => sent.slice(mark).filter(x => x.action === 'teacherList').map(x => x.classId), { timeout: 30000 })
      .toEqual(expect.arrayContaining([C2, C1]));
    const lists = sent.slice(mark).filter(x => x.action === 'teacherList').map(x => x.classId);
    expect(lists[0]).toBe(C2);
    expect(lists[lists.length - 1]).toBe(C1);
    await expect(cell(A1, ONLY1)).toBeVisible({ timeout: 30000 });
    await t.waitForTimeout(3000);
    await expect(t.locator(`#wdTable [data-assignment-id="${B2}"]`)).toHaveCount(0);
    await expect(t.locator('#wdTable')).not.toContainText('Beis two');
    await shot(t, '02-grid-after-a-b-a-class-one-only');

    // ---------- Mark done from a cell, then a switch inside the wait ----------
    await cell(A1, SHARED).click();
    const panel = t.locator('#boyPanel');
    await expect(panel).toBeVisible({ timeout: 15000 });
    const markAt = sent.length;
    await panel.locator('button.primary-action').first().click();   // ✓ Mark done (handed it in another way)
    await t.waitForTimeout(300);
    await t.locator('#cls').selectOption(C2);
    await expect.poll(() => sent.slice(markAt).find(x => x.action === 'markComplete')?.classId, { timeout: 30000 }).toBe(C1);
    await expect(cell(B2, SHARED)).toBeVisible({ timeout: 30000 });
    await t.waitForTimeout(3000);
    await expect(row(ONLY1)).toHaveCount(0);
    await expect(t.locator('#wdTable')).not.toContainText('Alef one');
    await shot(t, '03-grid-class-two-only-its-own');
    await expect.poll(() => statusOf(C1, A1, SHARED), { timeout: 30000 }).toBe('approved');
    expect(await statusOf(C2, B2, SHARED)).not.toBe('approved');
    await t.locator('#cls').selectOption(C1);
    await expect(cell(A1, SHARED)).toHaveAttribute('data-cell', 'done', { timeout: 30000 });
    await expect(cell(A1, ONLY1)).not.toHaveAttribute('data-cell', 'done');
    await shot(t, '04-grid-back-on-one-done');

    expect(sent.filter(x => x.classId && ![C1, C2].includes(x.classId))).toEqual([]);
    expect(tw.productionRequests).toEqual([]);
    expect(tw.pageErrors).toEqual([]);
  } finally {
    for (const m of made) await api(m.cls, { action: 'deletePermanently', assignmentId: m.id, confirm: true }).catch(() => undefined);
    await ctx.close();
  }
});
