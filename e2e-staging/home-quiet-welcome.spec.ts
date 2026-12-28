import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// #1584: the boys' home page has no rotating "Hi! Come do Posuk Practice" reminders. The title line is one quiet welcome: "Good morning, Mendel".
// Real notices stay: red grade and redo badges here, "Your grades are in!" in posuk-grading-banner.spec.ts, a closed class in allow-now-class-lock.spec.ts. Fictional staging accounts, the run's own temporary class.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="home-quiet-welcome.spec.ts"
const SITE = String(process.env.FTT_WELCOME_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_WELCOME_PREVIEW must be a fun-torah-tools-staging address.');
const CLASS = String(process.env.FTT_WELCOME_CLASS || '');
const SHOTS = process.env.FTT_WELCOME_SHOTS || path.join('staging-results', 'welcome-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const boys = ['Test Student A1', 'Test Student A2'].map(name => credentials?.studentAccounts.find(s => s.name === name && s.classId === 'TEST-ALEF'));
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
test.skip(!SITE || !CLASS || !teacher || boys.some(b => !b), 'NOT VERIFIED: run it with the workflow "Staging browser tests".');
test.setTimeout(300000);
let n = 0;
const shot = async (p: Page, name: string, fullPage = false) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png'), fullPage }); };
const PROMPT = /come do|waiting for you|goes a long way|calling you|Come on in|learning fresh|word-power|Ready (for|to)/i;
const welcome = (p: Page) => p.locator('#homeWelcome');
// What New York says now; the hour may turn over while the test runs.
const greetings = () => [0, -5].map(min => { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() + min * 60000))); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'; });
async function signIn(p: Page, boy: { name: string; passcode: string }) {
  await p.locator('#studentNameInput').fill(boy.name); await p.locator('#classPinInput').fill(boy.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 60000 });
  if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#gamesArea')).toBeVisible({ timeout: 60000 });
}
// Writes down anything like the old reminders the moment it shows, and every change of the welcome line.
const watch = () => {
  const w = window as any; w.__prompts = []; w.__welcomes = [];
  setInterval(() => {
    const t = document.querySelector('.student-nudge, .nudge-target'); if (t) w.__prompts.push(t.className);
    const h = document.getElementById('homeWelcome')?.textContent || ''; if (w.__welcomes.at(-1) !== h) w.__welcomes.push(h);
  }, 200);
};
const tiles = (p: Page) => p.evaluate(() => JSON.stringify([...document.querySelectorAll('#gamesArea .game-card')].filter(e => (e as any).checkVisibility()).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; })));

