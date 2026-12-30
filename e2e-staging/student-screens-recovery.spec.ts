import { test, expect, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCredentials } from './staging-common';
import { classAccess, signInFreshBoy, stagingDb } from './fresh-boys';
import { createRequire } from 'node:module';

// TEST-ONLY (PR 1626 investigation): how long after a dead line does a boy come back, and what was his page doing when the line returned? Same page, boys and simulated lines as student-screens-reliability.spec.ts.
// Student Screens, measured (owner, 27 Dec 2026: "Reconnecting" often, and old pictures that stay). It MEASURES and reports; it fails only when
// a tile shows an old picture as if it were live, or a boy does not come back by himself. Fictional boys, own temporary class, staging only.
//   gh workflow run staging-browser-tests.yml --ref <branch> -f branch=<branch> -f specs="student-screens-reliability.spec.ts" -f students=11
// Every boy's page carries a clock. Four times a second the teacher's page writes down, for every tile, how old the clock in the picture
// is and what the tile says. All pages run on one computer, so one clock times both ends; slow and broken lines are simulated on the boy's
// lesson connection only (what he sends waits in line, and what he gets waits too while the line is dead).
const SITE = String(process.env.FTT_RELY_PREVIEW || '').replace(/\/$/, '');
if (SITE && !/^https:\/\/fun-torah-tools-staging(--[a-z0-9-]+)?\.web\.app$/.test(SITE)) throw new Error('FTT_RELY_PREVIEW must be a fun-torah-tools-staging address.');
const SHOTS = process.env.FTT_RELY_SHOTS || path.join('staging-results', 'rely-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const teacher = loadCredentials()?.adultAccounts.find((a: any) => a.role === 'teacher' && a.classId === 'TEST-ALEF') as any;
const made = process.env.FTT_RELY_BOYS ? JSON.parse(fs.readFileSync(process.env.FTT_RELY_BOYS, 'utf8')) : null;
const boys: { id: string; name: string; passcode: string }[] = made?.boys || [];
const CLASS = made?.classId || '';
if (CLASS && (!/^TEST-[A-Z0-9-]+$/.test(CLASS) || ['TEST-ALEF', 'TEST-BEIS'].includes(CLASS))) throw new Error('Use the temporary class only.');
test.skip(!SITE || !teacher?.email || boys.length < 6 || !process.env.ACCESS_TOKEN, 'NOT VERIFIED: needs FTT_RELY_PREVIEW, the staging credentials and 6 or more fictional boys (students=6 to 15).');
test.setTimeout(2400000);
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 60000 });
const contexts: BrowserContext[] = [];
test.beforeAll(async () => {
  const policy = createRequire(path.resolve('package.json'))('./arcade-open-policy.js'), open: Record<string, boolean> = {};
  for (const item of policy.ITEMS) if (!item.exempt) open[item.id] = true;
  await stagingDb('PUT', `${classAccess(CLASS)}/defaultOn`, open);
  await stagingDb('PUT', `b3Games/workspaces/b3-2026/classes/${CLASS}/toolGrants/class-activities`, true);   // Class Activities needs its own yes
});
test.afterAll(async () => { for (const c of contexts) await c.close().catch(() => undefined); });

