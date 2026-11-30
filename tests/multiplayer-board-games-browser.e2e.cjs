'use strict';
// Browser check for the six newer Arcade board games: two (or more) fictional classmates in real browser pages play through the REAL
// server function, backed by an in-memory database. Nothing here touches Firebase or real students.
// Run: node tests/multiplayer-board-games-browser.e2e.cjs [folder-for-screenshots]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.argv[2] || '';
const WORKSPACE = 'b3-2026', CLASS = 'grade5';

// ── in-memory database that behaves like Realtime Database ──
const root = {};
const parts = p => String(p || '').split('/').filter(Boolean);
const read = p => parts(p).reduce((value, key) => value?.[key], root) ?? null;
const clean = node => {
  if (Array.isArray(node)) { const items = node.map(clean); if (!items.length) return null; if (items.every(item => item != null)) return items; node = Object.fromEntries(items.map((item, i) => [i, item])); }
  if (node && typeof node === 'object') { const entries = Object.entries(node).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v != null); return entries.length ? Object.fromEntries(entries) : null; }
  return node ?? null;
};
const write = (p, value) => { const keys = parts(p); let parent = root; for (const key of keys.slice(0, -1)) parent = parent[key] ||= {}; const stored = clean(structuredClone(value ?? null)); if (stored == null) delete parent[keys.at(-1)]; else parent[keys.at(-1)] = stored; };
const snap = value => ({ val: () => value == null ? null : structuredClone(value), exists: () => value != null });
const ref = p => ({
  get: async () => snap(read(p)), set: async value => write(p, value),
  transaction: async update => { const current = read(p); const next = update(current == null ? null : structuredClone(current)); if (next === undefined) return { committed: false, snapshot: snap(current) }; write(p, next); return { committed: true, snapshot: snap(read(p)) }; },
  update: async updates => { for (const [key, value] of Object.entries(updates)) write(key, value); },
  orderByChild() { return this; }, endAt() { return this; }, startAt() { return this; }, limitToFirst() { return this; }, limitToLast() { return this; },
});
const NAMES = { avi: 'Avi', benny: 'Benny', chaim: 'Chaim' };
write(`b3Games/workspaces/${WORKSPACE}/classes/${CLASS}`, { active: true, name: 'Grade 5 (test)', toolGrants: { 'multiplayer-center': true }, teacherIds: { teacher1: true },
  members: Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, { name, active: true }])) });
write(`b3Games/workspaces/${WORKSPACE}/teachers/teacher1`, { active: true, role: 'teacher', classIds: { [CLASS]: true }, displayName: 'Teacher One' });
for (const id of Object.keys(NAMES)) write(`b3Games/students/${id}/memberships/${WORKSPACE}_${CLASS}`, { workspaceId: WORKSPACE, classId: CLASS, active: true });

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'firebase-admin') return { apps: [{}], initializeApp() {}, database: () => ({ ref }) };
  if (request === 'firebase-functions/v2/https') return { onCall: (_options, handler) => handler, HttpsError };
  return originalLoad.call(this, request, parent, isMain);
};
const action = require('../backend/functions/multiplayer-games.js').multiplayerGameAction;
Module._load = originalLoad;
const authFor = who => who === 'teacher1' ? { uid: 'teacher1', token: { name: 'Teacher One' } }
  : { uid: 'auth_' + who, token: { b3StudentId: who, b3StudentName: NAMES[who], b3ClassId: CLASS, b3StudentRole: 'student' } };

// Stand-in for the Firebase browser library: sign-in is the chosen fictional person, calls go to the real function above.
const FAKE_FIREBASE = `(() => {
  const who = new URLSearchParams(location.search).get('as') || sessionStorage.getItem('__as') || 'avi';
  sessionStorage.setItem('__as', who);
  sessionStorage.setItem('b3Games_studentId', who === 'teacher1' ? '' : who);
  const claims = who === 'teacher1' ? {} : { b3StudentRole: 'student', b3StudentId: who, b3ClassId: '${CLASS}', b3StudentName: who };
  const user = { uid: who === 'teacher1' ? 'teacher1' : 'auth_' + who, displayName: who, getIdTokenResult: async () => ({ claims }) };
  const makeRef = path => {
    let timer = null, last;
    return { path,
      once: async () => { const value = await window.__dbRead(path); return { val: () => value }; },
      on(_event, callback) { const tick = async () => { const value = await window.__dbRead(path); const text = JSON.stringify(value); if (text !== last) { last = text; callback({ val: () => value }); } }; tick(); timer = setInterval(tick, 150); return callback; },
      off() { clearInterval(timer); }, set: async () => { throw new Error('Browser pages may not write in this test.'); } };
  };
  window.firebase = { apps: [], SDK_VERSION: '12.15.0', initializeApp() { this.apps.push({}); },
    auth: () => ({ onAuthStateChanged: callback => setTimeout(() => callback(user), 0), currentUser: user }),
    database: () => ({ ref: makeRef }),
    functions() {}, app: () => ({ functions: () => ({ httpsCallable: () => async data => { const out = await window.__call(who, data); if (out.error) throw new Error(out.error); return { data: out.data }; } }) }) };
  window.B3_FIREBASE_CONFIG = {}; window.B3_WORKSPACE_ID = '${WORKSPACE}';
})();`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.cjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); response.end(fs.readFileSync(file));
});

