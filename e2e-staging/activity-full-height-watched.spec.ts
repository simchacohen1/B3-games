import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { classAccess, freshBoys, signInFreshBoy, stagingDb, stagingSite } from './fresh-boys';

// #1548 with a real teacher watching: an uploaded game stays at its full height and a worksheet stays where the boy is, and what is private stays
// private. The recorder inside an activity comes from the server function classActivityServe. The test deploys nothing. While the staging function does not have the fix, the boy's browser gets
// the real answer of the staging function, and only its recorder script is exchanged for this branch's copy, exactly as the function would put it in.
// One boy (the control) gets the same script without the fix, so the test proves that it can see the fault.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="activity-full-height-watched.spec.ts" -f students=5
// On a preview that has the permanent line (#1590) the boy's whole page may not change either, so there every size is compared exactly.
const SITE = stagingSite(process.env.FTT_FULLH_PREVIEW);
const SHOTS = process.env.FTT_FULLH_SHOTS || path.join('staging-results', 'full-height-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const teacher = loadCredentials()?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const made = freshBoys(process.env.FTT_FULLH_BOYS);
const boys = made?.boys.slice(0, 3) || [], CLASS = made?.classId || '';
test.skip(!SITE || !teacher?.email || boys.length < 3 || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: needs FTT_FULLH_PREVIEW, the staging credentials and fictional boys (students=5).');
test.setTimeout(600000);
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 45000 });

const FIXED = /catch\(a\)\{return f&&f\.remove\(\),t\}/g;
const lf = (s: string) => s.replace(/\r\n/g, '\n');   // a copy deployed from a Windows computer differs in its line ends only
const safe = (s: string) => lf(s).replace(/<\/(script)/gi, '<\\/$1');   // as class-activities-mirror.cjs does
const library = safe(fs.readFileSync(path.join(__dirname, '..', 'backend', 'functions', 'mirror-frame', 'rrweb.umd.min.js'), 'utf8'));
const withoutFix = library.replace(FIXED, 'catch(a){return t}');

const SECRETS = ['SECRET-PASS-7261', 'SECRET-MAIL-7261', 'SECRET-TEXT-7261'];
const GAME = '<!doctype html><html><head><title>Full game</title><style>html,body{margin:0;height:100%}body{display:flex;flex-direction:column;font:18px sans-serif}canvas{flex:1;min-height:0;width:100%}nav{flex:none;height:40px}</style></head><body><canvas id="game" width="900" height="500"></canvas><nav><button>Left</button><button>Jump</button></nav><script>const x=document.getElementById("game").getContext("2d");let n=0;setInterval(()=>{n++;x.fillStyle="#1d4ed8";x.fillRect(0,0,900,500);x.fillStyle="#fbbf24";for(let i=0;i<30;i++)x.fillRect((i*37+n*11)%900,(i*53)%480,24,16)},200)</script></body></html>';
const SHEET = '<!doctype html><html><head><title>Full sheet</title></head><body style="font:20px sans-serif;margin:16px"><h1>SHEET-MARK</h1>'
  + Array.from({ length: 36 }, (_, i) => `<p>Question ${i + 1}: <input aria-label="Answer ${i + 1}"></p>`).join('')
  + `<p>Word <input id="w1" type="password" aria-label="Hidden word"></p><p>Mail <input id="w2" name="email" aria-label="Mail"></p><p data-private>${SECRETS[2]}</p></body></html>`;

const contexts: BrowserContext[] = [];
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });
let n = 0;
const shot = async (p: Page, name: string) => { n += 1; await p.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };

