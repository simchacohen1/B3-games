'use strict';
// Sharing a whiteboard used to repaint the whole board 8 times a second for the whole lesson (the teacher's computer got slow).
// The picture sent to the boys is now repainted only when the board changed, plus once a second for late joiners.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'class-pointer-prototype', 'pdf-mode.js'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(__dirname, '..', 'class-pointer-prototype', 'classroom.html'), 'utf8');

const start = src.indexOf('function startBoardPresentation(dataUrl){');
const body = src.slice(start, src.indexOf('\n  }\n', start));

test('whiteboard picture timer does not repaint unconditionally', () => {
  assert.doesNotMatch(body, /setInterval\(\(\)=>paintBoardPresentation\(canvas\),125\)/);
  assert.match(body, /const signature=boardPresentationSignature\(\)/);
  assert.match(body, /if\(signature===lastSignature&&now-lastPaint<PDF_PICTURE_REFRESH_MS\)return;/);
});

test('the signature covers marks, scroll, size and pictures; every replacement of the marks moves it', () => {
  const sig = src.slice(src.indexOf('function boardPresentationSignature(){'), src.indexOf('function startBoardPresentation('));
  for (const part of ['scroller.scrollLeft', 'scroller.scrollTop', 'scroller.clientWidth', 'scroller.clientHeight', 'strokesRevision', 'draft', 'boardPictures'])
    assert.ok(sig.includes(part), part + ' missing from the signature');
  assert.match(src, /function setStrokes\(next\)\{strokes=Array\.isArray\(next\)\?next:\[\];strokesRevision\+\+;drawInk\(\)\}/);
});

test('the changed script has a new cache tag', () => {
  assert.match(html, /pdf-mode\.js\?v=20261207-cpu1/);
});
