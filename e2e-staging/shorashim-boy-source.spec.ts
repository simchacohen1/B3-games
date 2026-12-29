import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { reviewCardsDone } from '../e2e/helpers/shorashim-review-cards';
import { problems } from '../e2e/helpers/shorashim-layout';
import { loadCredentials, signInAdult } from './staging-common';
import { setSource } from './shorashim-nav';
// Shorashim (issue 1631): the teacher gives ONE boy other words than the class, then a few boys, then puts them back. The class, the other boy, the boy's other class, his
// words and his stars stay as they are, and nobody who may not choose can. Fictional staging accounts and the run's OWN two temporary classes.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-boy-source-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boyOf = (name: string) => credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === name), adult = (cls: string) => credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === cls) as any;
const boyA = boyOf('Test Student A1'), boyB = boyOf('Test Student A2'), teacher = adult('TEST-ALEF'), stranger = adult('TEST-BEIS');
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !boyA || !boyB || !teacher || !stranger || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
test.beforeEach(({ browser }) => reviewCardsDone(browser));
const A = 'test_student_alef', B = 'test_student_alef2', WS = 'b3-2026', VIEW = { width: 1366, height: 768 }; let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const fits = async (p: Page, what: string) => { for (const z of [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW]) { await p.setViewportSize(z); await p.waitForTimeout(400); await expect.poll(() => problems(p), { message: what + ' ' + z.width, timeout: 6000 }).toEqual([]); } };
async function signInBoy(p: Page, acct: { name: string; passcode: string }, cls: string) {
  await p.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
  await p.locator('#studentNameInput').fill(acct.name); await p.locator('#classPinInput').fill(acct.passcode); await p.locator('#studentSignInBtn').click();
  const pick = p.getByRole('button', { name: 'Temp Test ' + cls.slice(5) }); await pick.or(p.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 45000 }); if (await pick.isVisible()) await pick.click();
  await expect(p.locator('#studentBar')).toBeVisible({ timeout: 45000 });
}

