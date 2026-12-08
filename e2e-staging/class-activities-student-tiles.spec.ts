import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadCredentials } from './staging-common';

// Student Screens shows a boy's Class Activity (sandboxed frame) and his My files page on his tile.
//   FTT_TILES_PREVIEW=https://fun-torah-tools-staging--<channel>.web.app   (the staging function classActivityServe must be this branch's)
//   FTT_STAGING_CREDENTIALS_FILE=<ignored staging/test-credentials.local.json>   (teacher account only)
// Makes its OWN temporary fictional boy and class and deletes both afterwards (also when the run fails).
const SITE = String(process.env.FTT_TILES_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_TILES_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_TILES_SHOTS || path.join('staging-results', 'activity-tiles-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const credentials = loadCredentials();
const teacherAccount = credentials?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const FIXTURE = path.join(__dirname, 'fixtures', 'class-activity-sample.html');
const BOYS_FILE = path.join('staging-results', 'tiles-boys.local.json');
test.skip(!SITE || !teacherAccount?.uid, 'Needs FTT_TILES_PREVIEW and the staging credentials file.');
test.setTimeout(600000);
test.use({ actionTimeout: 60000 });
test.describe.configure({ mode: 'serial' });

let CLASS = '';
let n = 0;
const shot = async (page: Page, name: string) => { n += 1; await page.screenshot({ path: path.join(SHOTS, String(n).padStart(2, '0') + '-' + name + '.png') }); };
const contexts: BrowserContext[] = [];
const run = (script: string, ...args: string[]) => execFileSync('node', [script, ...args], { encoding: 'utf8' }).trim();
let boy: { id: string; name: string; passcode: string };
let t: Page, s: Page;

test.beforeAll(async ({ browser }) => {
  run('scripts/staging-test-boys.mjs', 'create', '1', '--prefix', 'tiles');
  boy = JSON.parse(fs.readFileSync(BOYS_FILE, 'utf8')).boys[0];
  CLASS = run('scripts/staging-test-class.mjs', 'create', '--name', 'activity-tiles', '--teacher', teacherAccount.uid, '--student', boy.id).split(/\s+/).pop()!;
  // Class Activities needs the teacher's Class Access grant for this class (staging project, our own temporary class only).
  execFileSync('node', ['-e', `const {execSync}=require('node:child_process');const t=execSync('gcloud auth application-default print-access-token',{encoding:'utf8',shell:true}).trim();
    fetch('https://fun-torah-tools-staging-default-rtdb.firebaseio.com/b3Games/workspaces/b3-2026/classes/${CLASS}/toolGrants/class-activities.json?access_token='+encodeURIComponent(t),{method:'PUT',body:'true'}).then(r=>{if(!r.ok)process.exit(1)})`]);
  const mk = async (w: number, h: number) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); contexts.push(ctx); const p = await ctx.newPage(); p.on('dialog', d => d.accept().catch(() => undefined)); return p; };
  t = await mk(1366, 768); s = await mk(1280, 720);
});
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  if (CLASS) { try { run('scripts/staging-test-class.mjs', 'delete', CLASS); } catch { console.error('Could not delete the temporary class ' + CLASS); } }
  try { run('scripts/staging-test-boys.mjs', 'delete', '--prefix', 'tiles'); } catch { console.error('Could not delete the temporary boy'); }
});

// Text inside the teacher's replay of the boy's tile, including the nested activity frame.
const tileText = () => t.evaluate(() => {
  const read = (doc: Document | null | undefined, depth = 0): string => {
    if (!doc || depth > 4) return '';
    let out = doc.body?.innerText || '';
    doc.querySelectorAll('iframe').forEach(f => { try { out += ' ' + read((f as HTMLIFrameElement).contentDocument, depth + 1); } catch { /* not readable */ } });
    return out;
  };
  return Array.from(document.querySelectorAll('.board-tile .board-mirror')).map(m => read(m as any as Document)).join(' | ')
    + ' || ' + Array.from(document.querySelectorAll('.board-tile .board-mirror iframe')).map(f => { try { return read((f as HTMLIFrameElement).contentDocument); } catch { return ''; } }).join(' | ');
});

