/* A PDF or picture the TEACHER puts on an assignment, for the boys to work on (teacher.html and student.html).
   Teacher: "📎 Add a PDF or picture" on the Create Assignment form (up to 5, PDF / JPG / PNG / WebP, 4 MB each;
   pictures are made smaller in the browser, the same as a boy's photos: homework-files.js prepare()).
   Boy: "📄 From your teacher" on the homework. He opens a file large, or presses "✏️ Write on it": the page opens
   with a pen, he writes his answers on it, and "Send to my teacher" sends that page as a photo with his homework
   (the boy's own files, fileAdd), so his teacher checks it where she already checks photos.
   The server keeps the files (backend/functions/homework-attachments-core.cjs). */
(function (root) {
  'use strict';
  var MAX = 5, PDFJS = '../class-pointer-prototype/vendor/pdf.min.js?v=3.11.174', WORKER = '../class-pointer-prototype/vendor/pdf.worker.min.js?v=3.11.174';
  var PEN_COLORS = [['#111827', 'Black'], ['#1d4ed8', 'Blue'], ['#dc2626', 'Red'], ['#15803d', 'Green']];
  var seq = 0, styled = false;

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(text, cls) { var b = el('button', text, cls || 'sec'); b.type = 'button'; return b; }
  function isPdf(f) { return f && f.type === 'application/pdf'; }
  function HF() { return root.HomeworkFiles; }

  // ---- teacher: the picker on the Create Assignment form ------------------------------------------
  // options: { host }. get() -> files to add [{ name, type, size, dataURL }]; removed() -> ids of saved files to remove;
  // setExisting(list, canChange) shows the files an assignment already has (Change this assignment); reset().
  function picker(options) {
    addStyles();
    var host = options.host, added = [], existing = [], removedIds = [], canChange = true, busy = false;
    var box = el('div', null, 'hwa-picker'); box.setAttribute('data-attach-picker', '');
    var input = el('input'); input.type = 'file'; input.multiple = true; input.accept = 'application/pdf,.pdf,image/*'; input.hidden = true;
    var add = button('📎 Add a PDF or picture'); add.setAttribute('data-attach-add', '');
    var list = el('div', null, 'hwa-list'), msg = el('p', null, 'field-help'); msg.setAttribute('aria-live', 'polite');
    var help = el('p', 'The boys open it on their homework and can write on it. PDF, JPG or PNG, up to 4 MB, ' + MAX + ' at most.', 'field-help');
    function count() { return existing.length + added.length; }
    function draw() {
      list.replaceChildren();
      existing.forEach(function (f) { list.append(row(f, canChange ? function () { removedIds.push(f.id); existing = existing.filter(function (x) { return x !== f; }); draw(); } : null)); });
      added.forEach(function (f) { list.append(row(f, function () { added = added.filter(function (x) { return x !== f; }); draw(); }, true)); });
      add.disabled = busy || !canChange || count() >= MAX;
      add.hidden = !canChange;
    }
    function row(f, onRemove, isNew) {
      var r = el('div', null, 'hwa-row'); r.setAttribute(isNew ? 'data-attach-new' : 'data-attach-saved', f.id || f.name);
      r.append(el('span', isPdf(f) ? '📄' : '🖼️', 'hwa-icon'), el('span', f.name || 'File', 'hwa-name'));
      if (isNew) r.append(el('span', 'new', 'hwa-tag'));
      if (onRemove) { var x = button('✕', 'hwa-x'); x.setAttribute('aria-label', 'Take out ' + (f.name || 'this file')); x.onclick = onRemove; r.append(x); }
      return r;
    }
    add.onclick = function () { input.value = ''; input.click(); };
    input.onchange = async function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) return;
      busy = true; draw(); msg.textContent = 'Getting it ready…'; msg.classList.remove('is-error');
      var problems = [];
      for (var i = 0; i < files.length; i++) {
        if (count() >= MAX) { problems.push('An assignment can have up to ' + MAX + ' PDFs or pictures.'); break; }
        try { var p = await HF().prepare(files[i]); p.id = 'new' + (++seq); added.push(p); }
        catch (e) { problems.push(e.message || 'That file could not be added.'); }
      }
      busy = false; msg.textContent = problems.join(' '); msg.classList.toggle('is-error', problems.length > 0); draw();
    };
    box.append(add, input, list, msg, help);
    if (host) host.replaceChildren(box);
    draw();
    return {
      box: box,
      get: function () { return added.slice(); },
      removed: function () { return removedIds.slice(); },
      setExisting: function (list2, change) { existing = (list2 || []).slice(); added = []; removedIds = []; canChange = change !== false; msg.textContent = ''; draw(); },
      reset: function () { existing = []; added = []; removedIds = []; canChange = true; msg.textContent = ''; draw(); }
    };
  }
  // Adds the chosen files to a saved assignment, one at a time. Returns the names that could not be added (with why).
  async function upload(api, assignmentId, files, removedIds) {
    var failed = [];
    for (var r = 0; r < (removedIds || []).length; r++) {
      try { await api({ action: 'attachmentRemove', assignmentId: assignmentId, fileId: removedIds[r] }); }
      catch (e) { failed.push('a file could not be removed (' + (e.message || 'try again') + ')'); }
    }
    for (var i = 0; i < files.length; i++) {
      try { await api({ action: 'attachmentAdd', assignmentId: assignmentId, name: files[i].name, dataURL: files[i].dataURL }); }
      catch (e) { failed.push('“' + files[i].name + '” (' + (e.message || 'try again') + ')'); }
    }
    return failed;
  }

  // ---- both sides: the list on an assignment ----------------------------------------------------
  // options: { attachments, read(fileId) -> Promise<{dataURL}>, title, send(body) (boy only: sends his written page), onSent }
  function list(options) {
    addStyles();
    var files = options.attachments || [];
    if (!files.length) return null;
    var box = el('section', null, 'hwa-box'); box.setAttribute('data-attachments', '');
    box.append(el('strong', options.title || '📄 From your teacher', 'hwa-title'));
    files.forEach(function (f, i) {
      var r = el('div', null, 'hwa-row'); r.setAttribute('data-attachment', f.id);
      var open = button((isPdf(f) ? '📄 ' : '🖼️ ') + (f.name || 'File'), 'sec hwa-open');
      open.setAttribute('aria-label', 'Open ' + (f.name || 'the file') + ' large');
      open.onclick = function () { HF().openViewer(files, i, options.read); };
      r.append(open);
      if (options.send) {
        var write = button('✏️ Write on it', 'hwa-write'); write.setAttribute('data-attachment-write', f.id);
        write.onclick = function () { openWriter({ file: f, read: options.read, send: options.send, onSent: options.onSent }); };
        r.append(write);
      }
      box.append(r);
    });
    if (options.send) box.append(el('p', 'Write on it here, or do it on paper and send a photo below.', 'hwa-hint'));
    return box;
  }

  // ---- the boy: write on a page and send it ------------------------------------------------------
  var pdfLib = null;
  function loadPdf() {
    if (root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (pdfLib) return pdfLib;
    pdfLib = new Promise(function (resolve, reject) {
      var s = document.createElement('script'); s.src = PDFJS;
      s.onload = function () { if (root.pdfjsLib) { root.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; resolve(root.pdfjsLib); } else reject(new Error('The PDF reader did not load.')); };
      s.onerror = function () { pdfLib = null; reject(new Error('The PDF reader did not load. Check the internet and try again.')); };
      document.head.append(s);
    });
    return pdfLib;
  }
  function dataToBytes(dataURL) {
    var b64 = String(dataURL).split(',')[1] || '', bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function loadImage(src) {
    return new Promise(function (resolve, reject) { var img = new Image(); img.onload = function () { resolve(img); }; img.onerror = function () { reject(new Error('This picture could not be opened.')); }; img.src = src; });
  }
  // The finished page as a JPG small enough to send (4 MB): the page with his writing on it.
  function pageJpeg(bg, ink, maxSide) {
    var scale = Math.min(1, maxSide / Math.max(bg.width, bg.height));
    var c = document.createElement('canvas'); c.width = Math.round(bg.width * scale); c.height = Math.round(bg.height * scale);
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(bg, 0, 0, c.width, c.height); x.drawImage(ink, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // options: { file, read, send(body), onSent }
  function openWriter(options) {
    addStyles();
    var f = options.file, d = el('dialog', null, 'hwa-writer'); d.setAttribute('data-attachment-writer', f.id);
    var bar = el('div', null, 'hwa-wbar'), title = el('strong', f.name || 'Page', 'hwa-wtitle');
    var prev = button('‹', 'sec hwa-nav'), pageLabel = el('span', '', 'hwa-page'), next = button('›', 'sec hwa-nav');
    prev.setAttribute('aria-label', 'Previous page'); next.setAttribute('aria-label', 'Next page');
    var tools = el('div', null, 'hwa-tools'), undo = button('↶ Undo'), eraser = button('🧽 Eraser'), clear = button('Clear page');
    var send = button('📤 Send this page to my teacher', 'primary-action hwa-send'), close = button('✕ Close', 'sec');
    var msg = el('p', null, 'hwa-wmsg'); msg.setAttribute('aria-live', 'polite');
    var stage = el('div', null, 'hwa-stage'), sheet = el('div', null, 'hwa-sheet');
    var bg = document.createElement('canvas'), ink = document.createElement('canvas'); bg.className = 'hwa-bg'; ink.className = 'hwa-ink';
    ink.setAttribute('aria-label', 'Write on the page with your finger, pen or mouse'); ink.setAttribute('role', 'img');
    sheet.append(bg, ink); stage.append(sheet);
    var color = PEN_COLORS[0][0], erasing = false, pages = 1, page = 1, pdf = null, image = null, inks = {}, history = [], sending = false, unsent = {};
    PEN_COLORS.forEach(function (pc, i) {
      var b = button('', 'hwa-color' + (i === 0 ? ' on' : '')); b.style.background = pc[0]; b.setAttribute('aria-label', pc[1] + ' pen');
      b.onclick = function () { color = pc[0]; erasing = false; eraser.classList.remove('on'); tools.querySelectorAll('.hwa-color').forEach(function (n) { n.classList.toggle('on', n === b); }); };
      tools.append(b);
    });
    tools.append(eraser, undo, clear);
    bar.append(title, prev, pageLabel, next, close);
    d.append(bar, tools, stage, msg, send);
    document.body.append(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    function say(text, bad) { msg.textContent = text || ''; msg.classList.toggle('is-error', !!bad); }
    function saveInk() { inks[page] = ink.toDataURL('image/png'); }
    async function render() {
      say('Opening…');
      var w;
      if (pdf) {
        var p = await pdf.getPage(page), v1 = p.getViewport({ scale: 1 }), sc = Math.min(2.5, 1600 / v1.width), vp = p.getViewport({ scale: sc });
        bg.width = Math.round(vp.width); bg.height = Math.round(vp.height);
        await p.render({ canvasContext: bg.getContext('2d'), viewport: vp }).promise;
      } else {
        w = Math.min(1600, image.naturalWidth); bg.width = w; bg.height = Math.round(image.naturalHeight * w / image.naturalWidth);
        bg.getContext('2d').drawImage(image, 0, 0, bg.width, bg.height);
      }
      ink.width = bg.width; ink.height = bg.height; history = [];
      if (inks[page]) { var saved = await loadImage(inks[page]); ink.getContext('2d').drawImage(saved, 0, 0); }
      pageLabel.textContent = pages > 1 ? 'Page ' + page + ' of ' + pages : '';
      prev.hidden = next.hidden = pages < 2; prev.disabled = page <= 1; next.disabled = page >= pages;
      say('');
    }
    async function go(n) { if (n < 1 || n > pages) return; saveInk(); page = n; try { await render(); } catch (e) { say(e.message || 'This page could not be opened.', true); } }
    prev.onclick = function () { go(page - 1); }; next.onclick = function () { go(page + 1); };
    // Drawing: one stroke per pointer, in page pixels.
    var drawing = null;
    function at(e) { var r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * ink.width / r.width, y: (e.clientY - r.top) * ink.height / r.height }; }
    ink.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button > 0) return;
      e.preventDefault(); ink.setPointerCapture && ink.setPointerCapture(e.pointerId);
      history.push(ink.getContext('2d').getImageData(0, 0, ink.width, ink.height)); if (history.length > 30) history.shift();
      var x = ink.getContext('2d'), lw = Math.max(2, ink.width / 400);
      x.globalCompositeOperation = erasing ? 'destination-out' : 'source-over'; x.strokeStyle = color; x.lineWidth = erasing ? lw * 8 : lw; x.lineCap = x.lineJoin = 'round';
      var p = at(e); x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + 0.1, p.y + 0.1); x.stroke();
      drawing = { id: e.pointerId, ctx: x }; unsent[page] = true;
    });
    ink.addEventListener('pointermove', function (e) { if (!drawing || e.pointerId !== drawing.id) return; e.preventDefault(); var p = at(e); drawing.ctx.lineTo(p.x, p.y); drawing.ctx.stroke(); });
    function end(e) { if (drawing && e.pointerId === drawing.id) drawing = null; }
    ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);
    undo.onclick = function () { var last = history.pop(); if (last) ink.getContext('2d').putImageData(last, 0, 0); };
    eraser.onclick = function () { erasing = !erasing; eraser.classList.toggle('on', erasing); };
    clear.onclick = function () { history.push(ink.getContext('2d').getImageData(0, 0, ink.width, ink.height)); ink.getContext('2d').clearRect(0, 0, ink.width, ink.height); };
    close.onclick = function () {
      if (Object.keys(unsent).length && !root.confirm('Close without sending? Your writing on this page will not be kept.')) return;
      d.close();
    };
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('cancel', function (e) { if (Object.keys(unsent).length && !root.confirm('Close without sending? Your writing on this page will not be kept.')) e.preventDefault(); });
    send.onclick = async function () {
      if (sending) return;
      sending = true; send.disabled = true; say('Sending…');
      try {
        var dataURL = pageJpeg(bg, ink, 2000);
        if (dataURL.length > 5000000) dataURL = pageJpeg(bg, ink, 1400);
        var base = String(f.name || 'Page').replace(/\.[A-Za-z0-9]{1,5}$/, '').slice(0, 40);
        await options.send({ action: 'fileAdd', name: base + (pages > 1 ? ' page ' + page : '') + ' (my work).jpg', dataURL: dataURL });
        delete unsent[page];
        say('Sent ✓ Your teacher can see this page now.' + (pages > 1 ? ' Go to another page to send it too.' : ''));
        if (options.onSent) options.onSent();
      } catch (e) { say(e.message || 'It could not be sent. Please try again.', true); }
      finally { sending = false; send.disabled = false; }
    };
    (async function () {
      try {
        var got = await options.read(f.id), dataURL = got && got.dataURL;
        if (!dataURL) throw new Error('This file could not be opened.');
        if (/^data:application\/pdf/.test(dataURL)) {
          var lib = await loadPdf();
          pdf = await lib.getDocument({ data: dataToBytes(dataURL) }).promise; pages = pdf.numPages;
        } else image = await loadImage(dataURL);
        await render();
      } catch (e) { say(e.message || 'This file could not be opened.', true); send.disabled = true; }
    })();
    return d;
  }

  function addStyles() {
    if (styled || !root.document) return; styled = true;
    var s = document.createElement('style');
    s.textContent = [
      '.hwa-picker{display:grid;gap:8px}.hwa-list{display:grid;gap:6px}',
      '.hwa-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.hwa-icon{font-size:20px}.hwa-name{font-weight:600;overflow-wrap:anywhere}',
      '.hwa-tag{font-size:12px;background:#e0f2fe;color:#075985;border-radius:999px;padding:1px 8px}',
      '.hwa-x{border:0;background:#fee2e2;color:#991b1b;border-radius:999px;width:28px;height:28px;cursor:pointer}',
      '.hwa-box{display:grid;gap:8px;margin:10px 0;padding:12px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:12px}',
      '.hwa-title{color:#1e3a8a}.hwa-hint{margin:0;color:#475569;font-size:14px}.hwa-open{text-align:left}',
      '.hwa-write{background:#1d4ed8;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:700;cursor:pointer}',
      '.hwa-writer{width:min(1100px,98vw);height:96vh;max-height:96vh;padding:0;border:0;border-radius:14px;display:flex;flex-direction:column}',
      '.hwa-writer:not([open]){display:none}.hwa-writer::backdrop{background:#0f172acc}',
      '.hwa-wbar,.hwa-tools{display:flex;align-items:center;gap:8px;padding:8px 12px;flex-wrap:wrap;border-bottom:1px solid #e2e8f0}',
      '.hwa-wtitle{flex:1;min-width:120px;overflow-wrap:anywhere}.hwa-page{font-weight:600}',
      '.hwa-color{width:32px;height:32px;border-radius:999px;border:3px solid #fff;box-shadow:0 0 0 1px #94a3b8;cursor:pointer;padding:0}',
      '.hwa-color.on{box-shadow:0 0 0 3px #f59e0b}.hwa-tools .on{outline:3px solid #f59e0b}',
      '.hwa-stage{flex:1;overflow:auto;background:#cbd5e1;padding:12px}.hwa-sheet{position:relative;margin:0 auto;width:fit-content;max-width:100%}',
      '.hwa-bg{display:block;max-width:100%;height:auto;background:#fff}.hwa-ink{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}',
      '.hwa-wmsg{margin:6px 12px;min-height:1.2em}.hwa-wmsg.is-error,.hwa-picker .is-error{color:#b91c1c}',
      '.hwa-send{margin:0 12px 12px}'
    ].join('\n');
    document.head.append(s);
  }

  root.HomeworkAttachments = { MAX: MAX, picker: picker, upload: upload, list: list, openWriter: openWriter, pageJpeg: pageJpeg };
  if (typeof module === 'object' && module.exports) module.exports = root.HomeworkAttachments;
})(typeof window !== 'undefined' ? window : globalThis);
