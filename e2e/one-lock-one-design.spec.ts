import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from './helpers/overlap-detector';

// "What's open, when" (one-lock.html), one design (owner, 25 Dec 2026): Right now + Weekly schedule. The real page and the server's real
// save code (one-lock-save-core.cjs) and rule (shared/one-lock.js), with a made-up class "Testing" kept in memory. No network.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { saveOneLock } = require('../backend/functions/one-lock-save-core.cjs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const L = require('../shared/one-lock.js');
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');

const ROOT = path.join(__dirname, '..'), BASE = 'http://one-lock.test', W = 'b3Games/workspaces/b3-2026';
const REC = `${W}/oneLock/testing`, SCHED = 'multiplayerCenter/workspaces/b3-2026/classes/testing/schedule';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const SHOTS = process.env.ONE_LOCK_SHOTS || '';
const shot = async (page: Page, name: string) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const at = (hm: string) => Date.parse(`2026-12-21T${hm}:00-05:00`);   // a Monday
const on = { on: true, at: 1, by: 'Rabbi Test' }, off = { on: false, at: 1, by: 'Rabbi Test' };

function world(now: number) {
  const day = { a: { start: '13:00', end: '14:00' }, b: { start: '14:20', end: '15:30' } };
  const data: any = {
    b3Games: { workspaces: { 'b3-2026': {
      teachers: { t1: { active: true, role: 'teacher', name: 'Rabbi Test', classIds: { testing: true } } },
      classes: { testing: { name: 'Testing', active: true, teacherIds: { t1: true }, members: { m1: { name: 'Avi Test', active: true }, m2: { name: 'Beni Test', active: true }, m3: { name: 'Chaim Test', active: true } } } },
      oneLock: { testing: {
        class: { every: { p1: { open: { tools: on } }, b1: { open: { recess: on }, items: { checkers: off } }, p2: { open: { tools: on, learning: on } } } },
        free: { every: { s1: { start: '08:00', end: '12:30', items: { homework: on } }, s2: { start: '17:00', end: '20:00', items: { homework: on } } }, off: { s1: { start: '10:00', end: '12:00', open: { recess: on } } } },
        changed: { at: 1, by: 'Rabbi Test' } } },
    } } },
    multiplayerCenter: { workspaces: { 'b3-2026': { classes: { testing: { schedule: { days: { mon: day, tue: day, wed: day, thu: day, fri: { a: { start: '10:00', end: '11:00' } } } } } } } } },
  };
  const get = (p: string) => { const v = p.split('/').reduce((o: any, k) => (o == null ? undefined : o[k]), data); return v === undefined ? null : JSON.parse(JSON.stringify(v)); };
  const set = (p: string, v: any) => { const k = p.split('/'), last = k.pop()!; const o = k.reduce((x: any, y) => (x[y] = x[y] || {}), data); if (v == null) delete o[last]; else o[last] = v; };
  const store = { get: async (p: string) => get(p), change: async (p: string, m: any) => { const out = m(get(p)) || {}; if (out.record !== undefined) set(p, out.record); return out; } };
  const clock = { now };
  const status = () => {
    const o = { emergency: false, classes: { testing: L.withTimes(get(REC), (get(SCHED) || {}).days || {}) } };
    const open = L.openItems(o, clock.now);
    return { on: true, emergency: false, open, closes: Object.fromEntries(open.map((i: string) => [i, i === 'class-pointer' ? 0 : L.closesAt(o, i, clock.now)])), next: 0, now: clock.now };
  };
  return { get, set, store, clock, status };
}
type World = ReturnType<typeof world>;