test('one boy on other words than his class, then two, then back: nobody else changes, nothing is lost, and only his teacher can choose', async ({ browser }) => {
  test.setTimeout(14 * 60 * 1000);
  const id = Date.now().toString(36), CA = tempClass('create', '--name', 'shor-boy-a-' + id, '--student', A, '--student', B, '--teacher', teacher.uid), CB = tempClass('create', '--name', 'shor-boy-b-' + id, '--student', A);   // the teacher does not teach the second class
  const ctx = await Promise.all([1, 2, 3, 4, 5].map(() => browser.newContext({ viewport: VIEW }))), [a, b, t, a2, x] = await Promise.all(ctx.map(c => c.newPage())), errors: string[] = [];
  for (const p of [a, b, t, a2, x]) { p.setDefaultTimeout(45000); p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept().catch(() => undefined)); }
  const json = (f: string) => JSON.parse(fs.readFileSync('shorashim/revamp/' + f, 'utf8')), bank = json('bank.json'), perakim = json('perakim.json'), LIST = 'c-boylist' + id.slice(-5);
  const cards = (k: string) => new Set<string>(perakim.perakim[k].flatMap((w: string) => [w, ...(perakim.words[w].same || [])]));
  const rec = (p: Page, who: string, cls: string): Promise<any> => p.evaluate(async ([who, cls]) => { const w = window as any, d = await w.ShorashimStore.forStudent(w.firebase.database(), 'b3-2026', cls, who).load(); return { words: d.words || {}, total: (d.points || {}).total || 0, start: (d.profile || {}).start, placedAt: (d.profile || {}).placedAt }; }, [who, cls]);
  const home = async (p: Page, tag: string, q = '') => { await p.goto(SITE + '/shorashim/revamp/index.html' + q, { waitUntil: 'domcontentloaded' }); await expect(p.locator('#v-home')).toBeVisible(); await expect(p.locator('#lvlTag')).toHaveText(tag); };
  const row = (who: string) => t.locator('#boysBody tr[data-sid="' + who + '"]'), src = (who: string) => row(who).locator('[data-source]');
  const page = async () => { await t.goto(SITE + '/shorashim/revamp/teacher.html?class=' + CA, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 }); };
  const choose = async (who: string, key: string) => { await src(who).click(); await expect(t.locator('#pickModal')).toBeVisible(); await t.locator(`#pickModal [data-key="${key}"]`).click(); };
  const use = async () => { const again = t.waitForEvent('domcontentloaded'); await t.locator('#pickUse').click(); await again; await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 }); };
  try {
    setSource(CA, 'vocab1'); setSource(CB, 'c-perek5');
    await signInBoy(a, boyA!, CA); await signInBoy(b, boyB!, CA); await signInBoy(a2, boyA!, CB); await home(a, '');
    // he knows 60 words of the regular path (some are in Perek 12 too), has a saved level and 77 stars
    const known: string[] = bank.entries.slice(0, 60).map((e: any) => e.id), in12 = cards('12'), both = known.filter(k => in12.has(k)).length; expect(both, 'words that are in both').toBeGreaterThan(0);
    await a.evaluate(async ([ids, cls, who]: any) => { const w = window as any, S = w.ShorashimStore, E = w.ShorashimEngine, s = S.forStudent(w.firebase.database(), 'b3-2026', cls, who), m: any = {};
      ids.forEach((k: string) => { m[k] = Object.assign(E.newWord('2026-12-01'), { s: 'mastered', sp: 3, right: { heb_to_meaning: 2, meaning_to_heb: 1 }, last: '2026-12-01', masteredOn: '2026-12-01', due: '2099-01-01' }); });
      await s.saveWords(m); await s.saveProfile({ level: 3, start: 3, startBy: 'test', placedAt: Date.now(), openLevels: [3], completed: [], lastActive: Date.now(), totalActiveSeconds: 0 }); await s.savePoints({ sent: 77, mark: S.newMark(), unlocked: {} }); }, [known, CA, A]);
    await home(a, ''); await home(b, ''); const before = await rec(a, A, CA); expect(before.total).toBe(77);

    // ---- the teacher gives A1 Perek 12
    await signInAdult(t, teacher, SITE); await page(); await expect(src(A)).toHaveText('Class list'); await expect(src(B)).toHaveText('Class list'); await fits(t, 'teacher page'); await shot(t, 'everyone-on-the-class-list');
    await choose(A, 'c-perek12'); await expect(t.locator('#pickTitle')).toHaveText('Choose words for Test Student A1'); await expect(t.locator('#pickNow')).toContainText('New: Perek 12'); await expect(t.locator('#pickModal')).not.toContainText(/boys on other words|source log/i); await fits(t, 'window for one boy'); await shot(t, 'window-for-one-boy');
    await use(); await expect(src(A)).toContainText('Perek 12'); await expect(src(A)).toContainText('Only for him'); await expect(src(B)).toHaveText('Class list'); await expect(t.locator('#listName')).toContainText('Regular path');
    await expect(row(A).locator('[data-words="mastered"]')).toHaveText(String(both)); await fits(t, 'one boy on his own words'); await shot(t, 'one-boy-on-his-own-words');
    await row(A).locator('[data-words="mastered"]').click(); await expect(t.locator('#wdScopes [data-scope="list"]')).toHaveText('His own words: Perek 12'); await shot(t, 'his-word-list'); await t.locator('#wdClose').click();

    // ---- he goes straight into it, has no chooser, and nothing of his changed; the other boy and his other class did not change
    await home(a, 'Perek 12', '?source=vocab1&perek=50&list=booklet'); expect(await rec(a, A, CA), 'his words, level and stars').toEqual(before); await expect(a.locator('[data-source], #pickModal, #changeList')).toHaveCount(0); await expect(a.locator('#topPts')).toContainText('77'); await fits(a, 'boy'); await shot(a, 'boy-on-perek-12');
    await home(b, ''); await home(a2, 'Perek 5'); await a.reload(); await expect(a.locator('#lvlTag')).toHaveText('Perek 12');
    for (const g of ['mc', 'match', 'memory', 'whack']) {
      await home(a, 'Perek 12'); await a.evaluate(g => { (window as any).ShorashimRounds.planRound = () => [{ game: g, n: 5 }]; }, g); await a.locator('#startBtn').click();
      for (let i = 0; i < 40 && !(await a.locator('#v-q:not(.hidden)').count()); i++) { for (const q of ['#meetGo', '#rvSkip', '#introGo']) await a.locator(q).click({ timeout: 300 }).catch(() => undefined); await a.waitForTimeout(200); }
      await expect(a.locator('#v-q'), g).toBeVisible(); await a.waitForTimeout(1200);
      const ids: string[] = await a.locator('#v-q').evaluate(v => Array.from(v.querySelectorAll('[data-id],[data-k]')).map(e => (e as HTMLElement).dataset.id || (e as HTMLElement).dataset.k!).filter(k => /^[a-z]+-/.test(k))); expect(ids.filter(k => !in12.has(k)), g + ': only his words').toEqual([]);
    }

    // ---- the class changes: he stays, the other boy moves
    setSource(CA, 'c-perek30'); await home(a, 'Perek 12'); await home(b, 'Perek 30'); await page(); await expect(src(A)).toContainText('Perek 12'); await t.locator('#changeList').click(); await expect(t.locator('#pickTitle')).toHaveText('Choose the words for this class'); await expect(t.locator('#pickBoys')).toBeHidden();
    await t.locator('#perekGrid [data-key="c-perek31"]').click(); await expect(t.locator('#pickWarn')).toContainText('One boy has his own words and stays on them'); await t.locator('#pickCancel').click();

    // ---- while he plays: the round is finished first, then his page opens on the new words. A list of the teacher's own, for both boys at once.
    await t.evaluate(async ([cls, list, es]: any) => { const w = window as any; await w.ShorashimStore.writeList(w.firebase.database(), 'b3-2026', cls, list, { name: 'Extra words', updatedAt: Date.now(), words: Object.fromEntries(es.map((e: any, i: number) => [e.id, { he: e.he, en: e.en, o: i }])) }); }, [CA, LIST, bank.entries.slice(300, 320)]);
    await home(a, 'Perek 12'); await a.locator('#startBtn').click(); await expect(a.locator('#v-q, #v-meet, #v-intro, #v-review').locator('visible=true').first()).toBeVisible();
    await page(); await choose(A, LIST); await t.locator('#pickBoysSum').click(); await t.locator('#pickBoyRows [data-boy="' + B + '"]').check(); await expect(t.locator('#pickTitle')).toHaveText('Choose words for 2 boys'); await expect(t.locator('#pickNow')).toContainText('not all the same'); await fits(t, 'window for two boys'); await shot(t, 'window-for-two-boys');
    await use(); for (const who of [A, B]) await expect(src(who)).toContainText('Extra words'); await a.waitForTimeout(1500); await expect(a.locator('#v-home')).toBeHidden(); await expect(a.locator('#lvlTag')).toHaveText('Perek 12');
    await a.locator('a.back').first().click(); await expect(a.locator('#lvlTag')).toHaveText('', { timeout: 30000 }); await expect(a.locator('#v-home')).toBeVisible();
    await home(b, ''); const own = new Set(bank.entries.slice(300, 320).map((e: any) => e.id)); for (const p of [a, b]) expect((await p.locator('#tiles .tile[data-id]').evaluateAll(l => l.map(e => (e as HTMLElement).dataset.id))).filter(k => !own.has(k))).toEqual([]);
    // ---- a list a boy is on cannot be deleted
    await t.locator('#changeList').click(); await t.locator('#mineRows .del[data-id="' + LIST + '"]').click(); await expect(t.locator('#pickWarn')).toContainText('in use for'); await expect(t.locator('#mineRows')).toContainText('Extra words'); await t.locator('#pickCancel').click();

    // ---- who may not choose: the boys, a teacher of another class, and this teacher in a class he does not teach
    const L = (c: string) => `shorashimPath/${WS}/${c}/lists/c-boysources`, tryIt = (p: Page, c: string) => p.evaluate(async ([at, who]) => { const w = window as any, db = w.firebase.database(), e = w.ShorashimSource.boyEntry(who, 'vocab1', Date.now()), out: string[] = [];
      for (const [k, v] of [['/words/' + e.id, e.word], ['/words', null], ['', { name: 'x', words: { [e.id]: e.word } }]] as any) { try { await db.ref(at + k).set(v); out.push('WROTE ' + k); } catch (er) { /* refused, as it should be */ } } return out; }, [L(c), A]);
    for (const [p, c, who] of [[a, CA, 'the boy'], [b, CA, 'another boy'], [t, CB, 'a teacher of another class']] as [Page, string, string][]) expect(await tryIt(p, c), who).toEqual([]);
    await signInAdult(x, stranger, SITE); await x.goto(SITE + '/shorashim/revamp/teacher.html?class=' + CA, { waitUntil: 'domcontentloaded' }); await expect(x.locator('#tmsg')).toContainText('not assigned to your teacher account', { timeout: 60000 }); expect(await tryIt(x, CA), 'a stranger').toEqual([]);
    await home(a, ''); await page(); await expect(src(A)).toContainText('Extra words');

    // ---- back to the class list, both at once: every word, his level and his stars are there
    await choose(A, 'class'); await t.locator('#pickBoysSum').click(); await t.locator('#pickBoyRows [data-boy="' + B + '"]').check(); await expect(t.locator('#pickNow')).toContainText('the class list (Perek 30)'); await use();
    for (const who of [A, B]) await expect(src(who)).toHaveText('Class list'); await shot(t, 'back-on-the-class-list'); await home(a, 'Perek 30'); await home(b, 'Perek 30'); await home(a2, 'Perek 5');
    setSource(CA, 'vocab1'); await home(a, ''); const end = await rec(a, A, CA); expect([end.start, end.placedAt]).toEqual([before.start, before.placedAt]); expect(end.total).toBeGreaterThanOrEqual(77); for (const k of known.filter(k => !in12.has(k))) expect(end.words[k], k).toEqual(before.words[k]); for (const k of known) expect(end.words[k], k).toBeTruthy();
    expect(errors).toEqual([]);
  } finally {
    for (const c of ctx) await c.close().catch(() => undefined);
    for (const c of [CA, CB]) { try { tempClass('delete', c); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); } }
  }
});
