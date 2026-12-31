import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from './helpers/overlap-detector';
/* eslint-disable @typescript-eslint/no-require-imports */
const { world, owner, teacher, boy, core } = require('../tests/helpers/class-activities-owner-world.cjs');
const Lock = require('../backend/functions/one-lock-server.cjs'), OneLock = require('../shared/one-lock.js');
/* eslint-enable @typescript-eslint/no-require-imports */

// The mivtza (issue #1683): the real Home page, the real mivtza page and the real server code, with made-up boys and classes in memory.
// Class Activities is locked the whole time. Nothing leaves this computer.
test.setTimeout(90_000);
const ROOT = path.join(__dirname, '..'), SITE = 'https://sols.test', APPS = 'https://apps.sols.tools', CLS = 'b3Games/workspaces/b3-2026/classes/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
// They add their own bars, sounds and lessons to a page.
const LEFT_OUT = /\/(activity-share|audio-mode|usage-log|class-timer-student|follow-teacher\/(core|student)|multiplayer\/invites|owner-weekly-reminder|domain-redirect)\.js$/;
// The plain approval sample, plus the two totals a mivtza gets.
const SAMPLE = fs.readFileSync(path.join(ROOT, 'e2e-staging/fixtures/class-activity-approval.html'), 'utf8')
  .replace('<p id="said">', '<p id="mine"></p><p id="said">').replace("$('list').textContent = '';", "$('mine').textContent = d.mivtza ? 'Mine ' + d.mivtza.mine + ', class ' + d.mivtza.classTotal : 'No totals'; $('list').textContent = '';");
let w: any, net: { down: boolean }, id = '', other = '';
const save = (more = {}) => w.run(owner, { action: 'mivtzaSave', id, on: true, title: 'Yud Shevat Mivtza', day: '2027-01-18', classes: ['b4et', 'b4wt'], ...more });

test.beforeEach(async () => {
  w = world(); w.clock.t = Date.parse('2026-12-30T21:00:00Z'); net = { down: false };
  await w.set('b3Games/workspaces/b3-2026/teachers/tWT', { active: true, classIds: { b4wt: true } });
  for (const [s, name, c] of [['s4', 'Avi Test', 'b4et'], ['s5', 'Beni Test', 'b4wt'], ['s7', 'Dovi Test', 'b10']]) await w.set('b3Games/students/' + s, { profile: { name, active: true }, memberships: { m: { workspaceId: 'b3-2026', classId: c, active: true } } });
  await w.set('b3Games/siteSettings', { siteEnabled: true });
  for (const c of ['b4et', 'b4wt', 'b10']) { await w.set(CLS + c + '/access', { siteOpen: false }); await w.set(CLS + c + '/siteEnabled', false); await w.set(CLS + c + '/toolGrants', { gematria: true }); }
  id = (await w.run(owner, { action: 'upload', name: 'Ahavas Yisroel', classIds: ['b4et', 'b4wt'], html: SAMPLE })).id;
  other = (await w.run(owner, { action: 'upload', name: 'Other', classIds: ['b4et', 'b4wt'], html: SAMPLE })).id;
});

