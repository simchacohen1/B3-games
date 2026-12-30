import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { wire, BASE } from './helpers/synthetic-site';
import { findOverlaps } from './helpers/overlap-detector';

// Principal Home and the principal's one class picker (issue 347), with a made-up school: no network, no Firebase, no real class or boy.
// The principal supervises 12 classes in 6 grades. A 13th class ("Not Mine") exists and must never be read or shown.
// The real rules (an actual principal account refused by the server) are for staging, e2e-staging/.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
const SHOTS = process.env.FTT_SHOTS || '';
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function principal(context: BrowserContext, type: 'principal' | 'teacher' = 'principal') {
  await wire(context, 'teacher');
  await context.addInitScript((type) => {
    const w = window as any, W = 'b3Games/workspaces/b3-2026';
    const FIRST = ['Avi', 'Berel', 'Chaim', 'Dovid', 'Eli', 'Fishel', 'Gershon', 'Hillel', 'Itche', 'Levi', 'Mendel', 'Moshe', 'Nochum', 'Pinny', 'Shmuel', 'Tzvi', 'Velvel', 'Yossi', 'Zalman', 'Sholom'];
    const LAST = ['Example', 'Sample', 'Demo', 'Pretend', 'Fiction'];
    const db: any = {}, sup: any = {}, ids: string[] = [];
    ['B3 ET', 'B3 WT', 'B4 ET 1', 'B4 ET 2', 'B4 WT', 'B5 ET', 'B5 WT', 'B6 ET', 'B6 WT', 'B7 ET', 'B7 WT', 'B8 ET'].forEach((name, i) => {
      const id = 'k' + i, members: any = {}; ids.push(id);
      for (let n = 0; n < 18 + (i * 5) % 9; n++) members['s' + i + '_' + n] = { name: FIRST[(n + i) % 20] + ' ' + LAST[(n * 3 + i) % 5] + (n > 19 ? ' ' + n : '') };
      if (i < 2) members['twin' + i] = { name: 'Mendel Twin' };
      const grants: any = { 'quiz-center': true, shorashim: true, 'class-activities': true }; if (i !== 6) grants['posuk-practice-scroll'] = true;
      db[`${W}/classes/${id}`] = { name, active: true, members, toolGrants: grants };
      const t = 't' + (i % 7); sup[t] = sup[t] || { name: 'Rabbi ' + ['Aleph', 'Beis', 'Gimmel', 'Dalet', 'Hey', 'Vov', 'Zayin'][i % 7], classIds: {} }; sup[t].classIds[id] = true;
    });
    db[`${W}/classes/other`] = { name: 'Not Mine', active: true, members: { x1: { name: 'Hidden Boy' } } };
    if (type === 'principal') db[`${W}/teachers/uPrincipal`] = { email: 'principal@example.test', role: 'teacher', accountType: 'principal', active: true, supervisedTeachers: sup, classIds: Object.fromEntries(ids.map(id => [id, true])) };
    const noop = () => {}, reads: string[] = w.__reads = [], writes: string[] = w.__writes = [];
    const at = (p: string): any => { p = p.replace(/^\/|\/$/g, ''); if (p in db) return db[p]; const k = Object.keys(db).find(k => p.startsWith(k + '/')); return k ? p.slice(k.length + 1).split('/').reduce((v: any, s: string) => (v == null ? v : v[s]), db[k]) ?? null : null; };
    const get = async (p: string) => { reads.push(p); if (/\/classes\/?$/.test(p) || /\/classes\/other/.test(p)) throw new Error('permission_denied'); const v = at(p); return { val: () => v, exists: () => v != null, forEach: noop, key: p.split('/').pop(), numChildren: () => 0, child: (c: string) => ({ val: () => v?.[c] ?? null, exists: () => v?.[c] != null }) }; };
    const ref = (p: string): any => { const wr = (k: string) => async () => { writes.push(k + ' ' + p); }; const r: any = {
      child: (c: string) => ref(p + '/' + c), set: wr('set'), update: wr('update'), remove: wr('remove'), push: () => ref(p + '/x'), transaction: wr('transaction'), once: () => get(p), get: () => get(p),
      on: (_e: string, cb: Function, bad?: Function) => { get(p).then(s => cb(s), e => typeof bad === 'function' && bad(e)); return cb; }, off: noop, key: p.split('/').pop(), toString: () => p, onDisconnect: () => ({ remove: noop, set: noop, update: noop, cancel: noop }) };
      ['orderByChild', 'orderByKey', 'orderByValue', 'equalTo', 'limitToLast', 'limitToFirst', 'startAt', 'endAt'].forEach(k => { r[k] = () => r; }); return r; };
    const database: any = Object.assign(() => ({ ref: (p?: string) => ref(p || ''), goOffline: noop, goOnline: noop }), { ServerValue: { TIMESTAMP: 0, increment: () => 0 } });
    w.firebase.database = database; w.firebase.apps[0].database = database;
    const user = { uid: 'uPrincipal', email: 'principal@example.test', displayName: 'Rabbi Principal', getIdToken: async () => 'x', getIdTokenResult: async () => ({ claims: {} }) };
    const access = { authorized: true, role: 'teacher', accountType: type, classIds: ids, supervisedTeachers: type === 'principal' ? sup : undefined, email: user.email };
    const S = w.B3SiteSettings; S.getAccess = () => access; S.onAuthStateChanged = (cb: Function) => { setTimeout(() => cb(user, true, access), 0); return noop; };
  }, type);
}
const open = async (context: BrowserContext, url: string, type: 'principal' | 'teacher' = 'principal') => { if (!context.pages().length) await principal(context, type); const page = await context.newPage(); await page.setViewportSize({ width: 1366, height: 768 }); await page.goto(BASE + url, { waitUntil: 'domcontentloaded' }); return page; };
const notMine = async (page: Page) => { expect(await page.evaluate(() => (window as any).__reads.filter((p: string) => /classes\/?$|\/other/.test(p)))).toEqual([]); await expect(page.locator('body')).not.toContainText('Not Mine'); };

