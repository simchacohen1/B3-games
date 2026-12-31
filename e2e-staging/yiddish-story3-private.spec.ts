import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { STAGING_PROJECT, loadCredentials, signInAdult } from './staging-common';

// Issue 1591 on the REAL staging server: the deployed yiddishApi reads Story 3 from its private bucket. This run's own temporary class only.
// THE RESULTS OF A RUN ARE PUBLIC (this repository is). So this file never lets the story out: it compares numbers and true/false only, its
// pictures have the text and the drawings covered, automatic failure pictures are off, and on a failure every page is closed first (no page
// copy in the report) and only the name of the step and plain English is reported.
test.use({ screenshot: 'off', trace: 'off', video: 'off', channel: 'chrome' });   // chrome: Chromium itself cannot play the recording (AAC)
const FN = `https://us-central1-${STAGING_PROJECT}.cloudfunctions.net/yiddishApi`, DB = `https://${STAGING_PROJECT}-default-rtdb.firebaseio.com/`;
const FOLDER = `https://storage.googleapis.com/${STAGING_PROJECT}-yiddish-private/story3/v3/`;
const TOKEN = String(process.env.ACCESS_TOKEN || ''), CLASS = String(process.env.FTT_YSTORY3_CLASS || '');
const SITE = String(process.env.FTT_YSTORY3_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging--[a-z0-9-]+\.web\.app$/.test(SITE)) throw new Error('FTT_YSTORY3_PREVIEW must be a fun-torah-tools-staging preview address.');
const SHOTS = process.env.FTT_YSTORY3_SHOTS || path.join('staging-results', 'ystory3-shots');
const credentials = loadCredentials();
const boys = ['A1', 'A2'].map(k => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name.endsWith(k)));
const owner = credentials?.adultAccounts.find(a => a.role === 'owner'), alef = credentials?.adultAccounts.find(a => a.email.startsWith('teacher.alef@'));
test.skip(!SITE || !CLASS || !boys[0] || !boys[1] || !owner || !alef, 'NOT VERIFIED: needs the staging preview, the run\'s own class and the fictional staging credentials.');
test.setTimeout(7 * 60 * 1000);

const { defaults } = createRequire(path.resolve('package.json'))('./backend/functions/yiddish-service/core.cjs');
const base = 'yiddishPrivate/classes/b3-2026/' + CLASS;
const OWN = [base, 'b3Games/workspaces/b3-2026/contentGrants/' + CLASS, 'b3Games/workspaces/b3-2026/classes/' + CLASS + '/toolGrants/yiddish'], sessions = new Set<string>();
const ownClass = () => /^TEST-[A-Z0-9-]+$/.test(CLASS) && !/^TEST-(ALEF|BEIS)$/.test(CLASS);
const db = async (method: string, p: string, v?: unknown) => {
  if (!OWN.some(o => p === o || p.startsWith(o + '/')) && !(method === 'DELETE' && sessions.has(p))) throw new Error('refusing to touch ' + p);
  const r = await fetch(DB + p + '.json?access_token=' + encodeURIComponent(TOKEN), { method, body: v === undefined ? undefined : JSON.stringify(v) });
  if (!r.ok) throw new Error(method + ' ' + p + ' ' + r.status); return r.json();
};
test.afterAll(async () => { if (TOKEN && ownClass()) for (const p of [...sessions, OWN[0], OWN[1]]) await db('DELETE', p); });

