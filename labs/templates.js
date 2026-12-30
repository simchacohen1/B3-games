/* Teacher Labs: start from an existing tool (labs/templates/index.json).
 * A copy is only files: the page of an approved, self-contained tool. It becomes a new tool of the builder when he uploads it, with
 * its own id, so its own saved work, classes and 🔒 switch. The tool it came from is never opened for writing or changed.
 * The copy remembers where it came from in one line of its page: <meta name="sols-template" content="page-questions@1">.
 * Works in the browser (window.B3LabTemplates) and in the unit tests (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.B3LabTemplates = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ID = /^[a-z0-9]+(-[a-z0-9]+){0,5}$/, FILE = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*){0,3}\.(html|js|css|json|txt)$/i;
  var HELPER = 'sols-lab.js';

  // The list, with anything not exactly as expected left out.
  function clean(data) {
    return (data && Array.isArray(data.templates) ? data.templates : []).filter(function (t) {
      return t && ID.test(t.id) && Math.floor(t.version) === t.version && t.version >= 1 &&
        ['name', 'icon', 'about', 'change'].every(function (k) { return typeof t[k] === 'string' && t[k]; }) &&
        Array.isArray(t.files) && t.files.length > 0 && t.files.length <= 40 &&
        t.files.every(function (f) { return f && FILE.test(f.name) && FILE.test(f.from) && f.from.indexOf('..') < 0; }) &&
        t.files.some(function (f) { return f.name === 'index.html'; });
    });
  }
  function stamp(html, t) {
    var line = '<meta name="sols-template" content="' + t.id + '@' + t.version + '">';
    return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, function (head) { return head + '\n' + line; }) : line + '\n' + html;
  }
  function guide(t) {
    return ['# ' + t.name + ': your own copy', '',
      'This is a copy. The original tool does not change, whatever you do here.', '',
      '1. Try it: open index.html on your computer. It saves only in your browser.',
      '2. Change it, by yourself or with an AI such as ChatGPT. ' + t.change,
      '3. Make a ZIP of the files again. Keep index.html at the top.',
      '4. In My lab choose the ZIP, press Preview, tick your classes and press Upload.',
      '5. It stays closed until you open it in "What can the boys use?".', '',
      '## Give this to the AI together with the files', '',
      'Change this tool as I ask. Keep these rules:',
      '- Keep index.html as the only main page, and keep the sols-template line in it.',
      '- Do not load anything from the internet: no outside scripts, fonts, pictures, fetch or links to other sites.',
      '- No sign-in, database, passwords or keys. No localStorage. Use only the SolsLab functions that are already used.',
      '- Do not change ' + HELPER + '. SOLS puts its own current copy in when I upload.',
      '- Save at most once every 2 seconds, 500 times a day and 100 KB each time. false from SolsLab.save means paused, not an error.',
      '- Keep SolsLab.page, onGoToPage and onLock working, so Follow me works.',
      '- Do not put real names of boys, or anything private, in the files.', ''].join('\r\n');
  }
  /* load(t, get) -> [{ name, text }]; get(path) -> Promise<text>. The page is stamped with where it came from. */
  function load(t, get) {
    return Promise.all(t.files.map(function (f) {
      return get(f.from).then(function (text) { return { name: f.name, text: f.name === 'index.html' ? stamp(text, t) : text }; });
    }));
  }
  // What goes in the starter ZIP: the tool, the helper (only so it can be tried at home) and the instructions.
  function starter(t, files, helper) {
    return files.concat([{ name: HELPER, text: helper }, { name: 'START-HERE.md', text: guide(t) }]);
  }
  // An uploaded ZIP may hold the helper from a starter: leave it out, so the joiner puts in the site's current one.
  function withoutHelper(files) {
    return files.filter(function (f) { return f.name.slice(f.name.lastIndexOf('/') + 1).toLowerCase() !== HELPER; });
  }
  return { clean: clean, load: load, starter: starter, withoutHelper: withoutHelper, stamp: stamp };
});