// A stand-in for the Firebase browser code: reads and listens through the test's memory.
const FIREBASE = `(function(){
  var ask=function(p,o){return fetch('/__db/'+p,o).then(function(r){return r.json()})};
  var snap=function(v){return {val:function(){return v},exists:function(){return v!=null}}};
  var watch=[];window.__poke=function(){return Promise.all(watch.map(function(w){return ask(w.p).then(function(v){w.f(snap(v))})}))};
  var ref=function(p){return {once:function(){return ask(p).then(snap)},on:function(e,f){watch.push({p:p,f:f});ask(p).then(function(v){f(snap(v))});return f},off:function(e,f){watch=watch.filter(function(w){return w.f!==f})},
    set:function(v){return ask(p,{method:'PUT',body:JSON.stringify(v)})},remove:function(){return ask(p,{method:'PUT',body:'null'})}}};
  var user={uid:'t1',email:'t1@example.test',emailVerified:true,getIdToken:function(){return Promise.resolve('t')},getIdTokenResult:function(){return Promise.resolve({claims:{}})}};
  var auth={currentUser:user,onAuthStateChanged:function(f){setTimeout(function(){f(user)},0);return function(){}}};
  window.firebase={apps:[],initializeApp:function(){this.apps.push(1)},database:function(){return {ref:ref}},auth:function(){return auth}};
})();`;

async function open(page: Page, w: World, query = '') {
  await page.clock.install({ time: w.clock.now });
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    const json = (v: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v), headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname.endsWith('/oneLockStatus')) return json(w.status());
    if (url.pathname.endsWith('/oneLockSave')) {
      try { return json(await saveOneLock(w.store, { uid: 't1', email: 't1@example.test', email_verified: true }, req.postDataJSON(), ++w.clock.now, { ownerOnly: false, ownerEmail: 'owner@example.test' })); }
      catch (e: any) { return json({ error: e.message }, e.code || 500); }
    }
    if (url.origin !== BASE) return route.abort();
    if (url.pathname.startsWith('/__db/')) { const p = decodeURIComponent(url.pathname.slice(6)); if (req.method() === 'PUT') w.set(p, req.postDataJSON()); return json(w.get(p)); }
    if (url.pathname.includes('/vendor/firebase/')) return route.fulfill({ contentType: 'text/javascript', body: url.pathname.includes('app-compat') ? FIREBASE : '' });
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await page.goto(`${BASE}/one-lock.html?class=testing${query}`);
}
const item = (page: Page, id: string) => page.locator(`#rows .item[data-item="${id}"]`);
const group = (page: Page, id: string) => page.locator(`#rows .grow[data-cat=${id}]`);
const now = (w: World) => Object.values(w.get(REC + '/now') || {}) as any[];
const fits = (page: Page) => page.evaluate(() => { const r = document.getElementById('rows')!; return { page: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth, rows: r.scrollHeight - r.clientHeight }; });

test.setTimeout(90_000);
test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); });

