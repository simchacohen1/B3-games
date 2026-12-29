import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { reviewCardsDone } from '../e2e/helpers/shorashim-review-cards';
import { problems } from '../e2e/helpers/shorashim-layout';
import { loadCredentials, signInAdult } from './staging-common';
import { openMore, setSource } from './shorashim-nav';
// Shorashim (issue 1637): a friends' race asks only words every boy in it learned, its questions never change once it starts, and the teacher can turn it off for his class.
// Three fictional boys (run with students=3), their teacher, and the run's OWN two temporary classes. Needs shorashimFriendsStart and the race-room rule on staging.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-friends-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boyOf = (name: string) => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === name);
const acct = ['Test Student A1', 'Test Student A2', 'Test Student A3'].map(boyOf), teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF');
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || acct.some(a => !a) || !teacher || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: needs a preview, students=3 and the fictional staging credentials');
test.beforeEach(({ browser }) => reviewCardsDone(browser));
const [A, B, C] = ['test_student_alef', 'test_student_alef2', 'test_student_alef3'], WS = 'b3-2026', VIEW = { width: 1366, height: 768 }, KEY = 'shorashim-friends'; let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const fits = async (p: Page, what: string) => { for (const z of [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW]) { await p.setViewportSize(z); await p.waitForTimeout(400); await expect.poll(() => problems(p), { message: what + ' at ' + z.width, timeout: 8000 }).toEqual([]); } };
async function signInBoy(p: Page, who: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(who.name); await p.locator('#classPinInput').fill(who.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) }); await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
/* 24 words of the regular path that really mean different things */
const words = (() => {
  const parts = (en: string) => en.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9']+/).filter(w => w && !['the', 'a', 'an', 'to', 'of', 'and', 'or', 'be'].includes(w)), used = new Set<string>(), out: { id: string; en: string }[] = [];
  for (const e of JSON.parse(fs.readFileSync('shorashim/revamp/bank.json', 'utf8')).entries) { const p = parts(e.en), h = e.he.replace(/[\u0591-\u05c7]/g, ''); if (!p.length || used.has(h) || p.some(w => used.has(w))) continue; used.add(h); p.forEach(w => used.add(w)); out.push({ id: e.id, en: e.en }); if (out.length === 24) break; }
  return out;
})();

