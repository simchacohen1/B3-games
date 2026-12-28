import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { reviewCardsDone } from '../e2e/helpers/shorashim-review-cards';
import { loadCredentials, signInAdult } from './staging-common';
import { problems } from '../e2e/helpers/shorashim-layout';
import { openMore, setSource } from './shorashim-nav';
// Shorashim, all five Chumashim (owner 2026-12-28, issue 1602), the Shemos pilot: the teacher picks Shemos in his own window, the boy goes straight into its words on
// the same cards and progress as Bereishis, with the approved picture of the word also when it is on another card of it, in games, View all, dictionary and print.
// Fictional staging accounts and the run's OWN temporary class. Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-shemos-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boyOf = (name: string) => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === name);
const boyA = boyOf('Test Student A1'), teacherAccount = credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !boyA || !teacherAccount || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
test.beforeEach(({ browser }) => reviewCardsDone(browser));
const A = 'test_student_alef', VIEW = { width: 1366, height: 768 };
const SIZES = [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW];
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const fits = async (p: Page, what: string) => { for (const z of SIZES) { await p.setViewportSize(z); await p.waitForTimeout(400); await expect.poll(() => problems(p), { message: what + ' ' + z.width, timeout: 6000 }).toEqual([]); } };
async function signInBoy(p: Page, acct: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(acct.name); await p.locator('#classPinInput').fill(acct.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) });
  await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}

