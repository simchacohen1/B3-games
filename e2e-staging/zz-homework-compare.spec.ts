import { test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { loadCredentials, signInStudent } from './staging-common';
// TEMPORARY diagnosis (removed before merge): does Homework open after signing in on this branch's Home page and on main's?
// Only paths and status codes are printed, never addresses with their sign-in values.
const SITE = String(process.env.FTT_HOMELOADING_PREVIEW || '').replace(/\/$/, '');
test.skip(!SITE, 'Needs FTT_HOMELOADING_PREVIEW.');
const boys = loadCredentials()?.studentAccounts || [];
const picks = [boys[0], boys.find(b => b.classId === process.env.FTT_TEST_CLASS || b.classId === 'TEST-ALEF')].filter(Boolean);
for (const which of ['branch', 'main']) for (let i = 0; i < 2; i++) test(`${which} home page, boy ${i}`, async ({ browser }) => {
  test.setTimeout(150000);
  test.skip(!picks[i], 'no such boy');
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  if (which === 'main') {
    const body = execSync('git show origin/main:index.html', { maxBuffer: 64e6 }).toString();
    await context.route(u => u.origin === SITE && u.pathname === '/', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
  }
  const page = await context.newPage();
  const bad = new Map<string, number>(), warns = new Set<string>();
  const note = (s: string) => bad.set(s, (bad.get(s) || 0) + 1);
  const clean = (u: string) => { const x = new URL(u); return x.hostname + x.pathname; };
  await signInStudent(page, picks[i], SITE);
  page.on('requestfailed', r => note('FAILED ' + r.failure()?.errorText + ' ' + clean(r.url())));
  page.on('response', r => { if (r.status() >= 400) note(r.status() + ' ' + clean(r.url())); });
  page.on('console', m => { if (/game gate|CORS/i.test(m.text())) warns.add(m.text().replace(/\?[^\s'"]*/g, '?…').slice(0, 220)); });
  await page.goto(SITE + '/assignment-center/student.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(40000);
  console.log(`RESULT ${which} class=${picks[i].classId} tab=${await page.locator('#tab-todo').count()} text=${JSON.stringify((await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160))}`);
  for (const [k, n] of bad) console.log(`RESULT ${which} ${n}x ${k}`);
  for (const w of warns) console.log(`RESULT ${which} warn ${w}`);
  await context.close();
});