test('Right now: every tool with its state on one screen; one item closes without its group, the plan unchanged', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w);
  await expect(page.locator('#bannerTitle')).toHaveText('The site is OPEN for your boys right now');
  await expect(page.locator('#rows .item')).toHaveCount(L.CATEGORIES.reduce((n: number, c: any) => n + (require('../arcade-open-policy.js').ITEMS.filter((i: any) => L.categoryOf(i.id, null, null) === c.id).length), 0));
  await expect(group(page, 'tools')).toHaveAttribute('data-state', 'open');
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'closed');
  await expect(item(page, 'chazara')).toContainText('Open until 3:30 PM');
  await expect(item(page, 'checkers')).toContainText('Closed');
  expect(await fits(page)).toEqual({ page: 0, wide: 0, rows: 0 });
  await shot(page, '1-right-now');
  // A browser window on a 1366x768 laptop is shorter than the screen: every item still shows without scrolling.
  await page.setViewportSize({ width: 1366, height: 657 });
  expect(await fits(page)).toEqual({ page: 0, wide: 0, rows: 0 });
  await shot(page, '1b-right-now-short-window');
  await page.setViewportSize({ width: 1366, height: 768 });
  const plan = JSON.stringify(w.get(REC + '/class'));
  await page.getByRole('button', { name: 'Close Chazara', exact: false }).first().click();
  await expect(item(page, 'chazara')).toHaveAttribute('data-state', 'closed');
  await expect(group(page, 'tools')).toHaveAttribute('data-state', 'some');
  await expect(item(page, 'halacha')).toHaveAttribute('data-state', 'open');
  expect(now(w)).toMatchObject([{ who: 'class', items: { chazara: false }, until: at('15:30') }]);
  expect(JSON.stringify(w.get(REC + '/class'))).toBe(plan);
  // A partly open group still offers Open all, and Close all.
  await expect(page.getByRole('button', { name: 'Open all: Learning', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close all: Learning', exact: true })).toBeVisible();
  await shot(page, '2-one-item-closed');
  // End now = back to the schedule.
  await page.locator('#active').getByRole('button', { name: /^End now/ }).click();
  await expect(item(page, 'chazara')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('#active')).toContainText('The weekly schedule decides');
});

test('for how long, choose several, a whole group, everything; whole-class opens end early', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w);
  await page.getByRole('button', { name: '10 min', exact: true }).click();
  await page.getByRole('button', { name: 'Open all: Recess games', exact: true }).click();
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'open');
  expect(now(w)[0].until - now(w)[0].at).toBe(600000);
  await expect(page.locator('#nowLong .toEnd')).toHaveAttribute('aria-pressed', 'true');   // back to the usual choice
  await page.locator('#active').getByRole('button', { name: 'End now: Recess games, whole class' }).click();
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'closed');
  await page.getByRole('button', { name: 'Choose several' }).click();
  await item(page, 'checkers').click(); await item(page, 'ludo').click();
  await expect(page.locator('#nowAll')).toContainText('2 chosen');
  await shot(page, '3-choose-several');
  await page.getByRole('button', { name: 'Open the chosen items' }).click();
  await expect(item(page, 'ludo')).toHaveAttribute('data-state', 'open');
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'some');
  expect(now(w)[0].items).toEqual({ checkers: true, ludo: true });
  await page.getByRole('button', { name: 'Close everything' }).click();
  await expect(page.locator('#bannerTitle')).toHaveText('The site is CLOSED for your boys right now');
  await page.getByRole('button', { name: 'Open everything' }).click();
  await expect(page.locator('#rows .item[data-state=open]')).toHaveCount(await page.locator('#rows .item').count());
  await shot(page, '4-everything-open');
});

test('some boys: open and close for them; a later whole-class tap wins, and the page says so', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w);
  await page.getByRole('button', { name: 'Some boys…' }).click();
  await expect(page.getByRole('button', { name: 'Open Checkers' })).toBeDisabled();
  await page.locator('#nowBoys').getByRole('button', { name: 'Avi Test' }).click();
  await page.getByRole('button', { name: 'Open Checkers' }).click();
  await expect(item(page, 'checkers')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('#status')).toHaveText('Checkers is open for Avi Test until 3:30 PM.');
  await page.locator('#nowBoys').getByRole('button', { name: 'Beni Test' }).click();
  await expect(item(page, 'checkers')).toHaveAttribute('data-state', 'some');
  await shot(page, '5-some-boys');
  await page.getByRole('button', { name: 'The whole class' }).click();
  await expect(item(page, 'checkers')).toHaveAttribute('data-state', 'closed');
  await page.getByRole('button', { name: 'Close everything' }).click();
  await expect(page.locator('#active .by[data-who=boys]')).toContainText('replaced by a newer whole-class tap');
  await shot(page, '6-newest-tap-wins');
});

test('closing a group during a break asks first; one item closes at once', async ({ page }) => {
  const w = world(at('14:05'));
  await open(page, w);
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'some');   // Checkers is closed in the plan
  await page.getByRole('button', { name: 'Close all: Recess games' }).click();
  await expect(page.locator('#confirm')).toContainText('It is break until 2:20 PM. Close Recess games now?');
  await shot(page, '7-break-asks');
  await page.getByRole('button', { name: 'Keep it open' }).click();
  expect(now(w)).toEqual([]);
  await page.getByRole('button', { name: 'Close Ludo' }).click();
  await expect(item(page, 'ludo')).toHaveAttribute('data-state', 'closed');
  await page.getByRole('button', { name: 'Close all: Recess games' }).click();
  await page.getByRole('button', { name: 'Close it now' }).click();
  await expect(group(page, 'recess')).toHaveAttribute('data-state', 'closed');
});

