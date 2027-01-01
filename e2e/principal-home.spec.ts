import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { BASE } from './helpers/synthetic-site';
import { principal } from './helpers/principal-school';
import { findOverlaps } from './helpers/overlap-detector';

// Principal Home and the principal's one class picker (issue 347), with a made-up school: no network, no Firebase, no real class or boy.
// The principal supervises 12 classes in 6 grades. A 13th class ("Not Mine") exists and must never be read or shown.
// The real rules (an actual principal account refused by the server) are for staging, e2e-staging/.
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
const SHOTS = process.env.FTT_SHOTS || '';
// Made-up names only. Without FTT_SHOTS the pictures are in the run's report on GitHub.
const shot = async (page: Page, name: string) => { const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}.png` } : {}); if (!SHOTS) await test.info().attach(name, { body, contentType: 'image/png' }); };

const open = async (context: BrowserContext, url: string, type: 'principal' | 'teacher' = 'principal') => { if (!context.pages().length) await principal(context, type); const page = await context.newPage(); await page.setViewportSize({ width: 1366, height: 768 }); await page.goto(BASE + url, { waitUntil: 'domcontentloaded' }); return page; };
const notMine = async (page: Page) => { expect(await page.evaluate(() => (window as any).__reads.filter((p: string) => /classes\/?$|\/other/.test(p)))).toEqual([]); await expect(page.locator('body')).not.toContainText('Not Mine'); };

const goHome = async (page: Page) => { await page.locator('#pfHome').click(); await expect(page.locator('#pfQ')).toBeVisible({ timeout: 9000 }); };
const noScroll = (page: Page) => page.evaluate(() => { const d = document.documentElement, a = document.querySelector('.th-principal')!; return [d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth, a.scrollHeight - a.clientHeight, a.scrollWidth - a.clientWidth].every(n => n < 2); });

test('home, class and boy: one grade at a time, one search, and only his own classes', async ({ context }) => {
  const page = await open(context, '/teacher-home.html');
  await expect(page.locator('.pf-grades button')).toHaveText(['B3', 'B4', 'B5', 'B6', 'B7', 'B8'], { timeout: 9000 });
  await expect(page.locator('.pf-class')).toHaveCount(2); await expect(page.locator('#pfGrade')).toHaveText('Grade 3');   // not every grade at once
  await expect(page.locator('.pf-nav')).toHaveText(/Classes & students.*School reports.*Live classes/); await expect(page.locator('.pf input[type=search]')).toHaveCount(1); await expect(page.locator('#thStopAll')).toBeHidden();
  await page.locator('.pf-grades button', { hasText: 'B4' }).click(); await expect(page.locator('.pf-class')).toHaveCount(3); await expect(page).toHaveURL(/pg=Grade/);
  await page.fill('#pfQ', 'mendel tw'); await expect(page.locator('#pfBoys .pf-boy')).toHaveCount(2); await expect(page.locator('#pfBoys')).toContainText('Another boy has the same name');
  await page.fill('#pfQ', 'hidden'); await expect(page.locator('#pfBoys')).toContainText('No boy in your classes');
  await page.fill('#pfQ', 'beis'); await expect(page.locator('#pfClasses .pf-class')).toHaveCount(2);   // a teacher's name finds his classes
  await page.fill('#pfQ', 'grade 4'); await expect(page.locator('.pf-class')).toHaveCount(3); await page.locator('.pf-class').first().click();
  await expect(page.locator('.pf h1')).toHaveText('B4 ET 1'); await expect(page).toHaveURL(/pc=k2/);
  const posuk = page.locator('.pf-reports .pf-row', { hasText: 'Posuk Practice' }); await expect(posuk).toHaveCount(1); await expect(posuk).toHaveAttribute('href', 'record_pesukim/teacher.html?class=k2');
  await page.fill('#pfRosterQ', 'zzz'); await expect(page.locator('#pfRoster')).toContainText('No boy in B4 ET 1'); await page.fill('#pfRosterQ', '');
  const name = await page.locator('#pfRoster .pf-boy b').first().innerText(); await page.locator('#pfRoster .pf-boy').first().click();
  await expect(page.locator('.pf h1')).toHaveText(name); await expect(posuk).toHaveCount(1); await expect(posuk).toHaveAttribute('href', /class=k2&student=s2_/);
  for (const t of ['Chazara', 'Shorashim', 'Homework']) await expect(page.locator('.pf-reports .pf-row', { hasText: t })).toHaveAttribute('href', /class=k2&tool=\w+&boy=s2_/);
  await page.locator('#pfBoyPick').selectOption({ index: 3 }); await expect(page.locator('.pf h1')).not.toHaveText(name);
  await page.reload(); await expect(page.locator('.pf-crumbs')).toContainText('B4 ET 1', { timeout: 9000 });
  await page.locator('.pf-crumbs [data-class=k2]').click(); await expect(page.locator('#pfRoster')).toBeVisible();
  await page.locator('#pfPickBtn').click(); await expect(page.locator('#pfPickMenu .pcp-g')).toHaveCount(6); await page.locator('#pfPickMenu [data-pick-class=k6]').click();
  await expect(page.locator('#pfNotOn')).toHaveText('Not turned on for B5 WT: Posuk Practice, Chazara.'); await expect(posuk).toHaveCount(0);
  await goHome(page); await expect(page.locator('.pf-last')).toHaveCount(3); await expect(page.locator('.pf-last').first()).toContainText('B5 WT'); await expect(page.locator('#pfGrade')).toHaveText('Grade 5');
  await page.goto(BASE + '/teacher-home.html?pc=other', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[role=alert]')).toContainText('not one of your classes', { timeout: 9000 });
  await notMine(page); expect(await page.evaluate(() => (window as any).__writes)).toEqual([]);
});

test('go straight to a report: choose it, then a class or a boy', async ({ context }) => {
  const page = await open(context, '/teacher-home.html?pg=Grade%205'); await expect(page.locator('.pf-quick button')).toHaveText([/Posuk Practice/, /Chazara/, /Shorashim/, /Homework/], { timeout: 9000 });
  await page.locator('[data-quick=chazara]').click(); await expect(page.locator('#pfLead')).toHaveText('Chazara: choose a class or find a student.'); await expect(page).toHaveURL(/pq=chazara/);
  await expect(page.locator('.pf-class.off')).toHaveText([/B5 WT.*Chazara is not turned on/]); await expect(page.locator('a.pf-class')).toHaveAttribute('href', 'class-reports/index.html?class=k5&tool=chazara&boy=all');
  await page.fill('#pfQ', 'mendel tw'); await expect(page.locator('#pfBoys a.pf-boy').first()).toHaveAttribute('href', 'class-reports/index.html?class=k0&tool=chazara&boy=twin0');
  await page.reload(); await expect(page.locator('[data-quick=chazara]')).toHaveAttribute('aria-pressed', 'true', { timeout: 9000 });
  const reads = await page.evaluate(() => (window as any).__reads.length);
  await page.locator('[data-quick=posuk]').click(); await expect(page.locator('a.pf-class')).toHaveAttribute('href', 'record_pesukim/teacher.html?class=k5'); await page.goBack(); await expect(page.locator('[data-quick=chazara]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-quick=chazara]').click(); await expect(page.locator('button.pf-class')).toHaveCount(2);   // pressed again: off
  expect(await page.evaluate(n => (window as any).__reads.slice(n).filter((p: string) => /\/classes\/|students|posukPractice|chazara|shorashim|assignment|homework/i.test(p)), reads), 'a shortcut reads no class and no boy').toEqual([]);
  await page.locator('[data-quick=homework]').click(); await page.locator('#pfPickBtn').click(); await page.locator('#pfPickMenu [data-pick-class=k3]').click();   // the header picker opens it too
  await expect(page).toHaveURL(/class-reports\/index\.html\?class=k3/); await expect(page.locator('#tools button[aria-current=true]')).toContainText('Assignments', { timeout: 9000 });
  await notMine(page);
});

test('from a report back to his class and to the boy, and Home remembers it', async ({ context }) => {
  const page = await open(context, '/teacher-home.html?pc=k0&ps=twin0'); await page.locator('.pf-reports a', { hasText: 'Shorashim' }).click({ timeout: 9000 });
  await expect(page.locator('#where')).toHaveText(/Principal Home › B3 ET › Mendel Twin ›/, { timeout: 9000 }); await shot(page, '6-report-with-way-back');
  await page.locator('#where a', { hasText: 'Mendel Twin' }).click(); await expect(page.locator('.pf h1')).toHaveText('Mendel Twin', { timeout: 9000 });
  await goHome(page); await expect(page.locator('.pf-last').first()).toContainText(/Mendel Twin.*B3 ET · Last report: Shorashim/s);
  await page.locator('.pf-last').first().click(); await page.locator('.pf-reports a', { hasText: 'Posuk Practice' }).click(); await expect(page.locator('#ppWhere a')).toHaveAttribute('href', '../teacher-home.html?pc=k0', { timeout: 9000 });
  await page.locator('#ppWhere a').click(); await expect(page.locator('.pf h1')).toHaveText('B3 ET', { timeout: 9000 }); await notMine(page);
});

test('view-as: said in words what does not open, and nothing is remembered', async ({ context }) => {
  const page = await open(context, '/teacher-home.html'); await expect(page.locator('.pf-class').first()).toBeVisible({ timeout: 9000 });
  await page.evaluate(() => { const w = window as any; sessionStorage.removeItem('pfLast'); w.B3PrincipalHome.mount({ el: document.querySelector('#principalDashboard'), pickHost: document.querySelector('.th-mid'), db: w.firebase.database(), WS: 'b3-2026', user: { uid: 't' }, access: w.B3SiteSettings.getAccess(), readOnly: true, preview: '?previewTeacher=t', previewHref: (tool: string, id: string) => `teacher-preview-tool.html?class=${id}&tool=${tool}`, links: [] }); });
  await expect(page.locator('.pf')).toContainText('What opens in this view'); await expect(page.locator('.pf-quick, #pfTools, #pfWatch')).toHaveCount(0);
  await page.locator('.pf-class').first().click(); await expect(page.locator('#pfView')).toContainText('not a missing permission'); await expect(page.locator('.pf-reports a')).toHaveCount(1); await expect(page.locator('.pf-reports .pf-row').first()).toHaveText(/Overall class report/); await expect(page.locator('.pf-reports a')).toContainText('Overall class report');
  await expect(page.locator('.pf-reports .pf-row.off', { hasText: 'Posuk Practice' })).toContainText('Opens from the principal’s own sign-in'); await shot(page, '7-view-as'); expect(await page.evaluate(() => sessionStorage.getItem('pfLast'))).toBeNull(); expect(await findOverlaps(page)).toEqual([]);
});

test('large school (28 classes): three screens, a boy of two classes, keyboard only, phone', async ({ context }) => {
  await principal(context, 'principal', true); const page = await context.newPage(); await page.setViewportSize({ width: 1366, height: 768 }); await page.goto(BASE + '/teacher-home.html?pg=Grade%203', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.pf-grades button')).toHaveCount(7, { timeout: 9000 }); await expect(page.locator('.pf-class')).toHaveCount(4);
  await page.locator('#pfQ').focus(); await page.keyboard.type('avrohom tw'); await expect(page.locator('#pfBoys .pf-boy')).toHaveCount(2);
  await expect(page.locator('#pfBoys')).toContainText('Same boy, also in B3 East Track'); await shot(page, '2-search-boy-in-two-classes');
  for (let i = 0; i < 9 && !await page.evaluate(() => document.activeElement!.matches('.pf-boy[data-in=g30]')); i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await expect(page.locator('.pf h1')).toHaveText('Avrohom Twoclasses'); await expect(page.locator('.pf-top')).toContainText('Also in B3 East Afternoon'); expect(await noScroll(page)).toBe(true); await shot(page, '4-boy');
  await page.locator('.pf-crumbs [data-class=g30]').click(); await expect(page.locator('#pfRoster')).toBeVisible(); expect(await noScroll(page)).toBe(true); await shot(page, '3-class');
  await goHome(page); expect(await noScroll(page)).toBe(true); await shot(page, '1-home');
  await page.locator('#pfPickBtn').click(); await shot(page, '5-change-class'); await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 800 });
  for (const [u, n] of [['', 'home'], ['?pc=g30', 'class'], ['?pc=g30&ps=both', 'boy']]) {
    await page.goto(BASE + '/teacher-home.html' + u, { waitUntil: 'domcontentloaded' }); await expect(page.locator('.pf h1')).toBeVisible({ timeout: 9000 }); await page.waitForTimeout(300); await shot(page, '8-phone-' + n);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), n + ' does not scroll sideways').toBeLessThan(2); expect(await findOverlaps(page)).toEqual([]);
  }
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

test('School reports: Refresh keeps the chosen class, and All my classes brings the whole school back', async ({ context }) => {
  const page = await open(context, '/teacher-home.html?pv=reports');
  await expect(page.locator('#pdGrid')).toBeVisible({ timeout: 9000 });
  await page.locator('#pfPickBtn').click(); await page.locator('#pfPickMenu [data-pick-class=k5]').click(); await expect(page).toHaveURL(/pc=k5/);
  const his = async () => { await expect(page.locator('#pfPickBtn')).toContainText('B5 ET', { timeout: 9000 }); await expect(page.locator('#pdView')).toContainText('B5 ET', { timeout: 9000 }); await expect(page.locator('#pdGrid')).toHaveCount(0); };
  await his(); await page.reload(); await his(); await expect(page.locator('#principalDashboard')).not.toContainText('Loading');
  await page.locator('#pfPickBtn').click(); await page.locator('#pfPickMenu [data-pick-class=all]').click();
  await expect(page.locator('#pdGrid')).toBeVisible(); await expect(page).not.toHaveURL(/pc=/); await page.reload(); await expect(page.locator('#pdGrid')).toBeVisible({ timeout: 9000 });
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
  for (const url of ['/teacher-home.html', '/teacher-home.html?pq=chazara', '/teacher-home.html?pc=k2', '/teacher-home.html?pc=k6', '/teacher-home.html?pc=k2&ps=s2_0', '/teacher-home.html?pv=reports']) {
    const page = await open(context, url); await expect(page.locator('.pf-class,.pf-roster,.pf-reports,#pdGrid').first()).toBeVisible({ timeout: 9000 });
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