test('friends race on words all of them learned, the questions stay, and the teacher turns it off and on', async ({ browser }) => {
  test.setTimeout(12 * 60 * 1000);
  const id = Date.now().toString(36), who = teacher as any, CA = tempClass('create', '--name', 'shor-fr-a-' + id, '--student', A, '--student', B, '--student', C, '--teacher', who.uid), CB = tempClass('create', '--name', 'shor-fr-b-' + id, '--student', A);
  const ctx = await Promise.all([1, 2, 3, 4, 5].map(() => browser.newContext({ viewport: VIEW }))), [a, b, c, a2, t] = await Promise.all(ctx.map(x => x.newPage())), errors: string[] = [];
  for (const p of [a, b, c, a2, t]) { p.setDefaultTimeout(45000); p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept().catch(() => undefined)); }
  const ROOMS = `multiplayerCenter/workspaces/${WS}/classes/${CA}/games/shorashim/rooms`;
  const home = async (p: Page, q = '') => { await p.goto(SITE + '/shorashim/revamp/index.html' + q, { waitUntil: 'domcontentloaded' }); await expect(p.locator(q ? '#v-friends' : '#v-home')).toBeVisible(); };
  const learn = (p: Page, boy: string, ids: string[]) => p.evaluate(async ([ids, cls, boy]: any) => { const w = window as any, E = w.ShorashimEngine, m: any = {};
    ids.forEach((k: string) => { m[k] = Object.assign(E.newWord('2026-12-01'), { s: 'mastered', sp: 3, right: { heb_to_meaning: 2, meaning_to_heb: 1 }, last: '2026-12-01', masteredOn: '2026-12-01', due: '2099-01-01' }); });
    await w.ShorashimStore.forStudent(w.firebase.database(), 'b3-2026', cls, boy).saveWords(m); }, [ids, CA, boy]);
  const record = (p: Page, boy: string) => p.evaluate(async ([cls, boy]) => { const w = window as any, d = await w.ShorashimStore.forStudent(w.firebase.database(), 'b3-2026', cls, boy).load(); return JSON.stringify([d.words, d.points || null]); }, [CA, boy]);
  const rooms = (p: Page): Promise<any> => p.evaluate(async at => (await (window as any).firebase.database().ref(at).once('value')).val() || {}, ROOMS);
  const friends = async (p: Page) => { await openMore(p); await p.locator('#friendsBtn').click(); await expect(p.locator('#v-friends')).toBeVisible(); };
  const box = (p: Page) => p.locator('#friendsBox'), start = (p: Page) => box(p).getByRole('button', { name: /Start the race/ });
  const tryWrite = (p: Page, at: string, v: any, how = 'set') => p.evaluate(async ([at, v, how]: any) => { try { await (window as any).firebase.database().ref(at)[how](v); return 'written'; } catch (e) { return 'refused'; } }, [at, v, how]);
  const range = (x: number, y: number) => words.slice(x, y).map(w => w.id);
  try {
    setSource(CA, 'vocab1'); setSource(CB, 'vocab1');
    await Promise.all([signInBoy(a, acct[0]!, CA), signInBoy(b, acct[1]!, CA), signInBoy(c, acct[2]!, CA), signInBoy(a2, acct[0]!, CB)]);
    await Promise.all([home(a), home(b), home(c), home(a2)]);
    await learn(a, A, range(0, 14)); await learn(b, B, range(11, 20)); await learn(c, C, range(20, 24));   // A and B share 3 words

    // ---- too few words in common: no race, and nothing is slipped in
    await friends(a); await expect(box(a)).toContainText('Waiting for friends to join'); await friends(b); await box(b).getByRole('button', { name: 'Join' }).click();
    await expect(start(a)).toBeEnabled({ timeout: 20000 }); await start(a).click();
    await expect(box(a)).toContainText('You need more words that everybody here has learned', { timeout: 45000 }); await expect(box(a)).not.toContainText('Test Student A2 needs'); await fits(a, 'too few words'); await shot(a, 'too-few-words-in-common');
    let all = await rooms(a); const code = Object.keys(all).find(k => all[k].host === A)!; expect(all[code].state).toBe('lobby'); expect(all[code].questions).toBeUndefined();

    // ---- B learned more: 14 words in common, and only those are asked
    await learn(b, B, range(0, 11)); await expect(start(a)).toBeEnabled(); await start(a).click(); await expect(box(b).locator('.b3r-choices button').first()).toBeVisible({ timeout: 45000 });
    const room = async () => (await rooms(a))[code], qs = Object.values<any>((await room()).questions), frozen = JSON.stringify(qs), both = words.slice(0, 14).map(w => w.en);
    expect(qs.length).toBe(10); for (const q of qs) for (const x of Object.values<string>(q.choices)) expect(both, 'learned by both boys').toContain(x);
    await expect(box(a).locator('.b3r-big')).toHaveText(qs[0].big); await expect(box(b).locator('.b3r-big')).toHaveText(qs[0].big); await fits(b, 'the race'); await shot(b, 'both-boys-same-question');
    const answer = async (p: Page, i: number) => { await expect(box(p)).toContainText(`Question ${i + 1} of 10`, { timeout: 15000 }); await box(p).locator('.b3r-choices').getByRole('button', { name: qs[i].answer, exact: true }).click(); };
    for (let i = 0; i < 3; i++) await answer(b, i); await expect.poll(async () => (await room()).players[B].score).toBe(3);

    // ---- a late boy who knows none of these words: the same questions, from zero
    await friends(c); await expect(box(c)).toContainText('is racing!'); await box(c).getByRole('button', { name: 'Join' }).click(); await expect(box(c)).toContainText('Question 1 of 10', { timeout: 20000 });
    await expect(box(c).locator('.b3r-big')).toHaveText(qs[0].big); expect((await room()).players[C].score).toBe(0); expect(JSON.stringify(Object.values((await room()).questions))).toBe(frozen); await shot(c, 'late-boy-same-questions-from-zero');

    // ---- B's page reloads: his score and his place are kept, the questions did not change
    await b.reload({ waitUntil: 'domcontentloaded' }); await expect(box(b)).toContainText('Question 4 of 10', { timeout: 45000 }); expect((await room()).players[B].score).toBe(3); await shot(b, 'back-after-reload-same-score-and-place');
    await c.locator('#friendsBack').click(); await expect.poll(async () => (await room()).players[C].left).toBe(true); expect(JSON.stringify(Object.values((await room()).questions))).toBe(frozen);

    // ---- the teacher turns it off in the middle: the boys leave with a clear message; words and stars stay
    const was = [await record(a, A), await record(b, B)];
    await signInAdult(t, who, SITE); await t.goto(SITE + '/shorashim/revamp/teacher.html?class=' + CA, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    const sw = t.locator('#friendsRow input'), slide = t.locator('#friendsRow .slider'); await expect(sw).toBeChecked(); await fits(t, 'teacher page'); for (const z of [{ width: 1093, height: 614, room: 40 }, { width: 1280, height: 720, room: 110 }, { ...VIEW, room: 130 }]) { await t.setViewportSize(z); await expect.poll(() => t.locator('.tmissed').evaluate(e => e.clientHeight), { message: 'room for the missed words at ' + z.width }).toBeGreaterThan(z.room); } await shot(t, 'teacher-switch-on');
    await slide.click(); await expect(t.locator('#friendsRow')).toContainText('Off. They still learn'); await expect(sw).toBeEnabled(); await expect(sw).not.toBeChecked(); await expect(slide).toHaveCSS('background-color', 'rgb(203, 213, 225)'); await t.waitForTimeout(300); await shot(t, 'teacher-switch-off');
    for (const p of [a, b]) await expect(box(p)).toContainText('Your teacher turned off Play with Friends', { timeout: 20000 }); await fits(a, 'turned off'); await shot(a, 'boy-sees-it-is-off');
    expect([await record(a, A), await record(b, B)], 'words and stars').toEqual(was);

    // ---- off: no button, old links and codes do not work, and neither does writing to the database by hand
    for (const p of [a, b, c]) { await home(p); await openMore(p); await expect(p.locator('#friendsBtn')).toBeHidden(); } await expect(c.locator('#speedBtn')).toBeVisible(); await fits(c, 'games without friends'); await shot(c, 'no-friends-button');
    for (const q of ['?b3Multiplayer=start', '?b3MultiplayerRoom=' + code]) { await home(c, q); await expect(box(c)).toContainText('Your teacher turned off'); }
    const me = { name: 'x', score: 0, q: 0, left: false };
    expect(await tryWrite(c, ROOMS + '/8888', { host: C, state: 'lobby', createdAt: 1, players: { [C]: me } }), 'host by hand').toBe('refused');
    expect(await tryWrite(c, ROOMS + '/' + code + '/players/' + C, me), 'join by hand').toBe('refused');
    expect(await tryWrite(c, `multiplayerCenter/workspaces/${WS}/classes/${CA}/itemAccess/defaultOn/${KEY}`, true), 'a boy cannot turn it on').toBe('refused');
    expect(await c.evaluate(async ([ws, cls]) => { const f = (window as any).firebase; try { return (await f.app().functions('us-central1').httpsCallable('shorashimFriendsStart')({ workspaceId: ws, classId: cls, room: '8888' })).data.reason; } catch (e) { return 'refused'; } }, [WS, CA]), 'the server too').toBe('off');
    await home(c); await c.locator('#startBtn').click(); await expect(c.locator('#v-q, #v-meet, #v-intro, #v-review').locator('visible=true').first()).toBeVisible();   // regular learning goes on

    // ---- the same boy in his other class still plays
    await friends(a2); await expect(box(a2)).toContainText('Waiting for friends to join', { timeout: 30000 }); await a2.locator('#friendsBack').click();

    // ---- on again: a new race works, with its own questions
    await slide.click(); await expect(t.locator('#friendsRow')).toContainText('Boys can start their own races'); await expect(sw).toBeEnabled();
    await home(a); await friends(a); await expect(box(a)).toContainText(/Waiting for friends|Friends are waiting/, { timeout: 30000 }); const own = box(a).getByRole('button', { name: 'Start my own game instead' }); if (await own.isVisible()) await own.click();
    await home(b); await friends(b); await box(b).getByRole('button', { name: 'Join' }).first().click(); await expect(start(a)).toBeEnabled({ timeout: 20000 }); await start(a).click();
    await expect(box(b)).toContainText('Question 1 of 10', { timeout: 45000 }); await shot(b, 'on-again-new-race'); expect([await record(a, A), await record(b, B)], 'words and stars').toEqual(was);
    expect(errors).toEqual([]);
  } finally {
    for (const x of ctx) await x.close().catch(() => undefined);
    for (const x of [CA, CB]) { try { tempClass('delete', x); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); } }
  }
});