const FIREBASE = (claims: any) => `(function(){
  var snap=function(v,k){return{key:k||null,val:function(){return v},exists:function(){return v!=null},numChildren:function(){return Object.keys(v||{}).length},forEach:function(f){Object.keys(v||{}).forEach(function(x){f(snap(v[x],x))})},child:function(c){return snap(v==null?null:v[c],c)}}};
  var ask=function(p){return fetch('/__db/'+p).then(function(r){return r.json()})},watch=[];
  window.__poke=function(){return Promise.all(watch.map(function(x){return ask(x.p).then(function(v){x.f(snap(v))})}))};
  var ref=function(p){p=String(p||'').replace(/^\\/+/,'');var ok=function(){return Promise.resolve()},r={key:p.split('/').pop(),toString:function(){return p},
    once:function(){return ask(p).then(snap)},get:function(){return ask(p).then(snap)},on:function(e,f){if(p.indexOf('.info')===0||e!=='value')return f;watch.push({p:p,f:f});ask(p).then(function(v){f(snap(v))});return f},
    off:function(){watch=watch.filter(function(x){return x.p!==p})},child:function(c){return ref(p+'/'+c)},set:ok,update:ok,remove:ok,transaction:function(){return Promise.resolve({committed:false})},push:function(){return ref(p+'/x')},onDisconnect:function(){return{set:ok,remove:ok,update:ok,cancel:ok}}};
    ['orderByChild','orderByKey','orderByValue','limitToLast','limitToFirst','equalTo','startAt','endAt'].forEach(function(m){r[m]=function(){return r}});return r};
  var c=${JSON.stringify(claims)},user=c&&{uid:c.uid,email:null,getIdToken:function(){return Promise.resolve('x')},getIdTokenResult:function(){return Promise.resolve({token:'x',claims:c})}},hear=[];
  var auth={currentUser:user,authStateReady:function(){return Promise.resolve()},onAuthStateChanged:function(f){hear.push(f);setTimeout(function(){f(user)},0);return function(){}},onIdTokenChanged:function(){return function(){}},setPersistence:function(){return Promise.resolve()},signInWithCustomToken:function(){return Promise.resolve({user:user})},signOut:function(){return Promise.resolve()}};
  var A=function(){return auth},D=function(){return{ref:ref,goOffline:function(){},goOnline:function(){}}},app={options:{databaseURL:'https://sols-test.firebaseio.com'},auth:A,database:D};
  A.Auth={Persistence:{LOCAL:'local',SESSION:'session',NONE:'none'}};A.GoogleAuthProvider=function(){this.setCustomParameters=function(){}};D.ServerValue={TIMESTAMP:1,increment:function(n){return n}};
  window.firebase={SDK_VERSION:'12.15.0',apps:[app],app:function(){return app},initializeApp:function(){return app},auth:A,database:D};})();`;

async function person(context: BrowserContext, who: any): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1366, height: 768 });
  // The page and the activity inside it live on the test's day too: on the real day, an act would be dated after the server's today and refused.
  await page.addInitScript(t => { const Real = Date, ahead = t - Real.now(); (window as any).Date = class extends Real { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } }; }, w.clock.t);
  if (who.b3StudentId) await page.addInitScript(([s, c]) => { for (const [k, v] of Object.entries({ studentId: s, studentClass: c, classPin: '1234', studentName: 'Test boy' })) sessionStorage.setItem('b3Games_' + k, v); (window as any).EventSource = undefined; }, [who.b3StudentId, who.b3ClassId]);
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url()), name = decodeURIComponent(u.pathname);
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Date', date: new Date(w.clock.t).toUTCString() };
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers, json: v });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (u.origin === APPS) {
      const r = await core.serve({ id: name.split('/')[2], token: u.searchParams.get('t'), store: w.store, bucket: w.bucket, now: () => w.clock.t, fetchDest: 'iframe' });
      return route.fulfill({ status: r.status, headers: core.pageHeaders([SITE]), body: r.html ? r.html.toString() : 'no' });
    }
    if (name.endsWith('/classActivities')) {
      if (net.down) return route.abort();
      try { return await json(await w.run(who, req.postDataJSON())); } catch (e: any) { return json({ error: e.message, reason: e.reason }, e.code || 500); }
    }
    if (name.endsWith('/oneLockStatus')) {
      const o = await Lock.boyLens({ get: w.get }, { workspaceId: 'b3-2026', studentId: who.b3StudentId, classId: who.b3ClassId }), now = w.clock.t;
      return json(await Lock.isOn({ get: w.get }, 'b3-2026') ? { on: true, emergency: o.emergency, open: OneLock.openItems(o, now), closes: {}, next: 0, classIds: Object.keys(o.classes), now } : { on: false, now });
    }
    if (/studentauth/i.test(name)) return json({ ok: true, id: who.b3StudentId, name: 'Test boy', classId: who.b3ClassId, classChoices: [{ id: who.b3ClassId, name: who.b3ClassId }], customToken: 't' });
    if (u.hostname.endsWith('firebaseio.com')) return json(await w.get(name.replace(/\.json$/, '')));
    if (u.origin !== SITE) return route.abort();
    if (name.startsWith('/__db/')) return json(await w.get(name.slice(6)));
    if (name.includes('/vendor/firebase/')) return route.fulfill({ contentType: 'text/javascript', body: name.includes('app-compat') ? FIREBASE(who) : '' });
    if (!who.b3StudentId && name.endsWith('.js') && !/^\/(class-activities\/|site-class\.js)/.test(name)) return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (LEFT_OUT.test(name)) return route.fulfill({ contentType: 'text/javascript', body: '' });
    const file = path.join(ROOT, name === '/' ? 'index.html' : name);
    return fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', headers, body: fs.readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
  });
  return page;
}
const inside = (p: Page) => p.frameLocator('iframe[sandbox]'), panel = (p: Page) => p.locator('#mivtzaPanel');
const poke = (p: Page) => p.evaluate(() => (window as any).__poke());
const shot = (p: Page, name: string) => p.screenshot({ path: test.info().outputPath(name + '.png') });