test('Shemos: the teacher picks it, the boy practices it, one progress and one picture with Bereishis', async ({ browser }) => {
  test.setTimeout(12 * 60 * 1000);
  try { tempClass('delete', 'TEST-SHORASHIM-SHEMOS'); } catch (_) { /* nothing left over */ }
  const C = tempClass('create', '--name', 'shorashim-shemos', '--student', A, '--teacher', teacherAccount.uid);
  const [c1, c2] = await Promise.all([1, 2].map(() => browser.newContext({ viewport: VIEW }))), a = await c1.newPage(), t = await c2.newPage(), errors: string[] = [];
  for (const p of [a, t]) { p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept().catch(() => undefined)); }
  const perakim = JSON.parse(fs.readFileSync('shorashim/revamp/perakim.json', 'utf8')), s2: string[] = perakim.more.shemos2, s1: string[] = perakim.more.shemos1;
  // pictures for this browser only: land is approved ONLY on its booklet card, king on its own card. The shared staging picture list is not touched
  const LAND = 'cv-l1-019', KING = 'cv-l1-074', landTwin = perakim.words[LAND].same.find((x: string) => x.startsWith('bk-'));
  await c1.addInitScript(([twin, king]: string[]) => { let real: any; Object.defineProperty(window, 'ShorashimStore', { configurable: true, get: () => real, set: v => { real = Object.assign({}, v, { readPictures: async () => { const P = (window as any).ShorashimPics; return { [twin]: { url: P.emojiUrl('🌍') }, [king]: { url: P.emojiUrl('👑') } }; } }); } }); }, [landTwin, KING]);
  const mine = (f: string, x: any = null): Promise<any> => a.evaluate(async ([f, x, cls, id]: any) => {
    const w = window as any, db = w.firebase.database(), info = await w.FunTorahStudentClass.resolve(db, id); if (info.classId !== cls) throw new Error('wrong class ' + info.classId);
    const store = w.ShorashimStore.forStudent(db, info.workspaceId, info.classId, id), E = w.ShorashimEngine;
    if (f === 'clean') { for (const k of Object.keys((await store.load()).words || {})) await store.removeWord(k); return null; }
    if (f === 'master') { const m: any = {}; x.forEach((k: string) => { m[k] = Object.assign(E.newWord('2026-12-01'), { s: 'mastered', sp: 3, right: { heb_to_meaning: 2, meaning_to_heb: 1 }, last: '2026-12-01', masteredOn: '2026-12-01', due: '2099-01-01' }); }); await store.saveWords(m); return null; }
    return JSON.parse(JSON.stringify(await store.load()));
  }, [f, x, C, A]);
  const load = async () => { await a.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await expect(a.locator('#v-home').or(a.locator('#v-pintro')).locator('visible=true')).toBeVisible({ timeout: 45000 }); };
  const home = async (tag: string) => { await load(); await expect(a.locator('#v-home')).toBeVisible(); await expect(a.locator('#lvlTag')).toHaveText(tag); };
  const pic = (row: any) => row.locator('.wpic [data-e], .wpic .picemoji').first();
  try {
    // ---- before: the boy is in Bereishis 1, with three words he mastered there
    setSource(C, 'c-perek1'); await signInBoy(a, boyA!, C); await load(); await mine('clean');
    const both = s2.filter(x => perakim.perakim['1'].includes(x)).slice(0, 3); expect(both.length).toBe(3); await mine('master', both);
    await home('Perek 1'); const before = await mine('load');

    // ---- the teacher: Shemos beside Bereishis, and how much of it is ready
    await signInAdult(t, teacherAccount, SITE); await t.goto(SITE + '/shorashim/revamp/teacher.html?class=' + C, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 });
    await t.locator('#changeList').click(); await expect(t.locator('#perekGrid .pk')).toHaveCount(50); await expect(t.locator('#seferNote')).toBeHidden();
    await t.getByRole('button', { name: 'Shemos', exact: true }).click(); await expect(t.locator('#perekGrid .pk')).toHaveCount(3); await expect(t.locator('#seferNote')).toHaveText('3 of 40 perakim are ready so far.'); await expect(t.locator('#pickUse')).toBeDisabled();
    await t.locator('#perekGrid [data-key="c-shemos2"]').click(); await expect(t.locator('#pickNow')).toContainText('New: Shemos, Perek 2 (104 words)'); await fits(t, 'picker with Shemos'); await shot(t, 'teacher-picks-shemos-2');
    await t.locator('#pickUse').click(); await expect(t.locator('#listName')).toContainText('Shemos, Perek 2', { timeout: 30000 }); await expect(t.locator('#switchBack')).toHaveText('↩ Back to Perek 1', { timeout: 45000 }); await expect(t.locator('#listNote')).toHaveText('The words of this perek of Shemos.'); await fits(t, 'teacher page on Shemos'); await shot(t, 'teacher-page-on-shemos-2');

    // ---- the boy: straight into it, nothing lost, no word check
    await home('Shemos, Perek 2'); await fits(a, 'home'); await shot(a, 'boy-shemos-2'); expect((await mine('load')).words, 'switching changed none of his words').toEqual(before.words);
    expect(await a.locator('#tiles .tile[data-id]').evaluateAll(l => l.map(x => (x as HTMLElement).dataset.id)).then(l => l.filter(x => !s2.includes(x!)))).toEqual([]);
    await openMore(a); await fits(a, 'more'); await a.locator('#allWordsBtn').click(); await expect(a.locator('#allTitle')).toHaveText('Shemos, Perek 2: all words'); await expect(a.locator('#allBox .allrow')).toHaveCount(104);
    for (const id of both) await expect(a.locator('#allBox .allrow[data-id="' + id + '"]'), id + ': mastered in Bereishis is mastered here').toHaveAttribute('data-status', 'mastered');
    await expect(pic(a.locator('#allBox .allrow[data-id="' + LAND + '"]')), 'the picture of the other card of the same word').toBeVisible(); await a.locator('#allBox .allrow[data-id="' + LAND + '"]').scrollIntoViewIfNeeded(); await fits(a, 'all words'); await shot(a, 'boy-all-words-land-with-its-picture');

    // ---- every game: only words of this perek
    for (const g of ['mc', 'mc2', 'match', 'memory', 'race', 'truefalse', 'catch', 'whack']) {
      await load(); await a.evaluate(g => { (window as any).ShorashimRounds.planRound = () => [{ game: g, n: 5 }]; }, g); await a.locator('#startBtn').click();
      for (let i = 0; i < 40 && !(await a.locator('#v-q:not(.hidden)').count()); i++) { for (const x of ['#meetGo', '#rvSkip', '#introGo']) await a.locator(x).click({ timeout: 300 }).catch(() => undefined); await a.waitForTimeout(200); }
      await expect(a.locator('#v-q'), g).toBeVisible(); await a.waitForTimeout(1000);
      const ids: string[] = await a.locator('#v-q').evaluate(v => Array.from(v.querySelectorAll('[data-id],[data-k]')).map(e => (e as HTMLElement).dataset.id || (e as HTMLElement).dataset.k!).filter(x => /^[a-z]+[0-9]*-/.test(x)));
      expect(ids.filter(x => !s2.includes(x)), g + ': only words of Shemos 2').toEqual([]); if (g === 'mc') await shot(a, 'boy-a-question-in-shemos-2');
    }

    // ---- dictionary and print: Shemos by itself, with the same picture
    await home('Shemos, Perek 2'); await openMore(a); await a.locator('#dictBtn').click(); await expect(a.locator('#dictWhere')).toHaveValue('pshemos2'); await expect(a.locator('#dictCount')).toHaveText('104 words');
    await a.locator('#dictWhere').selectOption('pshemos1'); await expect(a.locator('#dictCount')).toHaveText(s1.length + ' words'); await a.locator('#dictFind').fill('land'); await expect(pic(a.locator('#dictBox .dictrow').first())).toBeVisible(); await fits(a, 'dictionary'); await shot(a, 'boy-dictionary-shemos-1');
    await home('Shemos, Perek 2'); await openMore(a); await a.locator('#printBtn').click(); await expect(a.locator('#prWhat')).toHaveValue('pshemos2'); await expect(a.locator('#prWhat')).toContainText('All the words of Shemos, Perek 2'); await fits(a, 'print'); await shot(a, 'boy-print-cards');

    // ---- "Check what I know" of Shemos 1 is not the one of Bereishis 1; and back to Bereishis with everything he had
    setSource(C, 'c-perek1'); await home('Perek 1'); const end = await mine('load'); for (const id of both) expect(end.words[id].s, id).toBe('mastered'); expect((end.profile || {}).start, 'no level was written').toBe((before.profile || {}).start);
    expect(errors).toEqual([]);
  } finally {
    try { setSource(C, 'vocab1'); await load(); await mine('clean'); } catch (e) { console.warn('cleanup failed', String(e).slice(0, 200)); }
    for (const c of [c1, c2]) await c.close().catch(() => undefined);
    try { tempClass('delete', C); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); }
  }
});
