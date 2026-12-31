/* Principal Home: three connected pages. Home (one search over all his classes, one grade's classes at a time), one class, one boy.
   Every report opens from one list, the same for a class and for a boy. The school numbers (dashboard.js) are behind "School reports".
   READ ONLY: it reads the class records on the principal's own supervision list (access.classIds), one by one, and a boy's name when the
   class record does not have it. Which class he is on is remembered by the shared class gate (class-confirm-gate.js), like on every teacher page.
   Where he is (class, boy, reports) is in the address, so refresh, Back and Forward keep it. Pure logic: finder-core.js.
   "Continue where you left off" is kept in this browser tab only (sessionStorage), for this account only. */
(function () {
  'use strict';
  var F = window.B3PrincipalFinder, SAFE = /^[A-Za-z0-9_-]{1,100}$/;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var CSS = '' +
    'body.pf-mode .teacher-bar,body.pf-mode #thStopAll[hidden]{display:none!important}body.pf-mode .th-principal{max-height:none;flex:1;min-height:0;overflow:auto;padding:14px 20px;text-align:left;background:#f2f6fc;color:#163151}' +
    '.pf{color:#163151;font:15px Arial,sans-serif;max-width:1282px;margin:0 auto}.pf *{box-sizing:border-box}.pf button,.pf input,.pf select{font:inherit}.pf button{cursor:pointer}.pf-muted{color:#56708d;font-size:13.5px}' +
    '.pf h1{margin:0;font:700 27px/1.15 Arial,sans-serif;letter-spacing:-.5px;color:#163151}.pf h2{margin:0;font:700 18px/1.2 Arial,sans-serif;color:#163151}.pf p{margin:0;line-height:1.4;color:#4f6985}' +
    '.pf a:focus-visible,.pf button:focus-visible,.pf input:focus-visible,.pf select:focus-visible,#pfBar button:focus-visible,#pfBar a:focus-visible{outline:3px solid #50a6ff;outline-offset:2px}' +
    /* header: the three places, then the one class picker */
    '#pfBar{display:flex;align-items:center;justify-content:center;gap:6px 14px;min-width:0;flex:1;flex-wrap:wrap}.pf-nav{display:flex;gap:4px}.pf-nav button,.pf-nav a{border:0;background:transparent;color:#e6efff;padding:10px 13px;border-radius:8px;font:700 15px Arial,sans-serif;text-decoration:none;white-space:nowrap;cursor:pointer}.pf-nav button:hover,.pf-nav a:hover{background:#ffffff1a}.pf-nav [aria-current=page]{background:#ffffff30;color:#fff}' +
    '#pfPick{position:relative;min-width:0}#pfPickBtn{display:inline-flex;align-items:center;gap:9px;max-width:100%;border:0;border-radius:10px;background:#fff;color:#0b2a5b;padding:9px 13px;font:700 15px Arial,sans-serif;cursor:pointer}#pfPickBtn small{font:700 12px Arial,sans-serif;color:#52607a;white-space:nowrap}#pfPickBtn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#pfPickMenu{position:absolute;top:calc(100% + 8px);right:0;z-index:100500;background:#fff;border:1px solid #cbd5e1;border-radius:14px;box-shadow:0 14px 34px rgba(15,23,42,.3)}#pfPickMenu[hidden]{display:none}' +
    /* page heads */
    '.pf-top{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;margin:0 0 12px}.pf-top p{margin-top:4px;font-size:15px}.pf-side{display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
    '.pf-btn{display:inline-block;border:1px solid #b4d0eb;background:#fff;color:#235f9f;border-radius:9px;padding:9px 13px;font-weight:700;font-size:14px;text-decoration:none}.pf-btn:hover{background:#edf6ff}.pf-side label{font-size:13.5px;font-weight:700;color:#4f6985}.pf-side select{display:inline-block;margin-left:7px;max-width:230px;border:1px solid #b4d0eb;background:#fff;color:#163151;border-radius:9px;padding:8px 9px;font-size:14px}' +
    '.pf-crumbs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px;color:#56708d;margin:0 0 9px}.pf-crumbs button{border:0;background:none;color:#1f62a8;font-weight:700;padding:2px 0}.pf-crumbs button:hover{text-decoration:underline}' +
    '.pf-who{display:flex;align-items:center;gap:13px;min-width:0}.pf-face{width:50px;height:50px;flex:none;border-radius:14px;background:#dcecff;color:#1e64a8;font-size:23px;font-weight:700;display:grid;place-items:center}' +
    /* search */
    '.pf-search{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #b9cbdf;border-radius:13px;padding:4px 16px;margin:0 0 13px}.pf-search:focus-within{outline:3px solid #50a6ff;outline-offset:1px}.pf-search>span[aria-hidden]{font-size:20px;color:#426b9a}.pf-search input{flex:1;min-width:0;border:0;background:transparent;color:#163151;font-size:17px;padding:10px 0;outline:none!important}.pf-key{font-size:12.5px;color:#56708d;border:1px solid #dce5ee;padding:4px 8px;border-radius:6px;white-space:nowrap}' +
    /* boxes */
    '.pf-two{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:15px;align-items:stretch}@media(max-width:900px){.pf-two{grid-template-columns:minmax(0,1fr)}}@media(min-width:901px){.pf-fit{grid-template-rows:minmax(0,1fr)}.pf-fit>.pf-box{min-height:0}}' +
    '.pf-box{background:#fff;border:1px solid #dbe5f0;border-radius:16px;padding:16px 18px;min-width:0;display:flex;flex-direction:column;gap:11px}.pf-scroll{min-height:0;overflow:auto;padding:3px}' +
    '.pf-line{display:flex;align-items:center;justify-content:space-between;gap:10px}.pf-line .pf-muted{white-space:nowrap}.pf-rule{border:0;border-top:1px solid #e3ebf3;margin:3px 0;width:100%}' +
    '.pf-grades{display:flex;flex-wrap:wrap;gap:7px}.pf-grades button,.pf-quick button{background:#f0f5fb;border:1px solid #d0deed;color:#2f547d;padding:8px 14px;border-radius:9px;font-weight:700;font-size:15px}.pf-grades button:hover,.pf-quick button:hover{border-color:#86b8ed}.pf-grades button[aria-pressed=true],.pf-quick button[aria-pressed=true]{background:#2067b2;border-color:#2067b2;color:#fff}' +
    '.pf-quick{display:flex;flex-wrap:wrap;gap:8px}.pf-quick button{background:#fff;display:inline-flex;gap:7px;align-items:center;white-space:nowrap}' +
    /* one row: a class, a boy, a report */
    '.pf-row{display:flex;align-items:center;gap:12px;width:100%;min-width:0;text-align:left;text-decoration:none;border:1px solid #dfe7f1;border-radius:11px;background:#fff;color:#163151;padding:9px 13px;margin:0 0 7px}.pf-row:last-child{margin-bottom:0}button.pf-row:hover,a.pf-row:hover{border-color:#86b8ed;background:#f4f9ff}' +
    '.pf-row>i{font-style:normal;flex:none;width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:#e8f2fc;color:#1f5a99;font-weight:700;font-size:15px}.pf-row>span{flex:1;min-width:0}.pf-row b{display:block;font-size:16px;overflow-wrap:anywhere}.pf-row small{display:block;margin-top:2px;font-size:13px;color:#56708d}.pf-row em{font-style:normal;font-size:13px;color:#4f6985;white-space:nowrap}.pf-row u{text-decoration:none;color:#3f7dbd;font-size:21px;font-weight:700}' +
    '.pf-row.main{background:#eff7ff;border-color:#a9cdef}.pf-row.off{background:#f6f8fb;border-style:dashed;color:#56708d}.pf-row.off>i{background:#e9eef4;color:#56708d}' +
    '.pf-reports.boy{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.pf-reports.boy .pf-row{margin:0}@media(max-width:900px){.pf-reports.boy{grid-template-columns:minmax(0,1fr)}}' +
    '.pf-more summary{cursor:pointer;font-weight:700;color:#1f62a8;padding:7px 2px;font-size:14.5px}.pf-more>div{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:7px;padding-top:4px}.pf-more .pf-row{margin:0;padding:6px 10px}.pf-more .pf-row>i{width:28px;height:28px;border-radius:8px}.pf-more .pf-row b{font-size:14.5px}.pf-more .pf-row u{display:none}' +
    '.pf-find{display:block;width:100%;padding:9px 12px;border:1px solid #b9cbdf;border-radius:9px;background:#fff;color:#163151}.pf-roster{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:7px}.pf-roster .pf-row{margin:0;padding:8px 10px;gap:9px}.pf-roster .pf-row>i{width:25px;height:25px;border-radius:50%;font-size:12px}.pf-roster .pf-row b{font-size:14.5px}' +
    '.pf-note{background:#f7fafd;border:1px solid #cddbeb;border-radius:10px;padding:10px 13px;color:#4f6985;line-height:1.4}.pf-note.bad{background:#fff7ed;border-color:#fdba74;color:#7c2d12}.pf-note.view{background:#fff8e1;border-color:#ecd27f;color:#5f4700;margin:0 0 12px}' +
    '@media(max-width:760px){.pf-key{display:none}.pf-nav button,.pf-nav a{padding:9px 9px;font-size:14px}#pfPickMenu{right:auto;left:50%;transform:translateX(-50%)}}@media print{#pfBar{display:none}}';

  function mount(o) {
    var el = o.el, db = o.db, access = o.access || {}, WSP = 'b3Games/workspaces/' + o.WS, readOnly = !!o.readOnly, S = window.B3SchoolScope;
    var G = function () { return readOnly ? null : window.B3ClassGate || null; };   // view-as never changes the owner's own class
    if (el.__ph) el.__ph.destroy();
    if (!document.getElementById('pfStyle')) { var st = document.createElement('style'); st.id = 'pfStyle'; st.textContent = CSS; document.head.appendChild(st); }
    var ids = F.safeIds(access.classIds), classes = null, dead = false, dash = null, linkNodes = o.links || [], q = '', qRoster = '', names = {}, namesState = '', moreOpen = false;
    var nameOf = function (id, n) { return S && S.teacherDisplayName ? S.teacherDisplayName(id, n) : String(n || id); };
    var get = function (p) { return db.ref(p).once('value').then(function (s) { return s.val(); }, function () { return undefined; }); };
    var find = function (id) { return (classes || []).filter(function (c) { return c.id === id; })[0] || null; };

    /* ---------- where he is ---------- */
    function readPlace() { var p = new URLSearchParams(location.search), ok = function (k) { var v = p.get(k) || ''; return SAFE.test(v) ? v : ''; }; return { reports: p.get('pv') === 'reports', cls: ok('pc'), boy: ok('ps'), grade: p.get('pg') || '', quick: !readOnly && !p.get('pc') && p.get('pv') !== 'reports' && F.quick(p.get('pq')) ? p.get('pq') : '' }; }
    var at = readPlace();
    function go(next, replace) {
      var before = at;
      at = { reports: !!next.reports, cls: next.cls || '', boy: next.boy || '', grade: next.grade || '', quick: next.quick || '' };
      if (at.cls !== before.cls) qRoster = '';
      var u = new URL(location.href), set = function (k, v) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); };
      set('pv', at.reports ? 'reports' : ''); set('pc', at.cls); set('ps', at.boy); set('pg', at.grade); set('pq', at.quick);
      if (u.href !== location.href) history[replace ? 'replaceState' : 'pushState'](null, '', u.href);
      if (at.cls && find(at.cls) && G() && G().setSite && G().getSite() !== at.cls) G().setSite(at.cls);
      if (at.cls && !at.reports) remember({ cls: at.cls, boy: at.boy });
      draw(); if (at.cls !== before.cls || at.boy !== before.boy) { el.scrollTop = 0; window.scrollTo(0, 0); }
    }
    function onPop() { at = readPlace(); draw(); }
    /* ---------- where he was: the last three classes or boys he opened here, with the report he opened there ---------- */
    var LAST = 'pfLast', uid = String(o.user && (o.user.uid || o.user.email) || '');
    function recent() { if (readOnly) return []; try { var v = JSON.parse(sessionStorage.getItem(LAST) || 'null'); return v && v.uid === uid && Array.isArray(v.list) ? v.list.filter(function (x) { return x && SAFE.test(x.cls || ''); }) : []; } catch (e) { return []; } }
    function remember(x) {
      if (readOnly) return;
      var list = recent(), same = list.filter(function (y) { return y.cls === x.cls && (y.boy || '') === (x.boy || ''); })[0];
      var now = { cls: x.cls, boy: x.boy || '', tool: x.tool || (same && same.tool) || '' };
      try { sessionStorage.setItem(LAST, JSON.stringify({ uid: uid, list: [now].concat(list.filter(function (y) { return y !== same; })).slice(0, 3) })); } catch (e) { /* private window: nothing is kept */ }
    }
    /* The header picker: on a boy's page he stays only when he is in the new class too; School reports keep their tool and dates. */
    function pickClass(id) {
      menu(false);
      if (id === 'all') return go({ reports: at.reports });
      var c = find(id); if (!c) return;
      if (at.quick && hasTool(c, at.quick)) { remember({ cls: c.id, tool: at.quick }); location.href = F.openHref(c.id, at.quick, ''); return; }
      go({ reports: at.reports, cls: id, boy: !at.reports && at.boy && c.boys.some(function (b) { return b.id === at.boy; }) ? at.boy : '' });
    }

    /* ---------- header picker ---------- */
    var host = o.pickHost, bar = document.createElement('div'), nav = document.createElement('nav'), pick = document.createElement('div'); bar.id = 'pfBar'; nav.className = 'pf-nav'; nav.setAttribute('aria-label', 'Principal pages'); pick.id = 'pfPick'; bar.append(nav, pick);
    pick.innerHTML = '<button type="button" id="pfPickBtn" aria-haspopup="menu" aria-expanded="false"></button><div id="pfPickMenu" role="menu" aria-label="Choose a class" hidden data-overlap-ok="menu: only open while choosing a class"></div>';
    if (host) host.appendChild(bar);
    var pickBtn = pick.firstChild, pickMenu = pick.lastChild;
    function menu(open) {
      if (open && classes) { var f = window.B3PrincipalClassPicker.fill(pickMenu, { classes: classes, current: at.cls || 'all', all: 'All my classes', pick: pickClass }); pickMenu.hidden = false; f.focus(); }
      else pickMenu.hidden = true;
      pickBtn.setAttribute('aria-expanded', String(!pickMenu.hidden));
    }
    pickBtn.onclick = function () { menu(pickMenu.hidden); };
    function onDocClick(e) { if (!pickMenu.hidden && !pick.contains(e.target)) menu(false); }
    function onKey(e) { if (e.key === 'Escape' && !pickMenu.hidden) { menu(false); pickBtn.focus(); } }
    function drawPick() {
      var c = find(at.cls), focus = document.activeElement && nav.contains(document.activeElement) && document.activeElement.dataset.go;
      nav.innerHTML = '<button type="button" id="pfHome" data-go="home"' + (at.reports ? '' : ' aria-current="page"') + '>Classes &amp; students</button><button type="button" id="pfReports" data-go="reports"' + (at.reports ? ' aria-current="page"' : '') + '>School reports</button>' + (readOnly ? '' : '<a href="principal-watch/index.html" id="pfWatch">Live classes</a>');
      if (focus) nav.querySelector('[data-go=' + focus + ']').focus();
      pickBtn.innerHTML = '<span>' + esc(c ? c.name : 'All my classes') + '</span><small aria-hidden="true">' + (c ? 'Change class' : 'Choose') + ' ▾</small>'; pickBtn.setAttribute('aria-label', 'Class: ' + (c ? c.name : 'all my classes') + '. Change class.');
    }

    /* ---------- pieces ---------- */
    var teacherText = function (c) { return c.teachers.join(', ') || 'No teacher listed'; };
    var countText = function (c) { return c.count === null ? 'boys not known' : c.count + (c.count === 1 ? ' boy' : ' boys'); };
    var boyName = function (b) { return b.name || names[b.id] || b.id; };
    var first = function (s) { return String(s).trim().charAt(0).toUpperCase(); };
    var badge = function (g) { var m = /^Grade (\d+)$/.exec(g); return m ? 'B' + m[1] : g; }, mark = function (g) { var b = badge(g); return b.length < 4 ? b : first(b); };
    /* One row. href: a link; data: a button; neither: it cannot be opened, and the row says why. */
    function row(x) {
      var inside = '<i aria-hidden="true">' + esc(x.icon) + '</i><span><b>' + esc(x.title) + '</b>' + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</span>' + (x.end ? '<em>' + esc(x.end) + '</em>' : ''), cls = 'pf-row' + (x.cls ? ' ' + x.cls : '');
      if (x.href) return '<a class="' + cls + '" href="' + esc(x.href) + '"' + (x.data || '') + '>' + inside + '<u aria-hidden="true">›</u></a>';
      if (x.data) return '<button type="button" class="' + cls + '"' + x.data + '>' + inside + '<u aria-hidden="true">›</u></button>';
      return '<div class="' + cls + ' off">' + inside + '</div>';
    }
    var to = function (c, tool, boy) { return ' data-open="' + esc(tool) + '" data-in="' + esc(c.id) + '"' + (boy ? ' data-of="' + esc(boy) + '"' : ''); };
    /* The report pages have no view-as: opened from here they would run with the owner's own access. Only the class's Student Report has one. */
    function studentReport(c, boy) { return readOnly ? (o.previewHref && !boy ? o.previewHref('student-report', c.id) : '') : 'student-report/index.html?class=' + encodeURIComponent(c.id) + (boy ? '&student=' + encodeURIComponent(boy) : ''); }
    var SUBS = { posuk: ['Progress, recordings and “Who did it?”', 'His recordings, marks and progress'], chazara: ['Reading time and progress', 'His reading and pesukim'], shorashim: ['Words learned, boy by boy', 'Words learned and practicing'], homework: ['Done, missing and past due', 'Done, missing and past due'] };
    function tools(c) { var R = window.B3ReportsCore; return R && c.read ? R.toolsFor(c.row, c.id) : []; }
    function hasTool(c, id) { return tools(c).some(function (t) { return t.id === id; }); }
    function reports(c, boy) {
      if (!c.read) return '<div class="pf-note bad">This class could not be read, so its reports are not known. Refresh to try again.</div>';
      var list = tools(c), has = function (id) { return list.some(function (t) { return t.id === id; }); }, his = 'Opens from the principal’s own sign-in';
      var one = function (id, icon, title, sub, main) { return row({ icon: icon, title: title, sub: readOnly ? his : sub, cls: main ? 'main' : '', href: readOnly ? '' : F.openHref(c.id, id, boy), data: readOnly ? '' : to(c, id, boy) }); };
      var out = F.QUICK.filter(function (x) { return has(x.id); }).map(function (x) { return one(x.id, x.icon, x.title, SUBS[x.id][boy ? 1 : 0], x.id === 'posuk'); }).join('');
      var sr = studentReport(c, boy), off = F.QUICK.filter(function (x) { return !has(x.id); }).map(function (x) { return x.title; }), rest = list.filter(function (t) { return !F.quick(t.id); });
      var all = row({ icon: '📊', title: boy ? 'Overall student report' : 'Overall class report', sub: sr ? (boy ? 'Everything he did, in every tool' : 'Every tool, boy by boy') : his, href: sr, data: sr ? to(c, 'student', boy) : '' });
      out = readOnly && sr ? all + out : out + all;   // view-as: the one that opens comes first
      return '<div class="pf-reports' + (boy ? ' boy' : '') + '">' + out + '</div>' +
        (rest.length ? '<details class="pf-more"' + (moreOpen ? ' open' : '') + '><summary>More reports (' + rest.length + ')</summary><div>' + rest.map(function (t) { return one(t.id, t.icon, t.title, ''); }).join('') + '</div></details>' : '') +
        (off.length ? '<p class="pf-muted" id="pfNotOn">Not turned on for ' + esc(c.name) + ': ' + esc(off.join(', ')) + '.</p>' : '');
    }
    /* A report is chosen: the same class rows and the same search now open that one report. A class without it cannot be opened. */
    function whyNot(c) { return c.read ? F.quick(at.quick).title + ' is not turned on' : 'Could not be read'; }
    function classRow(c) {
      if (!at.quick) return row({ icon: mark(c.grade), title: c.name, sub: teacherText(c), end: countText(c), cls: 'pf-class', data: ' data-class="' + esc(c.id) + '"' });
      var on = hasTool(c, at.quick);
      return row({ icon: mark(c.grade), title: c.name, sub: on ? teacherText(c) : whyNot(c), end: countText(c), cls: 'pf-class', href: on ? F.openHref(c.id, at.quick, '') : '', data: on ? to(c, at.quick) : '' });
    }
    /* A boy in two classes has a row for each, so the page always opens on the class he chose. */
    function boyRows(b) {
      return b.classes.map(function (c) {
        var others = b.classes.filter(function (x) { return x !== c; }).map(function (x) { return x.name; }), on = !at.quick || hasTool(c, at.quick);
        var sub = c.name + ' · ' + (on ? teacherText(c) : whyNot(c)) + (others.length ? ' · Same boy, also in ' + others.join(', ') : '') + (b.sameName ? ' · Another boy has the same name' : '');
        return row({ icon: first(b.name), title: b.name, sub: sub, cls: 'pf-boy', href: at.quick && on ? F.openHref(c.id, at.quick, b.id) : '', data: !on ? '' : at.quick ? to(c, at.quick, b.id) : ' data-boy="' + esc(b.id) + '" data-in="' + esc(c.id) + '"' });
      }).join('');
    }
    function gradeNow(all) {
      var last = recent()[0], c = find(last ? last.cls : G() && G().current ? G().current() : '');
      return all.filter(function (g) { return g.grade === at.grade; })[0] || all.filter(function (g) { return c && g.grade === c.grade; })[0] || all[0];
    }
    function results() {
      var cls = F.searchClasses(classes, q), hits = F.searchBoys(classes, q), max = 30, unread = classes.filter(function (c) { return !c.read; }).map(function (c) { return c.name; });
      var boys = namesState === 'loading' ? '<div class="pf-muted">Loading names…</div>' : hits.length ? hits.slice(0, max).map(boyRows).join('') + (hits.length > max ? '<div class="pf-muted">' + (hits.length - max) + ' more. Type more of the name.</div>' : '') : '<div class="pf-note">No boy in your classes matches that.</div>';
      return '<div class="pf-two pf-fit"><section class="pf-box" aria-label="Classes found"><div class="pf-line"><h2>Classes</h2><span class="pf-muted">' + cls.length + ' found</span></div><div class="pf-scroll" id="pfClasses">' + (cls.length ? F.groups(cls).map(function (g) { return g.classes.map(classRow).join(''); }).join('') : '<div class="pf-note">None of your classes matches that.</div>') + '</div></section>' +
        '<section class="pf-box" aria-label="Students found"><div class="pf-line"><h2>Students</h2>' + (namesState === 'loading' ? '' : '<span class="pf-muted">' + hits.length + ' found</span>') + '</div><div class="pf-scroll" id="pfBoys">' + (unread.length ? '<div class="pf-note bad">Not searched, could not be read: ' + esc(unread.join(', ')) + '.</div>' : '') + boys + '</div></section></div>';
    }
    function continueBox() {
      var toolName = function (id) { var k = F.quick(id), R = window.B3ReportsCore, t = R && R.tool(id); return k ? k.title : id === 'student' ? 'Overall report' : t ? t.title : ''; };
      var rows = recent().map(function (x) {
        var c = find(x.cls), b = c && x.boy && c.boys.filter(function (y) { return y.id === x.boy; })[0]; if (!c || (x.boy && !b)) return '';
        var t = toolName(x.tool); return row({ icon: b ? first(boyName(b)) : mark(c.grade), title: b ? boyName(b) : c.name, sub: (b ? c.name : c.grade) + (t ? ' · Last report: ' + t : ''), cls: 'pf-last', data: b ? ' data-boy="' + esc(b.id) + '" data-in="' + esc(c.id) + '"' : ' data-class="' + esc(c.id) + '"' });
      }).join(''), c0 = !rows && G() && G().current ? find(G().current()) : null;
      if (c0) rows = row({ icon: mark(c0.grade), title: c0.name, sub: c0.grade + ' · The class you were on last', cls: 'pf-last', data: ' data-class="' + esc(c0.id) + '"' });
      return '<div class="pf-line"><h2>Continue where you left off</h2></div>' + (rows ? '<div>' + rows + '</div>' : '<p class="pf-muted">The classes and boys you open will be listed here.</p>');
    }
    function gridHome() {
      var all = F.groups(classes), g = gradeNow(all), k = F.quick(at.quick);
      return '<div class="pf-two pf-fit"><section class="pf-box" aria-label="Classes by grade"><div class="pf-line"><h2>' + (k ? 'Choose a class for ' + esc(k.title) : 'Classes by grade') + '</h2><span class="pf-muted">' + classes.length + (classes.length === 1 ? ' class' : ' classes') + ' in all</span></div>' +
        '<div class="pf-grades" role="group" aria-label="Choose a grade">' + all.map(function (x) { return '<button type="button" data-grade="' + esc(x.grade) + '" aria-label="' + esc(x.grade) + '" aria-pressed="' + (x === g) + '">' + esc(badge(x.grade)) + '</button>'; }).join('') + '</div>' +
        '<div class="pf-line"><strong id="pfGrade">' + esc(g.grade) + '</strong><span class="pf-muted">' + g.classes.length + (g.classes.length === 1 ? ' class' : ' classes') + '</span></div><div class="pf-scroll" id="pfClasses">' + g.classes.map(classRow).join('') + '</div></section>' +
        '<section class="pf-box" aria-label="' + (readOnly ? 'About this view' : 'Shortcuts') + '">' + (readOnly ? aboutView() : continueBox() + '<hr class="pf-rule"><div class="pf-line"><h2>Go straight to a report</h2></div><p class="pf-muted" id="pfHint">' + (k ? 'Chosen: ' + esc(k.title) + '. Now choose a class, or search for a boy.' : 'Choose a report, then a class or a boy.') + '</p><div class="pf-quick" role="group" aria-label="Go straight to a report">' +
          F.QUICK.map(function (x) { return '<button type="button" data-quick="' + x.id + '" aria-pressed="' + (x.id === at.quick) + '"><span aria-hidden="true">' + (x.id === at.quick ? '✕' : x.icon) + '</span>' + esc(x.title) + '</button>'; }).join('') + '</div>') + '</section></div>';
    }
    /* View-as: what opens here and what does not, said in words and not only by a grey row. */
    function aboutView() {
      return '<div class="pf-line"><h2>What opens in this view</h2></div><p>You see this page the way the principal does, read-only.</p><p><b>Opens here:</b> his classes, his boys, the overall class report and School reports.</p><p><b>Opens only from the principal’s own sign-in:</b> Posuk Practice with the recordings, Chazara, Shorashim, Homework, a boy’s own reports and Live classes.</p><p>A report marked that way is not a missing permission. The principal can open it.</p>';
    }
    var viewNote = function () { return readOnly ? '<div class="pf-note view" id="pfView" role="note"><b>Viewing as the principal, read-only.</b> Recordings and most reports open only from the principal’s own sign-in. That is this view’s limit, not a missing permission.</div>' : ''; };
    function crumbs(parts) { return '<nav class="pf-crumbs" aria-label="Where you are"><button type="button" data-go="home">Principal Home</button>' + parts.map(function (p) { return '<span aria-hidden="true">›</span>' + p; }).join('') + '</nav>'; }
    var gradeCrumb = function (c) { return '<button type="button" data-grade="' + esc(c.grade) + '">' + esc(c.grade) + '</button>'; };

    /* ---------- views ---------- */
    function viewHome() {
      var k = F.quick(at.quick);
      return '<div class="pf-top"><div><h1>Principal Home</h1><p id="pfLead" role="status">' + (k ? esc(k.title) + ': choose a class or find a student.' : 'Find a class or student, then open the report you need.') + '</p></div>' + (readOnly ? '' : '<div class="pf-side"><a class="pf-btn" href="teacher-home.html?classes=1" id="pfTools">Class teacher tools</a></div>') + '</div>' +
        '<label class="pf-search"><span aria-hidden="true">🔍</span><input id="pfQ" type="search" autocomplete="off" aria-label="Search any class, teacher or student" placeholder="Search any class, teacher or student" value="' + esc(q) + '"><span class="pf-key">All grades</span></label><div id="pfFound" aria-live="polite">' + (F.norm(q) ? results() : gridHome()) + '</div>';
    }
    var byBoyName = function (a, b) { return boyName(a).localeCompare(boyName(b)); };
    function roster(c) {
      var words = F.norm(qRoster), boys = c.boys.slice().sort(byBoyName), hit = words ? F.searchBoys([c], qRoster).map(function (b) { return b.id; }) : null, shown = hit ? boys.filter(function (b) { return hit.indexOf(b.id) >= 0; }) : boys;
      return shown.length ? '<div class="pf-roster">' + shown.map(function (b) { return row({ icon: first(boyName(b)), title: boyName(b), cls: 'pf-boy', data: ' data-boy="' + esc(b.id) + '" data-in="' + esc(c.id) + '"' }); }).join('') + '</div>' : '<div class="pf-note">' + (boys.length ? 'No boy in ' + esc(c.name) + ' matches that.' : 'No boys are in this class yet.') + '</div>';
    }
    function viewClass(c) {
      return crumbs([gradeCrumb(c), '<span aria-current="page">' + esc(c.name) + '</span>']) + '<div class="pf-top"><div><h1>' + esc(c.name) + '</h1><p>' + esc(c.grade + ' · ' + teacherText(c) + ' · ' + countText(c)) + '</p></div></div>' + viewNote() +
        '<div class="pf-two pf-fit"><section class="pf-box"><div class="pf-line"><h2>Class reports</h2></div><div class="pf-scroll">' + reports(c, '') + '</div></section><section class="pf-box"><div class="pf-line"><h2>Students</h2><span class="pf-muted">' + esc(countText(c)) + '</span></div>' +
        (!c.read ? '<div class="pf-note bad">The class list could not be read, so the boys are not known. Refresh to try again.</div>' : (c.boys.length ? '<input class="pf-find" id="pfRosterQ" type="search" autocomplete="off" placeholder="Find a boy in this class" aria-label="Find a boy in this class" value="' + esc(qRoster) + '">' : '') + '<div class="pf-scroll" id="pfRoster">' + roster(c) + '</div><p class="pf-muted">Choose a boy to see all of his reports in one place.</p>') + '</section></div>';
    }
    function viewBoy(c, b) {
      var others = classes.filter(function (x) { return x.id !== c.id && x.boys.some(function (y) { return y.id === b.id; }); });
      return crumbs([gradeCrumb(c), '<button type="button" data-class="' + esc(c.id) + '">' + esc(c.name) + '</button>', '<span aria-current="page">' + esc(boyName(b)) + '</span>']) +
        '<div class="pf-top"><div class="pf-who"><div class="pf-face" aria-hidden="true">' + esc(first(boyName(b))) + '</div><div><h1>' + esc(boyName(b)) + '</h1><p>' + esc(c.grade + ' · ' + c.name + ' · ' + teacherText(c)) + '</p></div></div><div class="pf-side">' +
        others.map(function (x) { return '<button type="button" class="pf-btn" data-boy="' + esc(b.id) + '" data-in="' + esc(x.id) + '">Also in ' + esc(x.name) + '</button>'; }).join('') +
        '<label>Another boy<select id="pfBoyPick">' + c.boys.slice().sort(byBoyName).map(function (y) { return '<option value="' + esc(y.id) + '"' + (y.id === b.id ? ' selected' : '') + '>' + esc(boyName(y)) + '</option>'; }).join('') + '</select></label></div></div>' + viewNote() +
        '<section class="pf-box"><div class="pf-line"><h2>His reports in ' + esc(c.name) + '</h2></div>' + reports(c, b.id) + '</section>';
    }
    function missing(text) { return crumbs([]) + '<div class="pf-note bad" role="alert">' + esc(text) + '</div>'; }

    /* ---------- paint ---------- */
    function closeDash() { if (dash) { dash.destroy(); dash = null; } }
    function draw() {
      if (dead) return;
      document.body.classList.add('pf-mode'); drawPick();
      if (!classes) { el.innerHTML = '<div class="pf"><div class="pf-muted" role="status">Loading your classes…</div></div>'; return; }
      if (at.reports) {
        var c0 = find(at.cls);
        if (!dash) {
          el.innerHTML = '<div class="pf"><div id="pfDash"></div></div>';
          dash = window.B3PrincipalDashboard.mount({ el: el.querySelector('#pfDash'), db: db, WS: o.WS, user: o.user, access: access, readOnly: readOnly, preview: o.preview, links: linkNodes, cls: c0 ? c0.id : '',
            onClass: function (id) { if (at.reports && (id || '') !== at.cls && (!id || find(id))) { var k = new URL(location.href); at.cls = id || ''; if (id) k.searchParams.set('pc', id); else k.searchParams.delete('pc'); history.replaceState(null, '', k.href); if (id && G() && G().setSite) G().setSite(id); drawPick(); } } });
        } else if (dash.setClass) dash.setClass(c0 ? c0.id : '');
        return;
      }
      closeDash();
      if (find(at.cls)) loadNames(find(at.cls));
      var c = find(at.cls), b = c && at.boy && c.boys.filter(function (x) { return x.id === at.boy; })[0], body;
      if (at.cls && !c) body = missing('That class is not one of your classes.');
      else if (at.boy && !b) body = missing(c && !c.read ? 'The class list of ' + c.name + ' could not be read. Refresh to try again.' : 'That boy is not in ' + (c ? c.name : 'your classes') + '.');
      else body = b ? viewBoy(c, b) : c ? viewClass(c) : viewHome();
      el.innerHTML = '<div class="pf">' + (classes.length ? body : '<div class="pf-note">No classes are assigned to you yet.</div>') + '</div>';
      fit();
    }
    function fit() {   // the lists scroll inside their own box, never the page; the strip below is for "Report a bug"
      el.querySelectorAll('.pf-fit').forEach(function (n) { n.style.height = ''; if (window.innerWidth <= 900) return; n.style.height = Math.max(300, window.innerHeight - n.getBoundingClientRect().top - 62) + 'px'; });
    }
    function onClick(e) {
      var t = e.target.closest && e.target.closest('[data-go],[data-class],[data-boy],[data-quick],[data-grade],[data-open]'); if (!t || !(el.contains(t) || nav.contains(t)) || t.closest('#pfDash')) return;
      var d = t.dataset;
      if (d.open) return remember({ cls: d.in, boy: d.of, tool: d.open });   // a report link: the browser opens it
      if (d.go) { q = ''; return go(d.go === 'reports' ? { reports: true, cls: at.cls } : {}); }
      if (d.quick) { go({ grade: at.grade, quick: d.quick === at.quick ? '' : d.quick }); return refocus('[data-quick="' + d.quick + '"]'); }
      if (d.grade) { q = ''; go({ grade: d.grade, quick: at.quick }); return refocus('.pf-grades [aria-pressed=true]'); }
      if (d.boy) return go({ cls: d.in, boy: d.boy });
      go({ cls: d.class });
    }
    function refocus(sel) { var n = el.querySelector(sel); if (n) n.focus(); }
    function onInput(e) {
      if (e.target.id === 'pfQ') { q = e.target.value; if (F.norm(q)) loadNames(); el.querySelector('#pfFound').innerHTML = F.norm(q) ? results() : gridHome(); fit(); }
      if (e.target.id === 'pfRosterQ') { qRoster = e.target.value; el.querySelector('#pfRoster').innerHTML = roster(find(at.cls)); }
      if (e.target.id === 'pfBoyPick') { go({ cls: at.cls, boy: e.target.value }); refocus('#pfBoyPick'); }
    }
    function onToggle(e) { if (e.target.className === 'pf-more') moreOpen = e.target.open; }
    /* A boy whose name is not in the class record: read it once, a few at a time. */
    function loadNames(only) {
      var need = {}, queue;
      (only ? [only] : classes).forEach(function (c) { c.boys.forEach(function (b) { if (!b.name && names[b.id] === undefined) need[b.id] = 1; }); });
      queue = Object.keys(need); if (!queue.length) return;
      queue.forEach(function (id) { names[id] = ''; }); if (!only) namesState = 'loading';
      Promise.all([0, 1, 2, 3, 4, 5].map(function next() { var id = queue.shift(); return id ? get('b3Games/students/' + id + '/profile/name').then(function (n) { names[id] = String(n || '').trim(); return next(); }) : null; })).then(function () {
        namesState = ''; classes.forEach(function (c) { c.boys.forEach(function (b) { if (!b.name && names[b.id]) b.name = names[b.id]; }); });
        if (dead) return;
        var box = el.querySelector('#pfFound'); if (box) { if (F.norm(q)) { box.innerHTML = results(); fit(); } } else if (!at.reports) draw();
      });
    }
    el.addEventListener('click', onClick); nav.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('toggle', onToggle, true);
    window.addEventListener('popstate', onPop); window.addEventListener('resize', fit); document.addEventListener('click', onDocClick); document.addEventListener('keydown', onKey);
    var api = {
      destroy: function () { dead = true; closeDash(); bar.remove(); document.body.classList.remove('pf-mode'); el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); el.removeEventListener('toggle', onToggle, true); window.removeEventListener('popstate', onPop); window.removeEventListener('resize', fit); document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onKey); el.replaceChildren(); el.__ph = null; },
      setLinks: function (n) { linkNodes = n || []; if (dash) dash.setLinks(linkNodes); }
    };
    el.__ph = api; draw();
    Promise.all(ids.map(function (id) { return get(WSP + '/classes/' + id).then(function (row) { return F.classInfo(id, row, access.supervisedTeachers, nameOf); }); })).then(function (all) {
      if (dead) return;
      classes = all.filter(Boolean); var c = find(at.cls);
      if (c && !at.reports && (!at.boy || c.boys.some(function (b) { return b.id === at.boy; }))) remember({ cls: at.cls, boy: at.boy });   // opened from a link, or refreshed
      draw();
    });
    return api;
  }
  window.B3PrincipalHome = { mount: mount };
})();
