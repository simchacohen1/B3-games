import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, watchPage, signInAdult, FORBIDDEN_HOSTS } from './staging-common';
import { branchBuild } from './branch-build';

// #1662: every Assignments request carries the class that was chosen when it STARTED, not the class chosen after the
// sign-in wait. On the REAL staging homework server, in a real browser, with TWO temporary fictional classes made for this run
// (class 1: test_student_alef and test_student_alef2; class 2: test_student_alef only). The page's sign-in token is made slow on
// purpose (2 s), so a quick switch lands inside the wait, the way it does on a slow school connection.
// Checked:
//   - A -> B -> A while the token is slow: the load started for B asks for B (main's old line asked for A), and the screen ends
//     on A's own work with nothing of B's;
//   - a write: Mark done on class 1, then a switch to class 2 inside the wait: the server saves it on class 1 only, the screen
//     shows class 2's own work, and back on class 1 the boy shows Done; Undo Mark done brings him back, also from the server;
//   - every request names one of this run's two classes, and nothing goes to a live server.
// Only the fictional teacher's own test homework is made (and deleted). The staging-only token turns the Assignments tool on
// for the two temporary classes. No rules, functions, permissions or real records are touched.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="homework-class-switch-read.spec.ts" -f students=2
// When staging has no free preview place, add -f preview_url=https://fun-torah-tools-staging.web.app (branch-build.ts serves this branch).
const SITE = String(process.env.FTT_HWCSR_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_HWCSR_PREVIEW must be a fun-torah-tools-staging address.');
const HW_SITE = 'https://fun-torah-tools-staging.web.app';
const C1 = String(process.env.FTT_HWCSR_CLASS || ''), C2 = String(process.env.FTT_HWCSR_CLASS2 || ''), TOKEN = String(process.env.ACCESS_TOKEN || '');
for (const c of [C1, C2]) if (c && (!/^TEST-[A-Z0-9-]+$/.test(c) || ['TEST-ALEF', 'TEST-BEIS'].includes(c))) throw new Error('Use the run\'s own temporary classes.');
const SHOTS = process.env.FTT_HWCSR_SHOTS || path.join('staging-results', 'hwcsr-shots');
const teacherAccount = loadCredentials()?.adultAccounts.find(a => a.role === 'teacher' && /^teacher\.alef@/.test(a.email));
test.skip(!SITE || !C1 || !C2 || !TOKEN || !teacherAccount, 'NOT VERIFIED: needs the FTT_HWCSR_* variables (two temporary classes), ACCESS_TOKEN and the fictional teacher');
test.setTimeout(300000);

const SHARED = 'test_student_alef', ONLY1 = 'test_student_alef2';
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
async function patch(values: Record<string, unknown>) {
  const r = await fetch(`${DB}/.json?access_token=${encodeURIComponent(TOKEN)}`, { method: 'PATCH', body: JSON.stringify(values) });
  if (!r.ok) throw new Error('staging seed failed ' + r.status);
}
const shot = async (page: Page, name: string) => { await page.waitForTimeout(500); return page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const LIVE_SERVERS = FORBIDDEN_HOSTS.filter(h => /firebaseio|cloudfunctions|firebaseapp|firebasestorage/.test(h));
const namesLiveServer = (text: string) => { const t = text.toLowerCase(); return LIVE_SERVERS.some(h => t.includes(h)); };
// Every file on the main staging address comes from this run's preview (latest main + this branch).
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

test('Assignments: a quick class switch during a slow sign-in never asks for, saves to or shows the wrong class', async ({ browser: real }) => {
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
  // Every homework request the page itself sends, in order.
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
  const tile = (aid: string, boy: string) => t.locator('[data-assignment-id="' + aid + '"] .track-tile[data-boy="' + boy + '"]');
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
    A1 = (await api(C1, { action: 'create', title: 'Alef class one · ' + tag, details: 'Fictional test homework.', studentIds: [SHARED, ONLY1],
      items: [{ type: 'other', note: 'Fictional' }], publishNow: true })).id;
    made.push({ cls: C1, id: A1 });
    B2 = (await api(C2, { action: 'create', title: 'Beis class two · ' + tag, details: 'Fictional test homework.', studentIds: [SHARED],
      items: [{ type: 'other', note: 'Fictional' }], publishNow: true })).id;
    made.push({ cls: C2, id: B2 });

    await openTeacher(C1);
    // This browser has this branch's page, not an older build: the one-line fix is in the page it runs.
    expect(await t.evaluate(() => fetch('/assignment-center/teacher.html', { cache: 'no-store' }).then(r => r.text()))).toContain('var classId=state.classId,t=await auth.currentUser.getIdToken()');
    await t.locator('#openAssignments').click();
    await t.locator('#viewAssignments').click();
    await expect(tile(A1, SHARED)).toBeVisible({ timeout: 30000 });
    await shot(t, '01-class-one-before');

    // ---------- A -> B -> A inside a slow sign-in ----------
    await slowToken();
    const mark = sent.length;
    await t.locator('#cls').selectOption(C2);
    await t.waitForTimeout(400);                       // still inside the 2 s token wait
    await t.locator('#cls').selectOption(C1);
    await expect.poll(() => sent.slice(mark).filter(x => x.action === 'teacherList').map(x => x.classId), { timeout: 30000 })
      .toEqual(expect.arrayContaining([C2, C1]));
    const lists = sent.slice(mark).filter(x => x.action === 'teacherList').map(x => x.classId);
    expect(lists[0]).toBe(C2);                         // main's old line sent C1 here
    expect(lists[lists.length - 1]).toBe(C1);
    await expect(t.locator('#cls')).toHaveValue(C1);
    await expect(tile(A1, SHARED)).toBeVisible({ timeout: 30000 });
    await t.waitForTimeout(3000);                       // any late answer for class 2 has arrived by now
    await expect(t.locator('[data-assignment-id="' + B2 + '"]')).toHaveCount(0);   // nothing of class 2's homework
    await expect(tile(A1, ONLY1)).toBeVisible();
    await shot(t, '02-after-a-b-a-class-one-only');

    // ---------- A write, then a switch inside the wait ----------
    await tile(A1, SHARED).click();
    const panel = t.locator('#boyPanel');
    await expect(panel).toBeVisible({ timeout: 15000 });
    const markAt = sent.length;
    await panel.locator('button.primary-action').first().click();   // ✓ Mark done (handed it in another way)
    await t.waitForTimeout(300);
    await t.locator('#cls').selectOption(C2);
    await expect.poll(() => sent.slice(markAt).find(x => x.action === 'markComplete')?.classId, { timeout: 30000 }).toBe(C1);
    await expect(t.locator('#cls')).toHaveValue(C2);
    await expect(tile(B2, SHARED)).toBeVisible({ timeout: 30000 });
    await t.waitForTimeout(3000);
    await expect(t.locator('[data-assignment-id="' + A1 + '"]')).toHaveCount(0);   // class 1's homework is gone (the "Marked ... done" notice may still name it: that is the teacher's own action)
    await shot(t, '03-saved-on-one-showing-two');
    // The server saved it on class 1 only.
    await expect.poll(() => statusOf(C1, A1, SHARED), { timeout: 30000 }).toBe('approved');
    expect(await statusOf(C2, B2, SHARED)).not.toBe('approved');
    // Back on class 1, he shows Done.
    await t.locator('#cls').selectOption(C1);
    await expect(tile(A1, SHARED)).toHaveClass(/k-done/, { timeout: 30000 });
    await shot(t, '04-back-on-one-done');

    // ---------- Undo Mark done: back to where he was, from the server too ----------
    await tile(A1, SHARED).click();
    await panel.getByRole('button', { name: 'Undo Mark done' }).click();
    await expect(tile(A1, SHARED)).not.toHaveClass(/k-done/, { timeout: 30000 });
    await expect.poll(() => statusOf(C1, A1, SHARED), { timeout: 30000 }).not.toBe('approved');
    await shot(t, '05-undo-from-server');

    expect(sent.filter(x => x.classId && ![C1, C2].includes(x.classId))).toEqual([]);
    expect(tw.productionRequests).toEqual([]);
    expect(tw.pageErrors).toEqual([]);
  } finally {
    for (const m of made) await api(m.cls, { action: 'deletePermanently', assignmentId: m.id, confirm: true }).catch(() => undefined);
    await ctx.close();
  }
});
