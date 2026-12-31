#!/usr/bin/env node
/* Try Yiddish Story 3 on this computer only (issue 1591): the real pages and the real server code, with a made-up class kept in memory.
   Run: node scripts/yiddish-story3-local.cjs                       a made-up story
        node scripts/yiddish-story3-local.cjs "<private folder>"    the real one, as written by yiddish-story3-build.cjs
   Then open http://127.0.0.1:4391/ . Only this computer can reach it; no Firebase, no real class, nothing is sent anywhere. */
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {makeService, defaults} = require('../backend/functions/yiddish-service/core.cjs');
const words1 = require('../backend/functions/yiddish-service/words.json');
const ROOT = path.join(__dirname, '..'), PORT = 4391, dir = process.argv[2] ? path.resolve(process.argv[2]) : '';
const content = dir ? JSON.parse(fs.readFileSync(path.join(dir, 'story3.json'), 'utf8')) : require('../tests/helpers/yiddish-story3-fake.cjs').content();

const config = defaults(); config.unlocked = {alpha: 4}; config.unlockedSteps = {alpha: 8}; config.sections.forEach(s => { s.verified = true; });
const boys = {s1: 'Test Boy', s2: 'Second Boy'}, data = {
  'b3Games/workspaces/b3-2026/classes/alpha': {active: true, members: Object.fromEntries(Object.entries(boys).map(([id, name]) => [id, {name, active: true}])), toolGrants: {yiddish: true}, access: {}},
  'b3Games/workspaces/b3-2026/contentGrants/alpha/yiddishWineMerchant': true, 'b3Games/workspaces/b3-2026/teachers/teacher': {active: true, classIds: {alpha: true}},
  'yiddishPrivate/classes/b3-2026/alpha/config': config, 'yiddishPrivate/classes/b3-2026/alpha/story2/config': {version: 0, unlockedSteps: {alpha: 3}},
  'yiddishPrivate/classes/b3-2026/alpha/story3/config': {version: 0, unlockedSteps: {alpha: 3}},
  'yiddishPrivate/classes/b3-2026/alpha/students/s1': {words: {[words1[0].id]: {credits: 2, rounds: 2, lastSeen: 1}}, lastActive: 1}};
for (const [id, name] of Object.entries(boys)) { data['b3Games/students/' + id + '/profile'] = {name, passcode: '1234', active: true}; data['b3Games/students/' + id + '/memberships'] = {a: {workspaceId: 'b3-2026', classId: 'alpha', active: true}}; }
const store = {get: async p => structuredClone(data[p] ?? null), set: async (p, v) => { data[p] = v; }, tx: async (p, f) => { const v = f(structuredClone(data[p] ?? null)); if (v !== undefined) data[p] = structuredClone(v); }};
// Like the planned private storage: an address with a key that works for a while.
const secret = crypto.randomBytes(16).toString('hex'), sign = (f, until) => crypto.createHmac('sha256', secret).update(f + '|' + until).digest('hex').slice(0, 32);
const mediaUrl = async f => { const until = Date.now() + 3600e3; return '/private/' + f + '?until=' + until + '&key=' + sign(f, until); };
const service = makeService(store, async t => t === 'teacher' ? {uid: 'teacher', email: 'teacher@example.test', email_verified: true} : null, Date.now, {story3: async () => content, mediaUrl});

