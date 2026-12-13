'use strict';
// Owner report 13 Dec: a workbook PDF in Class Pointer opened zoomed in so far that the page never showed whole, even in
// full screen; only zooming the whole browser out helped (and that shrank every toolbar). A PDF now opens with one whole
// page fitted to the lesson area (100% = whole page), the teacher's Zoom + still goes in closer, the bar of buttons keeps
// its size and the page ends above it. Boys see the same: their own copy uses the same rule, and the picture they are sent
// is exactly the teacher's visible page.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const P=require('../class-pointer-prototype/pdf-core.js');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

const A4=297/210,LETTER=11/8.5;
const pages=(n,ratio)=>Array.from({length:n},()=>ratio);

test('a portrait workbook page fits whole at 1366x768, normal window and full screen',()=>{
  for(const [cw,ch] of [[1366,560],[1366,620],[1366,768],[1920,950],[1280,600]]){
    for(const ratio of [A4,LETTER]){
      const lay=P.layout(pages(12,ratio));
      const W=P.fitBase(lay,cw,ch,'page');
      assert.ok(W<=cw,'never wider than the lesson');
      assert.ok(W*ratio<=ch,`whole page shows at ${cw}x${ch}: page ${Math.round(W*ratio)}px tall`);
      assert.ok(W*ratio>ch-3,'and it is as big as fits (no wasted room)');
    }
  }
});

test('zoom + still goes closer than the whole page',()=>{
  assert.equal(P.nextZoom(1,1),1.25);
  assert.ok(P.MAX_ZOOM>=4);
});

test('two pages side by side: the pair fits whole',()=>{
  const lay=P.layout(pages(10,A4),{spread:true,rtl:true,shift:true});
  const W=P.fitBase(lay,1366,620,'page');
  const rowHeight=Math.max(...lay.heights);
  assert.ok(W*rowHeight<=620);
  assert.ok(W<=1366);
});

test('one odd tall page does not shrink every other page',()=>{
  const ratios=pages(9,A4);ratios[4]=3; // a fold-out
  const lay=P.layout(ratios);
  assert.equal(P.fitBase(lay,1366,620,'page'),Math.floor(620/A4));
});

test('a landscape page is limited by the width, never wider than the lesson',()=>{
  const lay=P.layout(pages(3,0.5));
  assert.equal(P.fitBase(lay,1000,700,'page'),1000);
});

test('whiteboard (whole) and webpage (width) keep their old sizes',()=>{
  const board=P.layout([9/16]);
  assert.equal(P.fitBase(board,1200,500,'whole'),Math.min(1200,Math.floor(500/board.total)));
  const web=P.layout([4]);
  assert.equal(P.fitBase(web,1200,500,'width'),1200);
});

test('pdf-mode uses the page fit, keeps room for the bar, and the toolbar Fit button still finds its button',()=>{
  const pdf=read('class-pointer-prototype/pdf-mode.js');
  assert.match(pdf,/const fitMode=\(\)=>fitWhole\?'whole':webMode\?'width':'page';/);
  assert.match(pdf,/const base=P\.fitBase\(lay,cw,ch,fitMode\(\)\);\s*W=base\*zoom;H=W\*lay\.total;/);
  assert.match(pdf,/syncFit\(\); \/\/ the room for the bar first/);
  assert.match(pdf,/stage\.classList\.toggle\('page-fit',pageFit\);/);
  // Full screen: the dashboard's bottom toolbar floats over the lesson, so the page ends above it (staging run 13 Dec).
  assert.match(pdf,/const actions=window\.FTTAnnotate\?\.actionsRect\?\.\(\);\s*if\(over\(actions\)\)room=Math\.max\(room,Math\.ceil\(box\.bottom-actions\.top\+6\)\);/);
  assert.match(pdf,/new ResizeObserver\(\(\)=>\{if\(lay&&fitMode\(\)==='page'\)syncFit\(\)\}\)\.observe\(tools\)/);
  // Fit after zooming in shows the whole page he is on, from its top (staging run 13 Dec: it came back half scrolled).
  assert.match(pdf,/const topKeep=scroller\.scrollTop\/H,pageKeep=currentPage\(\);/);
  assert.match(pdf,/scroller\.scrollTop=reset&&fitMode\(\)==='page'&&next===1\?lay\.tops\[pageKeep\]\*W:reset\?topKeep\*H:midY\*H-ch\/2;/);
  // classroom-annotate.js finds the Fit button by a title starting with "Fit the page"; it must go back to 100% (whole page).
  assert.match(pdf,/button\('⤢ Whole page','Fit the page[^']*',\(\)=>setZoom\(1,true\)\);/);
  assert.match(read('class-pointer-prototype/classroom-annotate.js'),/add\('Fit the page',/);
  const css=read('class-pointer-prototype/classroom.css');
  assert.match(css,/#stage\.page-fit #pdfView\{bottom:var\(--pdf-page-nav-h,0px\)\}/);
  // The bar keeps its normal size for a PDF (only a whiteboard's bar is slim).
  assert.doesNotMatch(css,/#stage\.page-fit #pdfNav/);
});
