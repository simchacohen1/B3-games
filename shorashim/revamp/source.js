/* Shorashim: the ONE learning source of a class (owner 2026-12-28). The teacher alone chooses it: the regular path (vocab1), one perek of Bereishis, or a list.
   Pure: no DOM, no Firebase.
   A perek is saved as listKey "c-perek12": the database rules accept a key of that shape already, so nothing in them changes. It is a name only, never a stored list.
   Every word keeps its own progress on every source. The saved starting level (profile.start, one for each boy) is different: it is a place in ONE list. So each
   switch is written down beside the class's lists (lists/c-sourcelog, one small "word" for each switch: en = "<from> <to> <when> <the setting's time before>"), and a
   level counts only on the list the class was on when the boy got it. On any other list his place comes from the words he mastered, and the saved level is left alone.
   Nobody is ever asked for a word check, on any list (owner 2026-12-28, issue 1606): a boy with no level starts at the beginning and his place comes from his words.
   An old retake note stays in his record and is not read. A level the teacher once set, or one he got himself, still counts on the list it belongs to. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimSource = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const LOG_ID = 'c-sourcelog', PATH = 'vocab1', PEREK = /^c-perek([1-9]|[1-4][0-9]|50)$/, KEY = /^[a-z0-9-]{3,40}$/;
  const perekOf = key => { const m = PEREK.exec(String(key || '')); return m ? m[1] : ''; };
  const perekKey = n => { const k = 'c-perek' + n; if (!PEREK.test(k)) throw new Error('no perek ' + n); return k; };
  const kindOf = key => (key === PATH ? 'path' : perekOf(key) ? 'perek' : key === 'booklet' ? 'booklet' : 'list');

  /* one switch, as it is written: { id, word } */
  function entry(from, to, at, before) {
    if (!KEY.test(from) || !KEY.test(to)) throw new Error('bad list');
    const en = [from, to, at, Number(before) || 0].join(' '); if (en.length > 80) throw new Error('bad list');
    return { id: 's-' + at, word: { he: 'מקור', en, o: 0 } };
  }
  /* the switches, oldest first. A switch made by an older page, which writes none, is worked out from the setting itself. */
  function readLog(stored, settings) {
    const s = settings || {}, key = String(s.listKey || PATH);
    const log = Object.values((stored && stored.words) || {}).map(w => String((w && w.en) || '').split(' ')).filter(x => x.length === 4 && KEY.test(x[0]) && KEY.test(x[1]) && Number(x[2]) > 0)
      .map(x => ({ from: x[0], to: x[1], at: Number(x[2]), before: Number(x[3]) || 0 })).sort((a, b) => a.at - b.at);
    const last = log[log.length - 1];
    if (last && last.to !== key) log.push({ from: last.to, to: key, at: Math.max(last.at + 1, Number(s.updatedAt) || 0), before: last.at });
    return log;
  }
  /* the list the class was on at this time */
  function sourceAt(log, t, key) { if (!log.length) return key; let on = log[0].from; log.forEach(e => { if (e.at <= t) on = e.to; }); return on; }

  /* ---------- one boy on other words than his class (owner 2026-12-29, issue 1631). Only the teacher chooses it.
     Kept beside the class's lists (lists/c-boysources), where only the class's teacher can write. Never in the boy's own record: a boy may write there.
     Every choice is one small new "word", nothing is written over: id = b-<tag>-<when>, en = "<list or CLASS> <when>". The newest one counts; CLASS = back to the class's
     list. tag = a code made from the student number, so the number itself is not in the class's lists. */
  const BOYS_ID = 'c-boysources', CLASS = 'class';
  function hash(s, seed) {   // 53 bits, the same on every computer
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
  }
  const boyTag = id => { const s = String(id || ''); if (!s) throw new Error('no boy'); return 'b-' + hash(s, 1) + hash(s, 2) + '-'; };
  const boyKey = k => k === CLASS || k === PATH || /^c-[a-z0-9]{3,38}$/.test(k) && ![LOG_ID, BOYS_ID].includes(k) && (!/^c-perek/.test(k) || !!perekOf(k));
  function boyEntry(id, to, at) { if (!boyKey(to) || !(at > 0)) throw new Error('bad list'); return { id: boyTag(id) + Math.floor(at).toString(36), word: { he: 'מקור', en: to + ' ' + Math.floor(at), o: 0 } }; }
  /* the teacher's choices for this boy, oldest first: [{ to, at }] */
  function readBoy(stored, id) {
    const tag = boyTag(id), w = (stored && stored.words) || {};
    return Object.keys(w).filter(k => k.indexOf(tag) === 0).map(k => String((w[k] && w[k].en) || '').split(' ')).filter(x => x.length === 2 && boyKey(x[0]) && Number(x[1]) > 0)
      .map(x => ({ to: x[0], at: Number(x[1]) })).sort((a, b) => a.at - b.at);
  }
  /* The list this boy is on: { key, own, events }. own = chosen for him alone; events = his switches, the class's and his own together, as readLog gives them. */
  function forBoy(o) {
    const s = o.settings || {}, classKey = String(s.listKey || PATH), log = readLog(o.log, s), mine = o.mine || [];
    if (!mine.length) return { key: classKey, own: false, events: log };
    let own = '', on = sourceAt(log, 0, classKey), before = 0; const events = [], times = Array.from(new Set(log.concat(mine).map(e => e.at))).sort((a, b) => a - b);
    for (const at of times) {
      mine.forEach(e => { if (e.at === at) own = e.to === CLASS ? '' : e.to; });
      const to = own || sourceAt(log, at, classKey); if (to !== on) { events.push({ from: on, to, at, before }); on = to; before = at; }
    }
    return { key: own || classKey, own: !!own, events };
  }

  /* What counts for this boy on his list now. key and events = forBoy (left out: he is on the class's list).
     data = his saved record. Gives { profile, teacher, unlocked } to work out his place with; own = his saved level belongs to this list; keep = he has no level on this
     list: his place comes from the words he mastered, no level is written, and one saved for another list is never written over. */
  function view(o) {
    const d = o.data || {}, p = d.profile || {}, t = d.teacher || {}, u = (d.points && d.points.unlocked) || {}, s = o.settings || {}, key = String(o.key || s.listKey || PATH), clog = readLog(o.log, s), log = o.events || clog;
    const placedAt = Number(p.placedAt) || 0, retakeAt = Number(t.retakeAt) || 0, had = Number(p.start) >= 1;
    const oldSwitch = new Set(clog.map(e => e.at).concat(clog.map(e => e.before), clog.length ? [] : [Number(s.updatedAt) || 0]).filter(Boolean));
    const bySwitch = retakeAt > placedAt && oldSwitch.has(retakeAt);   // the note an old switch left, not a request by the teacher
    const own = had && !bySwitch && sourceAt(log, placedAt, key) === key;
    const teacher = {};
    if (Number(t.startLevel) >= 1 && (own || key === PATH) && sourceAt(log, Number(t.updatedAt) || 0, key) === key) { teacher.startLevel = t.startLevel; teacher.updatedAt = t.updatedAt; }
    const unlocked = {}; Object.keys(u).forEach(k => { if (!/^retestb?:/.test(k) || sourceAt(log, Number(u[k]) || 0, key) === key) unlocked[k] = u[k]; });
    if (own) return { profile: p, teacher, unlocked, own: true, keep: false };
    const side = {}; ['theme', 'totalActiveSeconds', 'lastActive', 'audioOn', 'createdAt'].forEach(k => { if (p[k] != null) side[k] = p[k]; });
    return { profile: Object.assign({ start: 1 }, side), teacher, unlocked, own: false, keep: !teacher.startLevel };
  }
  return { LOG_ID, BOYS_ID, CLASS, PATH, perekOf, perekKey, kindOf, entry, readLog, sourceAt, boyTag, boyEntry, readBoy, forBoy, view };
});