(async () => {
  await new Promise(resolve => server.listen(0, resolve));
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  const errors = [];
  async function open(who, url) {
    const context = await browser.newContext({ viewport: { width: 900, height: 1000 } });
    const page = await context.newPage();
    await page.exposeFunction('__dbRead', p => read(p));
    await page.exposeFunction('__call', async (as, data) => { try { return { data: await action({ auth: authFor(as), data }) }; } catch (error) { return { error: error.message }; } });
    await page.route('**/*', route => {
      const u = route.request().url();
      if (u.includes('gstatic.com/firebasejs') && u.includes('app-compat')) return route.fulfill({ contentType: 'text/javascript', body: FAKE_FIREBASE });
      if (u.includes('gstatic.com') || /domain-redirect|student-lock\.js|game-gate\.js|firebase-config|staging\/|student-class\.js|vendor\/firebase/.test(u)) return route.fulfill({ contentType: 'text/javascript', body: '' });
      return route.continue();
    });
    page.on('pageerror', error => errors.push(who + ': ' + error.message));
    await page.goto(base + url + (url.includes('?') ? '&' : '?') + 'as=' + who);
    return page;
  }
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
  const roomOf = page => new URL(page.url()).searchParams.get('b3MultiplayerRoom');
  const publicRoom = code => read(`multiplayerCenter/workspaces/${WORKSPACE}/classes/${CLASS}/strategyRooms/${code}`);

  const game = (key, code) => '/multiplayer/game.html?game=' + key + (code ? '&b3MultiplayerRoom=' + code + '&b3Multiplayer=join' : '');
  async function startGame(key, extra = []) {
    const host = await open('avi', game(key));
    await host.waitForURL(/b3MultiplayerRoom=\d{6}/);
    const code = roomOf(host), pages = [host];
    for (const who of ['benny', ...extra]) {
      const guest = await open(who, game(key, code));
      await guest.getByText('Connected to your class game.').waitFor();
      pages.push(guest);
    }
    await host.getByRole('button', { name: 'Start game' }).click();
    await host.locator('#board > *').first().waitFor();
    return pages;
  }
  const turnPage = (pages, code) => pages[['avi', 'benny', 'chaim'].indexOf(publicRoom(code).turn)];
  const settled = async (code, moves) => { for (let i = 0; i < 100 && (publicRoom(code).moves || 0) < moves && !publicRoom(code).finished; i += 1) await new Promise(r => setTimeout(r, 30)); await new Promise(r => setTimeout(r, 220)); };

  // 1. The Arcade page lists all 25 games, each with its own picture.
  const arcade = await open('avi', '/multiplayer/index.html');
  await arcade.getByRole('button', { name: /Chess/ }).first().waitFor();
  assert.equal(await arcade.locator('.game').count(), 25);
  assert.equal(await arcade.locator('.game-illustration').count(), 25);
  await shot(arcade, '01-arcade'); await arcade.context().close();

  // 2. Chess between two classmates: fool's mate.
  {
    const pages = await startGame('chess'), code = roomOf(pages[0]);
    const click = async (page, square) => page.getByRole('button', { name: new RegExp('^' + square + ' ') }).click();
    let n = 0;
    for (const [who, from, to] of [[0, 'f2', 'f3'], [1, 'e7', 'e5'], [0, 'g2', 'g4']]) { await click(pages[who], from); await click(pages[who], to); await settled(code, ++n); }
    await pages[1].getByRole('button', { name: /^d8 / }).click();
    await shot(pages[1], '02-chess-black-selected');
    await pages[1].getByRole('button', { name: /^h4 / }).click(); await settled(code, ++n);
    assert.equal(publicRoom(code).winner, 'benny');
    await pages[0].getByText('Benny won this game.').first().waitFor();
    assert.equal(await pages[0].locator('#room input, #room textarea').count(), 0);
    for (const page of pages) await page.context().close();
  }
  // 3. Click through each game with legal choices until it ends.
  const choosers = {
    mancala: async page => page.locator('.rg-pit.pick').first().click(),
    rainbow: async page => page.getByRole('button', { name: /Draw a card/ }).click(),
    hangman: async page => page.locator('.rg-key:not([disabled])').first().click(),
    battleship: async (page, room) => {
      if (room.phase === 'place') {
        // Pick up the first ship, turn it or move it, then press Ready.
        await page.locator('.rg-cell.ship').first().click();
        await page.locator('.rg-cell:not(.ship)').nth(3).click();
        return page.getByRole('button', { name: /Ready/ }).click();
      }
      return page.locator('.rg-sea').first().locator('.rg-cell:not([disabled])').first().click();
    },
    backgammon: async (page, room) => {
      if (!room.dice?.length) return page.getByRole('button', { name: /Roll the dice/ }).click();
      const bar = page.getByRole('button', { name: /from the bar/ });
      if (await bar.count()) await bar.click(); else await page.locator('.rg-point.pick').first().click();
      const home = page.getByRole('button', { name: /Take this checker home/ });
      if (await home.count()) return home.click();
      return page.locator('.rg-point.target').first().click();
    },
    chess: async page => { await page.locator('.rg-square.' + 'white-piece').nth(Math.floor(Math.random() * 16)).click().catch(() => {}); const target = page.locator('.rg-square.target'); if (await target.count()) await target.first().click(); },
  };
  async function playOut(key, extra) {
    const pages = await startGame(key, extra), code = roomOf(pages[0]);
    await shot(pages[0], '10-' + key + '-start');
    let moves = 0, guard = 0;
    while (!publicRoom(code).finished && guard++ < 700) {
      const page = turnPage(pages, code);
      await choosers[key](page, publicRoom(code));
      await settled(code, moves + 1); moves = publicRoom(code).moves || 0;
      if (guard === 12) await shot(page, '11-' + key + '-midgame');
    }
    assert.equal(publicRoom(code).finished, true, key + ' finishes');
    for (const page of pages) await page.context().close();
  }
  await playOut('mancala'); await playOut('rainbow', ['chaim']); await playOut('hangman'); await playOut('battleship'); await playOut('backgammon');

  // 4. Computer player: hidden until the teacher turns it on, then a student plays the computer.
  const before = await open('avi', '/multiplayer/game.html?game=mancala&b3Multiplayer=start');
  await before.getByText('This game needs another student to play.').waitFor();
  assert.equal(await before.getByRole('button', { name: 'Play the computer now' }).count(), 0);
  await before.getByRole('button', { name: 'Cancel search' }).click(); await before.context().close();
  const teacher = await open('teacher1', '/multiplayer/index.html');
  await teacher.getByRole('button', { name: /Off: Chess, Backgammon/ }).click();
  await teacher.getByText(/computer player is now on for Chess/).waitFor();
  await teacher.getByRole('button', { name: /Level 2/ }).click();
  await teacher.getByText(/New Hangman games in this class use Level 2/).waitFor();
  await shot(teacher, '20-teacher-switch'); await teacher.context().close();
  for (const key of ['mancala', 'rainbow', 'battleship', 'backgammon', 'hangman']) {
    const solo = await open('avi', '/multiplayer/game.html?game=' + key + '&b3Multiplayer=start');
    await solo.getByRole('button', { name: 'Play the computer now' }).click();
    await solo.waitForURL(/b3ComputerOpponent=1/);
    await solo.locator('#board > *').first().waitFor();
    const code = roomOf(solo);
    assert.deepEqual(publicRoom(code).players.map(player => player.name), ['Avi', 'Computer']);
    let guard = 0, moves = 0;
    while (!publicRoom(code).finished && guard++ < 500) { await choosers[key](solo, publicRoom(code)); await settled(code, moves + 1); moves = publicRoom(code).moves || 0; if (guard === 6) await shot(solo, '21-' + key + '-vs-computer'); }
    assert.equal(publicRoom(code).finished, true, key + ' against the computer finishes');
    await solo.context().close();
  }

  await browser.close(); server.close();
  assert.deepEqual(errors, [], 'no script errors in any page');
  console.log('Board games browser check passed: 6 games between classmates and 5 against the computer, all played to the end by clicking.');
})().catch(error => { console.error(error); process.exit(1); });