test('find a class and a student, open reports, and only his own classes', async ({ context }) => {
  const page = await open(context, '/teacher-home.html');
  await expect(page.locator('.pf-class')).toHaveCount(12, { timeout: 9000 });
  await expect(page.locator('.pf-grade > b')).toHaveText(['Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8']);
  await expect(page.locator('#pfPickBtn')).toContainText('All my classes');
  await shot(page, '1-home');
  await page.fill('#pfBoyQ', 'mendel tw');
  await expect(page.locator('#pfBoys .pf-boy')).toHaveCount(2); await expect(page.locator('#pfBoys')).toContainText('Another boy has the same name');
  await shot(page, '2-find-student');
  await page.fill('#pfBoyQ', 'hidden'); await expect(page.locator('#pfBoys')).toContainText('No boy in your classes');
  await page.fill('#pfClassQ', 'grade 4'); await expect(page.locator('.pf-class')).toHaveCount(3);
  await page.locator('.pf-class').first().click();
  await expect(page.locator('.pf-head h2')).toHaveText('B4 ET 1'); await expect(page).toHaveURL(/pc=k2/);
  await expect(page.locator('.pf-link', { hasText: 'Who recorded what' })).toHaveAttribute('href', 'class-reports/index.html?class=k2&tool=posuk&boy=all');
  await shot(page, '3-class');
  await page.locator('.pf-roster .pf-boy').first().click();
  await expect(page.locator('h3')).toContainText(['His reports in B4 ET 1']); await expect(page.locator('.pf-link', { hasText: 'His recordings' })).toHaveAttribute('href', /class=k2&student=s2_/);
  await shot(page, '4-student');
  await page.reload(); await expect(page.locator('.pf-crumbs')).toContainText('B4 ET 1', { timeout: 9000 });
  await page.goBack(); await expect(page.locator('.pf-roster')).toBeVisible({ timeout: 9000 });
  await page.locator('#pfPickBtn').click(); await expect(page.locator('#pfPickMenu .pcp-g')).toHaveCount(6); await shot(page, '5-class-picker');
  await page.locator('#pfPickMenu [data-pick-class=k6]').click();
  await expect(page.locator('.pf-note')).toContainText('Posuk Practice is not turned on for B5 WT');
  await page.goto(BASE + '/teacher-home.html?pc=other', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[role=alert]')).toContainText('not one of your classes', { timeout: 9000 });
  await notMine(page);
  expect(await page.evaluate(() => (window as any).__writes)).toEqual([]);
});

test('School reports: the tool stays through class, boy and Back; the header picker keeps it too', async ({ context }) => {
  const page = await open(context, '/teacher-home.html?pv=reports');
  await expect(page.locator('#pdFTool')).toBeVisible({ timeout: 9000 }); await expect(page.locator('#pdGrid')).toBeVisible({ timeout: 9000 });
  await expect(page.locator('#pdFClass')).toHaveCount(0); await shot(page, '6-school-reports');
  await page.selectOption('#pdFTool', 'shorashim'); await expect(page.locator('#pfDash')).toContainText('choose a class');
  await page.locator('#pfDash [data-act=class]').first().click(); await expect(page.locator('#pfPickBtn')).toContainText('B3 ET');
  await page.locator('#pfDash [data-act=boy]').first().click(); await expect(page.locator('#pfDash')).toContainText('Showing Shorashim only'); await expect(page.locator('#pdFTool')).toHaveValue('shorashim');
  await shot(page, '7-tool-kept-on-boy');
  await page.locator('#pfPickBtn').click(); await page.locator('#pfPickMenu [data-pick-class=k5]').click();
  await expect(page.locator('#pdFTool')).toHaveValue('shorashim'); await expect(page.locator('#pfDash')).toContainText('B5 ET'); await expect(page.locator('#pfDash')).not.toContainText('Showing Shorashim only');
  await notMine(page);
});

test('Class Reports: the class button switches in place and keeps the tool and the dates', async ({ context }) => {
  const page = await open(context, '/class-reports/index.html?class=k0&tool=shorashim&boy=all');
  const btn = page.locator('#fttTeacherClassBtn'); await expect(btn).toBeVisible({ timeout: 9000 }); await expect(page.locator('#fClass')).toBeHidden();
  await expect(page.locator('#now')).toContainText('Shorashim');
  await page.evaluate(() => { (window as any).__same = true; });
  const pick = async (id: string) => { await btn.click(); await expect(page.locator('#fttTeacherClassMenu .pcp-g')).toHaveCount(6); await page.locator(`#fttTeacherClassMenu [data-pick-class=${id}]`).click(); await expect(page).toHaveURL(new RegExp('class=' + id)); };
  const posuk = page.locator('#tools button', { hasText: 'Posuk Practice' }); await posuk.click();
  await page.locator('#fTime button[data-t=lastweek]').click();
  await btn.click(); expect(await page.locator('#fttTeacherClassMenu .pcp-b[aria-checked=true]').evaluate(e => getComputedStyle(e).backgroundColor)).toBe('rgb(30, 58, 138)'); await shot(page, '8-class-reports-picker'); await page.keyboard.press('Escape');
  await pick('k6'); await expect(page.locator('#toolOff')).toContainText('Posuk Practice is not turned on for B5 WT'); await shot(page, '9-not-turned-on');
  await pick('k3'); await expect(page.locator('#toolOff')).toHaveCount(0); await expect(page.locator('#now')).toContainText('Posuk Practice');
  await expect(page.locator('#fTime button[data-t=lastweek]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => (window as any).__same), 'the page was not loaded again').toBe(true);
  await notMine(page);
});

test('a teacher is not changed: his plain class list, no Principal Home', async ({ context }) => {
  const page = await open(context, '/class-reports/index.html?class=k0', 'teacher');
  await expect(page.locator('#fttTeacherClassBtn')).toBeVisible({ timeout: 9000 }); await expect(page.locator('#fClass')).toBeVisible();
  await page.locator('#fttTeacherClassBtn').click(); await expect(page.locator('#fttTeacherClassMenu button').first()).toBeVisible(); await expect(page.locator('.pcp')).toHaveCount(0);
  await page.goto(BASE + '/teacher-home.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#homeClassPick')).toBeVisible({ timeout: 9000 }); await expect(page.locator('.pf')).toHaveCount(0);
});

test('nothing overlaps and the page does not scroll, at every window size', async ({ context }) => {
  const bad: string[] = [];
  for (const url of ['/teacher-home.html', '/teacher-home.html?pc=k2', '/teacher-home.html?pc=k2&ps=s2_0', '/teacher-home.html?pv=reports']) {
    const page = await open(context, url); await expect(page.locator('.pf-class,.pf-roster,.pf-links,#pdGrid').first()).toBeVisible({ timeout: 9000 });
    for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(250);
      (await findOverlaps(page)).forEach(o => bad.push(`${url} ${width}: ${JSON.stringify(o)}`));
      const s = await page.evaluate(() => { const d = document.documentElement, a = document.querySelector('.th-principal')!; return [d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth, a.scrollHeight - a.clientHeight]; });
      if (s[0] > 1 || s[1] > 1 || (!url.includes('reports') && s[2] > 1)) bad.push(`${url} ${width}: scrolls ${s}`);
      if (width === 1024) await shot(page, 'w1024' + url.replace(/\W+/g, '-'));
    }
    await page.close();
  }
  expect(bad).toEqual([]);
});
