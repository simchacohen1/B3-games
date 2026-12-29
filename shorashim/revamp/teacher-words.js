/* Shorashim teacher page: one boy's own words (issue 1616). A click on his name, or on one of his numbers, opens the words behind it: Hebrew, English and status.
   Read only, and nothing is read for it: the page already holds the boy's record and every word list. */
(function (root, factory) {
  const node = typeof require === 'function' && typeof module === 'object', api = factory(node ? require('./engine.js') : root.ShorashimEngine, node ? require('./lists.js') : root.ShorashimLists);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ShorashimTeacherWords = api;
})(typeof window !== 'undefined' ? window : globalThis, function (E, L) {
  'use strict';
  const RANK = { mastered: 3, learning: 2, needs: 1 }, rank = w => RANK[E.statusOf(w)] || 0;
  const NAMES = { mastered: 'Mastered', learning: 'Learning', needs: 'Needs work' };
  const text = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const keyOf = e => L.hebKey(text(e.he)) + '|' + text(e.en).toLowerCase();

  /* Every word the page knows: id -> { he, en, card }. card = the same for all the cards of one word (the regular path, a perek, the booklet). Cards are the same word
     when perakim.json says so, or when both the Hebrew and the English are the same; the same spelling with another meaning stays another word. */
  function catalog(o) {
    const words = new Map(), up = new Map(), byKey = new Map();
    const top = id => { let x = id; while (up.get(x) !== x) x = up.get(x); return x; };
    const join = (a, b) => { const x = top(a), y = top(b); if (x !== y) up.set(y, x); };
    const add = e => {
      const id = String((e && e.id) || ''); if (!id || !e.he || !e.en || words.has(id)) return;
      words.set(id, { id, he: text(e.he), en: text(e.en) }); up.set(id, id);
      const k = keyOf(e); if (byKey.has(k)) join(byKey.get(k), id); else byKey.set(k, id);
    };
    const pk = (o.perakim && o.perakim.words) || {};
    ((o.vocab && o.vocab.entries) || []).forEach(add);
    Object.keys(pk).forEach(id => add(Object.assign({ id }, pk[id])));
    (o.builtin || []).forEach(l => (l.entries || []).forEach(add));
    Object.keys(o.custom || {}).forEach(k => L.fromStored(o.custom[k]).forEach(add));
    Object.keys(pk).forEach(id => (pk[id].same || []).forEach(x => { if (words.has(id) && words.has(x)) join(id, x); }));
    words.forEach(w => { w.card = top(w.id); });
    return words;
  }

  /* his words on the list he is on: the same words the numbers in the table count */
  const onList = (bank, words) => bank.entries.filter(e => words[e.id]).map(e => ({ id: e.id, he: e.he, en: e.en, status: E.statusOf(words[e.id]), last: words[e.id].last || '' }));

  /* everything he has learned, in every source. One word is listed once, with the best he has reached on any of its cards. unknown = saved words of a list that is gone */
  function everywhere(cat, saved) {
    const best = new Map(); let unknown = 0;
    Object.keys(saved || {}).forEach(id => {
      const w = E.normalizeWord(saved[id]); if (!w) return; const c = cat.get(id); if (!c) { unknown++; return; }
      const was = best.get(c.card), last = [w.last || '', was ? was.last : ''].sort().pop();
      if (!was || rank(w) > was.rank) best.set(c.card, { id, he: c.he, en: c.en, status: E.statusOf(w), rank: rank(w), last }); else was.last = last;
    });
    return { rows: Array.from(best.values()).sort((a, b) => L.hebKey(a.he).localeCompare(L.hebKey(b.he), 'he')), unknown };
  }

  const counts = rows => rows.reduce((o, r) => { o[r.status]++; o.all++; return o; }, { mastered: 0, learning: 0, needs: 0, all: 0 });
  /* search: Hebrew with or without nekudos, or English */
  function pick(rows, status, find) {
    const q = text(find).toLowerCase(), h = L.hebKey(q);
    return rows.filter(r => (status === 'all' || r.status === status) && (!q || r.en.toLowerCase().includes(q) || (/[א-ת]/.test(h) && L.hebKey(r.he).includes(h))));
  }

  /* ---------- the window ---------- */
  const STEP = 60;
  function init(o) {
    const $ = id => document.getElementById(id), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const box = $('wordsModal'); let cat = null, cur = null, from = null;
    const draw = () => {
      const c = cur, set = c.scope === 'list' ? c.list : c.all.rows, n = counts(set), list = pick(set, c.status, c.find);
      $('wdScopes').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === c.scope)));
      $('wdFilters').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.status === c.status)); b.querySelector('b').textContent = n[b.dataset.status]; });
      $('wdNote').textContent = c.scope === 'list' ? 'He has started ' + n.all + ' of the ' + c.row.bank.entries.length + (c.row.own ? ' words he has now. They are only for him.' : ' words the class has now.')
        : 'All his words in Shorashim, from every list and perek. A word on more than one list is here once.' + (c.all.unknown ? ' ' + c.all.unknown + ' more are from a list that was deleted.' : '');
      $('wdRows').innerHTML = list.slice(0, c.max).map(r => `<li class="${r.status}"><span class="he" dir="rtl" lang="he">${esc(r.he)}</span><span class="en">${esc(r.en)}</span><small>${NAMES[r.status]}</small></li>`).join('')
        || `<li class="none">${c.find.trim() ? 'No word fits this search.' : c.status === 'all' ? 'No words yet.' : 'No words here: ' + NAMES[c.status] + ' is 0.'}</li>`;
      $('wdMore').classList.toggle('hidden', list.length <= c.max); $('wdMore').textContent = 'Show more (' + (list.length - c.max) + ' left)';
    };
    const close = () => { if (box.classList.contains('hidden')) return; box.classList.add('hidden'); cur = null; if (from) { const b = document.querySelector('#boysBody tr[data-sid="' + CSS.escape(from.sid) + '"] [data-words="' + from.words + '"]'); if (b) b.focus(); } };
    const open = (sid, status) => {
      const r = o.rows.find(x => x.sid === sid); if (!r) return; from = { sid, words: status };
      const bad = !!r.data._err; $('wdTitle').textContent = r.name; $('wdErr').classList.toggle('hidden', !bad); $('wdBody').classList.toggle('hidden', bad); box.classList.remove('hidden'); $('wdClose').focus();
      if (bad) return;   // could not be read: said plainly, never shown as 0 words
      cat = cat || catalog(o); cur = { row: r, scope: 'list', status, find: '', max: STEP, list: onList(r.bank, o.wordsOf(r)), all: everywhere(cat, r.data.words) };
      $('wdFind').value = ''; $('wdScopes').querySelector('[data-scope="list"]').textContent = r.own ? 'His own words: ' + r.act.name : 'This class\'s words: ' + o.listName; draw(); $('wdRows').scrollTop = 0;
    };
    $('boysBody').addEventListener('click', ev => { const b = ev.target.closest('[data-words]'); if (b) open(b.closest('tr').dataset.sid, b.dataset.words); });
    const change = p => { Object.assign(cur, { max: STEP }, p); draw(); $('wdRows').scrollTop = 0; };
    $('wdScopes').onclick = ev => { const b = ev.target.closest('button'); if (b) change({ scope: b.dataset.scope }); };
    $('wdFilters').onclick = ev => { const b = ev.target.closest('button'); if (b) change({ status: b.dataset.status }); };
    $('wdFind').oninput = () => change({ find: $('wdFind').value });
    $('wdMore').onclick = () => { cur.max += STEP; draw(); };
    $('wdClose').onclick = close; box.addEventListener('mousedown', ev => { if (ev.target === box) close(); }); document.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
  }
  return { catalog, onList, everywhere, counts, pick, init };
});
