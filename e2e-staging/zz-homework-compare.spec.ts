import { test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
    // The preview's own page (with its staging settings), with this branch's index.html change taken out again.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'main-home-'));
    fs.writeFileSync(path.join(dir, 'index.html'), await (await context.request.get(SITE + '/')).body());
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main']).toString().trim();
    fs.writeFileSync(path.join(dir, 'p.diff'), execFileSync('git', ['diff', base, 'HEAD', '--', 'index.html'], { maxBuffer: 64e6 }));
    execFileSync('git', ['apply', '-R', '--ignore-whitespace', 'p.diff'], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: os.tmpdir() } });
    const body = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    if (body.includes('restoreSavedStudent')) throw new Error('the branch change is still in the page');
    await context.route(u => u.origin === SITE && u.pathname === '/', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
  }
  const page = await context.newPage();
  const bad = new Map<string, number>(), warns = new Set<string>();
  const note = (s: string) => bad.set(s, (bad.get(s) || 0) + 1);
  const clean = (u: string) => { const x = new URL(u); return x.hostname + x.pathname; };
  await signInStudent(page, picks[i], SITE);
  page.on('request', r => { if (/firebaseio\.com\/b3Games\/students\//.test(r.url())) note('student read, with sign-in: ' + new URL(r.url()).searchParams.has('auth')); });
  page.on('requestfailed', r => note('FAILED ' + r.failure()?.errorText + ' ' + clean(r.url())));
  page.on('response', r => { if (r.status() >= 400) note(r.status() + ' ' + clean(r.url())); });
  page.on('console', m => { if (/game gate|CORS/i.test(m.text())) warns.add(m.text().replace(/\?[^\s'"]*/g, '?…').slice(0, 220)); });
  await page.goto(SITE + '/assignment-center/student.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(40000);
  const who = () => page.evaluate(async () => { const a = (window as any).firebase?.auth?.(); const u = a?.currentUser; if (!u) return 'nobody signed in'; const c = (await u.getIdTokenResult()).claims; return 'signed in, student=' + (c.b3StudentId || '-') + ' class=' + (c.b3ClassId || '-') + ' saved=' + sessionStorage.getItem('b3Games_studentId') + '/' + sessionStorage.getItem('b3Games_studentClass'); }).catch(e => 'error ' + String(e).slice(0, 120));
  console.log(`RESULT ${which} on Homework: ${await who()}`);
  console.log(`RESULT ${which} class=${picks[i].classId} tab=${await page.locator('#tab-todo').count()} text=${JSON.stringify((await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160))}`);
  for (const [k, n] of bad) console.log(`RESULT ${which} ${n}x ${k}`);
  for (const w of warns) console.log(`RESULT ${which} warn ${w}`);
  await context.close();
});
