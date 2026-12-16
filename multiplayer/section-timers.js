/*
 * Timed "Open all" / "Close all" for each section of the 🔒 "What can the boys use?" panel (multiplayer/center.js draws the panel).
 * Open all / Close all asks for how long: 10 min, 15 min, Rest of today, Until I close it (open it), or Custom. While a section is
 * on a timer it shows what is on, how long is left, and one Stop button. When the time is up the section goes back by itself.
 * The rule and the data live in arcade-open-policy.js (SECTION TIMERS). Everything here goes by the section's id, so it works for
 * any section the panel draws.
 */
(function (root) {
  'use strict';
  var MAX_MINUTES = 1440;   // Custom: up to a whole day, like the class unlock
  function options(open) {
    return [['10', '10 min'], ['15', '15 min'], ['today', 'Rest of today'], ['keep', open ? 'Until I close it' : 'Until I open it'], ['custom', 'Custom…']];
  }
  // What a choice means right now: { until } in ms, or { error }.
  function untilFor(policy, value, customText, now) {
    if (value === 'keep') return { until: policy.FOREVER };
    if (value === 'today') return { until: policy.endOfNewYorkDay(now) };
    var text = String(value === 'custom' ? (customText == null ? '' : customText) : value).trim(), m = Math.round(Number(text));
    if (text === '' || !isFinite(m) || m < 1) return { error: 'Type how many minutes first.' };
    if (m > MAX_MINUTES) return { error: 'Custom can be at most ' + MAX_MINUTES + ' minutes (a whole day).' };
    return { until: now + m * 60000 };
  }
  // "9:42" under an hour, "3 h 20 min" above.
  function left(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    if (s < 3600) return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    var m = Math.ceil(s / 60);
    return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }
  function label(timer, now) {
    if (timer.forever) return timer.open ? 'Open until you close it' : 'Closed until you open it';
    return (timer.open ? 'Open' : 'Closed') + ' for ' + left(timer.until - now) + ' more';
  }
  var CSS = '.bp-timer,.bp-ask{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:6px 10px;font-weight:800;font-size:15px;color:#0f172a}'
    + '.bp-timer{background:#dcfce7;border-bottom:2px solid #86efac}.bp-timer.closed{background:#fee2e2;border-color:#fca5a5}'
    + '.bp-timer .bp-left{flex:1 1 auto;min-width:0;font-variant-numeric:tabular-nums}'
    + '.bp-timer button,.bp-ask button{border:2px solid #cbd5e1;border-radius:12px;background:#fff;color:#1d4ed8;font-weight:800;font-size:14px;padding:4px 10px;cursor:pointer}'
    + '.bp-timer button{background:#b91c1c;border-color:#b91c1c;color:#fff}'
    + '.bp-ask{background:#fef9c3;border-bottom:2px solid #fde047}.bp-ask button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}'
    + '.bp-ask .bp-ask-custom{display:inline-flex;align-items:center;gap:6px}.bp-ask input{width:5em;font-size:15px;font-weight:700;padding:3px 6px;border:2px solid #94a3b8;border-radius:10px}'
    + '.bp-ask .bp-ask-x{margin-left:auto;color:#475569}.bp-ask .bp-ask-err{flex:1 1 100%;color:#b91c1c;font-size:13px}';

  // o = { policy, state(), send(values), now(), redraw() }
  function create(o) {
    var ask = null;   // the open question: { sid, open, custom (box shown), text, error }. Kept here so it survives the panel redrawing.
    var seen = '';
    function el(tag, text, cls) { var n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }
    function button(text, fn, cls) { var b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', fn); return b; }
    if (!document.getElementById('bpTimerStyle')) { var st = el('style', CSS); st.id = 'bpTimerStyle'; document.head.appendChild(st); }

    function start(value) {
      var now = o.now(), r = untilFor(o.policy, value, ask.text, now);
      if (r.error) { ask.error = r.error; o.redraw(); return; }
      var a = ask; ask = null;
      o.redraw();
      o.send(o.policy.sectionWrites(o.state(), a.sid, a.open, r.until, now));
    }
    // The two buttons in a section's heading.
    function buttons(sec) {
      var pair = el('span', null, 'bp-btns');
      [[true, 'Open all', 'chooserOpenGroup-'], [false, 'Close all', 'chooserCloseGroup-']].forEach(function (d) {
        var on = !!ask && ask.sid === sec.sid && ask.open === d[0];
        var b = button(d[1], function () { ask = on ? null : { sid: sec.sid, open: d[0], custom: false, text: '', error: '' }; o.redraw(); });
        b.id = d[2] + sec.sid; b.setAttribute('aria-label', d[1] + ' ' + sec.name); b.setAttribute('aria-expanded', on ? 'true' : 'false');
        pair.appendChild(b);
      });
      return pair;
    }
    // The rows under a section's heading: the running timer, and the "for how long?" question.
    function rows(sec) {
      var out = [], t = o.policy.sectionTimer(o.state(), sec.sid, o.now());
      if (t) {
        var row = el('div', null, 'bp-timer' + (t.open ? '' : ' closed')); row.setAttribute('data-section-timer', sec.sid);
        var text = el('span', '⏱ ' + label(t, o.now()), 'bp-left'); text.setAttribute('data-section-left', sec.sid);
        var stop = button('Stop', function () { o.send(o.policy.sectionStopWrites(o.state(), sec.sid)); });
        stop.setAttribute('data-section-stop', sec.sid); stop.setAttribute('aria-label', 'Stop the timer on ' + sec.name);
        row.append(text, stop); out.push(row);
      }
      if (ask && ask.sid === sec.sid) {
        var q = el('div', null, 'bp-ask'); q.setAttribute('data-section-ask', sec.sid); q.setAttribute('role', 'group');
        q.setAttribute('aria-label', (ask.open ? 'Open all ' : 'Close all ') + sec.name + ': for how long?');
        q.appendChild(el('span', ask.open ? 'Open all for:' : 'Close all for:'));
        options(ask.open).forEach(function (opt) {
          var b = button(opt[1], function () {
            if (opt[0] !== 'custom') { start(opt[0]); return; }
            ask.custom = true; ask.error = ''; o.redraw();
            var box = document.getElementById('sectionCustomMinutes'); if (box) box.focus();
          }, opt[0] === 'custom' && ask.custom ? 'on' : '');
          b.setAttribute('data-for', opt[0]); q.appendChild(b);
        });
        if (ask.custom) {
          var wrap = el('span', null, 'bp-ask-custom'), input = el('input');
          input.id = 'sectionCustomMinutes'; input.type = 'number'; input.min = '1'; input.max = String(MAX_MINUTES); input.step = '1'; input.inputMode = 'numeric';
          input.placeholder = 'e.g. 45'; input.value = ask.text; input.setAttribute('aria-label', 'How many minutes');
          input.addEventListener('input', function () { ask.text = input.value; });
          input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); start('custom'); } });
          var go = button('Start', function () { start('custom'); }, 'on'); go.setAttribute('data-for', 'custom-go');
          wrap.append(input, el('span', 'min'), go); q.appendChild(wrap);
        }
        var x = button('✕', function () { ask = null; o.redraw(); }, 'bp-ask-x'); x.setAttribute('aria-label', 'Cancel'); q.appendChild(x);
        if (ask.error) { var err = el('span', ask.error, 'bp-ask-err'); err.setAttribute('role', 'alert'); q.appendChild(err); }
        out.push(q);
      }
      return out;
    }
    // Every second: the time left counts down; when a timer runs out the panel is drawn again, so the switches show the real answer.
    function tick() {
      var now = o.now(), sig = o.policy.ITEMS.map(function (i) { return o.policy.evaluate(o.state(), i.id, now).open ? 1 : 0; }).join('');
      document.querySelectorAll('[data-section-left]').forEach(function (n) {
        var t = o.policy.sectionTimer(o.state(), n.getAttribute('data-section-left'), now);
        if (t) n.textContent = '⏱ ' + label(t, now); else sig += '!';
      });
      if (seen && sig !== seen) o.redraw();
      seen = sig.replace(/!/g, '');
    }
    return { buttons: buttons, rows: rows, tick: tick };
  }
  var api = { create: create, options: options, untilFor: untilFor, left: left, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3SectionTimers = api;
})(typeof window !== 'undefined' ? window : globalThis);