function boyScript() {
  const w = window as any;
  if (window.top !== window) return;
  // Why a connection ended: kept over page changes, read at the end. It only listens.
  const why = (what: string) => { try { const a = JSON.parse(sessionStorage.getItem('__why') || '[]'); a.push([Date.now(), what]); sessionStorage.setItem('__why', JSON.stringify(a.slice(-80))); } catch { /* full */ } };
  addEventListener('pagehide', () => why('page left ' + location.pathname)); why('page opened ' + location.pathname);
  w.__sockets = [];
  const WS = w.WebSocket; w.WebSocket = new Proxy(WS, { construct(t, a) { const s = new t(...a); if (/peerjs/.test(String(a[0]))) { w.__sockets.push(s); s.addEventListener('close', (e: any) => why('service socket closed ' + e.code + (e.wasClean ? ' clean' : ''))); } return s; } });
  let P: any; Object.defineProperty(w, 'Peer', { configurable: true, get: () => P, set: v => { P = typeof v === 'function' ? new Proxy(v, { construct(t, a, n) { const p = Reflect.construct(t, a, n); p.on('error', (e: any) => why('peer error ' + (e?.type || '') + ' ' + String(e?.message || '').slice(0, 60))); p.on('disconnected', () => why('peer disconnected')); return p; } }) : v; } });
  const net = () => { try { return JSON.parse(sessionStorage.getItem('__net') || '{}'); } catch { return {}; } };
  const dead = () => { const n = net(), s = Date.now() / 1000; return (n.deadUntil && Date.now() < n.deadUntil) || (n.onOff && s % 15 < 6); };
  const put = () => {
    if (!document.body) return;
    let i = document.getElementById('fttClock'); if (!i) { i = document.createElement('i'); i.id = 'fttClock'; i.hidden = true; document.body.appendChild(i); }
    i.setAttribute('data-where', location.pathname); i.setAttribute('data-at', String(Date.now()));
  };
  setInterval(() => { if (!w.__still) put(); }, 500); document.addEventListener('DOMContentLoaded', put);
  // Another tab in front of this one: hidden, exactly as the page would hear it.
  w.__away = (on: boolean) => { w.__hid = on; document.dispatchEvent(new Event('visibilitychange')); };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!w.__hid });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (w.__hid ? 'hidden' : 'visible') });
  // How big each picture is when it leaves, and how much is sent in all.
  w.__tx = { bytes: 0, pictures: [], conns: 0 };
  const PC = w.RTCPeerConnection; w.RTCPeerConnection = new Proxy(PC, { construct(t, a) { w.__tx.conns += 1; const c = new t(...a); c.addEventListener('iceconnectionstatechange', () => why('line ' + c.iceConnectionState)); return c; } });
  let api: any; Object.defineProperty(w, 'ClassPointerLiveMirrorStudent', { configurable: true, get: () => api, set: v => {
    const ask = v.ask; v.ask = (l: any, send: any, ...rest: any[]) => ask(l, send && ((m: any) => { const b = m.d?.byteLength ?? m.d?.length ?? 0; if (b > 30000) w.__tx.pictures.push({ at: Date.now(), kb: Math.round(b / 1000) }); return send(m); }), ...rest); api = v; } });
  const proto = RTCDataChannel.prototype as any, realSend = proto.send, buffered = Object.getOwnPropertyDescriptor(proto, 'bufferedAmount')!, onmsg = Object.getOwnPropertyDescriptor(proto, 'onmessage')!;
  const lines = new WeakMap<any, any>(), size = (d: any) => (typeof d === 'string' ? d.length : d.byteLength ?? d.size ?? 0);
  const lineOf = (c: any) => { let q = lines.get(c); if (!q) lines.set(c, q = { list: [], bytes: 0, busy: false }); return q; };
  proto.send = function (d: any) {
    w.__tx.bytes += size(d);
    const q = lineOf(this); if (!net().rate && !dead() && !q.list.length) return realSend.call(this, d);
    q.list.push(d instanceof ArrayBuffer ? d.slice(0) : ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d); q.bytes += size(d);
    if (q.busy) return; q.busy = true;
    const next = () => {
      if (!q.list.length || this.readyState !== 'open') { q.busy = false; q.list = []; q.bytes = 0; return; }
      if (dead()) { setTimeout(next, 100); return; }
      const x = q.list[0], rate = net().rate;
      setTimeout(() => { q.list.shift(); q.bytes -= size(x); try { realSend.call(this, x); } catch { /* closed */ } next(); }, rate ? size(x) / rate * 1000 : 0);
    };
    next();
  };
  Object.defineProperty(proto, 'bufferedAmount', { configurable: true, get() { return buffered.get!.call(this) + (lines.get(this)?.bytes || 0); } });
  Object.defineProperty(proto, 'onmessage', { configurable: true, get() { return onmsg.get!.call(this); }, set(fn: any) {
    const held: any[] = []; let timer: any = 0;
    onmsg.set!.call(this, fn && ((e: any) => { if (!dead() && !held.length) return fn(e); held.push(e); if (!timer) timer = setInterval(() => { if (dead()) return; clearInterval(timer); timer = 0; for (const x of held.splice(0)) fn(x); }, 100); }));
  } });
}
// On a teacher's page: one line for every tile, four times a second.
function watchScript() {
  const w = window as any; if (w.__watch) return; w.__watch = []; const pic: any = {};
  setInterval(() => {
    const now = Date.now(), row: any = { t: now, s: {} };
    for (const tile of Array.from(document.querySelectorAll('.board-tile'))) {
      const name = (tile.querySelector('.board-name')?.textContent || '').split(' · ')[0], tag = tile.querySelector('.board-held-tag') as HTMLElement | null;
      const large = document.querySelector('.board-mirror-large') as HTMLElement | null, inLarge = !tile.querySelector('.lm-root') && !!large?.offsetParent;
      const root = (Array.from((inLarge ? large! : tile).querySelectorAll('.lm-root')) as HTMLElement[]).filter(r => r.style.visibility !== 'hidden').pop();
      const doc = root?.querySelector('iframe')?.contentDocument, c = doc?.getElementById('fttClock'), at = Number(c?.getAttribute('data-at')) || 0;
      let fr = 0, cv = 0;
      try { for (const f of Array.from(doc?.querySelectorAll('iframe') || [])) { const d = (f as HTMLIFrameElement).contentDocument, x = d?.getElementById('actClock'); if (x) { fr = Number(x.textContent) || 0; const g = (d!.getElementById('game') as HTMLElement)?.style.backgroundImage || ''; if (g && pic[name]?.g !== g) pic[name] = { g, at: now }; cv = g ? pic[name].at : 0; } } } catch { /* moving */ }
      row.s[name] = [at ? now - at : -1, tag && !tag.hidden ? tag.textContent : '', c?.getAttribute('data-where') || '', fr ? now - fr : -1, cv ? now - cv : -1];
    }
    w.__watch.push(row);
  }, 250);
}
type Row = { t: number; s: Record<string, [number, string, string, number, number]> };
const pct = (v: number[], p: number) => (v.length ? Math.round(v.slice().sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] / 100) / 10 : null);

