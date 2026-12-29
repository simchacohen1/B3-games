import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { overlapsAtEverySize } from './helpers/overlap-detector';

// My Files has its own lock (issue 1586), and a worksheet the teacher sent still opens, on a page of its own, while it is closed.
// The real pages, the real lock rules (one-lock-server.cjs) and the real worksheet server code (class-worksheets-core.cjs), with
// made-up boys and classes kept in memory. No network, no real data.
/* eslint-disable @typescript-eslint/no-require-imports */
const lockServer = require('../backend/functions/one-lock-server.cjs');
const L = require('../shared/one-lock.js');
const sheetsCore = require('../backend/functions/class-worksheets-core.cjs');
const Fields = require('../class-pointer-prototype/worksheet-fields-core.js');
/* eslint-enable @typescript-eslint/no-require-imports */
test.skip(({ browserName }) => browserName !== 'chromium', 'One browser is enough');
test.setTimeout(120_000);

const ROOT = path.join(__dirname, '..'), BASE = 'http://my-files.test', WS = 'b3-2026', W = `b3Games/workspaces/${WS}`;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SHOTS = process.env.MY_FILES_SHOTS || '';
const shot = async (page: Page, name: string) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

// A one-page PDF with one box to type in.
const PDF: Uint8Array = Fields.writeFields(new Uint8Array(Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<<>>>>endobj
4 0 obj<</Length 21>>stream
0 0 1 RG 20 20 m S
endstream endobj
trailer<</Root 1 0 R>>
%%EOF
`)), [{ id: 'q1', page: 1, type: 'text', x: 0.1, y: 0.2, w: 0.6, h: 0.12, label: 'Name' }]);

type Stored = { bytes: Buffer; type: string; custom: Record<string, string>; updated: string };
const USERS: Record<string, any> = {
  s1: { uid: 'u1', b3StudentRole: 'student', b3StudentId: 's1', b3ClassId: 'testing' },
  s2: { uid: 'u2', b3StudentRole: 'student', b3StudentId: 's2', b3ClassId: 'testing' },
  t1: { uid: 't1', teacher: true, firebase: { sign_in_provider: 'google.com' } },
};
const mark = { on: true, at: 5, by: 'Rabbi Test' };

function world() {
  const cls = (name: string, boys: string[]) => ({ name, active: true, teacherIds: { t1: true }, toolGrants: { 'class-pointer': true }, members: Object.fromEntries(boys.map(b => [b, { name: b, active: true }])) });
  const inClass = (...ids: string[]) => Object.fromEntries(ids.map(id => [id, { workspaceId: WS, classId: id, active: true }]));
  const data: any = {
    b3Games: {
      students: { s1: { profile: { name: 'Avi Test', active: true }, memberships: inClass('testing') }, s2: { profile: { name: 'Beni Test', active: true }, memberships: inClass('testing') } },
      workspaces: { [WS]: { teachers: { t1: { active: true, role: 'teacher', name: 'Rabbi Test', classIds: { testing: true } } }, classes: { testing: cls('Testing', ['s1', 's2']), testingtwo: cls('Testing Two', ['s1']) }, oneLock: {} } },
    },
    multiplayerCenter: { workspaces: { [WS]: { classes: {} } } },
  };
  const get = (p: string) => { const v = p.split('/').filter(Boolean).reduce((o: any, k) => (o == null ? undefined : o[k]), data); return v === undefined ? null : JSON.parse(JSON.stringify(v)); };
  const set = (p: string, v: any) => { const k = p.split('/').filter(Boolean), last = k.pop()!; const o = k.reduce((x: any, y) => (x[y] = x[y] || {}), data); if (v == null) delete o[last]; else o[last] = v; };
  const files = new Map<string, Stored>();
  const put = (name: string, bytes: Uint8Array | string, type: string, custom: Record<string, string>) => files.set(name, { bytes: Buffer.from(bytes as any), type, custom, updated: new Date().toISOString() });
  const bucket = {
    async getFiles({ prefix }: any) { return [[...files.entries()].filter(([n]) => n.startsWith(prefix)).map(([name, f]) => ({ name, metadata: { size: String(f.bytes.length), updated: f.updated, metadata: f.custom } }))]; },
    file(name: string) { return { async exists() { return [files.has(name)]; }, async delete() { files.delete(name); }, async getSignedUrl() { return ['https://signed.test/' + name]; } }; },
  };
  // One boy's saved board, another boy's, and three worksheets: two sent to his class, one to a class he does not learn in now.
  const board = JSON.stringify({ version: 1, kind: 'student-board', strokes: [] });
  put('studentFiles/testing/s1/boardone.json', board, 'application/json', { displayName: 'My own board', kind: 'whiteboard', savedAt: '1' });
  put('studentFiles/testing/s1/ownpdf.pdf', PDF, 'application/pdf', { displayName: 'My own PDF', kind: 'pdf', savedAt: '1' });
  put('studentFiles/testing/s2/boardtwo.json', board, 'application/json', { displayName: 'Beni board', kind: 'whiteboard', savedAt: '1' });
  put('classWorksheets/testing/sheeta.pdf', PDF, 'application/pdf', { displayName: 'Chumash sheet', sentAt: '20' });
  put('classWorksheets/testing/sheetb.pdf', PDF, 'application/pdf', { displayName: 'Mishnah sheet', sentAt: '10' });
  put('classWorksheets/testingtwo/sheetz.pdf', PDF, 'application/pdf', { displayName: 'Other class sheet', sentAt: '10' });
  const flags = { oneLock: true, failSaves: false };
  const reads: string[] = [];
  let changes = 1;
  // What the teacher chose. every + off = every day of the week, any hour (free time).
  const choose = (classId: string, items: Record<string, boolean>) => {
    const s1 = { start: '00:00', end: '24:00', items: Object.fromEntries(Object.entries(items).map(([id, on]) => [id, { ...mark, on, at: ++changes }])) };
    set(`${W}/oneLock/${classId}`, { free: { every: { s1 }, off: { s1 } }, changed: { at: ++changes, by: 'Rabbi Test' } });
  };
  const inClassNow = (classId: string) => set(`multiplayerCenter/workspaces/${WS}/classes/${classId}/schedule`, { days: Object.fromEntries(L.DAYS.map((d: string) => [d, { a: { start: '00:00', end: '23:59' } }])) });
  const classTime = (classId: string, items: Record<string, boolean>) => {
    const p1 = { items: Object.fromEntries(Object.entries(items).map(([id, on]) => [id, { ...mark, on, at: ++changes }])) };
    set(`${W}/oneLock/${classId}`, { class: { every: { p1 }, sat: { p1 }, sun: { p1 } }, changed: { at: ++changes, by: 'Rabbi Test' } });
  };
  const status = async (who: any) => {
    const now = Date.now();
    if (!flags.oneLock) return { on: false, now };
    if (!who?.b3StudentId) return { on: true, open: [], closes: {}, next: 0, classIds: [], now };
    const o = await lockServer.boyLens({ get: async (p: string) => get(p) }, { workspaceId: WS, studentId: who.b3StudentId, classId: who.b3ClassId });
    return { on: true, emergency: o.emergency, open: L.openItems(o, now), closes: {}, next: 0, classIds: Object.keys(o.classes), now };
  };
  const mine = (part: string, who = 's1') => [...files.keys()].filter(n => n.startsWith(`studentFiles/testing/${who}/`) && n.includes(part)).sort();
  const filled = () => [...files.entries()].filter(([n, f]) => n.startsWith('studentFiles/testing/s1/') && n.endsWith('.json') && f.custom.worksheet === '1').map(([, f]) => JSON.parse(f.bytes.toString()));
  return { get, set, files, bucket, flags, reads, choose, classTime, inClassNow, status, mine, filled };
}
type World = ReturnType<typeof world>;

// A stand-in for the Firebase browser code: database, sign-in and storage, all answered by the test's memory.
const FIREBASE = (who: string, claims: any) => `(function(){
  if(window.firebase)return;
  var H=function(o){return Object.assign({'Content-Type':'application/json',Authorization:'Bearer ${who}'},o||{})};
  var ask=function(p,o){return fetch('/__db/'+p,o).then(function(r){return r.json()})};
  var snap=function(v,k){return {key:k||null,val:function(){return v},exists:function(){return v!=null},forEach:function(f){Object.keys(v||{}).forEach(function(x){f(snap(v[x],x))})},child:function(c){return snap(v==null?null:v[c],c)}}};
  var watch=[];window.__poke=function(){return Promise.all(watch.map(function(w){return ask(w.p).then(function(v){w.f(snap(v))})}))};
  var ref=function(p){p=String(p||'').replace(/^\\/+/,'');var r={key:p.split('/').pop(),
    once:function(){return ask(p).then(snap)},on:function(e,f){if(p.indexOf('.info')===0||e!=='value')return f;watch.push({p:p,f:f});ask(p).then(function(v){f(snap(v))});return f},
    off:function(e,f){watch=watch.filter(function(w){return !(w.p===p&&(!f||w.f===f))})},child:function(c){return ref(p+'/'+c)},
    set:function(){return Promise.resolve()},update:function(){return Promise.resolve()},remove:function(){return Promise.resolve()},transaction:function(){return Promise.resolve({committed:false})},
    push:function(){return ref(p+'/x')},onDisconnect:function(){return {set:function(){return Promise.resolve()},remove:function(){return Promise.resolve()},cancel:function(){return Promise.resolve()}}}};
    ['orderByChild','orderByKey','orderByValue','limitToLast','limitToFirst','equalTo','startAt','endAt'].forEach(function(m){r[m]=function(){return r}});return r};
  var claims=${JSON.stringify(claims)};
  var user=claims?{uid:claims.uid,email:null,isAnonymous:false,getIdToken:function(){return Promise.resolve('${who}')},getIdTokenResult:function(){return Promise.resolve({token:'${who}',claims:claims})}}:null;
  var auth={currentUser:user,authStateReady:function(){return Promise.resolve()},onAuthStateChanged:function(f){setTimeout(function(){f(user)},0);return function(){}},signOut:function(){return Promise.resolve()}};
  var st=function(op,body){return fetch('/__st/'+op,{method:'POST',headers:H(),body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw Object.assign(Error(j.code),{code:j.code});return j})})};
  var b64=function(blob){return new Promise(function(done){var f=new FileReader();f.onload=function(){done(String(f.result).split(',')[1]||'')};f.readAsDataURL(blob)})};
  var file=function(p){p=p.replace(/\\/+$/,'');return {fullPath:p,name:p.split('/').pop(),bucket:'test',child:function(c){return file(p+'/'+c)},
    listAll:function(){return st('list',{prefix:p+'/'}).then(function(l){return {items:l.map(file),prefixes:[]}})},
    getMetadata:function(){return st('meta',{name:p})},updateMetadata:function(m){return st('update',{name:p,custom:m.customMetadata||{}})},delete:function(){return st('delete',{name:p})},
    put:function(blob,meta){var done=b64(blob).then(function(b){return st('put',{name:p,b64:b,type:meta.contentType,custom:meta.customMetadata||{}})});
      done.on=function(e,step,bad,ok){done.then(function(){ok()},bad)};return done}}};
  var app={options:{databaseURL:'https://my-files-test.firebaseio.com'}};
  window.firebase={SDK_VERSION:'12.15.0',apps:[],app:function(){return app},initializeApp:function(){this.apps.push(app);return app},database:function(){return {ref:ref}},auth:function(){return auth},storage:function(){return {ref:file}}};
  window.firebase.database.ServerValue={TIMESTAMP:0};
})();`;
const SITE_SETTINGS = (who: string) => `window.B3SiteSettings={onAuthStateChanged:function(f){var t='${who}'==='t1';setTimeout(function(){f(firebase.auth().currentUser,t,t?{authorized:true,role:'teacher',classIds:['testing']}:null)},0);return function(){}}};`;
// Not part of this test: they add their own bars, sounds and lessons to a page.
const LEFT_OUT = /\/(activity-share|audio-mode|usage-log|class-timer-student|follow-teacher\/(core|student)|multiplayer\/invites)\.js$/;

async function open(page: Page, w: World, url: string, who = 's1') {
  const claims = USERS[who] || null;
  await page.addInitScript(([id, cls]) => {
    (window as any).EventSource = undefined;
    if (id && !sessionStorage.getItem('b3Games_studentId')) { sessionStorage.setItem('b3Games_studentId', id); sessionStorage.setItem('b3Games_studentClass', cls); sessionStorage.setItem('b3Games_studentName', 'Test boy'); }
  }, [claims?.b3StudentId || '', claims?.b3ClassId || '']);
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url()), name = decodeURIComponent(u.pathname);
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', Date: new Date().toUTCString() };
    const json = (v: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v), headers });
    if (req.method() === 'OPTIONS') return json({});
    // Only his own folder, as the Storage rules say.
    const own = (n: string) => !!claims?.b3StudentId && n.startsWith(`studentFiles/${claims.b3ClassId}/${claims.b3StudentId}/`);
    if (u.hostname.endsWith('firebaseio.com')) return json(w.get(name.replace(/\.json$/, '')));
    if (name.endsWith('/oneLockStatus')) return json(await w.status(claims));
    if (name.endsWith('/classWorksheets')) {
      try { return json(await sheetsCore.handle({ body: req.postDataJSON(), identity: claims, get: async (p: string) => w.get(p), bucket: w.bucket, ownerEmail: '', stagingPassword: false })); }
      catch (e: any) { return json({ error: e.message }, e.code || 500); }
    }
    if (u.hostname === 'signed.test') { const f = w.files.get(name.slice(1)); return f ? route.fulfill({ contentType: 'application/pdf', body: f.bytes, headers }) : json({}, 404); }
    if (u.hostname === 'firebasestorage.googleapis.com') {
      const n = decodeURIComponent(u.pathname.split('/o/')[1] || ''), f = w.files.get(n); w.reads.push(n);
      return !own(n) ? json({}, 403) : f ? route.fulfill({ contentType: f.type, body: f.bytes, headers }) : json({}, 404);
    }
    if (u.origin !== BASE) return route.abort();
    if (name.startsWith('/__db/')) return json(w.get(name.slice(6)));
    if (name.startsWith('/__st/')) {
      const b = req.postDataJSON(), op = name.slice(6), n = b.name || b.prefix;
      w.reads.push(op + ' ' + n);
      if (!own(n)) return json({ code: 'storage/unauthorized' }, 403);
      if (op === 'list') return json([...w.files.keys()].filter(k => k.startsWith(n)));
      if (op === 'put') { if (w.flags.failSaves) return json({ code: 'storage/retry-limit-exceeded' }, 503); w.files.set(n, { bytes: Buffer.from(b.b64, 'base64'), type: b.type, custom: b.custom, updated: new Date().toISOString() }); return json({}); }
      const f = w.files.get(n); if (!f) return json({ code: 'storage/object-not-found' }, 404);
      if (op === 'delete') { w.files.delete(n); return json({}); }
      if (op === 'update') f.custom = b.custom;
      return json({ name: n.split('/').pop(), fullPath: n, size: f.bytes.length, contentType: f.type, updated: f.updated, timeCreated: f.updated, customMetadata: f.custom });
    }
    if (name === '/index.html') return route.fulfill({ contentType: 'text/html', body: '<title>Home stand-in</title><p id="homeStandIn">Home</p>' });
    if (name.includes('/vendor/firebase/')) return route.fulfill({ contentType: 'text/javascript', body: name.includes('app-compat') ? FIREBASE(who, claims) : '' });
    if (name === '/site-settings.js') return route.fulfill({ contentType: 'text/javascript', body: SITE_SETTINGS(who) });
    if (LEFT_OUT.test(name)) return route.fulfill({ contentType: 'text/javascript', body: '' });
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file), headers });
  });
  await page.goto(`${BASE}/class-pointer-prototype/${url}`);
}
const poke = (page: Page) => page.evaluate(() => (window as any).__poke());
const cover = (page: Page) => page.locator('#b3-gate-overlay, #b3StudentLockCover').filter({ visible: true }).first();
const rows = (page: Page) => page.locator('#filesList .mf-item');
const box = (page: Page) => page.locator('.ftt-ws-layer textarea, .ftt-ws-layer input').first();
const cameBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); page.on('dialog', d => d.accept()); });

test('closed: the direct address shows nothing of his, also with a made-up class in it; the sent worksheets still open', async ({ page }) => {
  const w = world();
  for (const address of ['my-files.html', 'my-files.html?liveClass=testingtwo', 'my-files.html?liveClass=made-up']) {
    if (address === 'my-files.html') await open(page, w, address); else await page.goto(`${BASE}/class-pointer-prototype/${address}`);
    await expect(cover(page)).toContainText('closed right now', { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(rows(page)).toHaveCount(0);
  }
  expect(w.reads).toEqual([]);   // his files were not even asked for
  await shot(page, '1-my-files-closed');
  await page.goto(`${BASE}/class-pointer-prototype/worksheet.html`);
  await expect(rows(page)).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('#filesList')).toContainText('Chumash sheet');
  await expect(page.locator('body')).not.toContainText('My own board');
  await expect(page.locator('body')).not.toContainText('My own PDF');
  await expect(page.locator('body')).not.toContainText('Other class sheet');
  // No way from here to the library, a new PDF or a free whiteboard. (Opened by itself: after My Files, Back is a link to that closed page.)
  const fresh = await page.context().newPage(); await open(fresh, w, 'worksheet.html'); await expect(rows(fresh)).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('main button')).toHaveText(['Open', 'Open']);
  await expect(fresh.locator('input[type=file], a[href*="my-files"], a[href*="classroom"], a[href*="whiteboard"]')).toHaveCount(0);
  expect(await overlapsAtEverySize(page)).toEqual([]);
  await shot(page, '2-my-worksheets');
});

test('open, then closed while he is in it: the list goes away at once and every file is still there', async ({ page }) => {
  const w = world(); w.choose('testing', { 'my-files': true });
  await open(page, w, 'my-files.html');
  await expect(page.locator('#filesList')).toContainText('My own board', { timeout: 30_000 });
  await expect(page.locator('#filesList')).not.toContainText('Beni board');
  const before = [...w.files.keys()].sort();
  await page.locator('#newFolder').click();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  w.choose('testing', { 'my-files': false }); await poke(page);
  await expect(cover(page)).toContainText('closed right now', { timeout: 20_000 });
  await expect(page.locator('dialog[open]')).toHaveCount(0);   // a window would lie above the cover
  await expect(rows(page)).toHaveCount(0);
  expect([...w.files.keys()].sort()).toEqual(before);
  w.choose('testing', { 'my-files': true }); await poke(page);
  await expect(page.locator('#filesList')).toContainText('My own board', { timeout: 20_000 });
});

test('a worksheet: fill it in, it saves; only a sheet that was sent to his class opens by its address', async ({ page }) => {
  const w = world();
  await open(page, w, 'worksheet.html?sheet=sheeta');
  await expect(box(page)).toBeVisible({ timeout: 40_000 });
  await box(page).fill('shalom one');
  await expect.poll(() => JSON.stringify(w.filled()), { timeout: 30_000 }).toContain('shalom one');
  await shot(page, '3-worksheet-open');
  await page.locator('#viewerBack').click();
  await expect(page.locator('#viewer')).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
  for (const id of ['sheetz', 'boardone', 'ownpdf', 'made-up']) {
    await page.goto(`${BASE}/class-pointer-prototype/worksheet.html?sheet=${id}`);
    await expect(page.locator('#filesStatus')).toContainText('did not send this worksheet', { timeout: 30_000 });
    await expect(page.locator('#viewer')).toBeHidden();
  }
});

test('a PDF of his own that says it is a worksheet does not show his PDF: the page shows the teacher\'s', async ({ page }) => {
  const w = world(), own = w.files.get('studentFiles/testing/s1/ownpdf.pdf')!;
  own.custom = { ...own.custom, sheetId: 'sheeta' };
  await open(page, w, 'worksheet.html?sheet=sheeta');
  await expect(box(page)).toBeVisible({ timeout: 40_000 });
  expect(w.reads.filter(r => r.endsWith('.pdf') && !/^(put|meta|update|list) /.test(r))).toEqual([]);
});

test('My Files closed while he fills in a worksheet there: the answer boxes go at once and his words are saved', async ({ page }) => {
  const w = world(); w.choose('testing', { 'my-files': true });
  await open(page, w, 'my-files.html');
  await page.locator('#filesList .mf-item', { hasText: 'Chumash sheet' }).getByRole('button', { name: 'Open', exact: true }).click({ timeout: 30_000 });
  await expect(box(page)).toBeVisible({ timeout: 40_000 });
  await box(page).fill('my answer');
  w.choose('testing', { 'my-files': false }); await poke(page);
  await expect(cover(page)).toContainText('closed right now', { timeout: 20_000 });
  await expect(page.locator('.ftt-ws-layer')).toHaveCount(0);
  await expect(page.locator('#fttAnnotate .fa-bar').filter({ visible: true })).toHaveCount(0);
  await expect.poll(() => JSON.stringify(w.filled()), { timeout: 30_000 }).toContain('my answer');
  await expect(page.locator('#viewer')).toBeHidden();
  await shot(page, '4-closed-while-filling');
  // The same worksheet, with his words, on the worksheets page.
  await page.goto(`${BASE}/class-pointer-prototype/worksheet.html?sheet=sheeta`);
  await expect(box(page)).toHaveValue('my answer', { timeout: 40_000 });
});

test('closed while saving does not work: his words are kept and saved when it works again', async ({ page }) => {
  const w = world(); w.choose('testing', { 'my-files': true });
  await open(page, w, 'my-files.html');
  await page.locator('#filesList .mf-item', { hasText: 'Chumash sheet' }).getByRole('button', { name: 'Open', exact: true }).click({ timeout: 30_000 });
  await expect(box(page)).toBeVisible({ timeout: 40_000 });
  w.flags.failSaves = true;
  await box(page).fill('kept words');
  w.choose('testing', { 'my-files': false }); await poke(page);
  await expect(cover(page)).toContainText('closed right now', { timeout: 20_000 });
  await expect(page.locator('.ftt-ws-layer')).toHaveCount(0);
  await page.waitForTimeout(3000);
  expect(w.filled()).toEqual([]);
  w.flags.failSaves = false;
  await expect.poll(() => JSON.stringify(w.filled()), { timeout: 30_000 }).toContain('kept words');
  await expect(page.locator('#viewer')).toBeHidden();
});

test('the teacher takes the worksheet back while it is open: saved, closed, and his work is not deleted', async ({ page }) => {
  const w = world();
  await open(page, w, 'worksheet.html?sheet=sheeta');
  await expect(box(page)).toBeVisible({ timeout: 40_000 });
  await box(page).fill('before taken back');
  w.files.delete('classWorksheets/testing/sheeta.pdf');
  await cameBack(page);
  await expect(page.locator('#viewer')).toBeHidden({ timeout: 40_000 });
  await expect(page.locator('#filesList')).not.toContainText('Chumash sheet');
  await expect(page.locator('#filesStatus')).toContainText('took it back');
  await expect(rows(page)).toHaveCount(1);
  expect(JSON.stringify(w.filled())).toContain('before taken back');
});

test('two classes: the class that is in class time decides, also when the other one opened My Files', async ({ page }) => {
  const w = world();
  w.set('b3Games/students/s1/memberships/testingtwo', { workspaceId: WS, classId: 'testingtwo', active: true });
  w.choose('testing', { 'my-files': true }); w.inClassNow('testingtwo');
  await open(page, w, 'my-files.html?liveClass=testing');
  await expect(cover(page)).toContainText('closed right now', { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(0);
  w.classTime('testingtwo', { 'my-files': true }); await poke(page);
  await expect(page.locator('#filesList')).toContainText('My own board', { timeout: 40_000 });
});

test('the old locks (owner\'s switch off): closed until the teacher opens it, apart from Class Pointer', async ({ page }) => {
  const w = world(); w.flags.oneLock = false;
  const access = `multiplayerCenter/workspaces/${WS}/classes/testing/itemAccess/defaultOn`;
  w.set(access, { 'class-pointer': true });
  await open(page, w, 'my-files.html');
  await expect(cover(page)).toContainText('Closed right now', { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(0);
  await page.goto(`${BASE}/class-pointer-prototype/worksheet.html`);
  await expect(rows(page)).toHaveCount(2, { timeout: 30_000 });
  // Only My Files open: his files, but the worksheets page goes with Class Pointer.
  w.set(access, { 'my-files': true });
  await page.goto(`${BASE}/class-pointer-prototype/my-files.html`);
  await expect(page.locator('#filesList')).toContainText('My own board', { timeout: 30_000 });
  await page.goto(`${BASE}/class-pointer-prototype/worksheet.html`);
  await expect(cover(page)).toContainText('Closed right now', { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(0);
});

test('the emergency lock closes My Files; the worksheets follow Class Pointer', async ({ page }) => {
  const w = world(); w.choose('testing', { 'my-files': true }); w.set('b3Games/siteSettings/siteEnabled', false);
  await open(page, w, 'my-files.html');
  await expect(cover(page)).toContainText('Everything is closed', { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(0);
  await page.goto(`${BASE}/class-pointer-prototype/worksheet.html`);
  await expect(rows(page)).toHaveCount(2, { timeout: 30_000 });
});

test('roles: another boy sees only his own, a boy not in the class sees nothing, a visitor is sent to sign in, a teacher sees no boy\'s files', async ({ browser }) => {
  const w = world(); w.choose('testing', { 'my-files': true });
  const as = async (who: string, url: string) => { const page = await browser.newPage(); await open(page, w, url, who); return page; };
  const other = await as('s2', 'my-files.html');
  await expect(other.locator('#filesList')).toContainText('Beni board', { timeout: 30_000 });
  await expect(other.locator('#filesList')).not.toContainText('My own board');
  for (const url of ['my-files.html', 'worksheet.html']) {
    const visitor = await as('nobody', url);
    await expect(visitor.locator('#homeStandIn')).toBeVisible({ timeout: 30_000 });
    const teacher = await as('t1', url + '?class=testing');
    await expect(teacher.locator('#filesStatus')).toContainText('sign in on the Fun Torah home page', { timeout: 30_000 });
    await expect(rows(teacher)).toHaveCount(0);
  }
  w.set(`${W}/classes/testing/members/s2`, { name: 's2', active: false });
  for (const url of ['my-files.html', 'worksheet.html']) {
    const removed = await as('s2', url);
    await expect(cover(removed)).toBeVisible({ timeout: 30_000 });
    await removed.waitForTimeout(1500);
    await expect(rows(removed)).toHaveCount(0);
  }
});
