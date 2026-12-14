/*
 * Class link failure log (student side).
 *
 * When a boy cannot connect to his teacher's class, this notes WHICH reason he hit and for HOW LONG, so we can see
 * what really causes "Connecting…" problems. It sends one small record per problem to the class-pointer function.
 *
 * What is sent: a reason code, how long (milliseconds), how it ended, the class id, a random id made fresh on every
 * page load, the page version, and the browser family. Nothing that names the boy is sent, and no message text.
 *
 * Join steps (2026-12-14): for each join, how long each step took (connection service, ticket, direct link, admitted), how many
 * tries failed and at which step, and how long the page was in the background. Codes and milliseconds only.
 *
 * Teacher side (2026-12-14): counts only, from the teacher's lesson page: connection-service drops, page stalls over 1 second,
 * and how long boys' joins took on his side. No names, no student ids.
 *
 * Pure logic (reason codes, the episode tracker, the join timer, the teacher counts) lives here so it can be unit tested; the
 * pages wire it up.
 */
(function (root) {
  'use strict';

  // Reasons a connection can be stuck. Anything else is "other".
  const CODES = [
    'no-internet', 'sign-in-rejected', 'not-in-class', 'lesson-list-blocked', 'lesson-list-error', 'relay-unreachable',
    'teacher-unreachable', 'teacher-slow', 'peer-error', 'ticket-401', 'ticket-403', 'ticket-429', 'ticket-5xx', 'ticket-other',
    'removed', 'elsewhere', 'full', 'teacher-refused', 'dropped', 'lesson-moved', 'joining', 'other',
    // Not problems by themselves: there is simply no lesson right now.
    'waiting-for-teacher', 'class-pointer-off', 'lesson-ended'
  ];
  const BENIGN = ['waiting-for-teacher', 'class-pointer-off', 'lesson-ended'];
  const OUTCOMES = ['connected', 'page-closed', 'still-trying', 'lesson-over'];
  const MIN_MS = 8000;        // shorter than this is just normal start-up, not a problem
  const LONG_MS = 90000;      // a problem this long is reported even if the page is later killed without warning
  const MAX_MS = 3600000;

  // Turns the page's own status text into a reason code. The text is never sent, only the code.
  function codeFor(kind, text) {
    const t = String(text || '');
    if (/no internet/i.test(t)) return 'no-internet';
    if (t === 'dropped') return 'dropped';
    if (/sign-in was not accepted/i.test(t)) return 'sign-in-rejected';
    if (/not in a class/i.test(t)) return 'not-in-class';
    if (/lesson list is blocked|PERMISSION_DENIED/i.test(t)) return 'lesson-list-blocked';
    if (/lesson list could not be read/i.test(t)) return 'lesson-list-error';
    if (/connection service could not be reached/i.test(t)) return 'relay-unreachable';
    if (/not reachable yet/i.test(t)) return 'teacher-unreachable';
    if (/did not answer in time/i.test(t)) return 'teacher-slow';
    if (/classroom connection problem/i.test(t)) return 'peer-error';
    if (/error 401|JOIN-401|passcode/i.test(t)) return 'ticket-401';
    if (/error 403|not allowed in this class|turned off|locked/i.test(t)) return 'ticket-403';
    if (/too many tries/i.test(t)) return 'ticket-429';
    if (/server is busy or down/i.test(t)) return 'ticket-5xx';
    if (/refused the request/i.test(t)) return 'ticket-other';
    if (/removed you/i.test(t)) return 'removed';
    if (/another window or tab/i.test(t)) return 'elsewhere';
    if (/class is full/i.test(t)) return 'full';
    if (/did not accept the connection/i.test(t)) return 'teacher-refused';
    if (/moved to a new lesson/i.test(t)) return 'lesson-moved';
    if (/ended the lesson/i.test(t)) return 'lesson-ended';
    if (/Waiting for your teacher to open|No open lesson/i.test(t)) return 'waiting-for-teacher';
    if (/not turned on for your class/i.test(t)) return 'class-pointer-off';
    if (/Connecting|Found your teacher|Joining/i.test(t)) return 'joining';
    return kind === 'bad' ? 'other' : 'joining';
  }

  const randomId = n => {
    try { const a = new Uint8Array(n); root.crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join('').slice(0, n * 2); }
    catch (_) { return Math.random().toString(16).slice(2, 2 + n * 2).padEnd(n * 2, '0'); }
  };

  // Follows one "problem" at a time. Injected clock and sender, so it can be tested without a browser.
  function createTracker(opts) {
    const o = opts || {};
    const now = o.now || Date.now, send = o.send || function () {}, meta = o.meta || function () { return {}; };
    let ep = null;

    function addTime(ts) { if (ep && ep.cur) ep.reasons[ep.cur] = (ep.reasons[ep.cur] || 0) + Math.max(0, ts - ep.curAt); if (ep) ep.curAt = ts; }
    function record(out, ts) {
      const reasons = {};
      Object.keys(ep.reasons).filter(c => CODES.includes(c)).sort((a, b) => ep.reasons[b] - ep.reasons[a]).slice(0, 6)
        .forEach(c => { reasons[c] = Math.min(MAX_MS, Math.round(ep.reasons[c] / 100) * 100); });
      return Object.assign({ ep: ep.id, ms: Math.min(MAX_MS, Math.max(0, ts - ep.start)), out, first: ep.first, last: ep.cur, reasons }, meta());
    }
    function finish(out) {
      if (!ep) return;
      const ts = now(); addTime(ts);
      const rec = ts - ep.start >= MIN_MS ? record(out, ts) : null;
      ep = null;
      if (rec) send(rec);
    }
    return {
      // The page reports every status change here.
      note(code) {
        const c = CODES.includes(code) ? code : 'other', ts = now();
        if (BENIGN.includes(c)) { finish('lesson-over'); return; }
        if (!ep) { ep = { id: randomId(4), start: ts, cur: c, curAt: ts, first: c, reasons: {}, sent: false }; return; }
        if (c !== ep.cur) { addTime(ts); ep.cur = c; }
      },
      connected() { finish('connected'); },
      hide() { finish('page-closed'); },
      // Called now and then: a long problem is reported once even if the page is never closed cleanly.
      tick() {
        if (!ep || ep.sent) return;
        const ts = now();
        if (ts - ep.start < LONG_MS) return;
        ep.sent = true; addTime(ts);
        send(record('still-trying', ts));
      },
      active() { return !!ep; }
    };
  }

  function browserFamily() {
    const ua = (root.navigator && root.navigator.userAgent) || '';
    const family = /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /CriOS|Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
    return { ua: family, mobile: /Mobi|Android|iPhone|iPad/.test(ua) };
  }

  // ---------- Join steps (boy side, 2026-12-14) ----------
  // A boy's join has four steps, in this order. The timer notes how long each took on the attempt that got in, how many attempts
  // failed and at which step, and how long the page was in the background meanwhile. Codes and milliseconds only.
  //   peer   = the connection service (peer.sols.tools) said hello
  //   ticket = the school server gave him a join ticket
  //   open   = the direct link to the teacher's page opened
  //   admit  = the teacher's page checked the ticket and let him in
  const JOIN_STEPS = ['peer', 'ticket', 'open', 'admit'];
  const JOIN_OUTCOMES = ['connected', 'page-closed', 'still-trying', 'lesson-over'];
  function createJoinTimer(opts) {
    const o = opts || {};
    const now = o.now || Date.now, send = o.send || function () {}, meta = o.meta || function () { return {}; };
    let ep = null;
    function closeHidden(ts) { if (ep && ep.hiddenAt) { ep.hiddenMs += Math.max(0, ts - ep.hiddenAt); ep.hiddenAt = ts; } }
    function failAttempt() {
      if (!ep || !ep.attempt) return;
      const stage = JOIN_STEPS[ep.attempt.done.length] || 'admit';
      ep.fails[stage] = (ep.fails[stage] || 0) + 1;
      ep.attempt = null;
    }
    function record(out, ts) {
      closeHidden(ts);
      const steps = {};
      const good = out === 'connected' ? ep.lastSteps : (ep.attempt ? ep.attempt.steps : ep.lastSteps);
      if (good) for (const k of JOIN_STEPS) if (Number.isFinite(good[k])) steps[k] = Math.min(MAX_MS, Math.max(0, Math.round(good[k])));
      const fails = {};
      for (const k of JOIN_STEPS) if (ep.fails[k]) fails[k] = Math.min(999, ep.fails[k]);
      return Object.assign({
        kind: 'join', ep: ep.id, out, ms: Math.min(MAX_MS, Math.max(0, ts - ep.start)), tries: Math.min(999, ep.tries),
        steps, fails, hidden: Math.min(MAX_MS, Math.round(ep.hiddenMs)),
        stuck: out === 'connected' ? '' : (ep.attempt ? JOIN_STEPS[ep.attempt.done.length] || 'admit' : '')
      }, meta());
    }
    function finish(out) {
      if (!ep) return;
      const ts = now();
      if (out !== 'connected') failAttempt();
      const rec = record(out, ts);
      ep = null;
      send(rec);
    }
    return {
      // A new try starts (connectPresence). A try that was still going counts as failed at the step it had reached.
      begin(hidden) {
        const ts = now();
        if (!ep) ep = { id: randomId(4), start: ts, tries: 0, fails: {}, hiddenMs: 0, hiddenAt: hidden ? ts : 0, attempt: null, lastSteps: null, sent: false };
        failAttempt();
        ep.tries++;
        ep.attempt = { start: ts, steps: {}, done: [] };
      },
      // A step of the current try finished (steps out of order or repeated are ignored).
      step(name) {
        if (!ep || !ep.attempt) return;
        const a = ep.attempt, want = JOIN_STEPS[a.done.length];
        if (name !== want) return;
        a.done.push(name); a.steps[name] = now() - a.start;
        if (name === 'admit') { ep.lastSteps = a.steps; finish('connected'); }
      },
      fail() { failAttempt(); },
      // The page went to the background or came back: background tabs run their timers slowly, so this time is reported apart.
      visibility(hidden) {
        if (!ep) return;
        const ts = now();
        if (hidden) { if (!ep.hiddenAt) ep.hiddenAt = ts; } else { closeHidden(ts); ep.hiddenAt = 0; }
      },
      // The lesson ended or the page closed before he got in.
      abandon(out) { if (ep) finish(JOIN_OUTCOMES.includes(out) ? out : 'page-closed'); },
      tick() {
        if (!ep || ep.sent) return;
        const ts = now();
        if (ts - ep.start < LONG_MS) return;
        ep.sent = true; send(record('still-trying', ts));
      },
      active() { return !!ep; },
      stage() { return ep && ep.attempt ? JOIN_STEPS[ep.attempt.done.length] || 'admit' : ''; }
    };
  }

  // ---------- Teacher side (2026-12-14) ----------
  // Counts only, never names: connection-service drops, main-thread stalls, and how long each boy's join took on the teacher's side.
  const STALL_MS = 1000;
  // A timer meant to run every intervalMs that ran gapMs later: the page was stuck for the difference (only counted while visible).
  function stallFrom(gapMs, intervalMs) { const extra = gapMs - intervalMs; return extra >= STALL_MS ? Math.round(extra) : 0; }
  const TEACHER_KEYS = ['sigDrops', 'sigStuck', 'sigDownMs', 'sigDownMax', 'stalls', 'stallMs', 'stallMax', 'incoming', 'opened', 'openMax', 'openSlow',
    'verified', 'verifyBad', 'verifyMax', 'admitted', 'admitMax', 'admitSlow', 'iaPacks', 'iaPackMs', 'iaPackMax', 'iaKbMax', 'iaSends', 'boys'];
  function createTeacherStats(opts) {
    const o = opts || {};
    const now = o.now || Date.now;
    let c = {}, since = now(), downAt = 0, notable = false;
    const add = (k, v) => { c[k] = (c[k] || 0) + (v === undefined ? 1 : v); };
    const max = (k, v) => { c[k] = Math.max(c[k] || 0, Math.round(v)); };
    return {
      sigDrop() { add('sigDrops'); if (!downAt) downAt = now(); notable = true; },
      sigBack() { if (!downAt) return; const ms = now() - downAt; downAt = 0; add('sigDownMs', Math.round(ms)); max('sigDownMax', ms); },
      sigStuck() { add('sigStuck'); notable = true; },
      stall(ms) { if (!(ms >= STALL_MS)) return; add('stalls'); add('stallMs', Math.round(ms)); max('stallMax', ms); notable = true; },
      incoming() { add('incoming'); },
      opened(ms) { add('opened'); max('openMax', ms); if (ms > 3000) { add('openSlow'); notable = true; } },
      verified(ms, ok) { if (ok) add('verified'); else { add('verifyBad'); notable = true; } max('verifyMax', ms); },
      admitted(ms) { add('admitted'); max('admitMax', ms); if (ms > 5000) { add('admitSlow'); notable = true; } },
      iaPack(ms, bytes) { add('iaPacks'); add('iaPackMs', Math.round(ms)); max('iaPackMax', ms); max('iaKbMax', (bytes || 0) / 1024); if (ms > 500) notable = true; },
      iaSend() { add('iaSends'); },
      // Something worth sending now (a drop, a stall, a slow join)? Otherwise the page waits and sends a quiet summary later.
      notable() { return notable; },
      empty() { return !Object.keys(c).some(k => c[k]); },
      // The record to send, then start counting afresh. A drop still going is counted up to now.
      take(extra) {
        const ts = now();
        if (downAt) { const ms = ts - downAt; add('sigDownMs', Math.round(ms)); max('sigDownMax', ms); downAt = ts; }
        const out = { kind: 'teacher', span: Math.min(MAX_MS, Math.max(0, ts - since)) };
        const e = extra || {};
        for (const k of TEACHER_KEYS) { const v = k in e ? e[k] : c[k]; if (Number.isFinite(v) && v > 0) out[k] = Math.min(MAX_MS, Math.round(v)); }
        c = {}; since = ts; notable = false;
        return out;
      }
    };
  }

  const api = { CODES, BENIGN, OUTCOMES, MIN_MS, LONG_MS, MAX_MS, codeFor, createTracker, browserFamily,
    JOIN_STEPS, createJoinTimer, STALL_MS, stallFrom, TEACHER_KEYS, createTeacherStats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ClassPointerLinkLog = api;
})(typeof window === 'undefined' ? globalThis : window);
