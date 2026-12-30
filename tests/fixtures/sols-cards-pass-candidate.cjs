'use strict';
// CANDIDATE, FOR TESTS ONLY (#1658): the 60-second pass that would put the lock on direct reads. Nothing deploys this file. It is not in
// security/proposed/sols-cards.rules.json and not in backend/functions. docs/SOLS-CARDS.md explains it.
//   candidateRules(rules)  the proposed rules with one more "and" for the boys and for the host's publishing: it can only refuse more
//   issuePass(store, …)    what the one new server function would do, asking the site's REAL lock code
const F = '../../backend/functions/';
const oneLock = require(F + 'one-lock-server.cjs'), lockAllow = require(F + 'lock-allow-server.cjs'), arcade = require(F + 'arcade-open-policy.cjs');
const { dayStatus } = require(F + 'multiplayer-lock-policy.cjs'), { featureLockedForClass } = require(F + 'student-locks-core.cjs');
const ID = 'sols-cards', PASS_MS = 60000, SAFE = /^[A-Za-z0-9_-]{1,100}$/;

// Everything a teacher's own open or close of this class writes. The pass keeps a copy; if one is different now, the pass is void at once.
const seenPaths = (ws, c) => {
  const B = `b3Games/workspaces/${ws}`, M = `multiplayerCenter/workspaces/${ws}/classes/${c}`;
  return { log: `${B}/oneLock/${c}/log/0/at`, sw: `${B}/oneLockSwitch/at`, open: `${M}/itemAccess/openUntil/${ID}`, closed: `${M}/itemAccess/closedUntil/${ID}`, allow: `${M}/itemAccess/allowUntil/${ID}`,
    own: `${M}/itemAccess/defaultOn/${ID}`, games: `${M}/gamesLocked`, mode: `${B}/classes/${c}/access/mode`, unlock: `${B}/classes/${c}/access/openUntil`, site: `${B}/classes/${c}/siteEnabled`,
    b3: `b3Games/siteSettings/classAccess/${c}/mode`, all: 'b3Games/siteSettings/siteEnabled', hand: `${B}/classes/${c}/locks/features/${ID}/at`, over: `${B}/classes/${c}/locks/overrides/${ID}/at` };
};

const inRules = (path) => `'${path.replace(/@W/g, "' + $workspaceId + '").replace(/@C/g, "' + $classId + '")}'`;
const passRule = (who) => {
  const p = (k) => `root.child('solsCards/' + $workspaceId + '/passes/' + $classId + '/' + ${who} + '/${k}').val()`;
  return `${p('until')} > now && ` + Object.entries(seenPaths('@W', '@C')).map(([k, path]) => `${p(k)} == root.child(${inRules(path)}).val()`).join(' && ');
};
function candidateRules(rules) {
  const boyEnd = "root.child('b3Games/students/' + auth.token.b3StudentId + '/profile/active').val() != false)", host = "(newData.exists() ? newData.child('host/uid').val() == auth.uid";
  const count = { boys: 0, host: 0 };
  const walk = (v) => {
    if (typeof v === 'string') {
      if (v.includes(boyEnd)) count.boys++;
      if (v.includes(host)) count.host++;
      return v.split(boyEnd).join(boyEnd.slice(0, -1) + ` && ${passRule('auth.token.b3StudentId')})`).split(host).join(`(newData.exists() ? ${passRule("'_host'")} && newData.child('host/uid').val() == auth.uid`);
    }
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  };
  return { rules: walk(rules), count }; // no rule for passes/: nobody may read or write one, only the server
}