test('Home, everything locked: only the mivtza shows, with the days; it opens, and goes away when it is turned off', async ({ browser }) => {
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et'));
  await avi.goto(SITE + '/index.html');
  await expect(avi.locator('#lockedCard')).toBeVisible({ timeout: 30_000 }); await expect(panel(avi)).toBeHidden(); await shot(avi, '01-home-locked');
  await save(); await poke(avi);
  await expect(panel(avi)).toBeVisible(); await expect(panel(avi).locator('.mivtza-count')).toHaveText('19 days to go');
  await expect(avi.locator('#lockedCard')).toBeVisible(); await expect(avi.locator('.game-card:visible')).toHaveCount(0);
  const box = await panel(avi).locator('.mivtza-open').boundingBox(); expect(box!.y + box!.height).toBeLessThan(768);
  await shot(avi, '02-home-mivtza'); expect(await overlapsAtEverySize(avi)).toEqual([]);
  for (const width of [1024, 390]) { await avi.setViewportSize({ width, height: 700 }); await shot(avi, '03-home-' + width); expect(await avi.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1); }
  await avi.setViewportSize({ width: 1366, height: 768 });
  await save({ on: false }); await poke(avi); await expect(panel(avi)).toBeHidden();
  await save(); await poke(avi); await expect(panel(avi)).toBeVisible();
  await w.set('b3Games/siteSettings/siteEnabled', false); await avi.reload(); await expect(avi.locator('#lockedCard')).toBeVisible({ timeout: 30_000 }); await avi.waitForTimeout(1500); await expect(panel(avi)).toBeHidden();
  await w.set('b3Games/siteSettings/siteEnabled', true); await avi.reload(); await expect(panel(avi)).toBeVisible({ timeout: 30_000 });
  await panel(avi).getByRole('link', { name: 'Open Mivtza' }).click(); await expect(inside(avi).locator('#mine')).toHaveText('Mine 0, class 0');
  await ctx.close();
});

test('Home with the class open: the panel fits above the tiles without pushing the page into scrolling', async ({ browser }) => {
  await w.set(CLS + 'b4et/siteEnabled', true); await w.set(CLS + 'b4et/access', null); await w.set(CLS + 'b4et/toolGrants', { gematria: true, 'class-activities': true, halacha: true, 'posuk-practice': true, shorashim: true, chazara: true, 'multiplayer-center': true });
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et')), over = () => avi.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await avi.goto(SITE + '/index.html'); await expect(avi.locator('.game-card:visible').first()).toBeVisible({ timeout: 30_000 }); await avi.waitForTimeout(800); const before = await over(); await shot(avi, '08-home-open-before');
  await save(); await poke(avi); await expect(panel(avi)).toBeVisible(); await avi.waitForTimeout(800); await shot(avi, '09-home-open-mivtza');
  expect(before, 'Home fits by itself').toBeLessThanOrEqual(0); expect(await over(), 'and with the panel').toBeLessThanOrEqual(0); expect(await overlapsAtEverySize(avi)).toEqual([]);
  await ctx.close();
});

