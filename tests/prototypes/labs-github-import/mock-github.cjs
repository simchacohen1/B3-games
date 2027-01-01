'use strict';
// A pretend GitHub for the prototype's tests. No network. It is strict where the real one is: a token works only for the repositories it
// was made for, only to read, only for an hour, and only while the repository is still connected.
const { gitHash } = require('./import-core.cjs');
const no = (m, status) => { throw Object.assign(new Error('GitHub: ' + m), { status }); };

module.exports = function mockGithub(now) {
  const people = {}, installs = {}, repos = {}, tokens = {}, calls = [];
  let n = 0;
  const seen = (what, x) => calls.push([what, x]);
  function check(token, repoId) {
    const t = tokens[token];
    if (!t || t.exp < now()) no('bad token', 401);
    if (!t.repositoryIds.includes(repoId) || !installs[t.installationId]?.repoIds.includes(repoId)) no('not found', 404);
    return repos[repoId];
  }
  return {
    calls, installs, repos, tokens,
    person(code, installationIds) { people[code] = installationIds; },
    install(id, repoIds, extra = {}) { installs[id] = { repoIds, selection: 'selected', permissions: { contents: 'read', metadata: 'read' }, ...extra }; },
    repo(id, name, isPrivate = false) { repos[id] = { id, name, private: isPrivate, branches: {}, commits: {} }; },
    // files: { path: text | Buffer | { mode, data } }   -> the new commit's id
    commit(id, branch, files, extra = {}) {
      const sha = String(++n).padStart(40, 'a'), r = repos[id], blobs = {};
      const entries = Object.entries(files).map(([path, f]) => {
        const data = Buffer.from(f && f.mode ? f.data || '' : f), hash = gitHash(data); blobs[hash] = data;
        return { path, mode: f && f.mode || '100644', type: f && f.mode === '160000' ? 'commit' : 'blob', sha: hash, size: data.length };
      });
      r.commits[sha] = { entries, blobs, branch, ...extra }; r.branches[branch] = sha;
      return sha;
    },
    async installationsOf(code) { seen('installationsOf'); const p = people[code]; delete people[code]; return p || no('bad code', 401); },
    async installation(id) { const i = installs[id] || no('not found', 404); return { selection: i.selection, permissions: i.permissions }; },
    async repositories(id) { const i = installs[id] || no('not found', 404); return i.repoIds.map(r => ({ id: r, name: repos[r].name, private: repos[r].private })); },
    async token(installationId, ask) {
      const i = installs[installationId] || no('not found', 404); seen('token', ask);
      if (ask.repositoryIds.some(r => !i.repoIds.includes(r))) no('repository not in installation', 422);
      const token = 'ghs_PRETEND_' + (++n); tokens[token] = { ...ask, installationId, exp: now() + 3600000 }; return token;
    },
    async head(token, id, branch) { return check(token, id).branches[branch] || no('no branch', 404); },
    async onBranch(token, id, sha, branch) { return check(token, id).commits[sha]?.branch === branch; },
    async tree(token, id, sha) { const c = check(token, id).commits[sha] || no('no commit', 404); seen('tree', sha); return { truncated: !!c.truncated, entries: c.entries }; },
    async blob(token, id, sha) { const r = check(token, id); seen('blob', sha); for (const c of Object.values(r.commits)) if (c.blobs[sha]) return c.corrupt ? Buffer.from(c.blobs[sha].toString().replace(/./, '#')) : c.blobs[sha]; return no('no blob', 404); },
  };
};