const minuteDay = (at) => arcade.dayKey(at);
/** Is the tool open for this boy (or, for the host, for the class) at this moment? The same answers the site's own server checks give. Not readable = closed. */
async function isOpen(store, { ws, classId, studentId, at }) {
  const B = `b3Games/workspaces/${ws}/classes/${classId}`, M = `multiplayerCenter/workspaces/${ws}/classes/${classId}`, S = `multiplayerCenter/workspaces/${ws}`, get = (p) => store.get(p);
  if (await get(`${B}/active`) === false) return false;
  if (studentId) { const m = await get(`${B}/members/${studentId}`); if (!m || m.active !== true || m.toolAccess?.[ID] === false) return false; }
  const [itemAccess, defaults, groups] = await Promise.all([get(`${M}/itemAccess`), get(`${S}/schoolDefaults`), get(`${S}/gameGroups`)]);
  const state = { itemAccess: itemAccess || {}, school: { defaultOn: defaults?.defaultOn || {}, dailyMinutes: defaults?.dailyMinutes || {}, groups: groups || {} } };
  const used = studentId && arcade.limitMinutes(state, ID) > 0 ? Number(await get(`${M}/gameTime/${minuteDay(at)}/${studentId}/${ID}`)) || 0 : 0;
  if (await oneLock.isOn(store, ws, classId)) {
    const v = studentId ? await oneLock.forBoy(store, { workspaceId: ws, studentId, classId, item: ID, now: at }) : await oneLock.forClass(store, { workspaceId: ws, classId, item: ID, now: at });
    if (v.open !== true) return false;
    const left = studentId && arcade.limitMinutes(state, ID) > 0 ? arcade.timeLeftSeconds(state, ID, studentId, used, at) : null;
    return left === null || left > 0;
  }
  const [gamesLocked, settings, access, siteEnabled, schedule] = await Promise.all([get(`${M}/gamesLocked`), get('b3Games/siteSettings'), get(`${B}/access`), get(`${B}/siteEnabled`), get(`${M}/schedule`)]);
  const row = { access: access || {}, siteEnabled, schedule }, date = new Date(at), args = { classId, settings: settings || {}, classRow: row, date };
  if (gamesLocked === true) return false;
  const through = lockAllow.verdict({ ...args, itemAccess: state.itemAccess, item: ID });
  if (through.locked) return through.ids.includes(ID);
  if ((await featureLockedForClass(store, classId, ID, at, ws)).locked === true) return false;
  Object.assign(state, { gamesLocked, free: dayStatus({ ...args, game: true }).free });
  return (studentId ? arcade.evaluateFor(state, ID, studentId, used, at) : arcade.evaluate(state, ID, at)).open === true;
}

/** studentId empty = the host teacher's page. at = the moment the lock is asked about; real = the database's clock (tests move the first, never the second).
 *  Returns the pass that was written, or null. The caller must already know WHO is asking (sign-in, class, role): that part belongs to the real function. */
async function issuePass(store, { ws, classId, studentId = '', at = Date.now(), real = Date.now(), ms = PASS_MS }) {
  if (![ws, classId, studentId || 'x'].every((v) => SAFE.test(v))) return null;
  const path = `solsCards/${ws}/passes/${classId}/${studentId || '_host'}`, pass = {};
  // First the copy, then the question. A close that lands in between makes the copy old, so the pass is void from its first moment.
  await Promise.all(Object.entries(seenPaths(ws, classId)).map(async ([k, p]) => { pass[k] = await store.get(p) ?? null; }));
  const kept = new Map(), once = { get: (p) => { if (!kept.has(p)) kept.set(p, Promise.resolve(store.get(p))); return kept.get(p); } }; // each value is read once, after the copy
  const ask = (when) => isOpen(once, { ws, classId, studentId, at: when }).catch(() => false);
  if (!await ask(at)) { await store.set(path, null); return null; }
  let good = ms;
  if (!await ask(at + ms)) { let bad = ms; good = 0; while (bad - good > 1000) { const mid = Math.floor((good + bad) / 2); if (await ask(at + mid)) good = mid; else bad = mid; } } // the bell or a timer: the pass ends there, not later
  pass.until = real + good;
  await store.set(path, pass);
  return pass;
}
module.exports = { candidateRules, issuePass, isOpen, seenPaths, PASS_MS, ID };