const contexts: BrowserContext[] = []; let at = 'start';
async function newPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(ctx);
  const page = await ctx.newPage();
  page.on('request', r => { if (r.url() !== FN || r.method() !== 'POST') return; const t = r.postDataJSON()?.token; if (/^[a-f0-9]{48}$/.test(t || '')) sessions.add('yiddishPrivate/sessions/' + crypto.createHash('sha256').update(t).digest('hex')); });
  await page.addInitScript(url => {
    Object.defineProperty(window, 'YiddishStagingFixture', { set() { /* the page's stand-in is not used here */ }, get: () => async (action: string, data: any) => {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, token: sessionStorage.getItem('yiddishSession'), ...data }) }), body = await r.json();
      if (!r.ok) throw Object.assign(new Error(body.error), { status: r.status, details: body.details });
      return body;
    } });
  }, FN);
  return page;
}
async function signInBoy(page: Page, boy: { name: string; passcode: string }) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
  await page.locator('#studentNameInput').fill(boy.name); await page.locator('#classPinInput').fill(boy.passcode); await page.locator('#studentSignInBtn').click();
  const pick = page.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
  await pick.or(page.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await expect(page.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  return page.evaluate(() => sessionStorage.getItem('b3Games_studentId') || '');
}
// What the reader shows, in numbers only.
const facts = (page: Page) => page.evaluate(() => {
  const q = (s: string) => document.querySelectorAll(s).length, a = document.getElementById('audio') as HTMLAudioElement, img = document.querySelector('#stage img') as HTMLImageElement | null;
  return { all: q('.para'), shown: q('.para:not([hidden])'), piece: (a?.src.match(/step-(\d)\.m4a/) || [])[1] || '', seconds: Math.round(a?.duration || 0), picture: (img?.naturalWidth || 0) > 0, closed: !(document.getElementById('lockedNote') as HTMLElement)?.hidden, scrolls: document.documentElement.scrollHeight > innerHeight + 1 };
});
const reader = (page: Page, more = '') => page.goto(SITE + '/yiddish/story3/index.html?part=0' + more, { waitUntil: 'domcontentloaded' });
// The answer of the server as numbers and addresses; the text stays in the page.
const asked = (page: Page) => page.evaluate(async () => { try { const c = await (window as any).YiddishAPI.call('storyContent', { story: 3 }); return { status: 200, open: c.openSteps, paras: c.content.paras.length, words: c.content.words.length, lastStep: Math.max(...c.content.words.map((w: any) => w.step), ...c.content.questions.map((x: any) => x.step)), audio: c.content.audio as string[], pictures: c.content.pictures.map((p: any) => p.src) as string[] }; } catch (e: any) { return { status: e.status as number, open: 0, paras: 0, words: 0, lastStep: -1, audio: [] as string[], pictures: [] as string[] }; } });
let shots = 0;
async function shot(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).visibility === 'visible' && !document.documentElement.classList.contains('b3-loading')), { timeout: 45000 }).toBe(true);
  fs.mkdirSync(SHOTS, { recursive: true }); shots += 1;
  await page.screenshot({ path: path.join(SHOTS, String(shots).padStart(2, '0') + '-' + name + '.png'), maskColor: '#c9d6e4', mask: ['#text', '#stage', '#caption', '#titleYi', '#lessonCount', '#wordChart', '#wordFilters'].map(s => page.locator(s)) });
}

test('Story 3 from the private bucket: only the open steps, only signed in, and closed again by the teacher', async ({ browser }) => {
  if (!ownClass()) throw new Error('needs its own temporary class');
  const probe = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"status"}' });
  test.skip(probe.headers.get('x-staging-version') !== 'story3-private', 'NOT VERIFIED: this version of yiddishApi is not deployed on staging.');
  expect(TOKEN !== '', 'staging database token').toBe(true);
  try { await flow(browser); }
  catch (e: any) {
    for (const c of contexts) await c.close().catch(() => undefined);
    const plain = String(e?.message || e).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(l => /^(Error|Expected|Received|TimeoutError|page\.|locator\.)/.test(l.trim())).join(' / ').replace(/https?:\S+/g, '(address)').replace(/[^\x20-\x7e]/g, '').slice(0, 300);
    throw new Error('Story 3 staging test stopped at "' + at + '": ' + plain);
  }
  for (const c of contexts) await c.close().catch(() => undefined);
});