test('Home of a class that is not in the mivtza asks nothing and shows nothing', async ({ browser }) => {
  await save();
  const ctx = await browser.newContext(), dovi = await person(ctx, boy('s7', 'b10')), asked: string[] = [];
  dovi.on('request', r => { if (r.url().endsWith('/classActivities')) asked.push(r.postData() || ''); });
  await dovi.goto(SITE + '/index.html'); await expect(dovi.locator('#lockedCard')).toBeVisible({ timeout: 30_000 }); await dovi.waitForTimeout(1500);
  await expect(panel(dovi)).toBeHidden(); expect(asked).toEqual([]);
  await dovi.goto(SITE + '/class-activities/mivtza.html?id=' + id); await expect(dovi.locator('#msgText')).toHaveText('The mivtza is closed right now.'); await expect(dovi.locator('iframe')).toHaveCount(0);
  await ctx.close();
});

test('the mivtza page: waiting counts nothing, approved counts once, sent back can be fixed, each class alone', async ({ browser }) => {
  await save();
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et')), beni = await person(await browser.newContext(), boy('s5', 'b4wt'));
  await avi.goto(`${SITE}/class-activities/mivtza.html?id=${other}`); // an address cannot choose another activity
  await expect(avi.locator('#title')).toHaveText('Yud Shevat Mivtza'); await expect(inside(avi).locator('#mine')).toHaveText('Mine 0, class 0');
  for (const text of ['I helped my brother', 'I shared my snack']) { await inside(avi).locator('#text').fill(text); await inside(avi).locator('#send').click(); await expect(inside(avi).locator('li', { hasText: text })).toBeVisible(); }
  await expect(inside(avi).locator('#counts')).toHaveText('0 approved, 2 waiting, 0 sent back'); await expect(inside(avi).locator('#mine')).toHaveText('Mine 0, class 0'); await shot(avi, '04-boy-waiting-0');
  const rows = (await w.run(teacher('tB4'), { action: 'approvals', classId: 'b4et' })).activities.find((a: any) => a.id === id).students[0].entries, find = (t: string) => rows.find((e: any) => e.text.includes(t));
  const decide = (e: any, decision: string) => w.run(teacher('tB4'), { action: 'approvalDecide', id, classId: 'b4et', studentId: 's4', entryId: e.id, rev: e.rev, decision, note: decision === 'sendBack' ? 'With whom?' : undefined });
  await decide(find('helped'), 'approve'); await decide(find('helped'), 'approve'); await decide(find('snack'), 'sendBack');
  await avi.reload(); await expect(inside(avi).locator('#counts')).toHaveText('1 approved, 0 waiting, 1 sent back'); await expect(inside(avi).locator('#mine')).toHaveText('Mine 1, class 1'); await shot(avi, '05-boy-approved-1');
  await inside(avi).locator('li', { hasText: 'snack' }).getByRole('button', { name: 'Fix' }).click(); await inside(avi).locator('#text').fill('I shared my snack with Dovi'); await inside(avi).locator('#send').click();
  await expect(inside(avi).locator('#counts')).toHaveText('1 approved, 1 waiting, 0 sent back'); await expect(inside(avi).locator('#mine')).toHaveText('Mine 1, class 1');
  await beni.goto(SITE + '/class-activities/mivtza.html'); await expect(inside(beni).locator('#mine')).toHaveText('Mine 0, class 0'); expect(await inside(beni).locator('body').innerText()).not.toContain('brother');
  expect(await overlapsAtEverySize(avi)).toEqual([]);
  await ctx.close(); await beni.context().close();
});

test('an open mivtza closes when his rebbi pauses it, and only covers itself when the internet stops', async ({ browser }) => {
  await save();
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et'));
  await avi.goto(SITE + '/class-activities/mivtza.html'); await inside(avi).locator('#text').fill('half a sentence');
  net.down = true; await expect(avi.locator('#msgText')).toHaveText('Connection lost. Trying to reconnect…', { timeout: 40_000 }); await shot(avi, '06-connection-lost');
  net.down = false; await expect(avi.locator('#msg')).toBeHidden({ timeout: 15_000 }); await expect(inside(avi).locator('#text')).toHaveValue('half a sentence');
  await w.run(teacher('tB4'), { action: 'mivtzaPause', id, classId: 'b4et', paused: true });
  await expect(avi.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 15_000 }); await expect(avi.locator('iframe')).toHaveCount(0); await shot(avi, '07-closed');
  await ctx.close();
});

