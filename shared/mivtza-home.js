/* The mivtza panel on the boys' home page (issue #1683): the days that are left and one button. It shows next to the "locked" card too.
 * It asks the server only for a class that has the mivtza sign (toolGrants/mivtza, written by the server), and opens nothing by itself:
 * the mivtza page and the server check everything again. No approval records are read here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.B3MivtzaHome = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var AGAIN_MS = 5 * 60000, RETRY_MS = 30000;
  var ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  // Whole days in New York from now to the day; null when there is no day.
  function daysTo(day, now) { return /^\d{4}-\d\d-\d\d$/.test(day || '') ? Math.round((Date.parse(day) - Date.parse(ny.format(new Date(now)))) / 86400000) : null; }
  // Nothing is said once the day is over: never a number below zero.
  function countdown(day, now) { var n = daysTo(day, now); return n === null || n < 0 ? '' : n === 0 ? 'Today!' : n === 1 ? '1 day to go' : n + ' days to go'; }

  /* create({ box, now(), ask() -> Promise<{mivtza}>, href, setTimer }) -> { update(key) }   key = class + boy while the panel may show, '' = never */
  function create(o) {
    var doc = o.box.ownerDocument, setT = o.setTimer || setTimeout, key = '', found = null, askedAt = 0, asking = false, count = null, turn = 0;
    function draw() {
      o.box.classList.toggle('hidden', !found);
      if (!found) { o.box.textContent = ''; count = null; return; }
      if (!count) {
        var make = function (tag, cls, text) { var n = doc.createElement(tag); n.className = cls; if (text) n.textContent = text; o.box.appendChild(n); return n; };
        o.box.textContent = '';
        make('strong', 'mivtza-day', 'Yud Shevat • י׳ שבט');
        count = make('span', 'mivtza-count');
        var a = make('a', 'mivtza-open', 'Open Mivtza'); a.href = o.href;
      }
      var text = countdown(found.day, o.now());
      if (count.textContent !== text) count.textContent = text;
      count.hidden = !text;
    }
    function ask() {
      if (!key || asking) return;
      var mine = ++turn; asking = true; askedAt = o.now();
      o.ask().then(function (d) { if (mine === turn) found = d && d.mivtza || null; }, function () { if (mine === turn) askedAt = o.now() - AGAIN_MS + RETRY_MS; })
        .then(function () { if (mine === turn) { asking = false; draw(); } });
    }
    function update(next) {
      if (next !== key) { key = next; found = null; asking = false; turn++; draw(); if (key) ask(); return; }
      if (key && !asking && doc.visibilityState !== 'hidden' && Math.abs(o.now() - askedAt) >= AGAIN_MS) ask();
      draw();
    }
    (function tick() { setT(function () { update(key); tick(); }, RETRY_MS); })(); // midnight, and a new answer every five minutes
    return { update: update };
  }
  return { create: create, countdown: countdown, daysTo: daysTo };
});
