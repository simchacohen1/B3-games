import { test, expect, type Browser, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { overlapsAtEverySize } from '../e2e/helpers/overlap-detector';

// Effort stars: every boy earns the same stars for a minute of real practice. REAL pages and REAL staging servers, FRESH fictional
// boys (run the workflow with students=6) in the run's own class. The switch is on for that class only, and is put back afterwards.
const SITE = String(process.env.FTT_EFFORT_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_EFFORT_PREVIEW must be a fun-torah-tools-staging address.');
const FRESH = process.env.FTT_EFFORT_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_EFFORT_BOYS, 'utf8')) as { classId: string; className: string; boys: { id: string; name: string; passcode: string }[] } : null;
const CLASS = String(FRESH?.classId || '');
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use your own temporary class (TEST-<NAME>), never a shared one.');
const DB = 'https://fun-torah-tools-staging-default-rtdb.firebaseio.com';
const API = 'https://us-central1-fun-torah-tools-staging.cloudfunctions.net/studentRewardsAutoAward';
const TOKEN = process.env.ACCESS_TOKEN || '';
const SHOTS = process.env.FTT_EFFORT_SHOTS || path.join('staging-results', 'effort-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const owner = loadCredentials()?.adultAccounts.find(a => a.role === 'owner');
const boys = FRESH?.boys || [];
const RC = 'b3_' + CLASS, SR = 'studentRewards', SWITCH = `${SR}/settings/effortStars`;
// The site's own id for his rewards record. Any open teacher page on staging makes this record for a new boy, so a record under another
// id would be his second one, and the server refuses to guess between two: the stars then look "off" (23 Dec 2026).
const row = (i: number) => 'b3_' + crypto.createHash('sha256').update(boys[i].id).digest('hex').slice(0, 28);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const dayBefore = (n: number) => new Date(Date.parse(today + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
const TOOLS = ['shorashim', 'posuk-practice-scroll', 'chazara', 'mishnayos-practice', 'rashi-letters', 'my-island', 'student-rewards'];
let savedSwitch: unknown = null;

async function db(method: 'PUT' | 'DELETE' | 'GET' | 'PATCH', at: string, body?: unknown) {
  const r = await fetch(`${DB}/${at}.json`, { method, headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${at}: ${r.status} ${await r.text()}`);
  return r.json();
}
const balance = async (i: number) => Number(await db('GET', `${SR}/students/${row(i)}/rewardBalance`));
test.skip(!SITE || !CLASS || boys.length < 6 || !owner || !TOKEN, 'NOT VERIFIED: needs the workflow with students=6 (preview, fresh boys, fictional staging accounts)');
test.describe.configure({ retries: 0 });

test.beforeAll(async () => {
  savedSwitch = await db('GET', SWITCH);
  await db('PUT', `multiplayerCenter/workspaces/b3-2026/classes/${CLASS}/itemAccess/defaultOn`, Object.fromEntries(TOOLS.map(t => [t, true])));
  // Mishnayos is left closed here: its own test checks the closed page first, then opens it.
  await db('PATCH', `b3Games/workspaces/b3-2026/classes/${CLASS}/toolGrants`, { 'student-rewards': true, 'my-island': true, chazara: true, 'rashi-letters': true, 'posuk-practice-scroll': true, shorashim: true });
  const v: Record<string, unknown> = {
    [`classes/${RC}`]: { id: RC, name: 'Fictional class', active: true, b3ClassId: CLASS },
    [`settings/classStoreEnabled/${RC}`]: true,
    'settings/effortStars': { enabled: true, classes: { [RC]: true }, prizesPerWeek: 1 },
    [`rewards/${RC}_song`]: { id: RC + '_song', name: 'Pick a song (TEST)', icon: '🎵', cost: 5, active: true, available: true, rewardType: 'personal', ownerClassId: RC },
    [`rewards/${RC}_chair`]: { id: RC + '_chair', name: 'Teacher chair (TEST)', icon: '🪑', cost: 6, active: true, available: true, rewardType: 'personal', ownerClassId: RC },
  };
  boys.forEach((b, i) => {
    v[`students/${row(i)}`] = { id: row(i), b3StudentId: b.id, name: b.name, initials: 'TB', color: '#24344a', active: true, classId: RC, rewardBalance: 20 };
    v[`enrollments/${RC}/${row(i)}`] = true;
  });
  await db('PATCH', SR, v);
});
test.afterAll(async () => {
  if (!TOKEN || !CLASS) return;
  await db('PUT', SWITCH, savedSwitch).catch(e => console.error('COULD NOT PUT THE STAGING SWITCH BACK', e));
  const v: Record<string, null> = { [`classes/${RC}`]: null, [`settings/classStoreEnabled/${RC}`]: null, [`enrollments/${RC}`]: null, [`rewards/${RC}_song`]: null, [`rewards/${RC}_chair`]: null };
  boys.forEach((b, i) => { v[`students/${row(i)}`] = null; v[`effort/${b.id}`] = null; v[`redemptionsByStudent/${row(i)}`] = null; });
  await db('PATCH', SR, v);
  for (let i = 0; i < boys.length; i++) for (const id of [row(i), boys[i].id]) await db('DELETE', `myIsland/islands/${id}`).catch(() => undefined);
  for (const b of boys) await db('DELETE', `posukPractice/chazara/students/${b.id}`).catch(() => undefined);
  for (const b of boys) await db('DELETE', `shorashimPath/b3-2026/${CLASS}/students/${b.id}`).catch(() => undefined);
});

// When a test fails: what the server has for this class right now (fictional boys only).
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  const [sw, rows] = await Promise.all([db('GET', SWITCH), Promise.all(boys.map((_, i) => db('GET', `${SR}/students/${row(i)}`)))]);
  console.log('ON FAILURE switch=' + JSON.stringify(sw) + ' rows=' + JSON.stringify(rows.map((r: any) => r && [r.b3StudentId, r.classId, r.rewardBalance])));
});

const shot = async (p: Page, name: string) => { await p.waitForTimeout(700); return p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
async function boyPage(browser: Browser, i: number, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...opts });
  const p = await ctx.newPage();
  p.on('dialog', d => d.accept().catch(() => undefined));
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(boys[i].name);
  await p.locator('#classPinInput').fill(boys[i].passcode);
  await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: FRESH!.className, exact: true });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 });
  if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
  return p;
}
const seenIntro = (i: number) => db('PUT', `${SR}/effort/${boys[i].id}/seenIntro`, true);
const report = (p: Page, body: Record<string, unknown>) => p.evaluate(async ({ url, body }) => {
  const auth = (window as any).firebase.auth(); for (let i = 0; i < 100 && !auth.currentUser; i++) await new Promise(x => setTimeout(x, 200));
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(Object.assign({ action: 'effort-report', batchId: 'b' + Math.random().toString(36).slice(2) }, body)) });
  return { status: r.status, body: await r.json().catch(() => ({})) as any };
}, { url: API, body });
// Laptop, small laptop and Chromebook, with the stars ON (e2e/no-overlap-every-page.spec.ts sees these pages with them off).
const noOverlap = async (p: Page, what: string, only = /./) => {
  const found = (await overlapsAtEverySize(p)).filter(x => only.test(x)); await p.setViewportSize({ width: 1366, height: 768 });
  expect.soft(found, 'things overlap on ' + what + ':\n  ' + found.join('\n  ')).toEqual([]);
};
const noScroll = async (p: Page, what: string) => {
  const r = await p.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, ih: innerHeight, iw: innerWidth }));
  expect(r.w, what + ' must not scroll sideways').toBeLessThanOrEqual(r.iw + 1);
  return r.h <= r.ih + 1;
};

test('Shorashim: hello message, a slow boy who gets words wrong earns 5 stars a minute, and an untouched tab earns nothing', async ({ browser }) => {
  test.setTimeout(420000);
  const p = await boyPage(browser, 0);
  await p.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  console.log('effort-status (Shorashim)', JSON.stringify(await report(p, { action: 'effort-status', tool: 'shorashim' })));
  await expect(p.locator('#effortBox')).toContainText('New stars!', { timeout: 60000 });
  await expect(p.locator('#effortBox')).toContainText('5 ⭐');
  await shot(p, '01-hello-message-new-stars');
  await p.locator('#effortBox button').click();
  await expect(p.locator('#effortBox')).toHaveCount(0);
  await expect(p.locator('#topPts')).toHaveText('⭐ 0 today');
  // The placement test, slowly and mostly wrong: about 7 seconds a question for a little over a minute.
  await p.locator('#pstartBtn').click();
  const began = Date.now();
  let asked = 0;
  while (Date.now() - began < 150000 && (await balance(0)) < 20.5) {
    if (await p.locator('#v-pdone:not(.hidden)').count()) { await p.locator('#pgoBtn').click(); await p.waitForTimeout(500); }
    if (await p.locator('#v-home:not(.hidden)').count()) { await p.locator('#v-home button.primary').first().click(); await p.waitForTimeout(500); }
    await p.waitForTimeout(7000);
    await p.evaluate(() => { const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && !(e as HTMLButtonElement).disabled; };
      const b = [...document.querySelectorAll('#introBox [data-bi], #choices .choice, #nextBtn, #gameBoard button, #meetGo, #luGo')].filter(vis); const x = b[b.length - 1] as HTMLElement; if (x) x.click(); });
    asked++;
  }
  const seconds = Math.round((Date.now() - began) / 1000);
  console.log(`slow boy: ${asked} taps in ${seconds} seconds`);
  expect(await balance(0), 'one minute of slow practice = 5 stars = half a point').toBe(20.5);
  expect(seconds, 'and not before a real minute').toBeGreaterThanOrEqual(55);
  await expect(p.locator('#topPts')).toHaveText('⭐ 5 today', { timeout: 15000 });
  await noScroll(p, 'Shorashim'); await shot(p, '02-slow-boy-earned-5-stars');
  // Nobody touches the page: at most the last 30 seconds still count, never another minute.
  await p.waitForTimeout(75000);
  expect(await balance(0), 'an untouched tab earns nothing').toBe(20.5);
  await p.context().close();
});

test('server: a fast boy and a slow boy earn the same; tapping, no answers, a repeat and a second tab earn nothing', async ({ browser }) => {
  test.setTimeout(240000);
  const [fast, slow] = await Promise.all([boyPage(browser, 1), boyPage(browser, 2)]);
  for (const p of [fast, slow]) await p.goto(SITE + '/mishnayos/student.html', { waitUntil: 'domcontentloaded' });
  const many = Array.from({ length: 30 }, (_, i) => ({ w: 'w' + i, ok: true, ms: 1900 })), few = [{ w: 'a', ok: false, ms: 28000 }, { w: 'b', ok: false, ms: 30000 }];
  const send = (p: Page, body: Record<string, unknown>) => report(p, { tool: 'shorashim', ...body });
  const batch = 'same' + Date.now();
  console.log('effort-status', JSON.stringify(await send(fast, { action: 'effort-status' })), 'boy', boys[1].id, 'row', row(1));
  const f = await send(fast, { seconds: 60, answers: many, batchId: batch }), s = await send(slow, { seconds: 60, answers: few });
  expect([f.status, f.body.stars]).toEqual([200, 5]); expect([s.status, s.body.stars]).toEqual([200, 5]);
  expect((await send(fast, { seconds: 60, answers: many, batchId: batch })).body.accepted, 'the same batch again').toBe(0);
  expect((await send(fast, { seconds: 100, answers: many })).body.accepted, 'a second tab cannot add time that did not pass').toBeLessThan(20);
  await slow.waitForTimeout(8000);
  const tap = await send(slow, { seconds: 8, answers: Array.from({ length: 20 }, () => ({ w: 'x', ok: false, ms: 250 })) });
  expect([tap.body.tapping, tap.body.accepted]).toEqual([true, 0]);
  expect((await send(slow, { seconds: 5, answers: [] })).body.accepted, 'no answers').toBe(0);
  expect((await send(slow, { seconds: 5000 })).status).toBe(400);
  expect([await balance(1), await balance(2)]).toEqual([20.5, 20.5]);
  // A browser cannot write stars itself.
  const direct = await fast.evaluate(async id => { try { await (window as any).firebase.database().ref(`studentRewards/students/${id}/rewardBalance`).set(9999); return 'written'; } catch { return 'refused'; } }, row(1));
  expect(direct).toBe('refused');
  await fast.context().close(); await slow.context().close();
});

test('Perseverance: 4 days on the same level gives +100 with a celebration, once', async ({ browser }) => {
  test.setTimeout(240000);
  await seenIntro(3);
  await db('PATCH', `${SR}/effort/${boys[3].id}`, { [`days/${today}`]: { seconds: 660, tools: { shorashim: 660 } }, level: { n: 1, days: { [dayBefore(3)]: true, [dayBefore(2)]: true, [dayBefore(1)]: true }, round: 0 } });
  await db('PUT', `shorashimPath/b3-2026/${CLASS}/students/${boys[3].id}/profile`, { start: 1, level: 1, placed: true });
  const p = await boyPage(browser, 3);
  await p.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
  await expect(p.locator('#topPts')).toHaveText('⭐ 55 today', { timeout: 60000 });
  await p.waitForFunction(() => (window as any).EffortStars?.isOn());
  await p.evaluate(() => { const E = (window as any).EffortStars; E.setLevel(1); E.touch(); });
  await p.waitForTimeout(4000);
  await p.evaluate(() => { const E = (window as any).EffortStars; E.answer('w1', false, 4000); return E.flush(true); });
  await expect(p.locator('#effortBox')).toContainText('Perseverance!', { timeout: 30000 });
  await expect(p.locator('#effortBox')).toContainText('+100 ⭐');
  await shot(p, '03-perseverance-plus-100');
  await p.locator('#effortBox button').click();
  await expect(p.locator('#topPts')).toHaveText('⭐ 155 today'); await noOverlap(p, 'Shorashim');
  const after = await balance(3);
  expect(after).toBeCloseTo(20 + 5.5 + 10, 5);   // 11 minutes + the bonus, on top of the 20 points he had
  await p.waitForTimeout(3000);
  await p.evaluate(() => { const E = (window as any).EffortStars; E.answer('w1', false, 3000); return E.flush(true); });
  expect(await balance(3), 'the bonus is paid once').toBe(after);
  await p.context().close();
});

test('My Island and Prize Store use the same stars; buildings give materials; one real prize a week, My Island has no limit', async ({ browser }) => {
  test.setTimeout(300000);
  await seenIntro(4);
  await db('PUT', `${SR}/students/${row(4)}/rewardBalance`, 100);
  const p = await boyPage(browser, 4);
  const openIsland = async () => {
    await p.goto(SITE + '/my-island/index.html', { waitUntil: 'domcontentloaded' });
    await expect(p.locator('#loading')).toBeHidden({ timeout: 60000 });
    await expect(p.locator('body')).toHaveClass(/effort-on/, { timeout: 30000 });
    await expect(p.locator('#points')).toHaveText(/\d/, { timeout: 30000 });   // the total is filled in a moment later
  };
  const stars = async () => Number((await p.locator('#points').innerText()).replace(/[^0-9]/g, ''));
  await openIsland();
  const had = await stars();
  expect(had, '100 points = 1,000 stars, plus the 500 island gift').toBe(1500);
  await expect(p.locator('#getCoins')).toBeHidden();
  await expect(p.locator('#returnBtn')).toBeHidden();
  expect(await p.locator('body').innerText(), 'no coins anywhere he can see').not.toContain('🪙');
  await noScroll(p, 'My Island'); await shot(p, '04-my-island-in-stars'); await noOverlap(p, 'My Island');
  // Buy a House with the page's own call: the gift goes first, then his stars.
  const buy = await p.evaluate(async () => {
    const u = (window as any).firebase.app('MyIslandStudent').auth().currentUser, token = await u.getIdToken();
    const go = async (id: string) => { const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/myIslandAction', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'buy', itemId: 'house', purchaseId: id }) }); return { status: r.status, body: await r.json() }; };
    return [await go('effort' + Date.now() + 'a'), await go('effort' + Date.now() + 'b')];
  });
  console.log('buy', JSON.stringify(buy.map((b: any) => [b.status, b.body.error || b.body.coins])));
  expect(buy.map((b: any) => b.status)).toEqual([200, 200]);
  expect(await balance(4), '800 stars spent: 500 gift, then 300 of his own (30 points)').toBe(70);
  // A House that has been there for 2 days gives materials, not stars.
  const isl = await db('GET', `myIsland/islands`).then((all: any) => Object.entries(all || {}).find(([k]) => k === row(4) || k === boys[4].id)) as [string, any];
  const inst = Object.keys(isl[1].items)[0];
  await db('PATCH', `myIsland/islands/${isl[0]}/items/${inst}`, { x: 2, y: 1, boughtAt: Date.now() - 5 * 86400000, earnFrom: Date.now() - 5 * 86400000 });
  await openIsland();
  const before = await stars();
  await expect(p.locator(`.coin-tag[data-collect="${inst}"]`)).toHaveText('📦 2');
  await shot(p, '05-building-has-materials-waiting');
  await p.locator(`.coin-tag[data-collect="${inst}"]`).click();
  await expect(p.locator('#status')).toContainText('Collected', { timeout: 20000 });
  expect(await stars(), 'collecting gives no stars').toBe(before);
  // The Prize Store.
  await p.goto(SITE + '/student-rewards/student.html?tab=Rewards', { waitUntil: 'domcontentloaded' });
  await expect(p.locator('.prize-points-pill')).toContainText('700 stars', { timeout: 60000 });
  await expect(p.locator('.prize-card', { hasText: 'Pick a song' })).toContainText('50 stars');
  await expect(p.locator('.prize-banner')).toContainText('1 prize a week (1 left)');
  await expect(p.locator('#islandCoins')).toHaveCount(0);
  await shot(p, '06-prize-store-in-stars');
  await p.locator('.prize-card', { hasText: 'Pick a song' }).locator('button').click();
  await expect.poll(() => balance(4), { timeout: 40000 }).toBe(65);
  await expect(p.locator('.prize-card', { hasText: 'Teacher chair' }).locator('button')).toHaveText('Again on Sunday', { timeout: 40000 });
  await expect(p.locator('.prize-card', { hasText: 'Teacher chair' }).locator('button')).toBeDisabled();
  await shot(p, '07-one-prize-a-week-reached'); await noOverlap(p, 'Prize Store');
  // Even straight to the server the second prize is refused, and nothing is charged.
  const second = await p.evaluate(async id => {
    const C = (window as any).StudentRewardsCommon, apps = (window as any).firebase.apps, u = apps.map((a: any) => a.auth().currentUser).filter(Boolean).pop(), token = await u.getIdToken();
    const r = await fetch(C.REDEEM_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ rewardId: id }) }); return { status: r.status, error: (await r.json()).error };
  }, RC + '_chair');
  expect(second.status).toBe(409); expect(second.error).toContain('this week');
  expect(await balance(4)).toBe(65);
  await p.context().close();
});

test('Chazara, Posuk Practice, Mishnayos and Rashi show today\'s stars and count practice', async ({ browser }) => {
  test.setTimeout(300000);
  await seenIntro(5);
  const p = await boyPage(browser, 5);
  // Locked by the teacher: no hello message, no stars, nothing counts behind the lock.
  const grant = `b3Games/workspaces/b3-2026/classes/${CLASS}/toolGrants/mishnayos-practice`;
  await db('PUT', grant, null); await db('PUT', `${SR}/effort/${boys[5].id}/seenIntro`, null);
  await p.goto(SITE + '/mishnayos/student.html', { waitUntil: 'domcontentloaded' });
  await expect(p.locator('#b3-gate-overlay')).toBeVisible({ timeout: 60000 });
  await p.waitForTimeout(6000);
  await expect(p.locator('#effortBox')).toHaveCount(0);
  await db('PUT', grant, true); await seenIntro(5);
  const tools: [string, string, string][] = [['mishnayos', '/mishnayos/student.html', '08-mishnayos'], ['posuk', '/record_pesukim/student.html', '09-posuk-practice'], ['rashi', '/rashi-letters/student.html', '10-rashi']];
  for (const [tool, url, name] of tools) {
    await p.goto(SITE + url, { waitUntil: 'domcontentloaded' });
    await expect(p.locator('[data-effort-today]').first(), tool).toHaveText(/⭐ \d+ today/, { timeout: 60000 });
    await expect(p.locator('[data-effort-today]').first(), tool).toBeVisible();
    await noScroll(p, tool); await shot(p, name + '-stars-today'); await noOverlap(p, tool);
    const got = await report(p, { tool, seconds: 3 }).catch(e => ({ status: 0, body: { error: String(e) } }));
    if (tool !== 'rashi') { expect(got.status, tool + ' ' + JSON.stringify(got.body)).toBe(200); expect(got.body.on).toBe(true); }
  }
  const days = await db('GET', `${SR}/effort/${boys[5].id}/days/${today}/tools`);
  expect(Object.keys(days || {})).toEqual(expect.arrayContaining(['mishnayos', 'posuk']));
  await p.context().close();
});

test('Chazara: two minutes of saying it out loud earn stars; the page shows stars, not points', async ({ browser }) => {
  test.setTimeout(300000);
  const i = 1;
  await seenIntro(i);
  await db('PUT', `posukPractice/chazara/students/${boys[i].id}/cycle`, { items: Object.fromEntries([1, 2, 3].map(n => ['Bereishis_1_' + n, { sefer: 'Bereishis', perek: 1, pasuk: n, addedAt: Date.now() }])) });
  const p = await boyPage(browser, i, { permissions: ['microphone'] });
  await p.addInitScript(() => {   // a made-up voice: a tone with short gaps, as in chazara-cycle.spec.ts
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext(); await ctx.resume();
      const osc = ctx.createOscillator(), gain = ctx.createGain(), dest = ctx.createMediaStreamDestination();
      osc.type = 'sawtooth'; osc.frequency.value = 180; gain.gain.value = 0; osc.connect(gain); gain.connect(dest); osc.start();
      let tick = 0; setInterval(() => { gain.gain.value = tick++ % 5 === 4 ? 0 : 0.25; osc.frequency.value = 150 + (tick % 7) * 12; }, 100);
      return dest.stream;
    };
  });
  const had = await balance(i);
  await p.goto(SITE + '/chazara-cycle/index.html', { waitUntil: 'domcontentloaded' });
  await p.locator('#micTitle').click({ timeout: 60000 });
  await expect(p.locator('#micTitle')).toHaveText('Mic is on ✓', { timeout: 20000 });
  await p.locator('#minuteButtons .chip', { hasText: '2 minutes' }).click();
  await p.locator('#startBtn').click();
  await expect(p.locator('#nextPoint')).toContainText('5 ⭐ for every minute', { timeout: 30000 });
  await p.waitForTimeout(80000);
  await expect(p.locator('#livePoints')).toContainText('star');
  await expect(p.locator('#liveFoot')).not.toContainText('points');
  await shot(p, '12-chazara-live-stars');
  await expect(p.locator('#after')).toBeVisible({ timeout: 90000 });
  await expect(p.locator('#sumPoints')).toContainText('stars earned today', { timeout: 30000 });
  await shot(p, '13-chazara-finished-stars');
  const got = Math.round((await balance(i) - had) * 10);
  console.log('chazara stars for about two minutes: ' + got);
  expect(got, 'two minutes at 5 stars, never the old points on top').toBe(10);
  await p.context().close();
});

test('the owner saves the New stars setting: off, one class, prizes a week; the boy follows at once', async ({ browser }) => {
  test.setTimeout(240000);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
  await signInAdult(p, owner!, SITE);
  await p.goto(SITE + '/student-rewards/teacher.html?class=' + CLASS + '&tab=Settings', { waitUntil: 'domcontentloaded' });
  await p.locator('[data-settings-section="stars"]').click({ timeout: 60000 });
  await expect(p.locator('#starsSettings')).toContainText('ON for some classes');
  await expect(p.locator('#starsWeek')).toHaveValue('1');
  await noOverlap(p, 'New stars settings', /star(s|Week)|prizes/i);   // the page's own back button over its logo is older than this
  // Saving. "Everyone" is only asked for and cancelled here: staging is shared, and it would switch other sessions' classes on.
  let answer = true; const asked: string[] = [];
  p.on('dialog', d => { asked.push(d.message()); void (answer ? d.accept() : d.dismiss()); });
  const who = (v: string) => p.locator(`input[name="starsWho"][value="${v}"]`), save = p.locator('#saveStars'), saved = () => db('GET', SWITCH);
  const mine = p.locator(`[data-stars-class="${RC}"]`);
  const open = async () => { await p.reload({ waitUntil: 'domcontentloaded' }); await p.locator('[data-settings-section="stars"]').click({ timeout: 60000 }); };
  const boy = await boyPage(browser, 0);
  await boy.goto(SITE + '/mishnayos/student.html', { waitUntil: 'domcontentloaded' });
  const isOn = async () => (await report(boy, { action: 'effort-status', tool: 'shorashim' })).body.on;
  expect(await isOn()).toBe(true);
  const before = await saved();
  await p.locator('#starsWeek').fill('99'); await save.click();
  await expect(p.locator('#globalToast')).toContainText('from 0 to 50');
  await p.locator('#starsWeek').fill('2'); await who('some').check(); await mine.uncheck(); await save.click();
  await expect(p.locator('#globalToast')).toContainText('Choose at least one class');
  answer = false; await who('all').check(); await save.click();
  await expect.poll(() => asked.join()).toContain('EVERY class');
  await p.waitForTimeout(1500);
  expect(await saved(), 'nothing was saved so far').toEqual(before);
  answer = true; await who('off').check(); await save.click();
  await expect(p.locator('#starsSettings')).toContainText('New stars: OFF', { timeout: 20000 });
  expect((await saved()).enabled).toBe(false);
  expect(await isOn(), 'the boy goes back to the old way at once').toBe(false);
  await open(); await expect(p.locator('#starsSettings')).toContainText('New stars: OFF', { timeout: 30000 }); await expect(who('off')).toBeChecked();
  await shot(p, '14-setting-saved-off');
  await who('some').check(); await mine.check(); await p.locator('#starsWeek').fill('2'); await save.click();
  await expect(p.locator('#starsSettings')).toContainText('ON for some classes', { timeout: 20000 });
  expect(await saved()).toEqual({ enabled: true, prizesPerWeek: 2, classes: { [RC]: true } });
  expect(await isOn(), 'and on again').toBe(true);
  await open(); await expect(mine).toBeChecked({ timeout: 30000 }); await expect(p.locator('#starsWeek')).toHaveValue('2');
  await expect(save, 'the whole setting fits on one screen').toBeInViewport({ ratio: 1 }); await expect(mine, 'his ticked class is first in the list').toBeInViewport({ ratio: 1 });
  await shot(p, '11-setting-saved-on-2-prizes-a-week');
  await boy.context().close();
  await ctx.close();
});
