/* Quiz Center teacher: Quick Marking (#1710). Every boy's typed answer to one question in one list, marked right in the list.
 * Loaded after teacher-marking.js; uses the page's globals (db, QROOT, allResponses, launchById, saveAnswerMark, refreshQuizLaunch …).
 * - Which try counts for a boy (original, make-up or retake) is decided in ONE place: quizCountedTries (nigri-quiz-marks.js), the same
 *   rule that stops the send to Nigri. So "N left" here is always the number on the Nigri button.
 * - Every mark goes through saveAnswerMark, like the other marking windows. Nothing is marked by itself and nothing is sent to Nigri. */
let quickM = null;   // {lid, qKey, all, group, cur, open:Set, touched:Set, state:Map, rows:Map, groups:Map, back, note}
const quickLines = new Map();   // one save at a time for each boy, so his total is always worked out from his newest marks
const QUICK_READ_MS = 12000;

const quickText = r => { const a = r && !r.noAnswer && WQTypes.answerOf(r); return a && typeof a.text === 'string' ? a.text : null; };
// The typed questions of the quiz with every counted answer. A make-up or retake may have its questions in another order (or other
// questions), so an answer belongs to the question it was really given to, never just to the same number.
function quickQuestions(lid) {
  const tries = window.quizCountedTries ? window.quizCountedTries(lid) : null; if (!tries) return [];
  const out = [], byKey = {};
  const typed = id => { const seen = {}; return launchQuestions(launchById(id)).map((q, i) => {
    const base = JSON.stringify([WQTypes.typeOf(q), q.q || '', q.modelAnswer || '']); seen[base] = (seen[base] || 0) + 1;
    return { key: base + '#' + seen[base], q, i };
  }).filter(x => WQTypes.typeOf(x.q) === 'freetext'); };
  const add = (x, id, where) => { if (!byKey[x.key]) { byKey[x.key] = { key: x.key, q: x.q, i: x.i, lid: id, where, rows: [], missing: 0 }; out.push(byKey[x.key]); } return byKey[x.key]; };
  typed(tries.rootId).forEach(x => add(x, tries.rootId, ''));
  tries.boys.forEach(t => {
    if (!t.launchId) { out.forEach(x => { if (!x.where) x.missing++; }); return; }
    typed(t.launchId).forEach(x => {
      const row = add(x, t.launchId, t.attempt), r = responseFor(t.studentId, x.i, responsesByLaunch(t.launchId) || {});
      if (!r) { row.missing++; return; }
      row.rows.push({ id: [t.launchId, t.studentId, x.i, r.submittedAt || ''].join('/'), launchId: t.launchId, studentId: t.studentId, name: t.name, attempt: t.attempt, i: x.i, q: x.q, r, text: quickText(r), pending: WQMarks.isPending(r) });
    });
  });
  return out;
}
const quickLeft = q => q.rows.filter(x => x.pending).length;
function quickLeftAll(lid) { return quickQuestions(lid).reduce((n, q) => n + quickLeft(q), 0); }
// The next question (after this one, then from the top) that still has answers to mark.
function quickNextQuestion(qs, key) { const at = qs.findIndex(q => q.key === key); for (let k = 1; k <= qs.length; k++) { const q = qs[(at + k + qs.length) % qs.length]; if (q.key !== key && quickLeft(q)) return q; } return null; }
// Answers that are exactly the same, letter for letter. Only a teacher decides what they are worth.
function quickGroups(rows) {
  const by = new Map();
  rows.forEach(x => { if (x.text !== null && x.text !== '') by.set(x.text, (by.get(x.text) || []).concat(x)); });
  return [...by].filter(([, list]) => list.length > 1).map(([text, list]) => ({ text, rows: list, targets: list.filter(x => x.pending) }));
}

