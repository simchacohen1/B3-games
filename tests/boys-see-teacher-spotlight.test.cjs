'use strict';
// The teacher's spotlight reaches the boys' lesson picture (activity-share.js) in every mode, not only the student-view page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'class-pointer-prototype', f), 'utf8').replace(/\r\n/g, '\n');
const room = read('classroom.js'), share = read('activity-share.js');

test('teacher: every lesson-marks message carries the spotlight setting', () => {
  assert.match(room, /message\.type==='lesson-marks'\)message=\{\.\.\.message,spotlight:state\.spotlight===true,marksInVideo:marksInVideo\(\)/);
  assert.match(room, /\$\('spotlight'\)\.addEventListener\('change',\(\)=>\{state\.spotlight=\$\('spotlight'\)\.checked;publish\(\)\}\)/);
});
test('boy: keeps the setting and draws a ring round the teacher pointer, under the pointer dot', () => {
  assert.match(share, /lessonMarks=\{points:message\.points\|\|\{\},strokes:message\.strokes,members:[^;]*spotlight:message\.spotlight===true/);
  const ring = share.indexOf("ring.dataset.spotlight='teacher'"), dot = share.indexOf("dot.textContent='●'");
  assert.ok(ring > 0 && dot > ring, 'ring must be added before the dot');
  assert.match(share, /lessonMarks\.spotlight===true\?lessonMarks\.points\?\.teacher:null/);
});
test('boy: no spotlight when off (marks reset when the lesson ends)', () => {
  assert.match(share, /lessonMarks=\{points:\{\},strokes:\[\],members:\[\]\};redrawToolbar\(\)/);
});