test('the owner sets up the mivtza: nothing changes before he agrees, and turning it off closes it', async ({ browser }) => {
  for (let i = 0; i < 20; i++) await w.set(CLS + 'more' + i, { name: 'B' + (2 + i % 5) + (i % 2 ? ' ET Morning ' : ' WT Afternoon ') + i, active: true, schoolId: 'main', members: {} });
  await w.run(owner, { action: 'assign', id, add: Array.from({ length: 20 }, (_, i) => 'more' + i) });
  const ctx = await browser.newContext(), p = await person(ctx, owner), dlg = p.locator('#dlg');
  const menu = async (name: string) => { await p.locator(`#list .row[data-id="${name}"]`).getByRole('button', { name: 'More actions' }).click(); };
  await p.goto(SITE + '/class-activities/teacher.html'); await expect(p.locator('#app')).toBeVisible();
  await menu(id); await p.getByRole('menuitem', { name: 'Mivtza settings' }).click(); await expect(dlg.locator('.mzclasses input')).toHaveCount(22);
  expect(await dlg.locator('.mzclasses input:checked').count(), 'no class is chosen by itself').toBe(0); await expect(dlg.getByLabel('The mivtza is on')).not.toBeChecked();
  await dlg.getByLabel('The mivtza is on').check(); await dlg.getByLabel('Title', { exact: true }).fill('Yud Shevat Mivtza'); await dlg.getByRole('button', { name: 'Save' }).click(); await expect(dlg.locator('.err')).toHaveText('Choose at least one class.');
  await dlg.locator('[data-class=b4et] input').check(); await dlg.locator('[data-class=b4wt] input').check();
  await dlg.getByLabel('Day for the countdown').fill('2027-01-18'); await dlg.getByLabel('Last time to send').fill('2027-01-18T15:30'); await shot(p, '10-owner-settings');
  expect(await dlg.locator('#dlgBody').evaluate(b => b.scrollHeight - b.clientHeight), 'the form fits').toBeLessThanOrEqual(0); expect(await dlg.locator('.mzclasses').evaluate(b => b.scrollHeight - b.clientHeight), 'all 22 classes show').toBeLessThanOrEqual(0); expect(await overlapsAtEverySize(p)).toEqual([]); await p.setViewportSize({ width: 1366, height: 768 });
  await dlg.getByRole('button', { name: 'Save' }).click(); await expect(dlg).toContainText('Boys in these classes can open it now (2)'); await expect(dlg).toContainText('Mon, Jan 18, 3:30 PM'); await shot(p, '11-owner-confirm');
  expect(await w.get('classActivityMivtza')).toBeNull();
  await dlg.getByRole('button', { name: 'Turn on' }).click(); await expect(p.locator('#status')).toHaveText('The mivtza is on.');
  const m = await w.get('classActivityMivtza/b3-2026/' + id); expect(m.on).toBe(true); expect(Object.keys(m.classes).sort()).toEqual(['b4et', 'b4wt']); expect(new Date(m.submitUntil).toISOString()).toBe('2027-01-18T20:30:00.000Z');
  await menu(id); await p.getByRole('menuitem', { name: 'Mivtza settings' }).click(); await expect(dlg.getByLabel('Last time to send')).toHaveValue('2027-01-18T15:30'); await expect(dlg).toContainText('0 acts approved in all');
  await dlg.getByLabel('The mivtza is on').uncheck(); await dlg.getByRole('button', { name: 'Save' }).click(); await expect(dlg).toContainText('closed for every boy'); await dlg.getByRole('button', { name: 'Save as off' }).click(); await expect(p.locator('#status')).toHaveText('Saved. The mivtza is off.');
  expect((await w.get('classActivityMivtza/b3-2026/' + id)).on).toBe(false);
  await ctx.close();
});

