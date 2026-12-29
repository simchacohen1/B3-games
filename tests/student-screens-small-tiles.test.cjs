'use strict';
// 28 Dec 2026: with 12 boys "Show" and "Pause" sat on each other. The real sizes are measured in e2e/student-screens-small-tiles.spec.ts.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','class-pointer-prototype',f),'utf8');
test('a small tile makes its buttons smaller by its own width, and a very small one shows only their pictures',()=>{
  const css=read('student-boards.css'),js=read('student-boards.js');
  assert.match(css,/\.board-tile\{container-type:inline-size\}/);
  assert.match(css,/@container \(max-width:260px\)/);assert.match(css,/content:attr\(data-icon\)/);
  // Every button whose words can disappear has its picture, and keeps its words for screen readers.
  for(const b of ['tile\\.block','btn'])assert.match(js,new RegExp(b+"\\.setAttribute\\('data-icon',"));
  assert.equal((js.match(/setAttribute\('data-icon',/g)||[]).length,3,'Pause, Show and Ask to share');
  assert.match(js,/tile\.block\.setAttribute\('aria-label',tile\.block\.title\)/);
});