const block = (page: Page, col: string, id: string) => page.locator(`#pane .col[data-sec=${col}] .block[data-id=${id}]`);
const weekly = async (page: Page) => { await page.getByRole('link', { name: 'Weekly schedule' }).click(); await expect(page.locator('#pane .col')).toHaveCount(3); await expect(page.locator('#pane .block').first()).toBeVisible(); };

test('Weekly schedule: a timetable from morning to night, in words, with the block running now apart from what was done by hand', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w);
  await page.getByRole('button', { name: 'Close Chazara', exact: false }).first().click();
  await expect(item(page, 'chazara')).toHaveAttribute('data-state', 'closed');
  await weekly(page);
  await expect(page.locator('#pane .colhead h2')).toHaveText(['School days', 'Friday', 'Days off']);
  // In order of the clock, each with its name and time.
  await expect(page.locator('#pane .col[data-sec=every] .block .top b')).toHaveText(['Before school', 'Class time 1', 'Recess', 'Class time 2', 'After school']);
  await expect(page.locator('#pane .col[data-sec=every] .block .time')).toHaveText(['8:00 am – 12:30 pm', '1:00 pm – 2:00 pm', '2:00 pm – 2:20 pm', '2:20 pm – 3:30 pm', '5:00 pm – 8:00 pm']);
  await expect(block(page, 'every', 'p2').locator('.says.open')).toHaveText('Open: Learning, Learning games');
  await expect(block(page, 'every', 'p2').locator('.says.closed')).toHaveText('Closed: Davening, Recess games');
  await expect(block(page, 'every', 'b1').locator('.says.open')).toHaveText('Open: Recess games (not Checkers)');
  await expect(block(page, 'every', 's2').locator('.says.open')).toHaveText('Open: Homework');
  await expect(block(page, 'every', 's2').locator('.says.closed')).toHaveText('Closed: Davening, the rest of Learning, Learning games, Recess games');
  // Friday meets 10-11: the 8:00-12:30 time counts before and after it, and it follows the school days' choices.
  await expect(page.locator('#pane .col[data-sec=fri] .block .top b')).toHaveText(['Before and after school', 'Class time 1', 'After school']);
  await expect(block(page, 'fri', 's1')).toContainText('From 10:00 am to 11:00 am the class times decide.');
  await expect(block(page, 'off', 's1').locator('.says.open')).toHaveText('Open: Recess games');
  // The schedule's own block is marked; the hand change is said apart and does not change the block's words.
  await expect(page.locator('#pane .block[data-now=true]')).toHaveCount(1);
  await expect(block(page, 'every', 'p2')).toHaveAttribute('data-now', 'true');
  await expect(page.locator('#schedNow')).toHaveText('🗓 On the schedule now: Class time 2, 2:20 pm – 3:30 pm');
  await expect(page.locator('#handNow')).toContainText('Changed by hand, for now only: Chazara Chart closed until 3:30 PM');
  expect((await fits(page)).page).toBe(0);
  expect(await page.locator('#pane').evaluate(p => p.scrollHeight - p.clientHeight)).toBeLessThanOrEqual(0);
  await shot(page, '8-weekly-schedule');
  await page.locator('#backLink').click();
  await expect(page.locator('#rows .grow')).toHaveCount(4);
});

