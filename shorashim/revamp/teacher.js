/* Shorashim revamp, teacher view for one class: a small table of the boys, the words the class misses most, and the class's word list.
   Reads only shorashimPath/... and the class list (same way as the other teacher tools). No on/off switch: the usual Shorashim open/close decides. */
(function () {
  'use strict';
  const E = window.ShorashimEngine, S = window.ShorashimStore, Src = window.ShorashimSource, L = window.ShorashimLists, Rd = window.ShorashimRounds;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const SAFE = /^[A-Za-z0-9_-]{1,100}$/;
  const msg = t => { $('tmsg').textContent = t; $('t-msg').classList.remove('hidden'); $('t-body').classList.add('hidden'); };
  const status = (t, err) => { const s = $('status'); s.textContent = t || ''; s.classList.toggle('err', !!err); if (t && !err) setTimeout(() => { if (s.textContent === t) s.textContent = ''; }, 2500); };

  async function session() {
    const api = window.B3SiteSettings;
    if (!api || typeof api.onAuthStateChanged !== 'function') throw new Error('Teacher sign-in is unavailable. Open this page from Teacher Home.');
    return new Promise((resolve, reject) => {
      let done = false;
      api.onAuthStateChanged((user, authorized, access) => {
        if (done) return; done = true;
        if (!user || !authorized || !access || !access.authorized || ['teacher', 'admin'].indexOf(access.role) < 0) reject(new Error('Sign in to your teacher account in Teacher Center to see your class.'));
        else resolve({ user, access });
      });
    });
  }

  async function main() {
    const vocab = await (await fetch('bank.json?v=20261215-vocab3')).json();
    const builtin = ((await (await fetch('lists.json?v=20261215-vocab3')).json()).lists) || [];
    if (!firebase.apps.length) firebase.initializeApp(window.B3_FIREBASE_CONFIG);
    const s = await session();
    const db = firebase.database();
    const ws = (window.B3SiteSettings && window.B3SiteSettings.workspaceId) || 'b3-2026';
    const requested = (new URLSearchParams(location.search).get('class') || '').trim();
    if (requested && !SAFE.test(requested)) throw new Error('Invalid class in the link.');
    let classId = requested;
    $('picLink').classList.toggle('hidden', s.access.role !== 'admin');   // the pictures page is owner only
    if (!classId) {
      const ids = ((s.access.classIds) || []).filter(id => SAFE.test(id));
      classId = ids.includes('wt') ? 'wt' : ids[0];
    } else if (s.access.role !== 'admin' && !(s.access.classIds || []).includes(classId)) throw new Error('This class is not assigned to your teacher account.');
    if (!classId) throw new Error('No class selected. Open this page from Teacher Home, or add ?class=CLASS-ID to the link.');

    const cls = (await db.ref('b3Games/workspaces/' + ws + '/classes/' + classId).once('value')).val();
    if (!cls || cls.active === false) throw new Error('This class could not be loaded.');
    $('className').textContent = String(cls.name || classId);
    // the list this class uses (the words of every game and test), and the teacher's own lists
    // never guessed: when it cannot be read the page says so, and nothing can be changed (owner 2026-12-28)
    let settings, custom, perakim;
    try { [settings, custom, perakim] = await Promise.all([S.readSettings(db, ws, classId), S.readAllLists(db, ws, classId), fetch('perakim.json?v=20261221-perakim').then(r => { if (!r.ok) throw new Error('perakim ' + r.status); return r.json(); })]); }
    catch (e) { console.error(e); throw new Error('Could not load the words of this class. Please refresh the page.'); }
    const srcLog = custom[Src.LOG_ID] || null; delete custom[Src.LOG_ID];   // which source the class was on, and when (source.js); not a list
    const boySrc = custom[Src.BOYS_ID] || null; delete custom[Src.BOYS_ID];   // the boys he put on other words (source.js); not a list
    const week = custom[L.WEEK_ID] || null; delete custom[L.WEEK_ID];   // the booklet week is kept beside the lists, but it is not a list
    const act = L.activeFor({ settings, vocabBank: vocab, builtin, custom: custom[settings.listKey], perakim });
    const bank = act.bank || L.halves(vocab);   // a list that cannot be built shows the Vocab bank here; the card says so
    const members = Object.entries(cls.members || {}).filter(([id, m]) => SAFE.test(id) && m && m.active !== false);

    // the boys: names from their profile, progress from the new node (never the old Shorashim node)
    const day = S.schoolDay();
    const weekly = act.key === 'booklet'; let weekN = L.weekNow(week, day, 30).week;   // the class's list is the Booklet: weeks, no start level and no test
    const rows = await Promise.all(members.map(async ([sid, m]) => {
      let name = String(m.name || '').trim();
      try { const p = (await db.ref('b3Games/students/' + sid + '/profile').once('value')).val(); if (p && p.name) name = String(p.name).trim(); } catch (e) { /* the class record's name is used */ }
      let data = {};
      try { data = (await db.ref(S.paths(ws, classId, sid).student).once('value')).val() || {}; } catch (e) { data = { _err: true }; }
      /* his own words, or the class's: his numbers and his word list are always of the words he is on */
      const his = Src.forBoy({ settings, log: srcLog, mine: Src.readBoy(boySrc, sid) }); let on = act;
      if (his.own) { const a = L.activeFor({ settings: { listKey: his.key }, vocabBank: vocab, builtin, custom: custom[his.key], perakim }); on = a.bank ? a : Object.assign({ bank: L.toBank([], {}), name: 'A list that is gone' }, a); }
      return { sid, name: name || sid, data, own: his.own, key: his.key, act: on, bank: on.bank || bank };
    }));
    const ent = new Map(); rows.forEach(r => r.bank.entries.forEach(e => ent.set(e.id, e)));
    rows.sort((a, b) => a.name.localeCompare(b.name));

    const missedTotals = {}, RANK = { mastered: 3, learning: 2, needs: 1 };
    /* his words on this source. No start level, retake or level is shown or set any more (issue 1606); what was saved of them stays in his record. */
    const wordsOf = r => { const all = {}; Object.keys(r.data.words || {}).forEach(id => { const n = E.normalizeWord(r.data.words[id]); if (n) all[id] = n; });
      if (r.act.perek) return L.perekWords(r.bank, all, w => RANK[E.statusOf(w)] || 0).words; const has = new Set(r.bank.entries.map(e => e.id)); Object.keys(all).forEach(id => { if (!has.has(id)) delete all[id]; }); return all; };
    const agoText = n => (n <= 0 ? 'today' : (n === 1 ? 'yesterday' : n + ' days ago'));
    /* Inside Class Reports (shared/report-view.js): the practice column adds up the chosen days, and its filters leave boys out. */
    const R = window.B3Report || null;
    const practiced = r => {
      const daily = r.data.daily || {}; if (!R) return daily[day];
      return Object.keys(daily).filter(R.inDay).reduce((t, k) => { const x = daily[k] || {}; return { right: (t ? t.right : 0) + (Number(x.right) || 0), done: (t ? t.done : 0) + (Number(x.done) || 0) }; }, null);
    };
    const shown = (r, needsWork) => !R || (R.keep(r.sid, r.name) && (!R.filters().problems || needsWork > 0 || !practiced(r)));
    const open = (what, inside, title) => `<button type="button" class="wlink" data-words="${what}" title="${title}">${inside}</button>`;   // opens his words (teacher-words.js)
    /* which words he is on. A click opens the same window as for the class, for him (teacher-lists.js) */
    const wordsCell = r => `<button type="button" class="wlink srcbtn${r.own ? ' own' : ''}" data-source title="${r.act.error ? esc(r.act.error) : 'Change his words'}">${r.own ? '<b>' + esc(r.act.name) + '</b><small>Only for him</small>' : 'Class list' + (weekly ? ', week ' + weekN : '')}</button>`;
    const renderBoys = () => {
      if (R) $('practicedHead').textContent = R.hasRange() ? 'Practiced (' + R.text() + ')' : 'Practiced (all days)';
      $('boysBody').innerHTML = rows.map(r => {
        if (r.data._err) return shown(r, 0) ? `<tr data-sid="${esc(r.sid)}"><td>${open('all', esc(r.name), 'His words')}</td><td colspan="6" class="noread">Could not read his record. Refresh the page.</td></tr>` : '';   // never shown as 0
        const words = wordsOf(r);
        const prof = E.updateProfile(r.bank, words, { start: 1 }).profile;
        const sm = E.summary(r.bank, words, prof);
        const d = practiced(r);
        const last = (r.data.profile || {}).lastActive;
        const ago = last ? E.diffDays(day, S.schoolDay(new Date(last))) : null;
        const lastTxt = ago == null ? 'never' : agoText(ago);
        if (!shown(r, sm.needsWork)) return '';
        return `<tr data-sid="${esc(r.sid)}"><td>${open('all', esc(r.name), 'His words')}</td><td>${open('mastered', sm.mastered, 'His mastered words')}</td><td>${open('learning', sm.learning, 'The words he is learning')}</td><td>${open('needs', sm.needsWork ? `<b class="warn">${sm.needsWork}</b>` : 0, 'The words that need work')}</td><td>${wordsCell(r)}</td><td>${d ? `${d.right || 0} of ${d.done || 0} right` : '-'}</td><td>${lastTxt}</td></tr>`;
      }).join('') || '<tr><td colspan="7">' + (R && rows.length ? esc(R.emptyText()) : 'No boys in this class yet.') + '</td></tr>';
    };
    rows.forEach(r => {
      const words = wordsOf(r);
      Object.keys(words).forEach(id => { const w = words[id]; const wr = Object.values(w.wrong || {}).reduce((t, n) => t + (Number(n) || 0), 0); if (wr) { const o = missedTotals[id] || (missedTotals[id] = { wrong: 0, boys: 0 }); o.wrong += wr; o.boys++; } });
    });
    renderBoys();
    if (R) R.onChange(renderBoys);
    window.ShorashimTeacherWords.init({ rows, wordsOf, listName: act.error ? 'Regular path' : act.name, vocab, builtin, custom, perakim });
    const top = Object.entries(missedTotals).filter(([, o]) => o.boys >= 2 || rows.length < 2).sort((a, b) => b[1].boys - a[1].boys || b[1].wrong - a[1].wrong).slice(0, 8);
    $('missed').innerHTML = top.map(([id, o]) => `<li><span class="he" dir="rtl" lang="he">${esc(ent.get(id).he)}</span> <span>${esc(ent.get(id).en)}</span> <small>${o.boys} boys, ${o.wrong} misses</small></li>`).join('');
    $('missedNote').textContent = top.length ? 'Words at least two boys got wrong.' + (rows.some(r => r.own) ? ' Each boy counts on the words he is on.' : '') : 'Nothing yet: it fills in as the boys practice.';

    // "Skip this activity": how often the boys skipped each game style (a count per style, saved by the boy's page)
    const skipTotals = {};
    rows.forEach(r => Object.keys(r.data.skips || {}).forEach(style => { const n = Number(r.data.skips[style]); if (Rd.GAMES[style] && n > 0) { const o = skipTotals[style] || (skipTotals[style] = { n: 0, boys: 0 }); o.n += n; o.boys++; } }));
    const skipTop = Object.entries(skipTotals).sort((a, b) => b[1].n - a[1].n || b[1].boys - a[1].boys).slice(0, 5);
    $('skipped').innerHTML = skipTop.map(([style, o]) => `<li>${esc(Rd.GAMES[style].icon)} <span>${esc(Rd.GAMES[style].name)}</span> <small>${o.n} ${o.n === 1 ? 'skip' : 'skips'}, ${o.boys} ${o.boys === 1 ? 'boy' : 'boys'}</small></li>`).join('');
    $('skippedNote').textContent = skipTop.length ? 'Counted each time a boy pressed "Skip this activity".' : 'Nobody has skipped a game yet.';

    // No separate on/off switch here (owner, 2026-12-14): the usual Shorashim open/close for the class decides (game-gate.js).
    const link = new URL('index.html', location.href); link.search = '';
    $('studentLink').value = link.href;
    const c = '?class=' + encodeURIComponent(classId); $('dictLink').href = 'index.html' + c + '&open=dictionary'; $('cardsLink').href = 'index.html' + c + '&open=cards'; $('solsLink').href = '../../sols-shoroshim/teacher.html' + c;
    $('copyLink').onclick = () => { $('studentLink').select(); try { navigator.clipboard.writeText(link.href); status('Link copied'); } catch (e) { document.execCommand('copy'); } };
    window.ShorashimTeacherLists.init({ db, ws, classId, uid: s.user.uid, S, L, vocab, builtin, settings, custom, perakim, srcLog, week, rows, boySrc, onWeek: n => { weekN = n; if (weekly) renderBoys(); }, boys: rows.map(r => ({ sid: r.sid, name: r.name, words: Object.keys(r.data.words || {}).reduce((o, id) => { const w = L.bookletWeekOf(id) && E.normalizeWord(r.data.words[id]); if (w) o[id] = w; return o; }, {}) })), members: members.map(m => m[0]), status, reload: () => setTimeout(() => location.reload(), 600) });
    if (act.error) $('listNote').textContent = act.error;
    $('t-msg').classList.add('hidden'); $('t-body').classList.remove('hidden');
  }
  main().catch(e => { console.error(e); msg(e && e.message ? e.message : 'Could not load this page.'); });
})();