test('teacher sees the boy\'s Class Activity, and then his My files page, on his Student Screens tile', async () => {
  // Teacher: sign in, upload the activity for the temporary class, open the classroom.
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacherAccount.email, password: teacherAccount.password });
  const call = (body: Record<string, unknown>) => t.evaluate(async b => {
    const token = await (window as any).firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }, body);
  const html = fs.readFileSync(FIXTURE, 'utf8').replace('Sample activity is running', 'TILE-ACTIVITY-MARK is running');
  const up = await call({ action: 'upload', name: 'Tile test activity', classIds: [CLASS], html });
  expect(up.status, JSON.stringify(up.data)).toBe(200);
  const activityId = up.data.id || up.data.activity?.id;
  expect(activityId).toMatch(/^ad_/);
  try {
    await t.goto(`${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`, { waitUntil: 'domcontentloaded' });
    await expect(t.locator('[data-source="openWhiteboard"]')).toBeVisible({ timeout: 60000 });
    await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.started?.()), { timeout: 60000 }).toBe(true);

    // Boy: sign in, open the activity.
    await s.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await expect(s.locator('#studentSignInBtn')).toBeVisible({ timeout: 45000 });
    await s.locator('#studentNameInput').fill(boy.name);
    await s.locator('#classPinInput').fill(boy.passcode);
    await s.locator('#studentSignInBtn').click();
    const pick = s.getByRole('button', { name: 'Temp Test ' + CLASS.slice(5), exact: true });
    await pick.or(s.locator('#studentBar:not(.hidden)')).first().waitFor({ timeout: 60000 });
    if (await pick.isVisible()) await pick.click();
    await expect(s.locator('#studentBar')).toBeVisible({ timeout: 45000 });
    await s.goto(SITE + '/class-activities/index.html', { waitUntil: 'domcontentloaded' });
    await s.locator('#cards .card', { hasText: 'Tile test activity' }).click({ timeout: 60000 });
    const frame = s.frameLocator('iframe');
    await expect(frame.locator('#title')).toHaveText('TILE-ACTIVITY-MARK is running', { timeout: 45000 });
    await expect.poll(async () => (await t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0)), { timeout: 120000 }).toBeGreaterThanOrEqual(1);
    await shot(s, 'boy-in-class-activity');

    // Teacher: Student Screens. The boy's tile must show the activity itself, not an empty frame.
    await t.getByRole('button', { name: /^Student Screens/ }).click();
    await expect.poll(() => t.locator('.board-tile').count(), { timeout: 60000 }).toBe(1);
    await expect.poll(() => t.evaluate(() => document.querySelectorAll('.board-tile .board-mirror .replayer-wrapper').length), { timeout: 120000 }).toBe(1);
    await t.waitForTimeout(8000);
    const diag = (label: string, value: unknown) => fs.appendFileSync(path.join(SHOTS, 'diag.txt'), label + ' ' + JSON.stringify(value) + '\n');
    await frame.locator('body').evaluate(() => { (window as any).__asks = []; window.addEventListener('message', e => (window as any).__asks.push([e.data && e.data.type, e.source === window.parent, e.data && e.data.level, e.origin])); });
    await s.evaluate(() => { (window as any).__rr = []; window.addEventListener('message', e => (window as any).__rr.push([e.data && e.data.type, e.origin, e.data && e.data.origin, e.data && e.data.event && e.data.event.type, e.source === (document.querySelector('iframe') as HTMLIFrameElement).contentWindow])); });
    await s.evaluate(() => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage({ type: 'b3-mirror-ask', level: 'light', restart: true }, '*'));
    await t.waitForTimeout(8000);
    diag('frame asks', await frame.locator('body').evaluate(() => (window as any).__asks));
    diag('parent got', await s.evaluate(() => (window as any).__rr));
    diag('lib', await s.evaluate(async () => { const el = document.querySelector('script[src*="rrweb.umd"]') as HTMLScriptElement | null; if (!el) return 'no script tag'; const text = await (await fetch(el.src)).text(); return { src: el.src, patched: text.includes('t.origin!=="null"') }; }));
    diag('teacher nested', await t.evaluate(() => Array.from(document.querySelectorAll('.board-mirror iframe')).map(f => { try { const d = (f as HTMLIFrameElement).contentDocument!; return Array.from(d.querySelectorAll('iframe')).map(n => { let readable = true, text = ''; try { text = (n as HTMLIFrameElement).contentDocument!.body.innerText.slice(0, 80); } catch { readable = false; } return { sandbox: n.getAttribute('sandbox'), src: (n.getAttribute('src') || '').slice(0, 40), readable, text }; }); } catch (e: any) { return 'ERR ' + e.message; } })));
    diag('boy parent', await s.evaluate(() => ({ st: (window as any).ClassPointerLiveMirrorStudent?.state?.(), frames: document.querySelectorAll('iframe').length })));
    diag('frame', await frame.locator('body').evaluate(() => ({ flag: (window as any).__b3FrameMirror, rrweb: !!(window as any).rrweb?.record, scripts: document.querySelectorAll('script[data-b3-mirror]').length, inFrame: window.parent !== window })).catch(e => 'ERR ' + e.message));
    diag('tile', await t.evaluate(() => ({ stats: (window as any).ClassPointerLiveMirror?.stats?.(), nested: Array.from(document.querySelectorAll('.board-mirror iframe')).map(f => { try { return (f as HTMLIFrameElement).contentDocument?.querySelectorAll('iframe').length; } catch { return 'x'; } }) })));
    await expect.poll(tileText, { timeout: 20000, message: 'the tile shows the activity\'s own words' }).toContain('TILE-ACTIVITY-MARK is running');
    await t.waitForTimeout(2000);
    await shot(t, 'teacher-tile-shows-class-activity');

    // It is live: the boy clicks inside the activity and the tile follows.
    await frame.locator('#count').click(); await frame.locator('#count').click(); await frame.locator('#count').click();
    await expect.poll(tileText, { timeout: 30000 }).toContain('Clicks: 3');
    await shot(t, 'teacher-tile-follows-clicks-in-activity');

    // Large view too.
    await t.locator('.board-tile').first().click();
    await expect.poll(() => t.evaluate(() => !!document.querySelector('.board-mirror-large .replayer-wrapper')), { timeout: 60000 }).toBe(true);
    await t.waitForTimeout(3000);
    await shot(t, 'teacher-large-view-of-class-activity');
    await t.getByRole('button', { name: /Back to gallery/ }).click();

    // The sandbox is still locked (the boy's own copy).
    expect(await s.locator('iframe').getAttribute('sandbox')).not.toMatch(/allow-same-origin|allow-top-navigation|allow-popups/);
    for (const k of ['fetch', 'cookie', 'storage', 'parent', 'top', 'popup', 'outsideScript']) await expect(frame.locator('#p-' + k)).toHaveText(k + ': blocked');
    await shot(s, 'boy-activity-still-sandboxed');

    // Boy leaves the activity: his tile follows to the next page (My files).
    await s.goto(SITE + '/class-pointer-prototype/my-files.html', { waitUntil: 'domcontentloaded' });
    await expect(s.locator('header h1')).toContainText('My files', { timeout: 45000 });
    await expect.poll(tileText, { timeout: 90000, message: 'the tile moves to My files' }).toContain('My files');
    await t.waitForTimeout(2000);
    await shot(t, 'teacher-tile-shows-my-files');
    await shot(s, 'boy-my-files');
  } finally {
    await call({ action: 'delete', id: activityId }).catch(() => undefined);
  }
});
