/* Teacher Labs: try a tool BEFORE it is uploaded. Nothing is sent or saved, and only pretend names are used.
 * The tool runs in a frame with no address of its own (no allow-same-origin), so it cannot reach this page, the sign-in, cookies or
 * storage; and with the same rules the server gives an uploaded tool (class-activities-core.cjs pageHeaders): no network at all.
 * It talks to this page only through the usual bridge (bridge.js), and every answer here is made up.
 * Works in the browser (window.B3LabPreview) and in the unit tests (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.B3LabPreview = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SANDBOX = 'allow-scripts allow-forms allow-modals';
  var CSP = ["default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data:', 'media-src data: blob:', "connect-src 'none'", 'worker-src blob:', "form-action 'none'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'"].join('; ');
  // The rules come first, before anything of the tool. A second doctype or head later in the page is ignored by the browser.
  function page(html) { return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + CSP + '">' + html; }

  // Pretend answers. work is kept while the preview is open, so a teacher can answer as a boy and then look as a teacher.
  function ops(role, work) {
    function teacherOnly(value) { if (role !== 'teacher') throw new Error('Only for teachers.'); return value; }
    return {
      me: function () { return { role: role, firstName: role === 'teacher' ? 'Teacher' : 'Test', className: 'Test class', classId: 'test', test: true }; },
      save: function (key, json) { if (role === 'student') work[key] = { json: json, at: Date.now() }; return true; },
      load: function (key) { return role === 'student' && Object.prototype.hasOwnProperty.call(work, key) ? work[key].json : null; },
      classList: function () { return teacherOnly([{ id: 'test', name: 'Test class', students: [{ id: 'boy1', name: 'Test Boy One' }, { id: 'boy2', name: 'Test Boy Two' }] }]); },
      allWork: function () {
        return teacherOnly(Object.keys(work).map(function (key) { return { classId: 'test', className: 'Test class', studentId: 'boy1', name: 'Test Boy One', key: key, value: JSON.parse(work[key].json), at: work[key].at }; }));
      }
    };
  }
  /* open({ html, role, work, box, bridge, win, doc }) -> close() */
  function open(o) {
    var frame = o.doc.createElement('iframe');
    frame.setAttribute('sandbox', SANDBOX);   // first, before there is anything in it
    frame.setAttribute('allow', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.title = 'Preview of your tool';
    var bridge = o.bridge.attach({ frame: frame, win: o.win, ops: ops(o.role, o.work) });
    frame.srcdoc = page(o.html);
    o.box.appendChild(frame);
    return function () { bridge.detach(); if (frame.parentNode) frame.parentNode.removeChild(frame); };
  }
  return { open: open, ops: ops, page: page, SANDBOX: SANDBOX, CSP: CSP };
});
