'use strict';
// PROTOTYPE for issue #1657 (docs/labs-github-import-spec.md). Used only by tests: no page, function or deploy loads it.
// A builder teacher imports a tool from his own GitHub repository: connect -> choose -> import one exact commit as a DRAFT -> preview ->
// publish to his own classes -> roll back. Everything outside is handed in: github (a pretend one in the tests), data, now, random.
// The files a repository holds are only data here. They are checked by the same ZIP reader as an uploaded ZIP (labs/zip.js) and
// joined by the same joiner (labs/bundle.js). Nothing from a repository is ever run.
const crypto = require('node:crypto');
const Zip = require('../../../labs/zip.js');
const { bundle } = require('../../../labs/bundle.js');
const { makeZip } = require('../../helpers/make-zip.cjs');

const SHA = /^[0-9a-f]{40}$/;
const BRANCH = /^(?!\/)(?!.*(\.\.|\/\/|@\{|\\))[A-Za-z0-9._\/-]{1,200}$/;
const MAX_BYTES = 5 * 1024 * 1024;      // the finished page, as today. A larger cap comes only from #1651.
const LIMITS = { files: 300, fileBytes: 5 * 1024 * 1024, totalBytes: 7 * 1024 * 1024, keep: 5, stateMs: 10 * 60 * 1000, gapMs: 10 * 1000, perHour: 20 };
// Folders that are never part of a finished page. A tool that needs a build must be built first and import its finished folder.
const SKIP = /(^|\/)(\.git|\.github|node_modules)(\/|$)/;
const NEEDS_SERVER = /(^|\/)(firebase\.json|database\.rules\.json|firestore\.rules|storage\.rules|Dockerfile|Procfile|server\.(js|ts|py)|requirements\.txt)$|\.(php|py|rb|go|java|cs)$/i;
const fail = (message, code = 400) => Object.assign(new Error(message), { code });
const gitHash = data => crypto.createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex');

function create({ github, data, now, random, helper = '', ownerUid = '', firstReview = true }) {
  // data: { teachers: {uid: {builder, classIds}}, links: {}, states: {}, tools: {}, log: [], hits: {} }   (server-only records)
  const teacher = uid => { const t = data.teachers[uid]; if (!t || t.builder !== true) throw fail('Your account is not set up as a lab builder.', 403); return t; };
  const own = (uid, id) => { teacher(uid); const t = Object.hasOwn(data.tools, id) ? data.tools[id] : null; if (!t || t.owner !== uid) throw fail('You can only change your own tools.', 404); return t; };
  const log = (what, uid, extra) => data.log.push({ what, uid, at: now(), ...extra });
  const linkOf = uid => { const l = data.links[uid]; if (!l) throw fail('Connect GitHub first.', 409); return l; };

  // 1. Connect. The state ties the answer from GitHub to this teacher, once, for 10 minutes.
  function begin(uid) { teacher(uid); const state = random(); data.states[state] = { uid, exp: now() + LIMITS.stateMs }; return { state }; }
  async function finish(uid, { state, code, installationId }) {
    teacher(uid);
    const s = Object.hasOwn(data.states, state) ? data.states[state] : null; delete data.states[state];
    if (!s || s.uid !== uid || s.exp < now()) throw fail('That GitHub answer is not valid any more. Connect again.', 403);
    // The installation number comes from the address bar, so it proves nothing: GitHub must say this person may use it.
    const mine = await github.installationsOf(code);
    if (!mine.includes(installationId)) throw fail('That GitHub connection is not yours.', 403);
    const info = await github.installation(installationId);
    if (info.selection !== 'selected') throw fail('Choose "Only select repositories" on GitHub, then connect again.', 403);
    if (Object.entries(info.permissions).some(([k, v]) => !['contents', 'metadata'].includes(k) || v !== 'read')) throw fail('The connection must be read-only.', 403);
    data.links[uid] = { installationId, at: now() };   // no token is kept
    log('connect', uid, { installationId });
  }
  function disconnect(uid) { teacher(uid); delete data.links[uid]; log('disconnect', uid); }   // published tools stay
  const repos = async uid => { teacher(uid); return github.repositories(linkOf(uid).installationId); };

  function rate(uid) {
    const t = now(), hits = (data.hits[uid] || []).filter(x => x > t - 3600000);
    if (hits.length && t - hits[hits.length - 1] < LIMITS.gapMs) throw fail('Wait a few seconds, then try again.', 429);
    if (hits.length >= LIMITS.perHour) throw fail('That is a lot of imports for one hour. Try again later.', 429);
    data.hits[uid] = [...hits, t];
  }

  // 2. Import one exact commit as a draft. Boys see nothing of it.
  async function importDraft(uid, { repoId, branch, sha, folder = '', entry, toolId, name }) {
    teacher(uid);
    const tool = toolId ? own(uid, toolId) : null, link = linkOf(uid);
    if (!BRANCH.test(String(branch || ''))) throw fail('Choose a branch.');
    if (sha !== undefined && !SHA.test(sha)) throw fail('Choose a commit.');
    if (folder && (/(^|\/)\.{1,2}(\/|$)|\\|^\/|\/$/.test(folder))) throw fail('Choose a folder of the repository.');
    rate(uid);
    // Asked again on every import, so a repository taken away on GitHub stops at once.
    const repo = (await github.repositories(link.installationId)).find(r => r.id === repoId);
    if (!repo) throw fail('This repository is not connected any more.', 403);
    if (repo.private !== false) throw fail('Only public repositories can be used for now.', 403);
    const token = await github.token(link.installationId, { repositoryIds: [repoId], permissions: { contents: 'read', metadata: 'read' } });
    const commit = sha || await github.head(token, repoId, branch);
    if (!SHA.test(commit)) throw fail('GitHub did not name a commit.', 502);
    if (!await github.onBranch(token, repoId, commit, branch)) throw fail('That commit is not on this branch.');
    const tree = await github.tree(token, repoId, commit);
    if (tree.truncated) throw fail('The repository is too big to read. Put the finished tool in a smaller repository.', 413);
    const inside = folder ? tree.entries.filter(e => e.path.startsWith(folder + '/')).map(e => ({ ...e, path: e.path.slice(folder.length + 1) })) : tree.entries;
    if (inside.some(e => e.mode === '120000')) throw fail('The tool has a link to another file. Links are not allowed.');
    if (inside.some(e => e.mode === '160000')) throw fail('The tool has another repository inside it. That is not allowed.');
    const files = inside.filter(e => e.type === 'blob' && !SKIP.test(e.path));
    const server = files.find(e => NEEDS_SERVER.test(e.path));
    if (server) throw fail('This project has its own server part (' + server.path + '). SOLS Labs runs only pages. Ask the office for a review.', 422);
    if (!files.length) throw fail('There are no files here.');
    if (files.length > LIMITS.files) throw fail('That is more than ' + LIMITS.files + ' files.', 413);
    if (files.some(e => e.size > LIMITS.fileBytes) || files.reduce((n, e) => n + e.size, 0) > LIMITS.totalBytes) throw fail('The files are too big.', 413);
    const entries = [];
    for (const e of files) {
      const body = await github.blob(token, repoId, e.sha);
      if (body.length !== e.size || gitHash(body) !== e.sha) throw fail('A file from GitHub did not arrive whole. Try again.', 502);
      if (body.subarray(0, 40).toString().startsWith('version https://git-lfs')) throw fail(e.path + ' is stored in Git LFS, which is not supported.');
      entries.push({ name: e.path, data: body });
    }
    // From here on it is the same as an uploaded ZIP: same names, types, sizes, main page and joining.
    const z = await Zip.open(makeZip(entries), entry ? { main: entry } : {});
    if (entry && !z.files.some(f => f.name === entry && /\.html?$/i.test(f.name))) throw fail('Choose the main page (.html).');
    const page = bundle(z.files, { helper, main: entry || z.main, maxChars: MAX_BYTES });
    if (page.outside.length) throw fail('The tool loads something from the internet (' + page.outside[0] + '). Put that file in the repository.');
    if (page.missing.length) throw fail('The page asks for a file that is not there: ' + page.missing[0]);
    if (Buffer.byteLength(page.html) > MAX_BYTES) throw fail('The finished tool is bigger than 5 MB.', 413);
    const id = toolId || 'lb_' + random();
    const target = tool || (data.tools[id] = { owner: uid, name: String(name || 'Imported tool').slice(0, 60), classIds: {}, live: 0, next: 1, versions: {} });
    const n = target.next++;
    target.versions[n] = { state: 'draft', html: page.html, hash: crypto.createHash('sha256').update(page.html).digest('hex'), at: now(), source: { repoId, repo: repo.name, branch, sha: commit } };
    const old = Object.keys(target.versions).map(Number).filter(v => v !== target.live).sort((x, y) => y - x).slice(LIMITS.keep);
    for (const v of old) delete target.versions[v];
    log('import', uid, { id, version: n, repoId, sha: commit });
    return { id, version: n, sha: commit };
  }
  const draft = (uid, id, n) => { const v = own(uid, id).versions[n]; if (!v) throw fail('That version is not kept any more.', 404); return v; };
  const preview = (uid, id, n) => { const v = draft(uid, id, n); return { html: v.html, hash: v.hash, source: v.source }; };

  // The owner took the builder switch away: the connection goes at once, and so do answers from GitHub that are still on their way.
  function builderRemoved(uid) {
    if (data.teachers[uid]) data.teachers[uid].builder = false;
    delete data.links[uid];
    for (const [k, s] of Object.entries(data.states)) if (s.uid === uid) delete data.states[k];
    log('builderRemoved', uid);
  }
  // The owner looks at a tool's first import. His yes is for that exact page (its hash); after it, the tool's later versions do not wait.
  function ownerLook(uid, id, n) {
    if (!ownerUid || uid !== ownerUid) throw fail('Only the owner can do that.', 403);
    const t = Object.hasOwn(data.tools, id) ? data.tools[id] : null, v = t && t.versions[n];
    if (!v) throw fail('That version is not kept any more.', 404);
    return { t, v };
  }
  const ownerPreview = (uid, id, n) => { const { v } = ownerLook(uid, id, n); return { html: v.html, hash: v.hash, source: v.source }; };
  function ownerApprove(uid, { id, version, hash }) {
    const { t, v } = ownerLook(uid, id, version);
    if (v.hash !== hash) throw fail('Look at the preview again.', 409);
    t.reviewed = { hash, by: uid, at: now() };
    log('ownerApprove', uid, { id, version, hash });
  }

  // 3. Publish exactly what was previewed (its hash), to classes that are his. Going back is the same step with an older version.
  function publish(uid, { id, version, hash, classIds, seenLive }) {
    const t = own(uid, id), v = draft(uid, id, version), mine = teacher(uid).classIds;
    if (v.hash !== hash) throw fail('Look at the preview again before you publish.', 409);
    if (t.live !== seenLive) throw fail('Another version was published in the meantime. Look again.', 409);
    if (!Array.isArray(classIds) || !classIds.length) throw fail('Tick at least one class.');
    if (classIds.some(c => !mine.includes(c))) throw fail('Choose only your own classes.', 403);
    if (firstReview && !t.live && (!t.reviewed || t.reviewed.hash !== hash)) throw fail('The owner looks at a tool\'s first import before it is published.', 409);
    t.classIds = Object.fromEntries(classIds.map(c => [c, true])); t.live = version; v.state = 'published';
    log('publish', uid, { id, version, sha: v.source.sha, classIds });
  }
  // Is there something newer? It only says so. It never imports or publishes.
  async function update(uid, id) {
    const t = own(uid, id), last = t.versions[Math.max(...Object.keys(t.versions).map(Number))].source, link = linkOf(uid);
    const repo = (await github.repositories(link.installationId)).find(r => r.id === last.repoId);
    if (!repo) throw fail('This repository is not connected any more.', 403);
    if (repo.private !== false) throw fail('Only public repositories can be used for now.', 403);
    const token = await github.token(link.installationId, { repositoryIds: [last.repoId], permissions: { contents: 'read', metadata: 'read' } });
    const sha = await github.head(token, last.repoId, last.branch);
    return { newer: sha !== last.sha, sha };
  }
  // What a boy gets: the published version, only in a class it was published to. No source, no draft, no list of versions.
  function forBoy(classId, id) {
    const t = Object.hasOwn(data.tools, id) ? data.tools[id] : null;
    if (!t || !t.live || t.classIds[classId] !== true || data.teachers[t.owner]?.builder !== true) throw fail('That tool is not available.', 404);
    return { id, name: t.name, html: t.versions[t.live].html };
  }
  return { begin, finish, disconnect, builderRemoved, ownerPreview, ownerApprove, repos, importDraft, preview, publish, update, forBoy };
}
module.exports = { create, gitHash, LIMITS };
