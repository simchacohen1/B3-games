import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { setSource } from './shorashim-nav';
// Shorashim never says Hebrew aloud, and the English is really heard (owner 2026-12-28, issue 1604). A signed-in boy on a computer that has a Hebrew voice; what goes to
// the voice server, to the browser's voice and into the sound player is written down. His teacher's list holds a meaning with Hebrew letters in it, on purpose.
// Fictional staging accounts and the run's OWN temporary class. Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-english-only-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boy = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === 'Test Student A1');
const teacher = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !boy || !teacher || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const HEB = /[\u0590-\u05FF\uFB1D-\uFB4F]/, NAME = 'shorashim-english', LIST = 'c-mixed12345';

test('a boy hears the English and never the Hebrew: new word, review card, dictionary, games, a mixed meaning and an old link', async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  try { tempClass('delete', 'TEST-' + NAME.toUpperCase()); } catch (_) { /* nothing left over */ }
  const C = tempClass('create', '--name', NAME, '--student', 'test_student_alef', '--teacher', teacher.uid);
  const [c1, c2] = await Promise.all([1, 2].map(() => browser.newContext({ viewport: { width: 1366, height: 768 } }))), p = await c1.newPage(), t = await c2.newPage();
  const asked: string[] = [], answers: { status: number; sound: boolean }[] = [];
  p.on('request', r => { if (/spokenWord/.test(r.url()) && r.method() === 'POST') asked.push(JSON.parse(r.postData() || '{}').text); });
  p.on('response', async r => { if (/spokenWord/.test(r.url()) && r.request().method() === 'POST') answers.push({ status: r.status(), sound: String((await r.json().catch(() => ({}))).audioContent || '').length > 200 }); });
  await p.addInitScript(() => {
    const w = window as any; w.__browser = []; w.__played = [];
    const voices = [{ lang: 'he-IL', name: 'Hebrew Natural', default: true }, { lang: 'en-US', name: 'Microsoft Guy Online (Natural)' }];
    w.SpeechSynthesisUtterance = class { text: string; lang = ''; voice: any = null; constructor(x: string) { this.text = x; } };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => voices, speak(u: any) { w.__browser.push([u.text, u.lang || u.voice?.lang || '']); setTimeout(() => u.onend?.(), 5); }, cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {} } });
    const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (/^data:audio\/mpeg/.test(this.src)) w.__played.push(this.src.length); return play.call(this); };
  });
  const said = () => p.evaluate(() => ({ browser: (window as any).__browser as [string, string][], played: (window as any).__played.length as number }));
  const clean = async (what: string) => { const s = await said(); for (const x of asked) expect(x, what).not.toMatch(HEB); for (const [x, l] of s.browser) { expect(x, what).not.toMatch(HEB); expect(l, what).toMatch(/^en/); } return s; };
  const load = async () => { await p.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await expect(p.locator('#v-home')).toBeVisible({ timeout: 45000 }); };
  const hear = async (what: string, want?: string) => { const b = p.locator('[data-say]:visible').first(); await expect(b, what).toBeVisible(); const text = (await b.getAttribute('data-say'))!; expect(text, what).not.toMatch(HEB); if (want) expect(text, what).toBe(want); const n = (await said()); await b.click(); await expect.poll(async () => { const s = await said(); return s.played + s.browser.length > n.played + n.browser.length; }, { message: what + ': the English is heard', timeout: 15000 }).toBe(true); await clean(what); };
  try {
    setSource(C, 'vocab1');
    await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' }); await p.locator('#studentNameInput').fill(boy!.name); await p.locator('#classPinInput').fill(boy!.passcode); await p.locator('#studentSignInBtn').click();
    const pick = p.getByRole('button', { name: 'Temp Test ' + C.slice(5) }); await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click(); await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    await p.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await expect(p.locator('#v-home, #v-pintro').locator('visible=true')).toBeVisible({ timeout: 45000 });
    await p.evaluate(async cls => { const w = window as any, db = w.firebase.database(), id = sessionStorage.getItem('b3Games_studentId')!, info = await w.FunTorahStudentClass.resolve(db, id); if (info.classId !== cls) throw new Error('wrong class');
      const s = w.ShorashimStore.forStudent(db, info.workspaceId, info.classId, id); for (const k of Object.keys((await s.load()).words || {})) await s.removeWord(k); await s.saveProfile({ level: 1, start: 1, startBy: 'test', placedAt: Date.now(), openLevels: [1], completed: [], lastActive: Date.now(), totalActiveSeconds: 0 }); }, C);

    // a new word: it says nothing by itself, and its 🔊 says the English
    await load(); await p.locator('#startBtn').click(); await expect(p.locator('#v-meet')).toBeVisible({ timeout: 20000 }); await p.waitForTimeout(1200); let s = await said(); expect(s.played + s.browser.length, 'nothing by itself').toBe(0); await hear('new word'); await p.screenshot({ path: path.join(SHOTS, '01-new-word.png') });
    // a word dropped in its place says nothing; the 🔊 of its place does
    await load(); await p.evaluate(() => { (window as any).ShorashimRounds.planRound = () => [{ game: 'drag', n: 5 }]; }); await p.locator('#startBtn').click();
    for (let i = 0; i < 60 && !(await p.locator('.ddword').count()); i++) { await p.locator('#meetGo').click({ timeout: 300 }).catch(() => undefined); await p.waitForTimeout(200); }
    const id = await p.locator('.ddword').first().getAttribute('data-id'), was = await said(); await p.locator('.ddword').first().click(); await p.locator(`.ddslot[data-id="${id}"] .ddplace`).click(); await p.waitForTimeout(1500); { const x = await said(); expect(x.played + x.browser.length, 'a right drop says nothing').toBe(was.played + was.browser.length); } await p.locator('.ddslot [data-say]').first().click(); await expect.poll(async () => { const x = await said(); return x.played + x.browser.length; }, { timeout: 15000 }).toBeGreaterThan(was.played + was.browser.length); await clean('a word in its place');
    // the dictionary
    await load(); await p.locator('#dictBtn').click(); await hear('dictionary'); await p.screenshot({ path: path.join(SHOTS, '02-dictionary.png') });

    // the teacher's list: one meaning has Hebrew letters in it
    await signInAdult(t, teacher, SITE); await t.goto(`${SITE}/shorashim/revamp/teacher.html?class=${C}`, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    const own = JSON.parse(fs.readFileSync('shorashim/revamp/bank.json', 'utf8')).entries.slice(300, 312);
    await t.evaluate(async ([cls, list, es]: any) => { const w = window as any; await w.ShorashimStore.writeList(w.firebase.database(), 'b3-2026', cls, list, { name: 'Mixed meanings', updatedAt: Date.now(), words: Object.fromEntries(es.map((e: any, i: number) => [e.id, { he: e.he, en: e.en + ' ' + e.he, o: i }])) }); }, [C, LIST, own]);
    setSource(C, LIST); await load(); await p.locator('#startBtn').click(); await expect(p.locator('#v-meet')).toBeVisible({ timeout: 20000 });
    const he = (await p.locator('#meetHe').innerText()).trim(), text = (await p.locator('#v-meet [data-say]').first().getAttribute('data-say'))!; expect(own.map((e: any) => e.en)).toContain(text); expect(he).toMatch(HEB); await hear('a meaning with Hebrew in it', text); await p.screenshot({ path: path.join(SHOTS, '03-mixed-meaning.png') });

    // an old link opens this same page
    await p.goto(SITE + '/shorashim/index.html', { waitUntil: 'domcontentloaded' }); await p.waitForURL(/\/shorashim\/revamp\//, { timeout: 30000 }); await clean('old link');
    expect(asked.length + (await said()).browser.length).toBeGreaterThan(0); for (const a of answers) if (a.status === 200) expect(a.sound).toBe(true);
    console.log('voice server: asked for ' + JSON.stringify(asked) + ', answers ' + JSON.stringify(answers));
  } finally {
    await p.evaluate(async cls => { const w = window as any, db = w.firebase.database(), id = sessionStorage.getItem('b3Games_studentId')!, info = await w.FunTorahStudentClass.resolve(db, id); if (info.classId !== cls) return;
      const s = w.ShorashimStore.forStudent(db, info.workspaceId, info.classId, id); for (const k of Object.keys((await s.load()).words || {})) await s.removeWord(k); }, C).catch(e => console.warn('cleanup failed', String(e).slice(0, 200)));
    for (const c of [c1, c2]) await c.close().catch(() => undefined);
    try { tempClass('delete', C); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); }
  }
});
