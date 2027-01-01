import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadCredentials, signInAdult } from './staging-common';
import { setSource } from './shorashim-nav';
// Shorashim teacher page (issue 1616): a click on a boy, or on his Mastered number, opens his own words. Fictional staging accounts and the run's OWN temporary class.
// Set FTT_SHORASHIM_PREVIEW to the preview address.
const SITE = String(process.env.FTT_SHORASHIM_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_SHORASHIM_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_SHORASHIM_SHOTS || path.join('staging-results', 'shorashim-boy-words-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials(), boy = credentials?.studentAccounts.find(s => s.classId === 'TEST-ALEF' && s.name === 'Test Student A1');
const adult = (cls: string) => credentials?.adultAccounts.find(a => a.role === 'teacher' && a.classId === cls) as any, teacher = adult('TEST-ALEF'), stranger = adult('TEST-BEIS');
const tempClass = (...args: string[]) => execFileSync('node', ['scripts/staging-test-class.mjs', ...args], { encoding: 'utf8' }).trim().split(/\s+/).pop()!;
test.skip(!SITE || !boy || !teacher || !stranger || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: set FTT_SHORASHIM_PREVIEW and the fictional staging credentials');
const A = 'test_student_alef', B = 'test_student_alef2', VIEW = { width: 1366, height: 768 }; let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test("a teacher opens one boy's words: numbers, filters, search, another source, a boy who could not be read, and no other class", async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const C = tempClass('create', '--name', 'shorashim-words-' + Date.now().toString(36), '--student', A, '--student', B, '--teacher', teacher.uid);
  const [c1, c2, c3] = await Promise.all([1, 2, 3].map(() => browser.newContext({ viewport: VIEW }))); let refuse = false; const asked: string[] = [];   // every request the teacher's page sends to the database, with its place
  await c2.routeWebSocket(/firebaseio\.com|firebasedatabase\.app/, ws => { const server = ws.connectToServer(); server.onMessage(m => ws.send(m));
    ws.onMessage(m => { const s = String(m); const f = /"a":"(\w+)","b":\{"p":"([^"]*)"/.exec(s); if (f) asked.push(f[1] + ' ' + f[2]); const ask = refuse && /"a":"[qg]"/.test(s) && s.includes('/' + C + '/students/' + B) ? JSON.parse(s).d : null;
      if (ask) ws.send(JSON.stringify({ t: 'd', d: { r: ask.r, b: { s: 'permission_denied', d: 'Permission denied' } } })); else server.send(m); }); });
  const a = await c1.newPage(), t = await c2.newPage(), x = await c3.newPage(); for (const p of [a, t, x]) p.setDefaultTimeout(45000);
  const words = (map: any) => a.evaluate(async ([map, cls, id]: any) => {
    const w = window as any, db = w.firebase.database(), store = w.ShorashimStore.forStudent(db, 'b3-2026', cls, id), E = w.ShorashimEngine, out: any = {};
    for (const k of Object.keys((await store.load()).words || {})) await store.removeWord(k);
    for (const k of Object.keys(map)) out[k] = Object.assign(E.newWord('2026-12-01'), { s: map[k], last: '2026-12-01', due: '2026-12-20', right: { heb_to_meaning: 3 } }); if (Object.keys(out).length) await store.saveWords(out);
  }, [map, C, A]);
  const bank = JSON.parse(fs.readFileSync('shorashim/revamp/bank.json', 'utf8')), perakim = JSON.parse(fs.readFileSync('shorashim/revamp/perakim.json', 'utf8'));
  const row = () => t.locator('#boysBody tr[data-sid="' + A + '"]'), num = async (k: string) => Number(await row().locator('[data-words="' + k + '"]').innerText()), tab = (k: string) => t.locator('#wdFilters [data-status="' + k + '"]');
  const open = async (cls = C) => { await t.goto(SITE + '/shorashim/revamp/teacher.html?class=' + cls, { waitUntil: 'domcontentloaded' }); await expect(t.locator('#t-body')).toBeVisible({ timeout: 60000 }); };
  const fits = async (what: string) => { for (const z of [{ width: 1093, height: 614 }, { width: 1280, height: 720 }, VIEW]) { await t.setViewportSize(z); const bad = await t.evaluate(() => {
    const out: string[] = [], els = Array.from(document.querySelectorAll('.wordsbox h2, .wordsbox button:not(.hidden), .wordsbox input, #wdNote, #wdRows')).filter(e => (e as HTMLElement).offsetParent), nm = (e: Element) => e.id || e.textContent;
    els.forEach((p, i) => { const r = p.getBoundingClientRect(); if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('OUTSIDE ' + nm(p)); els.slice(i + 1).forEach(q => { const s = q.getBoundingClientRect(); if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) out.push('OVERLAP ' + nm(p) + ' / ' + nm(q)); }); });
    const strip = document.getElementById('fttTeacherQuickStrip'); if (strip && strip.offsetParent !== null && strip.getBoundingClientRect().bottom > document.querySelector('.wordsbox')!.getBoundingClientRect().top + 1) out.push('UNDER THE TEACHER BAR ' + strip.getBoundingClientRect().bottom);
    document.querySelectorAll('#wdRows li').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) out.push('CUT OFF ' + e.textContent); }); if (document.documentElement.scrollHeight > innerHeight + 1) out.push('PAGE SCROLLS'); return out; }); expect.soft(bad, what + ' ' + z.width).toEqual([]); } };
  try {
    setSource(C, 'vocab1');
    await a.goto(SITE + '/', { waitUntil: 'domcontentloaded' }); await a.locator('#studentNameInput').fill(boy!.name); await a.locator('#classPinInput').fill(boy!.passcode); await a.locator('#studentSignInBtn').click();
    const pick = a.getByRole('button', { name: 'Temp Test ' + C.slice(5) }); await pick.or(a.locator('#studentBar:not(.hidden)')).first().waitFor(); if (await pick.isVisible()) await pick.click(); await expect(a.locator('#studentBar')).toBeVisible();
    await a.goto(SITE + '/shorashim/revamp/index.html', { waitUntil: 'domcontentloaded' }); await a.waitForFunction(() => !!(window as any).ShorashimStore && !!(window as any).ShorashimEngine); await expect(a.locator('#v-home')).toBeVisible();
    // 80 words of the regular path, one only from the booklet, and one word mastered on its booklet card but only being learned on its regular card
    const map: any = {}; bank.entries.slice(0, 80).forEach((e: any, i: number) => { map[e.id] = i < 65 ? 'mastered' : i < 75 ? 'learning' : 'needs'; }); map['cv-l1-019'] = 'learning'; map['bk-w14-2'] = 'mastered'; map['bk-w04-4'] = 'learning'; await words(map);

    // ---- the Mastered number opens the mastered words, and the numbers agree
    await signInAdult(t, teacher, SITE); await open(); const m = await num('mastered'), l = await num('learning'), w = await num('needs'); await t.waitForTimeout(3000); const was = asked.length;
    await row().locator('[data-words="mastered"]').click(); await expect(t.locator('#wdTitle')).toHaveText('Test Student A1'); await expect(tab('mastered')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab('mastered').locator('b')).toHaveText(String(m)); await expect(tab('learning').locator('b')).toHaveText(String(l)); await expect(tab('needs').locator('b')).toHaveText(String(w)); await expect(tab('all').locator('b')).toHaveText(String(m + l + w));
    await expect(t.locator('#wdRows li')).toHaveCount(Math.min(60, m)); await expect(t.locator('#wdRows li.mastered')).toHaveCount(Math.min(60, m)); await fits('mastered words'); await shot(t, 'mastered-words');
    if (m > 60) { await t.locator('#wdMore').click(); await expect(t.locator('#wdRows li')).toHaveCount(m); await expect(t.locator('#wdMore')).toBeHidden(); }
    // ---- filters and search
    for (const [k, c] of [['learning', l], ['needs', w]] as [string, number][]) { await tab(k).click(); await expect(t.locator('#wdRows li.' + k)).toHaveCount(c); }
    await shot(t, 'needs-work'); await tab('all').click(); await t.locator('#wdFind').fill('LAND'); await expect(t.locator('#wdRows li').filter({ hasText: 'Land' }).first()).toBeVisible(); await t.locator('#wdFind').fill('ארץ'); await expect(t.locator('#wdRows li').first()).toContainText('Land'); await shot(t, 'search-in-hebrew');
    await expect(t.locator('#wdRows li').first()).toHaveClass('learning'); await t.locator('#wdFind').fill('zzzz'); await expect(t.locator('#wdRows')).toContainText('No word fits');
    // ---- everything he learned: the booklet words too, and one word once with its best
    await t.locator('#wdFind').fill(''); await t.locator('#wdScopes [data-scope="all"]').click(); await expect(tab('all').locator('b')).toHaveText(String(m + l + w + 1)); await t.locator('#wdFind').fill('ארץ');
    await expect(t.locator('#wdRows li').filter({ hasText: /land/i })).toHaveCount(1); await expect(t.locator('#wdRows li').filter({ hasText: /land/i })).toHaveClass('mastered'); await t.locator('#wdFind').fill(''); await fits('all his words'); await shot(t, 'all-his-words');
    const later = asked.slice(was); console.log('WORDS: requests while the window was used: ' + JSON.stringify(later)); expect(later.filter(x => /shorashim/i.test(x)), 'nothing of Shorashim was asked from the database for any of this').toEqual([]); expect(asked.some(x => /shorashimPath/.test(x)), 'the check does see the requests of the page').toBe(true);
    await t.keyboard.press('Escape'); await expect(t.locator('#wordsModal')).toBeHidden(); await expect(row().locator('[data-words="mastered"]')).toBeFocused();
    // ---- a boy with nothing yet: 0, and it says so
    await t.locator('#boysBody tr[data-sid="' + B + '"] [data-words="all"]').click(); await expect(t.locator('#wdRows')).toContainText('No words yet'); await t.locator('#wdClose').click();

    // ---- the class moves to a perek: the numbers and the words follow, and what he learned before stays under All words
    setSource(C, 'c-perek5'); await open(); const pm = await num('mastered'), pl = await num('learning'), in5 = new Set(perakim.perakim['5'].flatMap((id: string) => [id, ...(perakim.words[id].same || [])])); expect(pm).toBeGreaterThan(0); expect(pm).toBeLessThan(m);
    await row().locator('[data-words="all"]').click(); await expect(t.locator('#wdScopes [data-scope="list"]')).toContainText('Perek 5'); await expect(tab('mastered').locator('b')).toHaveText(String(pm)); await expect(tab('learning').locator('b')).toHaveText(String(pl)); expect(pm).toBeLessThanOrEqual(Object.keys(map).filter(k => map[k] === 'mastered' && in5.has(k)).length);
    await shot(t, 'perek-5'); await t.locator('#wdScopes [data-scope="all"]').click(); await expect(tab('all').locator('b')).toHaveText(String(m + l + w + 1)); await t.locator('#wdClose').click();

    // ---- a boy whose record could not be read is not "0 words"
    refuse = true; await open(); const bad = t.locator('#boysBody tr[data-sid="' + B + '"]'); await expect(bad).toContainText('Could not read his record'); await bad.locator('[data-words="all"]').click(); await expect(t.locator('#wdErr')).toBeVisible(); await expect(t.locator('#wdBody')).toBeHidden(); await shot(t, 'could-not-be-read'); await t.locator('#wdClose').click(); refuse = false;

    // ---- a teacher of another class sees nothing, on the page and straight from the database
    await signInAdult(x, stranger, SITE); await x.goto(SITE + '/shorashim/revamp/teacher.html?class=' + C, { waitUntil: 'domcontentloaded' }); await expect(x.locator('#tmsg')).toContainText('not assigned to your teacher account', { timeout: 60000 }); await expect(x.locator('#t-body')).toBeHidden(); await shot(x, 'teacher-of-another-class');
    expect(await x.evaluate(async p => { try { await (window as any).firebase.database().ref(p).once('value'); return 'READ'; } catch (e) { return String(e); } }, 'shorashimPath/b3-2026/' + C + '/students/' + A)).toMatch(/permission_denied/i);
  } finally {
    try { await words({}); } catch (e) { console.warn('cleanup failed', String(e).slice(0, 200)); }
    for (const c of [c1, c2, c3]) await c.close().catch(() => undefined);
    try { tempClass('delete', C); } catch (e) { console.warn('class delete failed', String(e).slice(0, 200)); }
  }
});
