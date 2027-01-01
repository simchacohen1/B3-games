/* "Also apply to": one change, several classes. For a teacher who teaches several classes at the same time (for example
   B8 ET 1, B8 ET 2 and B8 WT together). On Teacher Home, under the class's choices, the teacher ticks her other classes;
   from then on, every change she makes there (Keep to schedule / Locked / Open, Close until recess, the whole-site switch)
   and in the 🔒 "What can the boys use?" panel is saved for the class she is on AND for every ticked class, one class at a
   time through the same save as before (so the server and the database rules still check each class is hers).
   While the new lock is on, those choices do nothing for the boys, so Teacher Home hides the ticks and "What's open, when"
   (one-lock.html) shows them instead: a group opened or closed there for the whole class goes to each ticked class too.
   The ticks are remembered on this browser, per teacher account and per class she is on. Nothing else changes:
   a teacher who ticks nothing works exactly as before. */
(function (root) {
  'use strict';
  var KEY = 'b3AlsoApply:', VALID = /^[A-Za-z0-9_-]{1,100}$/;

  function uid() {
    try { var u = root.firebase && root.firebase.auth && root.firebase.auth().currentUser; return u && u.uid || ''; } catch (e) { return ''; }
  }
  function load(account) {
    try { var v = JSON.parse(root.localStorage.getItem(KEY + (account || uid())) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function keep(all, account) { try { root.localStorage.setItem(KEY + (account || uid()), JSON.stringify(all)); } catch (e) { /* private mode: nothing kept */ } }
  function clean(list, mainId) {
    var seen = {};
    return (Array.isArray(list) ? list : []).filter(function (c) {
      var ok = c && VALID.test(String(c.id)) && c.id !== mainId && c.id !== 'all' && !seen[c.id];
      if (ok) seen[c.id] = true;
      return ok;
    }).map(function (c) { return { id: String(c.id), name: String(c.name || c.id).slice(0, 80) }; });
  }
  // The other classes ticked for this class: [{ id, name }].
  function selected(mainId, account) { return VALID.test(String(mainId)) ? clean(load(account)[mainId], mainId) : []; }
  function setSelected(mainId, list, account) {
    if (!VALID.test(String(mainId))) return;
    var all = load(account), next = clean(list, mainId);
    if (next.length) all[mainId] = next; else delete all[mainId];
    keep(all, account);
    try { root.dispatchEvent(new root.CustomEvent('b3-also-apply')); } catch (e) { /* old browser */ }
  }
  function names(list) { return list.map(function (c) { return c.name; }).join(', '); }

  // Saves the same change for every ticked class, one after the other. write(classId) -> Promise.
  // -> Promise<{ ok: [{id,name,value: what write gave back}], failed: [{id,name,message}] }>; never rejects.
  function applyToOthers(mainId, write, account) {
    var list = selected(mainId, account), out = { ok: [], failed: [] };
    return list.reduce(function (p, c) {
      return p.then(function () {
        return Promise.resolve().then(function () { return write(c.id); }).then(function (v) { out.ok.push({ id: c.id, name: c.name, value: v }); }, function (e) {
          out.failed.push({ id: c.id, name: c.name, message: e && e.message || 'did not save' });
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }
  // One plain line after a change: what happened in the other classes ('' when none are ticked).
  // more(c): words to add after a class that saved, like " (until 10:42 AM)".
  function report(result, more) {
    if (!result || (!result.ok.length && !result.failed.length)) return '';
    var text = result.ok.length ? 'Also saved for ' + result.ok.map(function (c) { return c.name + (more ? more(c) : ''); }).join(', ') + '.' : '';
    if (result.failed.length) text += (text ? ' ' : '') + 'Not saved for ' + result.failed.map(function (f) { return f.name + ' (' + f.message + ')'; }).join(', ') + '.';
    return text;
  }

  // The tick boxes. opts.mainId(): the class she is on; opts.classes(): every class she can choose [{id,name}].
  // opts.off(): true = nothing to tick here now (hidden). opts.note(names): the small line once a class is ticked.
  function mountPicker(host, opts) {
    var doc = root.document, box = doc.createElement('div'), lastKey = '';
    box.className = 'also-apply'; box.setAttribute('data-also-apply', '');
    host.append(box);
    function draw() {
      var main = opts.off && opts.off() ? '' : String(opts.mainId() || ''), all = clean(opts.classes(), main), ticked = selected(main), on = {};
      ticked.forEach(function (c) { on[c.id] = true; });
      var key = main + '|' + all.map(function (c) { return c.id + (on[c.id] ? '+' : ''); }).join(',');
      if (key === lastKey) return;
      lastKey = key;
      box.replaceChildren();
      host.hidden = !VALID.test(main) || main === 'all' || !all.length;
      if (host.hidden) return;
      var title = doc.createElement('b'); title.textContent = 'Also apply my changes to:';
      box.append(title);
      all.forEach(function (c) {
        var label = doc.createElement('label'), input = doc.createElement('input');
        input.type = 'checkbox'; input.checked = !!on[c.id]; input.setAttribute('data-also-class', c.id);
        input.addEventListener('change', function () {
          var now = selected(main).filter(function (x) { return x.id !== c.id; });
          if (input.checked) now.push(c);
          setSelected(main, now); lastKey = ''; draw();
        });
        label.append(input, ' ' + c.name);
        box.append(label);
      });
      var note = doc.createElement('small');
      note.textContent = ticked.length ? opts.note ? opts.note(names(ticked)) : 'Every change here and in “What can the boys use?” goes to ' + names(ticked) + ' too.' : 'Tick the classes you teach at the same time.';
      box.append(note);
    }
    root.addEventListener('b3-also-apply', function () { lastKey = ''; draw(); });
    var timer = setInterval(draw, 1000);
    draw();
    return { sync: draw, refresh: function () { lastKey = ''; draw(); }, destroy: function () { clearInterval(timer); host.replaceChildren(); } };
  }

  var api = { selected: selected, setSelected: setSelected, applyToOthers: applyToOthers, report: report, mountPicker: mountPicker };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.B3ClassAlso = api;
})(typeof window !== 'undefined' ? window : globalThis);