test('an uploaded game keeps its full height and a worksheet its place while the teacher looks; private fields stay hidden', async ({ browser }) => {
  expect((library.match(FIXED) || []).length, 'this branch has the fix').toBe(2);
  await stagingDb('PUT', `b3Games/workspaces/b3-2026/classes/${CLASS}/toolGrants/class-activities`, true);
  await stagingDb('PATCH', `${classAccess(CLASS)}/defaultOn`, { 'class-activities': true });
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); const p = await c.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  const t = await mk();
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  const call = (body: Record<string, unknown>) => t.evaluate(async b => {
    const token = await (window as any).firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
    return r.json().catch(() => ({}));
  }, body);
  const ids: string[] = [];
  try {
    for (const [name, html] of [['Full game', GAME], ['Full sheet', SHEET]]) { const up: any = await call({ action: 'upload', name, classIds: [CLASS], html }); const id = up.id || up.activity?.id; expect(id, JSON.stringify(up)).toMatch(/^ad_/); ids.push(id); }

    const [control, game, sheet] = [await mk(), await mk(), await mk()];
    const swaps = new Map<Page, number>(), different: string[] = [];
    for (const [p, script] of [[control, withoutFix], [game, library], [sheet, library]] as [Page, string][]) {
      await p.route(/\/a\/ad_[^/]+\/(\?|$)/, async route => {
        const response = await route.fetch(), body = await response.text();
        const open = '<script data-b3-mirror="1">', from = body.indexOf(open), to = body.indexOf('\n</script><script data-b3-mirror="2">');
        if (response.status() !== 200 || from < 0 || to < 0) return route.fulfill({ response });
        const served = body.slice(from + open.length, to);
        const now = lf(served), other = now.replace(FIXED, 'catch(a){return t}').replace(/let f;try\{const a=f=document/g, 'try{const a=document'), base = withoutFix.replace(/let f;try\{const a=f=document/g, 'try{const a=document');
        let k = 0; while (k < base.length && base[k] === other[k]) k++;
        if (other !== base) different.push(`from character ${k} (lengths ${other.length} and ${base.length}): served "${other.slice(k - 40, k + 80)}" here "${base.slice(k - 40, k + 80)}"`);
        swaps.set(p, (swaps.get(p) || 0) + 1);
        // Once the fix is on the staging function, the watched boys get the server's own answer, untouched.
        const fromServer = script === library && (now.match(FIXED) || []).length === 2;
        console.log(`recorder for ${p === control ? 'control' : p === game ? 'game' : 'sheet'}: ${fromServer ? 'as the staging function served it' : 'exchanged in the test browser'}`);
        return route.fulfill(fromServer ? { response, body } : { response, body: body.slice(0, from + open.length) + script + body.slice(to) });
      });
      await p.addInitScript(() => { if (window.top === window) { (window as any).__got = []; addEventListener('message', e => { try { (window as any).__got.push(JSON.stringify(e.data)); } catch { /* not text */ } }); } });
    }
    await Promise.all([control, game, sheet].map((p, i) => signInFreshBoy(p, SITE, made!, boys[i])));
    await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()).catch(() => false), { timeout: 60000 }).toBe(true);
    await Promise.all([[control, ids[0]], [game, ids[0]], [sheet, ids[1]]].map(([p, id]) => (p as Page).goto(`${SITE}/class-activities/view.html?id=${id}`, { waitUntil: 'domcontentloaded' })));
    const inside = (p: Page) => p.frameLocator('iframe').first();
    for (const p of [control, game]) await expect(inside(p).locator('#game')).toBeVisible({ timeout: 60000 });
    const answer = inside(sheet).getByLabel('Answer 30', { exact: true });
    await inside(sheet).locator('#w1').fill(SECRETS[0]); await inside(sheet).locator('#w2').fill(SECRETS[1]);
    await answer.scrollIntoViewIfNeeded(); await answer.click(); await answer.pressSequentially('abc');
    expect(different, 'staging serves this same library (with or without the fix)').toEqual([]);
    for (const p of [control, game, sheet]) expect(swaps.get(p), 'the recorder really was exchanged').toBeGreaterThan(0);
    await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 180000 }).toBeGreaterThanOrEqual(3);
    await game.waitForTimeout(4000);
    const line = await game.locator('#cpMirrorNote').count() > 0;   // #1590: the permanent line is there before anybody looks
    const sandbox = await game.locator('iframe').first().getAttribute('sandbox');

    // Every frame drawn, each activity writes down its sizes. "empty" is room that the game does not fill.
    const watch = (p: Page) => inside(p).locator('body').evaluate(() => {
      const w = window as any; w.__seen = [];
      const look = () => { const g = document.getElementById('game'), nav = document.querySelector('nav'); return JSON.stringify({ boxes: document.querySelectorAll('iframe').length, view: innerHeight, game: g?.clientHeight ?? 0, empty: g ? innerHeight - g.clientHeight - nav!.clientHeight : 0, long: g ? 0 : document.documentElement.scrollHeight, at: g ? 0 : Math.round(scrollY) }); };
      const step = () => { const now = look(); if (w.__seen[w.__seen.length - 1] !== now) w.__seen.push(now); requestAnimationFrame(step); }; step();
    });
    const seen = (p: Page): Promise<any[]> => inside(p).locator('body').evaluate(() => (window as any).__seen.map((x: string) => JSON.parse(x)));
    for (const p of [control, game, sheet]) await watch(p);
    await shot(game, 'game-before-the-teacher-looks'); await shot(sheet, 'worksheet-before-the-teacher-looks');

    const state = (p: Page) => p.evaluate(() => (window as any).ClassPointerLiveMirrorStudent?.state?.() || { level: 'off', recording: false });
    const pages: [Page, string][] = [[control, 'control-without-the-fix'], [game, 'game'], [sheet, 'worksheet']];
    for (let round = 1; round <= 2; round++) {
      await t.getByRole('button', { name: /^Student Screens/ }).click();
      await expect(t.locator('.board-tile')).toHaveCount(3, { timeout: 60000 });
      for (const [p] of pages) await expect.poll(async () => (await state(p)).recording, { timeout: 60000, message: 'he really is on the teacher\'s screen' }).toBe(true);
      await t.waitForTimeout(1500);
      if (round === 1) await shot(t, 'teacher-small-screens');
      for (let i = 0; i < pages.length; i++) {
        const [p, who] = pages[i];
        await t.locator('.board-tile').filter({ has: t.locator('.board-name', { hasText: boys[i].name }) }).first().click({ position: { x: 60, y: 60 } });
        await expect.poll(async () => (await state(p)).level, { timeout: 20000 }).toBe('full');
        await t.waitForTimeout(1200);
        if (round === 1) { await shot(t, `teacher-${who}-large`); await shot(p, `boy-${who}-while-opened-large`); }
        await t.getByRole('button', { name: /Back to gallery/ }).click();
        await expect.poll(async () => (await state(p)).level, { timeout: 20000 }).toBe('light');
      }
      await answer.pressSequentially(String(round));   // he keeps writing without clicking again
      if (round === 2) {
        // What the teacher's page was given: the worksheet itself, and nothing private.
        const onScreen = () => t.evaluate(() => {
          const read = (d: Document | null | undefined, depth = 0): string => {
            if (!d || depth > 4) return '';
            let out = d.documentElement?.outerHTML || '';
            d.querySelectorAll('input,textarea').forEach(i => { out += ' [' + (i as HTMLInputElement).value + ']'; });
            d.querySelectorAll('iframe').forEach(f => { try { out += read(f.contentDocument, depth + 1); } catch { /* not readable */ } });
            return out;
          };
          return Array.from(document.querySelectorAll('.board-tile .board-mirror iframe')).map(f => read((f as HTMLIFrameElement).contentDocument)).join(' | ');
        });
        // The tile is drawn anew after "Back to gallery", so this waits for it; every look is also searched for private words.
        const looks: string[] = [];
        await expect.poll(async () => { looks.push(await onScreen()); return looks[looks.length - 1].includes('SHEET-MARK'); }, { timeout: 30000, message: 'the teacher still sees the worksheet' }).toBe(true);
        for (const secret of SECRETS) expect(looks.some(l => l.includes(secret)), 'nothing private on the teacher\'s screen').toBe(false);
      }
      await t.getByRole('button', { name: /^My Whiteboard/ }).first().click();
      for (const [p] of pages) await expect.poll(async () => (await state(p)).recording, { timeout: 40000, message: 'nobody looks: nothing is recorded' }).toBe(false);
    }
    await game.waitForTimeout(500);
    await shot(game, 'game-after-the-teacher-closed');

    const [c, g, s] = [await seen(control), await seen(game), await seen(sheet)];
    console.log('FULLH', JSON.stringify({ line, control: c, game: g, sheet: s }));
    expect(Math.max(...c.map(x => x.boxes)), 'without the fix the empty boxes are there').toBeGreaterThan(0);
    expect(Math.max(...c.map(x => x.empty)), 'and they squeeze the game').toBeGreaterThan(100);
    for (const x of g) expect(x, 'the game always fills its whole room').toMatchObject({ boxes: 0, empty: 0 });
    expect(new Set(s.map(x => [x.boxes, x.long].join())).size, 'the worksheet never got longer').toBe(1);
    expect(s[0].boxes).toBe(0);
    if (line) { expect(g, 'the game was never resized at all').toHaveLength(1); expect(s, 'the worksheet never moved at all').toHaveLength(1); }
    await expect(answer).toHaveValue('abc12'); await expect(answer).toBeFocused();
    expect(await game.locator('iframe').first().getAttribute('sandbox'), 'the locked box is the same').toBe(sandbox); expect(sandbox).not.toContain('allow-same-origin');
    const sent = await sheet.evaluate(() => (window as any).__got.join('\n') as string);
    expect(sent, 'the worksheet was recorded').toContain('SHEET-MARK');
    for (const secret of SECRETS) expect(sent.includes(secret), 'nothing private leaves the activity').toBe(false);
  } finally {
    for (const id of ids) await call({ action: 'delete', id }).catch(() => undefined);
  }
});
