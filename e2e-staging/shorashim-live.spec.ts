import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
// Shorashim live race that the teacher runs for his class (issue 1603): a teacher and two boys in three browsers. Lobby, start, scores, a refresh in the middle, a boy
// who leaves, end by the teacher, play again, the end by itself, and everybody who may not touch a game is refused by the database.
// Fictional staging accounts and the run's OWN two temporary classes. Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-live-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boyOf = (name: string) => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === name);
const boyA = boyOf('Test Student A1'), boyB = boyOf('Test Student A2'), teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !boyA || !boyB || !teacherAccount, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const A = 'test_student_alef', B = 'test_student_alef2', WS = 'b3-2026', VIEW = { width: 1366, height: 768 }, SIZES = [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW];
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
/* nothing overlaps, nothing is outside the window, the page does not scroll */
const problems = (p: Page) => p.evaluate(() => {
  const out: string[] = [], shown = (e: Element) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none'; };
  const els = Array.from(document.querySelectorAll('button, a, select, input, h1, h2, .rule, .lcount, .lchip, .lboard li, .prompt .he, .feedback, .count, .big-note')).filter(shown), name = (e: Element) => (e.id ? '#' + e.id : e.tagName + '.' + e.className);
  const inList = (e: Element) => e.closest('.lboard, .lchips, .lset');
  els.forEach((a, i) => { const x = a.getBoundingClientRect(); if (!inList(a) && (x.left < -1 || x.top < -1 || x.right > innerWidth + 1 || x.bottom > innerHeight + 1)) out.push('OUTSIDE ' + name(a));
    els.slice(i + 1).forEach(b => { if (a.contains(b) || b.contains(a)) return; const y = b.getBoundingClientRect(); if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) out.push('OVERLAP ' + name(a) + ' / ' + name(b)); }); });
  const set = document.querySelector('.lset'); document.querySelectorAll('.lset #lCount, .lset #lTime, .lset #lMode').forEach(x => { const s = x as HTMLSelectElement; if (!shown(s)) return; const c = document.createElement('canvas').getContext('2d')!; c.font = getComputedStyle(s).font; if (c.measureText(s.selectedOptions[0].text).width + 34 > s.clientWidth) out.push('CUT OFF #' + s.id); }); if (set && set.scrollHeight > set.clientHeight + 1) out.push('SETTINGS SCROLL ' + set.scrollHeight + ' > ' + set.clientHeight); const d = document.documentElement; if (d.scrollHeight > innerHeight + 1 || d.scrollWidth > innerWidth + 1) out.push('PAGE SCROLLS'); return out;
});
const fits = async (p: Page, what: string) => { for (const z of SIZES) { await p.setViewportSize(z); await p.waitForTimeout(300); await expect.poll(() => problems(p), { message: what + ' ' + z.width, timeout: 6000 }).toEqual([]); } };
async function signInBoy(p: Page, acct: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(acct.name); await p.locator('#classPinInput').fill(acct.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}
/* the game of this class, taken away by the teacher who opened it: deleting the temp class cannot (the rules give it to its host), and a game left open would be picked up by the next run */
const clearGames = (t: Page, cls: string) => t.evaluate(async base => { const db = (window as any).firebase.database(), v = (await db.ref(base + '/games/shorashim-live/rooms').once('value')).val() || {}; for (const k of Object.keys(v)) { await db.ref(base + '/games/shorashim-live/rooms/' + k).remove(); await db.ref(base + '/rooms/shorashim-live-' + k).remove(); } }, `multiplayerCenter/workspaces/${WS}/classes/${cls}`);
const clearLast = async (t: Page | undefined, cls: string) => { if (t) await Promise.race([clearGames(t, cls), new Promise(r => setTimeout(r, 15000))]).catch(e => console.error('the game was not cleared', String(e).slice(0, 160))); };
/* what the database says to one read or one write */
const ask = (p: Page, how: 'read' | 'set', where: string, value: any = null) => p.evaluate(async ([how, where, value]: any) => { const ref = (window as any).firebase.database().ref(where); try { if (how === 'read') await ref.once('value'); else await ref.set(value); return 'allowed'; } catch (e: any) { return /permission/i.test(String(e && (e.code || e.message))) ? 'refused' : 'error ' + e; } }, [how, where, value]) as Promise<string>;

test('a teacher runs a live race for his own class and two boys play it', async ({ browser }) => {
  test.setTimeout(12 * 60 * 1000);
  for (const x of ['TEST-SHORASHIM-LIVE-A', 'TEST-SHORASHIM-LIVE-B']) { try { tempClass('delete', x); } catch (_) { /* nothing left over */ } }
  const CA = tempClass('create', '--name', 'shorashim-live-a', '--student', A, '--student', B, '--teacher', teacherAccount.uid), CB = tempClass('create', '--name', 'shorashim-live-b');   // nobody here belongs to class B
  const ctx = await Promise.all([1, 2, 3].map(() => browser.newContext({ viewport: VIEW }))), heard: string[] = [], errors: string[] = [];
  await ctx[0].exposeFunction('__heard', (t: string) => { heard.push(t); });
  await ctx[0].addInitScript(() => { let v: any; Object.defineProperty(window, 'SolsVoice', { configurable: true, get: () => v, set: x => { x.speak = (t: string) => { (window as any).__heard(String(t)); }; v = x; } }); });
  const [a, b, t] = await Promise.all(ctx.map(c => c.newPage())); for (const p of [a, b, t]) { p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept().catch(() => undefined)); p.setDefaultTimeout(60000); }
  const rooms = `multiplayerCenter/workspaces/${WS}/classes/${CA}/games/shorashim-live/rooms`;
  const room = async () => t.evaluate(async r => { const v = (await (window as any).firebase.database().ref(r).once('value')).val() || {}; const k = Object.keys(v); return { codes: k, room: v[k[0]] }; }, rooms) as Promise<any>;
  const record = (p: Page, id: string) => p.evaluate(async ([ws, cls, id]) => { const v = (await (window as any).firebase.database().ref(`shorashimPath/${ws}/${cls}/students/${id}`).once('value')).val() || {}; return JSON.stringify([v.words || null, (v.points && v.points.total) || 0, (v.profile && v.profile.start) || 0]); }, [WS, CA, id]);
  const word = (p: Page) => p.locator('.lqtop .count').first();
  /* answers from the game's own questions */
  const answer = async (p: Page, i: number, right: boolean, qs: any[]) => { await expect(word(p)).toHaveText(`Word ${i + 1} of ${qs.length}`, { timeout: 15000 }); const q = qs[i]; await expect(p.locator('.lq .prompt .he')).toHaveText(q.he);
    await p.locator(right ? `.lq .choice[data-id="${q.answer}"]` : `.lq .choice:not([data-id="${q.answer}"])`).first().click(); await expect(p.locator('#liveNote')).toContainText(right ? 'Right!' : 'Not quite'); };
  try {
    await signInBoy(a, boyA!, CA); await signInBoy(b, boyB!, CA); await signInAdult(t, teacherAccount, SITE);
    await t.goto(SITE + '/shorashim/revamp/live-teacher.html?class=' + CA, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#l-body')).toBeVisible({ timeout: 60000 }); await clearGames(t, CA);   // nothing left open by an earlier run
    // ---- no game: a boy waits, and his Shorashim page shows no link
    await a.goto(SITE + '/shorashim/revamp/live.html', { waitUntil: 'domcontentloaded' }); await expect(a.locator('#liveBox')).toContainText('no game open right now', { timeout: 60000 }); await fits(a, 'waiting');
    await b.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await expect(b.locator('#v-home').or(b.locator('#v-pintro')).locator('visible=true')).toBeVisible({ timeout: 45000 }); await expect(b.locator('#liveInvite')).toBeHidden();
    const before = [await record(a, A), await record(b, B)];
    // ---- the teacher goes in from his Shorashim page and picks a part of a perek
    await t.goto(SITE + '/shorashim/revamp/teacher.html?class=' + CA, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 }); const settings = await t.evaluate(async p => JSON.stringify((await (window as any).firebase.database().ref(p).once('value')).val()), `shorashimPath/${WS}/${CA}/settings`);
    await t.locator('#liveLink').click(); await expect(t.locator('#l-body')).toBeVisible({ timeout: 60000 }); expect(new URL(t.url()).searchParams.get('class')).toBe(CA); await fits(t, 'teacher, no game'); await shot(t, 'teacher-picks-the-words');
    await t.locator('#lWords').selectOption('c-perek1'); await t.locator('#lFrom').fill('40'); await t.locator('#lTo').fill('10'); await t.locator('#lOpen').click(); await expect(t.locator('#status')).toContainText('smaller one first');
    await t.locator('#lFrom').fill('1'); await t.locator('#lTo').fill('40'); await t.locator('#lCount').selectOption('10'); await t.locator('#lOpen').click();
    await expect(t.locator('#lGame')).toContainText('Waiting for the boys', { timeout: 20000 }); await expect(t.locator('#lStart')).toBeDisabled();
    // ---- the boys come in: one from his waiting page, one from the link on his Shorashim page
    await expect(a.locator('#liveJoin')).toBeVisible({ timeout: 20000 }); await shot(a, 'boy-sees-the-game'); await a.locator('#liveJoin').click(); await expect(a.locator('#liveBox')).toContainText('You are in!');
    await expect(b.locator('#liveInvite')).toBeVisible({ timeout: 20000 }); await shot(b, 'boy-shorashim-page-join-link'); await b.locator('#liveInvite').click(); await expect(b.locator('#liveBox')).toContainText('You are in!', { timeout: 45000 });
    await expect(t.locator('.lchip')).toHaveCount(2); await fits(t, 'teacher lobby'); await shot(t, 'teacher-lobby');
    const g1 = await room(), code = g1.codes[0], qs: any[] = g1.room.questions; expect(g1.codes).toHaveLength(1); expect(qs).toHaveLength(10); expect(g1.room.label).toBe('Perek 1, words 1 to 40'); expect(Object.keys(g1.room.players).sort()).toEqual([A, B].sort());
    // ---- who may not: a boy cannot start, end, write another boy's score or open a game as a teacher; nobody here reaches the other class
    const at = rooms + '/' + code, other = `multiplayerCenter/workspaces/${WS}/classes/${CB}`;
    expect(await ask(a, 'set', at + '/state', 'playing')).toBe('refused'); expect(await ask(a, 'set', at + '/players/' + B + '/score', 99)).toBe('refused'); expect(await ask(a, 'set', at + '/questions', null)).toBe('refused');
    expect(await ask(a, 'set', rooms + '/L9999', { host: 'teacher_' + teacherAccount.uid, state: 'lobby' })).toBe('refused'); expect(await ask(a, 'read', other + '/rooms')).toBe('refused'); expect(await ask(a, 'set', other + '/games/shorashim-live/rooms/L1111/players/' + A, { name: 'x' })).toBe('refused');
    expect(await ask(t, 'read', other + '/rooms')).toBe('refused'); expect(await ask(t, 'set', other + '/games/shorashim-live/rooms/L1111', { host: 'teacher_' + teacherAccount.uid, state: 'lobby' })).toBe('refused');
    // ---- start: the same words for both, the Hebrew alone, English only, and only from the 🔊
    await t.locator('#lStart').click(); await expect(t.locator('#lGame')).toContainText('The race is on'); await expect(a.locator('.lq')).toBeVisible({ timeout: 15000 }); await expect(b.locator('.lq')).toBeVisible({ timeout: 15000 });
    await fits(a, 'question'); await shot(a, 'boy-question'); expect(await a.locator('.lq .prompt img, .lq .prompt [data-say]').count(), 'the Hebrew stands alone').toBe(0);
    expect(heard, 'nothing is read by itself').toEqual([]); await a.locator('.lq [data-say]').first().click(); await expect.poll(() => heard.length).toBe(1); expect(heard[0]).toMatch(/[a-z]/i); expect(heard[0]).not.toMatch(/[\u0590-\u05ff]/); await expect(word(a), 'the 🔊 does not answer').toHaveText('Word 1 of 10'); await expect(a.locator('.lq .choice').first()).toBeEnabled();
    await answer(a, 0, true, qs); await answer(a, 1, true, qs); await answer(b, 0, false, qs); await shot(b, 'boy-wrong-answer');
    await expect(t.locator(`.lboard li[data-id="${A}"]`)).toContainText('2 right'); await expect(t.locator('.lboard li').first()).toHaveAttribute('data-id', A); await fits(t, 'teacher race'); await shot(t, 'teacher-watches');
    // ---- a refresh in the middle: the boy goes on from the same word; the teacher's page comes back to the same game
    await a.reload({ waitUntil: 'domcontentloaded' }); await expect(word(a)).toHaveText('Word 3 of 10', { timeout: 45000 }); await expect(a.locator('#liveScore')).toHaveText('2 right');
    await t.reload({ waitUntil: 'domcontentloaded' }); await expect(t.locator('#lGame')).toContainText('The race is on', { timeout: 60000 }); expect((await room()).codes).toEqual([code]); await expect(t.locator('#lWords'), 'his choice is still there').toHaveValue('c-perek1'); await expect(t.locator('#lTo')).toHaveValue('40');
    // ---- the teacher ends it before anyone finished
    await t.locator('#lEnd').click(); await expect(t.locator('#lGame')).toContainText('Final scores'); await expect(a.locator('.lres')).toContainText('number 1 of 2'); await expect(b.locator('.lres')).toContainText('number 2 of 2'); await fits(a, 'final board'); await shot(a, 'boy-final-board'); await shot(t, 'teacher-final-board');
    expect(await ask(a, 'set', at + '/players/' + A + '/score', 50), 'no score after the end').toBe('refused');
    // ---- play again: both are in, from zero, on other questions; it ends by itself when both are done
    await t.locator('#lAgain').click(); await expect(a.locator('#liveBox')).toContainText('You are in!'); await expect(b.locator('#liveBox')).toContainText('You are in!'); await expect(t.locator('.lchip')).toHaveCount(2);
    const g2 = await room(); expect(g2.room.round).toBe(2); expect(g2.room.label, 'play again uses the same words').toBe('Perek 1, words 1 to 40'); expect(g2.room.players[A].score).toBe(0); const q2: any[] = g2.room.questions; expect(JSON.stringify(q2)).not.toBe(JSON.stringify(qs));
    await t.locator('#lStart').click(); for (let i = 0; i < 10; i++) await answer(a, i, i !== 4, q2); await expect(a.locator('.lres')).toContainText('You finished!', { timeout: 10000 }); await shot(a, 'boy-finished-waits'); await expect(t.locator('#lGame')).toContainText('1 of 2 finished');
    for (let i = 0; i < 10; i++) await answer(b, i, true, q2);
    await expect(t.locator('#lGame')).toContainText('Final scores', { timeout: 15000 }); await expect(b.locator('.lres')).toContainText('number 1 of 2', { timeout: 10000 }); await expect(a.locator('.lres')).toContainText('You got 9 right');
    // ---- a boy who leaves does not hold up the game
    await t.locator('#lAgain').click(); await expect(a.locator('#liveBox')).toContainText('You are in!'); await expect(b.locator('#liveBox')).toContainText('You are in!'); await t.locator('#lStart').click(); await expect(b.locator('.lq')).toBeVisible({ timeout: 15000 }); await b.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' });
    await expect(t.locator(`.lboard li[data-id="${B}"]`)).toHaveClass(/gone/, { timeout: 15000 }); const q3: any[] = (await room()).room.questions; for (let i = 0; i < 10; i++) await answer(a, i, true, q3); await expect(t.locator('#lGame')).toContainText('Final scores', { timeout: 15000 });
    // ---- the class lock: a boy in the lobby is taken out, and can come back when it opens
    await t.locator('#lAgain').click(); await expect(a.locator('#liveBox')).toContainText('You are in!'); const lock = `multiplayerCenter/workspaces/${WS}/classes/${CA}/gamesLocked`;
    expect(await ask(t, 'set', lock, true)).toBe('allowed'); await expect(a.locator('#liveBox')).toContainText('locked right now', { timeout: 15000 }); await expect(t.locator('#lStart')).toBeDisabled({ timeout: 10000 }); await shot(a, 'boy-locked');
    expect(await ask(t, 'set', lock, null)).toBe('allowed'); await expect(a.locator('#liveJoin')).toBeVisible({ timeout: 20000 }); await a.locator('#liveJoin').click(); await expect(a.locator('#liveBox')).toContainText('You are in!');
    // ---- closing it: the room and the invitation are gone, and the boy is told
    await t.locator('#lClose').click(); await expect(a.locator('#liveBox')).toContainText('closed the game', { timeout: 15000 }); expect((await room()).codes).toEqual([]); expect(await ask(t, 'read', `multiplayerCenter/workspaces/${WS}/classes/${CA}/rooms`)).toBe('allowed');
    // ---- nothing of Shorashim itself changed
    expect([await record(a, A), await record(b, B)], 'stars, words and level are as they were').toEqual(before);
    expect(await t.evaluate(async p => JSON.stringify((await (window as any).firebase.database().ref(p).once('value')).val()), `shorashimPath/${WS}/${CA}/settings`), 'the class’s words are as they were').toBe(settings);
    expect(errors).toEqual([]);
  } finally {
    await clearLast(t, CA); await Promise.all(ctx.map(c => c.close())); for (const c of [CA, CB]) { try { tempClass('delete', c); } catch (e) { console.error('delete ' + c, String(e).slice(0, 200)); } }
  }
});