/* ---------- saving ---------- */
function quickInLine(key, fn) { const p = (quickLines.get(key) || Promise.resolve()).then(fn, fn), end = p.catch(() => {}); quickLines.set(key, end); end.then(() => { if (quickLines.get(key) === end) quickLines.delete(key); }); return p; }
const quickLimit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('no answer from the server')), ms); })]).finally(() => clearTimeout(t)); };
// Saves one mark on exactly the answer the teacher saw. Returns 'saved', 'changed' (he sent another answer, or it was cleared),
// 'already' (it was marked meanwhile: never written over without the teacher seeing it) or 'failed'. `again` = the last try failed.
function quickSave(row, mark, note, again) {
  const points = typeof mark === 'number' ? mark : mark ? 1 : 0;
  return quickInLine(row.launchId + '/' + row.studentId, async () => {
    try {
      const now = (await quickLimit(db.ref(QROOT + '/responses/' + row.launchId + '/' + row.studentId + '/' + row.i).once('value'), QUICK_READ_MS)).val();
      const keep = r => { const by = responsesByLaunch(row.launchId) || {}; if (by[row.studentId]) by[row.studentId][row.i] = r; };
      if (!now || (now.submittedAt || 0) !== (row.r.submittedAt || 0) || quickText(now) !== row.text) return 'changed';
      if (WQMarks.isPending(now) !== row.pending || (!row.pending && WQTypes.pointsOf(now) !== WQTypes.pointsOf(row.r))) {
        keep(now);
        // His mark was saved a moment ago but the total was not (the internet stopped in between): finish that, do not mark twice.
        if (now.adjusted === true && !WQMarks.isPending(now) && WQTypes.pointsOf(now) === points && (now.adjustmentNote || '') === note) { await syncCompletionScore(row.launchId, row.studentId); return 'saved'; }
        return 'already';
      }
      // The same mark with the same note: nothing to save (and no second line in the history).
      if (!row.pending && WQTypes.pointsOf(now) === points && (now.adjustmentNote || '') === note) { if (again) await syncCompletionScore(row.launchId, row.studentId); return 'saved'; }
      const how = await saveAnswerMark({ launchId: row.launchId, studentId: row.studentId, i: row.i, response: now }, mark, note);
      if (how === 'failed') return 'failed'; if (how === 'raced') return 'changed';
      keep({ ...now, pending: undefined, points, correct: points >= 1, adjusted: true, adjustmentNote: note });
      return 'saved';
    } catch (e) { console.error(e); return 'failed'; }
  });
}
const QUICK_SAYS = { failed: 'Not saved. Check your connection and press it again.', changed: 'This answer just changed. Look again, then mark it.', already: 'This one was just marked somewhere else. It was not changed.' };
async function quickMarkRows(rows, mark, noteOf) {
  const me = quickM; if (!me) return;
  rows = rows.filter(x => (me.state.get(x.id) || {}).s !== 'saving'); if (!rows.length) return;
  const again = new Set(rows.filter(x => (me.state.get(x.id) || {}).s === 'failed').map(x => x.id));
  rows.forEach(x => { me.touched.add(x.id); me.state.set(x.id, { s: 'saving' }); });
  me.note = ''; quickMoveOn(rows); renderQuickMark();
  const slow = setTimeout(() => { rows.forEach(x => { const s = me.state.get(x.id); if (s && s.s === 'saving') s.slow = true; }); renderQuickMark(); }, 8000);
  const how = await Promise.all(rows.map(async x => { const h = await quickSave(x, mark, noteOf(x), again.has(x.id)); if (h === 'saved') me.state.delete(x.id); else me.state.set(x.id, { s: h }); if (quickM === me) renderQuickMark(); return h; }));
  clearTimeout(slow);
  for (const lid of new Set(rows.map(x => x.launchId))) await refreshQuizLaunch(lid).catch(e => console.warn('Could not refresh this quiz after marking:', e));
  const bad = how.filter(h => h !== 'saved').length, failed = how.filter(h => h === 'failed').length;
  if (quickM !== me) { if (failed) alert(failed + (failed === 1 ? ' mark was' : ' marks were') + ' not saved. Open Quick Marking again: ' + (failed === 1 ? 'it is' : 'they are') + ' still in the list.'); return; }
  me.note = bad ? bad + (bad === 1 ? ' answer was' : ' answers were') + ' not marked. See the list.' : '';
  renderQuickMark();
}
function quickPoints(raw) { const v = Number(raw); return String(raw).trim() === '' || !isFinite(v) || v < 0 || v > 1 ? null : Math.round(v * 100) / 100; }