// A silent recording and plain pictures for the made-up story.
function silence(seconds) { const n = seconds * 8000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; }
const quiet = dir ? null : content.steps.map(s => silence(Math.round(s.end - s.start)));
function media(f) {
  if (dir) { const file = path.join(dir, 'media', path.basename(f)); return fs.existsSync(file) ? [fs.readFileSync(file), f.endsWith('.webp') ? 'image/webp' : 'audio/mp4'] : null; }
  if (content.audio.includes(f)) return [quiet[content.audio.indexOf(f)], 'audio/wav'];
  return [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#dbe9f6"/><text x="400" y="260" font-size="48" text-anchor="middle" fill="#143e69">' + path.basename(f, '.webp') + '</text></svg>'), 'image/svg+xml'];
}

// The real pages without the sign-in and site scripts, which need the live site.
const between = (h, a, b) => h.slice(h.indexOf(a), h.indexOf(b) + b.length), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const page = (body, cls = '') => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + body.head + '</head><body class="' + cls + '">' + body.body + '</body></html>';
const account = `<script>window.B3SiteSettings={onAuthStateChanged(cb){setTimeout(()=>cb({getIdToken:async()=>'teacher'},true,{classIds:['alpha']}))},signInWithGoogle:async()=>{},signOut(){}};</script>`;
const PAGES = {
  '/': async () => page({head: '<title>Story 3, this computer only</title>', body: '<h1>Story 3, this computer only</h1><p><a href="/boy?id=s1">Test Boy</a> · <a href="/boy?id=s2">Second Boy</a> · <a href="/yiddish/teacher.html?class=alpha">Teacher</a></p>'}),
  '/boy': async q => { const {token} = await service({action: 'login', studentId: boys[q.get('id')] ? q.get('id') : 's1', classId: 'alpha', pin: '1234'}, 'local'); return `<!doctype html><script>sessionStorage.clear();sessionStorage.setItem('yiddishSession','${token}');sessionStorage.setItem('yiddishSessionClass','alpha');sessionStorage.setItem('b3Games_studentClass','alpha');location.replace('/yiddish/index.html')</script>`; },
  '/yiddish/index.html': async () => { const h = read('yiddish/index.html'); return page({head: [...h.matchAll(/<link rel="stylesheet" href="(?:style|library)\.css[^"]*">/g)].map(m => m[0]).join(''), body: between(h, '<header>', '</header>') + between(h, '<main>', '</main>') + [...h.matchAll(/<script src="(?:content|api|story2\/story|story2\/words|story2\/activities|app|friends-race)\.js[^"]*"><\/script>/g)].map(m => m[0]).join('')}, 'student-page lib'); },
  '/yiddish/teacher.html': async () => { const h = read('yiddish/teacher.html'); return page({head: [...h.matchAll(/<link rel="stylesheet" href="[^"]*">/g)].map(m => m[0]).join('') + '<script>sessionStorage.removeItem("yiddishSession")</script>', body: between(h, '<main>', '</main>') + '<script src="/shared/report-view.js"></script>' + account + [...h.matchAll(/<script src="(?:content|api|story2\/words|word-chart|teacher)\.js[^"]*"><\/script>/g)].map(m => m[0]).join('')}); },
  '/yiddish/story3/index.html': async () => { const h = read('yiddish/story3/index.html'); return page({head: between(h, '<style>', '</style>'), body: between(h, '<header>', '</header>') + between(h, '<nav class="lesson-bar"', '</nav>') + between(h, '<p class="locked-note"', '</p>') + between(h, '<main hidden>', '</main>') + account + h.slice(h.indexOf('<script src="../content.js">')).replace(/<script src="\.\.\/\.\.\/firebase-config\.js"><\/script>|<\/html>/g, '')}); }
};
const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png'};
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1'), send = (code, type, body, more = {}) => { res.writeHead(code, {'Content-Type': type, 'Cache-Control': 'no-store', ...more}); res.end(body); };
  try {
    if (u.pathname === '/api' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      try { return send(200, 'application/json', JSON.stringify(await service(JSON.parse(body), 'local'))); }
      catch (e) { return send(Number.isInteger(e.code) ? e.code : 500, 'application/json', JSON.stringify({error: e.message, details: e.details})); }
    }
    if (PAGES[u.pathname]) return send(200, 'text/html; charset=utf-8', await PAGES[u.pathname](u.searchParams));
    if (u.pathname.startsWith('/private/')) {
      const f = path.posix.basename(u.pathname), until = Number(u.searchParams.get('until'));
      if (!(until > Date.now()) || u.searchParams.get('key') !== sign(f, until)) return send(403, 'text/plain', 'This address is not open.');
      const m = media(f); if (!m) return send(404, 'text/plain', 'Not here.');
      const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); if (!r) return send(200, m[1], m[0], {'Accept-Ranges': 'bytes'});
      const a = Number(r[1]), z = Math.min(r[2] ? Number(r[2]) : Infinity, m[0].length - 1);
      return send(206, m[1], m[0].subarray(a, z + 1), {'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${z}/${m[0].length}`});
    }
    const file = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname))), type = TYPES[path.extname(file)];
    if (!type || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return send(404, 'text/plain', 'Not here.');
    // The one change to the real files: calls go to this computer, never to the live function.
    if (u.pathname === '/yiddish/api.js') { const s = read('yiddish/api.js'), t = s.replace("'https://us-central1-b3-games.cloudfunctions.net/yiddishApi'", "'/api'"); if (s === t || t.includes('cloudfunctions.net')) throw Error('api.js still calls the live function'); return send(200, type, t); }
    send(200, type, fs.readFileSync(file));
  } catch (e) { send(500, 'text/plain', e.message); }
});
if (require.main === module) server.listen(PORT, '127.0.0.1', () => console.log('Yiddish Story 3, this computer only: http://127.0.0.1:' + PORT + '/'));
module.exports = {server};