test('Weekly schedule: Edit opens or closes groups and single tools; only that is saved, in the same shape as before', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w, '&page=plan');
  await expect(page.locator('#pane .block').first()).toBeVisible();
  const before = w.get(REC), times = JSON.stringify(w.get(SCHED));
  await block(page, 'every', 'b1').getByRole('button', { name: /^Edit/ }).click();
  await expect(page.locator('#exTitle')).toHaveText('School days · Recess, 2:00 pm – 2:20 pm');
  const chip = (id: string) => page.locator(`#exBody .chip[data-item="${id}"]`);
  await expect(chip('checkers')).toHaveText(/✕ Checkers.*only this is closed/);
  await expect(chip('ludo')).toHaveAttribute('data-state', 'on');
  await shot(page, '9-edit-a-block');
  await chip('ludo').click();
  await expect(chip('ludo')).toContainText('only this is closed');
  await chip('checkers').click();   // back with its group
  await expect(chip('checkers')).toHaveAttribute('data-own', 'false');
  await page.getByRole('button', { name: 'Davening: Open' }).click();
  await page.locator('#exDone').click();
  await expect(block(page, 'every', 'b1').locator('.says.open')).toHaveText('Open: Davening, Recess games (not Ludo)');
  await expect(page.locator('#unsaved')).toBeVisible();
  expect(w.get(REC)).toEqual(before);   // nothing is saved before Save
  await page.locator('#save').click();
  await expect(page.locator('#status')).toHaveText(/^Saved\./);
  const after = w.get(REC);
  expect(after.class.every.b1.open.davening.on).toBe(true);
  expect(after.class.every.b1.items.ludo.on).toBe(false);
  expect(after.class.every.b1.items.checkers).toBeUndefined();
  expect(after.class.every.p1).toEqual(before.class.every.p1); expect(after.class.every.p2).toEqual(before.class.every.p2);
  expect(after.free).toEqual(before.free); expect(after.class.fri).toBeUndefined();
  expect(JSON.stringify(w.get(SCHED))).toBe(times);
});

test('Weekly schedule: times change and new times are added in the same window; Friday can get its own choices', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w, '&page=plan');
  await expect(page.locator('#pane .block').first()).toBeVisible();
  await page.getByRole('button', { name: 'School days: add a class time' }).click();
  await expect(page.locator('#exTitle')).toHaveText('School days · Class time 3, 3:40 pm – 4:25 pm');
  await page.getByLabel('School days: Class time 3 ends').fill('16:30');
  await page.getByRole('button', { name: 'Learning: Open', exact: true }).click();
  await page.locator('#exDone').click();
  await expect(page.locator('#pane .col[data-sec=every] .block .top b')).toHaveText(['Before school', 'Class time 1', 'Recess', 'Class time 2', 'Recess', 'Class time 3', 'After school']);
  await block(page, 'fri', 'p1').getByRole('button', { name: /^Edit/ }).click();
  await expect(page.locator('#exBody')).toContainText('Friday opens the same as the school days.');
  await page.getByRole('button', { name: 'Give Friday its own choices' }).click();
  await page.getByRole('button', { name: 'Recess games: Open' }).click();
  await shot(page, '10-edit-friday');
  await page.locator('#exDone').click();
  await page.locator('#save').click();
  await expect(page.locator('#status')).toHaveText(/^Saved\./);
  expect(Object.values(w.get(SCHED).days.mon)).toEqual([{ start: '13:00', end: '14:00' }, { start: '14:20', end: '15:30' }, { start: '15:40', end: '16:30' }]);
  expect(Object.values(w.get(SCHED).days.fri)).toEqual([{ start: '10:00', end: '11:00' }]);
  const rec = w.get(REC);
  expect(Object.keys(rec.class.every.p3.open)).toEqual(['tools']);
  expect(Object.keys(rec.class.fri.p1.open).sort()).toEqual(['recess', 'tools']);
});

test('nothing overlaps at any window size, on both parts, with boys chosen and things done by hand', async ({ page }) => {
  const w = world(at('14:30'));
  await open(page, w);
  await page.getByRole('button', { name: 'Some boys…' }).click();
  await page.locator('#nowBoys').getByRole('button', { name: 'Avi Test' }).click();
  await page.getByRole('button', { name: 'Open Checkers' }).click();
  await expect(item(page, 'checkers')).toHaveAttribute('data-state', 'open');
  expect(await overlapsAtEverySize(page)).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 768 });
  await weekly(page);
  expect(await overlapsAtEverySize(page)).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 768 });
  await block(page, 'every', 'b1').getByRole('button', { name: /^Edit/ }).click();
  await expect(page.locator('#exBody .chip').first()).toBeVisible();
  // The window is a real dialog over the page: only what is inside it counts.
  const inside = await page.locator('#exBody').evaluate(b => { const c = Array.from(b.querySelectorAll('button')).map(x => x.getBoundingClientRect()); return c.some((p, i) => c.some((q, j) => j > i && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1)); });
  expect(inside).toBe(false);
});
