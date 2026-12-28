'use strict';
// Shorashim stars are added to what is saved, never written as this tab's own total (owner 2026-12-28: a tab left open took away stars earned elsewhere).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const dir = path.join(__dirname, '..', 'shorashim', 'revamp'), app = fs.readFileSync(path.join(dir, 'app.js'), 'utf8'), html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
require('../shorashim/revamp/store.js');

test('two tabs that both opened at 1234: everything earned in both is kept', async () => {
  globalThis.firebase = { database: { ServerValue: { increment: n => ({ '.sv': { increment: n } }) } } };
  const saved = { total: 1234 }, db = { ref: () => ({ update: async u => { Object.keys(u).forEach(k => { const v = u[k]; saved[k] = v && v['.sv'] ? (saved[k] || 0) + v['.sv'].increment : v; }); } }) };
  const one = globalThis.ShorashimStore.forStudent(db, 'ws', 'cls', 'boy'), two = globalThis.ShorashimStore.forStudent(db, 'ws', 'cls', 'boy');
  await two.savePoints({ add: 500, unlocked: { 'theme:space': 7 } }); await one.savePoints({ add: 10, unlocked: {} });
  assert.deepEqual(saved, { total: 1744, 'unlocked/theme:space': 7 });
  await one.savePoints({ add: 0, unlocked: {} }); assert.equal(saved.total, 1744);
});
test('the page never sends a total, and no screen starts with a made-up 0', () => {
  assert.doesNotMatch(app, /savePoints\(\{ total/); assert.match(app, /savePoints\(\{ add, unlocked/);
  assert.match(html, /id="topPts"[^>]*>&#11088;<\/span>/);
  assert.ok(app.indexOf("$('topPts').textContent", app.indexOf('st.starsSent = (data.points')) < app.indexOf("else if (res.needTest) { show('v-pintro')"), 'the stars are there before the word check opens');
});