test('a quiet welcome, no reminders, nothing moves, and no name is left after sign-out', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    const p = await c.newPage(); await p.addInitScript(watch);
    // Signed out: the sign-in form, no welcome line on screen and no name.
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(p.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await expect(welcome(p)).toBeHidden(); await expect(welcome(p)).toHaveText('Welcome to Learning Island!');
    await shot(p, 'signed-out');
    // Signed in.
    await signIn(p, boys[0]!);
    await expect(welcome(p)).toBeVisible();
    expect(greetings().map(g => g + ', Test Student')).toContain((await welcome(p).innerText()).trim());
    // A real notice still comes: this fictional boy's teacher asked him to record again, so his Posuk Practice tile has the red badge.
    await expect(p.locator('a.game-card[data-game-id="posuk-practice-scroll"]').first()).toContainText('redo', { timeout: 60000 });
    await p.waitForTimeout(5000);
    await shot(p, 'signed-in-1366x768-with-redo-badge');
    // Two full old rotations (5.2 s a reminder, four tools), with the tab hidden and shown again in between: nothing shows and no tile moves.
    const before = await tiles(p), words = await welcome(p).innerText();
    await p.waitForTimeout(12000);
    for (const hidden of [true, false]) { await p.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden); await p.waitForTimeout(3000); }
    await p.waitForTimeout(24000);
    expect(await tiles(p), 'no tile moved').toBe(before);
    expect(await p.evaluate(() => (window as any).__prompts)).toEqual([]);
    expect(await p.locator('#gamesArea').innerText()).not.toMatch(PROMPT);
    expect(await welcome(p).innerText()).toBe(words);
    expect(await welcome(p).evaluate(e => { const s = getComputedStyle(e); return [s.position, s.animationName]; })).toEqual(['static', 'none']);
    // Every window size, also with a long double name and a Hebrew one: nothing on top of anything, nothing cut off.
    expect(await overlapsAtEverySize(p)).toEqual([]);
    for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [768, 1024], [375, 812]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const name of [null, 'Menachem Mendel Levi Yitzchok', 'מנחם מענדל לוי יצחק']) {
        if (name) await welcome(p).evaluate((e, v) => { e.querySelector('bdi')!.textContent = v; }, name);
        const r = await welcome(p).evaluate(e => { const b = e.getBoundingClientRect(), q = e.nextElementSibling!.getBoundingClientRect(), t = document.querySelector('#islandMap')!.getBoundingClientRect(); return { left: b.left, right: b.right, over: Math.min(b.right, q.right) - Math.max(b.left, q.left) > 1 && Math.min(b.bottom, q.bottom) - Math.max(b.top, q.top) > 1, below: Math.max(b.bottom, q.bottom) <= t.top + 1, wide: document.documentElement.scrollWidth - innerWidth }; });
        expect(r.left >= 0 && r.right <= w + 1 && !r.over && r.below, `${w}x${h} ${name || 'his own name'}: ${JSON.stringify(r)}`).toBe(true);
        if (name && w === 375) await shot(p, 'phone-long-name-' + (/[א-ת]/.test(name) ? 'hebrew' : 'english'));
      }
      await welcome(p).evaluate((e, v) => { e.querySelector('bdi')!.textContent = v; }, 'Test Student');
      await p.evaluate(() => scrollTo(0, 0)); await shot(p, `signed-in-${w}x${h}`);
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    // A lesson and a game open as before, with no welcome line of their own.
    for (const url of ['/shorashim/index.html', '/multiplayer/index.html']) {
      const errors: string[] = []; const onError = (e: Error) => errors.push(e.message); p.on('pageerror', onError);
      await p.goto(SITE + url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4000);
      await expect(p.locator('#homeWelcome, .student-nudge')).toHaveCount(0); expect(errors, url).toEqual([]); p.off('pageerror', onError);
      await shot(p, 'open' + url.replace(/\/index\.html|\//g, '-').replace(/-+$/, ''));
    }
    // Back home, then sign out: his name is nowhere on the page, and the next boy gets his own.
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(welcome(p)).toBeVisible({ timeout: 60000 }); await expect(welcome(p)).toContainText(', Test Student');
    await p.locator('#switchStudentBtn').click();
    await expect(p.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await expect(welcome(p)).toBeHidden(); await expect(welcome(p)).toHaveText('Welcome to Learning Island!');
    await shot(p, 'after-sign-out');
    await expect(p.locator('#studentSignInBtn')).toBeEnabled(); await p.waitForTimeout(3000);
    await signIn(p, boys[1]!);
    await expect(p.locator('#studentNameLabel')).toHaveText(boys[1]!.name); await expect(welcome(p)).toContainText(', Test Student');
    expect(await p.evaluate(() => (window as any).__prompts)).toEqual([]);
  } finally { await c.close(); }
});

test('the teacher\'s look at the boys\' home page is unchanged', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    const t = await c.newPage(); await t.addInitScript(watch); await signInAdult(t, teacher!, SITE);
    await t.goto(SITE + '/?boys=1', { waitUntil: 'domcontentloaded' });
    await expect(welcome(t)).toBeVisible({ timeout: 60000 }); await expect(welcome(t)).toHaveText('Welcome to Learning Island!');
    await t.waitForTimeout(6000); expect(await t.evaluate(() => (window as any).__prompts)).toEqual([]);
    await shot(t, 'teacher-view');
  } finally { await c.close(); }
});