test('how long after a dead line does a boy come back', async ({ browser }) => {
  const N = boys.length, report: any = { boys: N, problems: [] };
  const say = (k: string, v: any) => { report[k] = v; console.log('RELY ' + k + ' ' + JSON.stringify(v)); fs.writeFileSync(path.join(SHOTS, `reliability-${N}-boys.json`), JSON.stringify(report, null, 1)); };
  const bad = (x: string) => { report.problems.push(x); console.log('RELY PROBLEM ' + x); };
  const tc = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(tc); await tc.addInitScript(watchScript);
  let t = await tc.newPage(); t.on('dialog', d => d.accept().catch(() => undefined));
  await t.goto(SITE + '/?adminPage=1', { waitUntil: 'domcontentloaded' });
  await t.waitForFunction(() => !!(window as any).firebase?.auth, null, { timeout: 30000 });
  await t.evaluate(async ({ email, password }) => { await (window as any).firebase.auth().signInWithEmailAndPassword(email, password); }, { email: teacher.email, password: teacher.password });
  const call = (body: Record<string, unknown>) => t.evaluate(async b => {
    const token = await (window as any).firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://us-central1-fun-torah-tools-staging.cloudfunctions.net/classActivities', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }, body);
  const html = '<!doctype html><html><head><title>Rely</title></head><body style="font:20px sans-serif"><h1>Moving activity</h1><p id="actClock">0</p><canvas id="game" width="600" height="300"></canvas><script>const x=document.getElementById("game").getContext("2d");let n=0;setInterval(()=>{n++;document.getElementById("actClock").textContent=Date.now();x.fillStyle="#1d4ed8";x.fillRect(0,0,600,300);x.fillStyle="#fbbf24";for(let i=0;i<40;i++)x.fillRect((i*37+n*11)%600,(i*53)%280,24,16)},500)</script></body></html>';
  const up = await call({ action: 'upload', name: 'Rely activity', classIds: [CLASS], html });
  const activityId = up.data.id || up.data.activity?.id; expect(activityId, JSON.stringify(up)).toMatch(/^ad_/);
  const room = `${SITE}/class-pointer-prototype/classroom.html?dashboard=teacher&class=${CLASS}`;
  const teach = async (p: Page) => { await p.goto(room, { waitUntil: 'domcontentloaded' }); await expect.poll(() => p.evaluate(() => (window as any).ClassPointerBridge?.started?.()).catch(() => false), { timeout: 60000 }).toBe(true); };
  const cdp = new Map<Page, CDPSession>();
  const metric = async (p: Page) => { let s = cdp.get(p); if (!s) { s = await p.context().newCDPSession(p); await s.send('Performance.enable'); cdp.set(p, s); } const m = Object.fromEntries((await s.send('Performance.getMetrics')).metrics.map((x: any) => [x.name, x.value])); return { cpu: m.TaskDuration, heap: m.JSHeapUsedSize, at: m.Timestamp }; };
  try {
    await teach(t);
    let passes = 0; const pages: Page[] = [];
    for (const boy of boys) {
      const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); contexts.push(c); await c.addInitScript(boyScript);
      const p = await c.newPage(); pages.push(p); p.on('dialog', d => d.accept().catch(() => undefined));
      p.on('request', r => { if (r.method() === 'POST' && /"action":"joinIssue"/.test(r.postData() || '')) passes += 1; });
      await signInFreshBoy(p, SITE, made, boy);
    }
    await expect.poll(() => t.evaluate(() => (window as any).ClassPointerBridge?.presence?.().size || 0), { timeout: 240000 }).toBeGreaterThanOrEqual(N);
    const name = (i: number) => boys[i].name, set = (i: number, v: any) => pages[i].evaluate(x => sessionStorage.setItem('__net', JSON.stringify(x)), v);
    const lines: [number, string, any][] = [[1, '60 KB/s', { rate: 60000 }], [2, '20 KB/s', { rate: 20000 }], [3, '10 KB/s', { rate: 10000 }], [4, '6 s dead, 9 s good', { onOff: true }]];
    const good = boys.map((_, i) => i).filter(i => !lines.some(l => l[0] === i));
    const rows = (from: number, to: number) => t.evaluate(({ from, to }) => (window as any).__watch.filter((r: any) => r.t >= from && r.t <= to), { from, to }) as Promise<Row[]>;
    const whys = (i: number, from: number) => pages[i].evaluate(f => { try { return JSON.parse(sessionStorage.getItem('__why') || '[]').filter((x: any) => x[0] >= f).map((x: any) => [x[0] - f, x[1]]); } catch { return []; } }, from);
    const measure = async (label: string, from: number, who: number[]) => {
      const list = await rows(from, Date.now()), out: any[] = [];
      for (const i of who) { let recon = 0, unsaid = 0, worst = 0, first = 0; for (const r of list) { const x = r.s[name(i)]; if (!x) continue; worst = Math.max(worst, x[0]); if (/Reconnecting/.test(x[1])) { recon++; first = first || r.t - from; } if (x[0] > 6000 && !x[1]) unsaid++; } out.push({ boy: i, reconnectingSec: recon / 4, firstAt: first, unlabelledOldSec: unsaid / 4, worst, why: await whys(i, from) }); }
      say(label, { looks: list.length, reconnectingSec: out.reduce((a, x) => a + x.reconnectingSec, 0), unlabelledOldSec: out.reduce((a, x) => a + x.unlabelledOldSec, 0), boys: out }); return out;
    };
    await t.waitForTimeout(5000); await t.getByRole('button', { name: /^Student Screens/ }).click();
    await expect.poll(() => t.locator('.board-tile .lm-root').count(), { timeout: 60000 }).toBeGreaterThanOrEqual(N); await t.waitForTimeout(5000);

    // Every boy's line goes dead for 60 to 89 s, four times. The lengths are fixed (the same on every version tested) and differ from boy to boy,
    // so the line comes back at every point of the page's own retry cycle, not always at the same one.
    // What his page was doing at that moment is written down: waiting to try again, or already trying.
    await Promise.all(pages.map(p => p.evaluate(() => { const w = window as any; w.__conn = []; let last = ''; setInterval(() => { const x = w.ClassPointerConn?.state?.(); if (!x) return; const k = JSON.stringify([x.failures, x.retryWaiting, x.delayMs, x.open, x.admitted]); if (k !== last) { last = k; w.__conn.push([Date.now(), ...JSON.parse(k)]); } }, 50); })));
    const all: any[] = [];
    for (let round = 1; round <= 4; round++) {
      const start = Date.now(), secs = boys.map((_, i) => 60 + ((i * 8 + round * 11) % 30));
      await Promise.all(boys.map((_, i) => set(i, { deadUntil: start + secs[i] * 1000 })));
      await t.waitForTimeout(Math.max(0, start + 150000 - Date.now()));
      const list = await rows(start, Date.now());
      for (let i = 0; i < N; i++) {
        const back = start + secs[i] * 1000, log = await pages[i].evaluate(f => (window as any).__conn.filter((x: any) => x[0] >= f - 200000), start) as any[];
        const at = log.filter(x => x[0] <= back).pop(), next = log.find(x => x[0] > back && !x[2]);
        const fresh = list.find(r => { const x = r.s[name(i)]; return x && r.t >= back && x[0] >= 0 && r.t - x[0] >= back; });
        const clean = list.find(r => { const x = r.s[name(i)]; return x && r.t >= back && x[0] >= 0 && r.t - x[0] >= back && !/Reconnecting|behind/.test(x[1]); });
        let unsaid = 0; for (const r of list) { const x = r.s[name(i)]; if (x && x[0] > 6000 && !x[1]) unsaid++; }
        const row = { round, boy: i, dead: secs[i], fresh: fresh ? Math.round((fresh.t - back) / 100) / 10 : null, clean: clean ? Math.round((clean.t - back) / 100) / 10 : null, waiting: !!at?.[2], failures: at?.[1] ?? null, delay: Math.round((at?.[3] ?? 0) / 1000), tryAfter: at?.[2] && next ? Math.round((next[0] - back) / 100) / 10 : 0, unsaid: unsaid / 4 };
        all.push(row); console.log('BACK ' + [row.round, row.boy, row.dead, row.fresh, row.clean, row.waiting ? 'waiting' : 'trying', row.failures, row.delay, row.tryAfter, row.unsaid].join(' '));
        if (row.fresh === null) bad(`round ${round}, boy ${i}: not back 60 s after his line returned`);
        if (row.unsaid > 5) bad(`round ${round}, boy ${i}: an old picture without a word for ${row.unsaid} s`);
      }
      await t.screenshot({ path: path.join(SHOTS, `recovery-round-${round}.png`) });
    }
    say('recovery', all); if (all.length !== N * 4) bad('not every recovery was measured');
  } finally {
    if (!t.isClosed()) await call({ action: 'delete', id: activityId }).catch(() => undefined);
  }
  const lies = Object.entries(report).filter(([, v]: any) => v?.oldShownAsLiveSec > 5).map(([k, v]: any) => `${k}: ${v.oldShownAsLiveSec} s`);
  for (const x of report['a hidden part opened, seconds until it shows'] || []) if (typeof x[1] !== 'number') bad('a hidden part he opened: ' + x.join(', '));
  if (lies.length) bad('an old picture was shown as live: ' + lies.join('; '));
  say('problems', report.problems); expect(report.problems).toEqual([]);
});