test('a rebbi pauses it for his class on the approvals page: an open copy closes, and the other class goes on', async ({ browser }) => {
  await save();
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et')), rebbi = await person(await browser.newContext(), teacher('tB4')), strip = rebbi.locator('#mivtza');
  await avi.goto(SITE + '/class-activities/mivtza.html'); await inside(avi).locator('#text').fill('I helped'); await inside(avi).locator('#send').click(); await expect(inside(avi).locator('#counts')).toHaveText('0 approved, 1 waiting, 0 sent back');
  await rebbi.goto(SITE + '/class-activities/approvals.html'); await expect(strip).toContainText('Locking the class does not close it'); await shot(rebbi, '12-rebbi-open'); expect(await overlapsAtEverySize(rebbi)).toEqual([]); await rebbi.setViewportSize({ width: 1366, height: 768 });
  await strip.getByRole('button', { name: 'Pause for my class' }).click(); await expect(strip).toContainText('Paused.'); await shot(rebbi, '13-rebbi-paused');
  await expect(avi.locator('#msgText')).toHaveText('The mivtza is closed right now.', { timeout: 15_000 });
  await expect(rebbi.locator('.item')).toHaveCount(1); expect((await w.run(boy('s5', 'b4wt'), { action: 'mivtza' })).mivtza.id).toBe(id);
  await strip.getByRole('button', { name: 'Open it again' }).click(); await expect(strip).toContainText('Open for your class'); await avi.reload(); await expect(inside(avi).locator('#counts')).toHaveText('0 approved, 1 waiting, 0 sent back');
  await ctx.close(); await rebbi.context().close();
});

// The overlap check does not look inside an activity, so the two buttons have to stay off the whole frame.
test('the bug and idea buttons have their own strip: they never stand on the activity', async ({ browser }) => {
  await save();
  const ctx = await browser.newContext(), avi = await person(ctx, boy('s4', 'b4et')), pill = avi.locator('#b3-report-bug-root');
  await avi.goto(SITE + '/class-activities/mivtza.html'); await expect(inside(avi).locator('#counts')).toBeVisible(); await avi.addScriptTag({ url: '/report-bug.js' }); await expect(pill).toBeVisible({ timeout: 15_000 });
  for (const line of [false, true]) {
    // The boy's line at the bottom, the way activity-share.js draws it (left out of this test's pages).
    if (line) await avi.evaluate(() => { const s = document.createElement('style'); s.textContent = 'html{overflow:hidden!important;height:100%!important}body{height:calc(100% - 26px)!important;overflow:auto!important}'; document.head.appendChild(s); const n = document.createElement('div'); n.id = 'cpMirrorNote'; n.textContent = 'Your teacher or principal may view your SOLS Tools screen.'; n.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:2px;height:22px;width:396px;font:600 12px/22px sans-serif;pointer-events:none'; document.documentElement.appendChild(n); });
    for (const [width, height] of [[1366, 768], [1280, 620], [1024, 700], [900, 700], [1366, 768]]) {
      await avi.setViewportSize({ width, height });
      await expect.poll(() => avi.evaluate(() => { const p = document.querySelector('#b3-report-bug-root')!.getBoundingClientRect(), f = document.querySelector('main>iframe')!.getBoundingClientRect(); return p.width > 0 && (p.top >= f.bottom || p.bottom <= f.top) && f.height > innerHeight * .75; }), { timeout: 12_000, message: `${width}x${height}, line ${line}` }).toBe(true);
    }
  }
  await ctx.close();
});

test('a teacher does not get the owner settings, and an activity without Teacher approval has none', async ({ browser }) => {
  const mine = (await w.run(teacher('tB4'), { action: 'upload', name: 'Mine', classIds: ['b4et'], html: SAMPLE })).id, plain = (await w.run(owner, { action: 'upload', name: 'Plain', classIds: ['b4et'], html: '<!doctype html><p>game</p>' })).id;
  for (const [who, act] of [[teacher('tB4'), mine], [owner, plain]] as [any, string][]) {
    const ctx = await browser.newContext(), p = await person(ctx, who); await p.goto(SITE + '/class-activities/teacher.html');
    await p.locator(`#list .row[data-id="${act}"]`).getByRole('button', { name: 'More actions' }).click(); await expect(p.getByRole('menuitem', { name: 'Which classes' })).toBeVisible(); await expect(p.getByRole('menuitem', { name: 'Mivtza settings' })).toHaveCount(0);
    await ctx.close();
  }
});