async function flow(browser: Browser) {
  at = 'set up the class';
  const config = defaults(); config.unlocked = { [CLASS]: 4 }; config.unlockedSteps = { [CLASS]: 8 }; config.sections.forEach((s: any) => { s.verified = true; });
  await db('PUT', base + '/config', config); await db('PUT', OWN[1] + '/yiddishWineMerchant', true); await db('PUT', OWN[2], true);
  at = 'sign in';
  const [teacher, boy, other] = [await newPage(browser), await newPage(browser), await newPage(browser)], errors: string[] = [];
  for (const p of [teacher, boy, other]) p.on('pageerror', e => errors.push(e.name));
  const [, id] = await Promise.all([signInAdult(teacher, owner!, SITE), signInBoy(boy, boys[0]!), signInBoy(other, boys[1]!)]);
  expect(id !== '').toBe(true);
  const word1 = config.sections[0].words[0]; await db('PUT', base + '/students/' + id, { words: { [word1]: { credits: 1, rounds: 1 } } });
  const story1Before = JSON.stringify(await db('GET', base + '/students/' + id));
  const setSteps = async (n: number) => { await teacher.locator('#s3et').selectOption(String(n)); await expect.poll(async () => (await db('GET', base + '/story3/config'))?.unlockedSteps?.[CLASS] ?? 0, { timeout: 20000 }).toBe(n); };

  at = 'nothing open yet';
  await teacher.goto(SITE + '/yiddish/teacher.html?class=' + CLASS, { waitUntil: 'domcontentloaded' });
  await expect(teacher.locator('#s3et')).toBeVisible({ timeout: 60000 });
  // As a boy comes: through the Yiddish library, which signs him in to Yiddish and shows Story 3 locked.
  for (const p of [boy, other]) {
    await p.goto(SITE + '/yiddish/index.html', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => p.evaluate(() => !!sessionStorage.getItem('yiddishSession')), { timeout: 60000 }).toBe(true);
    await expect.poll(() => p.evaluate(() => [...document.querySelectorAll('#storyPath .story-chip')].map(c => c.classList.contains('locked')).join()), { timeout: 45000 }).toBe('false,true,true');
  }
  await reader(boy); await expect.poll(async () => (await facts(boy)).closed, { timeout: 45000 }).toBe(true);
  expect((await facts(boy)).all).toBe(0); expect((await asked(boy)).status).toBe(403);
  await shot(boy, 'boy-closed');

  at = 'the teacher opens 2 steps';
  await setSteps(2); await shot(teacher, 'teacher-opened-2-steps');
  await Promise.all([reader(boy), reader(other)]);
  for (const p of [boy, other]) await expect.poll(async () => { const f = await facts(p); return [f.all, f.shown, f.piece, f.seconds, f.picture, f.closed].join(); }, { timeout: 60000 }).toBe('10,5,1,205,true,false');
  expect((await facts(boy)).scrolls).toBe(false);
  const got = await asked(boy); expect([got.status, got.open, got.paras, got.words, got.lastStep, got.audio.length].join()).toBe('200,2,10,8,1,2');
  await shot(boy, 'boy-step-1-open');

  at = 'the recording plays and the words follow';
  await boy.evaluate(async () => { const a = document.getElementById('audio') as HTMLAudioElement; a.muted = true; await a.play(); });
  await expect.poll(() => boy.evaluate(() => (document.getElementById('audio') as HTMLAudioElement).currentTime > 3 && !!document.querySelector('#text .on')), { timeout: 30000 }).toBe(true);
  await boy.locator('#lessonNext').click();
  await expect.poll(async () => { const f = await facts(boy); return [f.shown, f.piece, f.seconds].join(); }, { timeout: 30000 }).toBe('5,2,189');
  expect(await boy.locator('#lessonNext').isDisabled()).toBe(true);
  await shot(boy, 'boy-step-2-open');

  at = 'the private addresses';
  const code = async (u: string) => (await fetch(u, { headers: { range: 'bytes=0-9' } })).status, links = [...got.audio, ...got.pictures];
  expect(links.every(u => u.startsWith(FOLDER + 'media/') && Number(new URL(u).searchParams.get('X-Goog-Expires')) <= 900)).toBe(true);
  expect(await code(links[0])).toBe(206);
  for (const u of [links[0].split('?')[0], links[0].replace('step-1', 'step-3'), links[0].replace('media/step-1.m4a', 'story3.json'), FOLDER + 'story3.json']) expect(await code(u)).toBe(403);

  at = 'who is refused';
  const post = async (body: unknown) => (await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify(body) })).status;
  expect(await post({ action: 'storyContent', story: 3 })).toBe(401);
  expect(await post({ action: 'teacherStoryContent', story: 3, classId: CLASS, idToken: 'x' })).toBe(403);
  const own = await newPage(browser); await signInAdult(own, alef!, SITE);
  const idToken = await own.evaluate(() => (window as any).firebase.auth().currentUser.getIdToken());
  expect(await post({ action: 'teacherStoryContent', story: 3, classId: 'TEST-BEIS', idToken })).toBe(403);
  const token = await boy.evaluate(() => sessionStorage.getItem('yiddishSession'));
  for (const story of [4, 0, '3x']) expect(await post({ action: 'status', story, token })).toBe(400);

  at = 'practice is saved to Story 3 only';
  expect(await boy.evaluate(async () => { const r = await (window as any).YiddishAPI.call('start', { story: 3, group: 0, part: 0 }); return !!r; })).toBe(true);
  expect(await db('GET', base + '/story3/students/' + id) !== null).toBe(true);
  expect(JSON.stringify(await db('GET', base + '/students/' + id)) === story1Before).toBe(true);

  at = 'a teacher reads all 8 steps';
  await reader(teacher, '&class=' + CLASS);
  await expect.poll(async () => { const f = await facts(teacher); return [f.all, f.piece, f.seconds, f.picture].join(); }, { timeout: 90000 }).toBe('44,1,205,true');
  await shot(teacher, 'teacher-reads-every-step');

  at = 'the teacher closes it while a boy is reading';
  await teacher.goto(SITE + '/yiddish/teacher.html?class=' + CLASS, { waitUntil: 'domcontentloaded' }); await expect(teacher.locator('#s3et')).toBeVisible({ timeout: 60000 });
  await setSteps(0);
  for (const p of [boy, other]) await expect.poll(async () => { const f = await facts(p); return [f.all, f.piece, f.closed].join(); }, { timeout: 40000 }).toBe('0,,true');
  expect((await asked(boy)).status).toBe(403);
  await shot(boy, 'boy-closed-again');

  at = 'Story 2 still answers'; expect(await post({ action: 'status', story: 2, token })).toBe(200); expect(await post({ action: 'status', token })).toBe(200);
  at = 'page errors'; expect(errors.join()).toBe('');
}