/* ---------- the window ---------- */
function openQuickMark(lid) {
  if (!launchById(lid)) return;
  const qs = quickQuestions(lid); if (!qs.length) { alert('This quiz has no typed answers to mark.'); return; }
  const first = qs.find(quickLeft) || qs[0];
  quickM = { lid, qKey: '', all: false, group: false, cur: '', open: new Set(), touched: new Set(), state: new Map(), rows: new Map(), groups: new Map(), back: document.activeElement, note: '' };
  byId('quickMarkModal').classList.remove('hidden'); byId('quickMarkList').textContent = '';
  quickGo(first.key);
}
function closeQuickMark() {
  if (!quickM) return; const b = quickM.back; quickM = null; byId('quickMarkModal').classList.add('hidden');
  try { if (b && b.isConnected && b.focus) b.focus(); } catch (e) { /* the button is gone */ }
}
function quickGo(key) {
  const q = quickQuestions(quickM.lid).find(x => x.key === key); if (!q) return;
  quickM.qKey = key; quickM.all = !quickLeft(q); quickM.touched.clear(); quickM.open.clear(); quickM.note = '';
  quickM.cur = (q.rows.find(x => x.pending) || q.rows[0] || { id: '' }).id;
  renderQuickMark(); byId('quickMarkList').scrollTop = 0; byId('quickMarkBox').focus();
}
function quickStep(d) { const qs = quickQuestions(quickM.lid), q = qs[qs.findIndex(x => x.key === quickM.qKey) + d]; if (q) quickGo(q.key); }
// What the list shows, top to bottom: groups (when asked for) and single answers. Answers marked just now stay where they were.
function quickView() {
  const qs = quickQuestions(quickM.lid), q = qs.find(x => x.key === quickM.qKey) || qs[0]; if (!q) return null;
  const rows = q.rows.filter(x => quickM.all || x.pending || quickM.touched.has(x.id)), groups = quickGroups(rows), items = [];
  const grouped = new Set(); if (quickM.group) groups.forEach(g => { items.push({ g }); g.rows.forEach(x => { grouped.add(x.id); if (quickM.open.has(g.text)) items.push({ row: x, inGroup: true }); }); });
  rows.forEach(x => { if (!grouped.has(x.id)) items.push({ row: x }); });
  return { qs, q, rows, groups, items, shown: items.filter(x => x.row).map(x => x.row) };
}
function quickMoveOn(done) {
  const v = quickView(), ids = new Set(done.map(x => x.id)); if (!v || !ids.has(quickM.cur)) return;
  const list = v.shown, at = list.findIndex(x => x.id === quickM.cur);
  for (let k = 1; k <= list.length; k++) { const x = list[(at + k) % list.length]; if (x.pending && !ids.has(x.id) && (quickM.state.get(x.id) || {}).s !== 'saving') { quickM.cur = x.id; quickM.scroll = true; return; } }
}
function quickEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }
// Correct, Incorrect and points, for one answer or for a group.
function quickButtons(onMark, label) {
  const box = quickEl('div', 'qm-do'), yes = quickEl('button', 'good', '✓ Correct'), no = quickEl('button', 'danger', '✗ Incorrect'), pts = quickEl('input'), give = quickEl('button', 'secondary', 'Give');
  pts.type = 'number'; pts.min = '0'; pts.max = '1'; pts.step = '0.25'; pts.value = '0.5'; pts.setAttribute('aria-label', 'Points from 0 to 1, ' + label); give.setAttribute('aria-label', 'Give these points, ' + label);
  yes.onclick = () => onMark(true); no.onclick = () => onMark(false);
  const some = () => { const v = quickPoints(pts.value); if (v === null) { quickM.note = 'Give points from 0 to 1 (for example 0.5 for half).'; renderQuickMark(); return; } onMark(v); };
  give.onclick = some; pts.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); some(); } };
  box.append(yes, no, pts, give); return { box, yes, no, pts, give };
}
function quickRowEl(x) {
  const el = quickEl('div', 'qm-row'), who = quickEl('div', 'qm-who'), name = quickEl('b', '', x.name), ans = quickEl('div', 'qm-ans', x.text === null ? responseText(x.q, x.r, x.launchId) : x.text), res = quickEl('div', 'qm-res'), noteBtn = quickEl('button', 'secondary qm-notebtn', 'Note'), note = quickEl('input', 'qm-note hidden');
  ans.dir = 'auto'; who.append(name); if (x.attempt && x.attempt !== 'Original') who.append(quickEl('span', 'qm-try', x.attempt)); who.append(res);
  note.type = 'text'; note.placeholder = 'Note (optional, teacher only). Saved with the mark.'; note.setAttribute('aria-label', 'Note about ' + x.name); note.value = x.r.adjustmentNote || ''; if (note.value) note.classList.remove('hidden');
  const o = { el, res, note, row: x }, b = quickButtons(m => { quickM.cur = o.row.id; quickMarkRows([o.row], m, () => note.value.trim()); }, x.name); o.b = b;
  const p = WQTypes.pointsOf(x.r); if (x.r.adjusted && p > 0 && p < 1) b.pts.value = String(p);
  noteBtn.setAttribute('aria-label', 'Note about ' + x.name); noteBtn.onclick = () => { note.classList.toggle('hidden'); if (!note.classList.contains('hidden')) note.focus(); };
  b.box.append(noteBtn); el.append(who, ans, b.box, note); el.onmousedown = () => { if (quickM && quickM.cur !== o.row.id) { quickM.cur = o.row.id; quickPaintCurrent(); } };
  return o;
}
function quickGroupEl(g) {
  const el = quickEl('div', 'qm-row qm-group'), who = quickEl('div', 'qm-who'), count = quickEl('b'), res = quickEl('div', 'qm-res'), mid = quickEl('div', 'qm-mid'), ans = quickEl('div', 'qm-ans', g.text), names = quickEl('div', 'qm-names'), more = quickEl('button', 'secondary qm-notebtn');
  ans.dir = 'auto'; const o = { el, count, res, names, more, g };
  // Only the answers counted on the button when it is pressed: one that arrives later stays waiting, and a marked one is never touched.
  o.b = quickButtons(m => quickMarkRows(o.g.targets, m, x => { const r = quickM.rows.get(x.id); return r ? r.note.value.trim() : ''; }), 'the same answer');
  more.onclick = () => { const t = o.g.text; if (quickM.open.has(t)) quickM.open.delete(t); else quickM.open.add(t); renderQuickMark(); };
  who.append(count, res); mid.append(ans, names); o.b.box.append(more); el.append(who, mid, o.b.box); return o;
}
function quickPaintRow(o, x, inGroup) {
  o.row = x; const s = quickM.state.get(x.id) || {}, saving = s.s === 'saving';
  o.res.textContent = saving ? (s.slow ? 'Still saving… waiting for the internet' : 'Saving…') : s.s ? QUICK_SAYS[s.s] : x.pending ? 'Left to mark' : markQuestionResultText(x.r);
  o.res.className = 'qm-res ' + (saving ? 'saving' : s.s ? 'problem' : cellClass(x.r));
  o.el.classList.toggle('in-group', !!inGroup); [o.b.yes, o.b.no, o.b.give].forEach(b => { b.disabled = saving; });
}
function quickPaintGroup(o, g) {
  o.g = g; const n = g.targets.length, done = g.rows.length - n, saving = g.targets.some(x => (quickM.state.get(x.id) || {}).s === 'saving');
  o.count.textContent = g.rows.length + ' boys, same answer'; o.names.textContent = g.rows.map(x => x.name).join(', ');
  o.res.textContent = saving ? 'Saving…' : !n ? 'All marked' : done ? n + ' to mark (' + done + ' already marked, not changed)' : n + ' to mark'; o.res.className = 'qm-res ' + (saving ? 'saving' : n ? 'pending' : 'correct');
  o.b.yes.textContent = '✓ ' + n + ' Correct'; o.b.no.textContent = '✗ ' + n + ' Incorrect'; o.b.give.textContent = 'Give ' + n;
  [o.b.yes, o.b.no, o.b.give, o.b.pts].forEach(b => { b.classList.toggle('hidden', !n); b.disabled = saving; });
  const open = quickM.open.has(g.text); o.more.textContent = open ? 'Hide boys' : 'Show boys'; o.more.setAttribute('aria-expanded', String(open));
}
function quickPaintCurrent() {
  quickM.rows.forEach((o, id) => o.el.classList.toggle('current', id === quickM.cur));
  if (quickM.scroll) { quickM.scroll = false; const o = quickM.rows.get(quickM.cur); if (o && o.el.scrollIntoView) o.el.scrollIntoView({ block: 'nearest' }); }
}
// Also called whenever answers arrive: rows already on the screen are kept as they are, so a note being typed and the place in the list never jump.
function renderQuickMark() {
  if (!quickM) return;
  const v = quickView(); if (!v) { closeQuickMark(); return; }
  const { qs, q, groups, items } = v, at = qs.indexOf(q), left = quickLeft(q), total = qs.reduce((n, x) => n + quickLeft(x), 0), next = quickNextQuestion(qs, q.key); quickM.qKey = q.key;
  byId('quickMarkLeft').textContent = total ? total + ' left' : 'All marked ✓'; byId('quickMarkLeft').classList.toggle('all', !total);
  const pick = byId('quickMarkPick'), opts = qs.map(x => 'Question ' + (x.i + 1) + (x.where ? ' (' + x.where + ')' : '') + ' · ' + (quickLeft(x) ? quickLeft(x) + ' left' : x.rows.length ? 'all marked' : 'no answers')), sig = JSON.stringify(opts);
  if (pick.dataset.sig !== sig) { pick.dataset.sig = sig; pick.textContent = ''; opts.forEach((t, i) => { const o = quickEl('option', '', t); o.value = String(i); pick.append(o); }); }
  pick.value = String(at); byId('quickMarkPrev').disabled = at <= 0; byId('quickMarkNext').disabled = at >= qs.length - 1;
  byId('quickMarkQuestion').textContent = WQTypes.questionLine(viewOf(q.q, q.lid, true)); byId('quickMarkKey').textContent = questionKeyText(q.q, q.lid) || '(no answer key)';
  byId('quickMarkInfo').textContent = q.rows.length + (q.rows.length === 1 ? ' answer' : ' answers') + ' · ' + left + ' left · 1 point each' + (q.missing ? ' · ' + q.missing + (q.missing === 1 ? ' boy has' : ' boys have') + ' not answered' : '');
  const all = byId('quickMarkAll'), grp = byId('quickMarkGroup'); all.checked = quickM.all; grp.checked = quickM.group;
  byId('quickMarkGroupText').textContent = 'Group the same answers' + (groups.length ? ' (' + groups.length + ')' : '');
  const list = byId('quickMarkList'), want = items.map(it => {
    if (it.g) { let o = quickM.groups.get(it.g.text); if (!o) { o = quickGroupEl(it.g); quickM.groups.set(it.g.text, o); } quickPaintGroup(o, it.g); return o.el; }
    let o = quickM.rows.get(it.row.id); if (!o) { o = quickRowEl(it.row); quickM.rows.set(it.row.id, o); } quickPaintRow(o, it.row, it.inGroup); return o.el;
  });
  if (!want.length) { quickM.empty = quickM.empty || quickEl('div', 'qm-empty'); quickM.empty.textContent = q.rows.length ? 'Every answer to this question is marked. Tick “Show marked answers too” to see them.' : 'No boy has answered this question yet.'; want.push(quickM.empty); }
  const keep = new Set(want); [...list.children].forEach(e => { if (!keep.has(e)) e.remove(); });
  want.forEach((e, n) => { if (list.children[n] !== e) list.insertBefore(e, list.children[n] || null); });
  if (!v.shown.some(x => x.id === quickM.cur)) quickM.cur = (v.shown.find(x => x.pending) || v.shown[0] || { id: '' }).id;
  quickPaintCurrent();
  const busy = [...quickM.state.values()].some(s => s.s === 'saving'), go = byId('quickMarkGo');
  byId('quickMarkStatus').textContent = quickM.note || (busy ? 'Saving…' : !left && q.rows.length ? (next ? '✓ This question is done.' : '✓ Every typed answer is marked.') : '');
  go.classList.toggle('hidden', !next); if (next) go.textContent = 'Next: Question ' + (next.i + 1) + ' (' + quickLeft(next) + ' left)'; go.classList.toggle('primary', !left); go.classList.toggle('secondary', !!left);
}
function quickNext() { const n = quickM && quickNextQuestion(quickQuestions(quickM.lid), quickM.qKey); if (n) quickGo(n.key); }
function quickSetAll(on) { quickM.all = !!on; renderQuickMark(); }
function quickSetGroup(on) { quickM.group = !!on; renderQuickMark(); }
document.addEventListener('keydown', e => {
  if (!quickM) return;
  if (e.key === 'Escape') { closeQuickMark(); return; }
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;   // never while he types
  const k = e.code || '', v = quickView(), at = v ? v.shown.findIndex(x => x.id === quickM.cur) : -1, cur = at >= 0 ? v.shown[at] : null;   // e.code: the same keys on a Hebrew keyboard
  if (k === 'KeyC' || k === 'KeyI') { e.preventDefault(); const o = cur && quickM.rows.get(cur.id); if (o) quickMarkRows([cur], k === 'KeyC', () => o.note.value.trim()); return; }
  if (k === 'KeyN') { e.preventDefault(); quickNext(); return; }
  if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); const x = v && v.shown[at + (k === 'ArrowDown' ? 1 : -1)]; if (x) { quickM.cur = x.id; quickM.scroll = true; quickPaintCurrent(); } return; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); quickStep(k === 'ArrowRight' ? 1 : -1); }
});
