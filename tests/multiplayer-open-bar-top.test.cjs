'use strict';
// The teacher's open/close bar on the Multiplayer Center page is the first thing under the title row (above "Turn games on or off")
// and sticks to the top of the window. e2e-staging/multiplayer-open-bar-top.spec.ts checks it in real browsers.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const center = fs.readFileSync('multiplayer/center.js', 'utf8');
const html = fs.readFileSync('multiplayer/index.html', 'utf8');

test('the bar is placed right after the page title row, not inside the games section', () => {
  assert.match(center, /pageHeader\.parentNode\.insertBefore\(lockSection, pageHeader\.nextSibling\)/);
  assert.doesNotMatch(center, /gamesSection\.insertBefore\(lockSection/);
  assert.match(html, /<main>\s*<header>/);
});
test('the bar is sticky at the top, above other page boxes but under the teacher strip', () => {
  assert.match(center, /lockSection\.style\.position = "sticky"/);
  assert.match(center, /lockSection\.style\.top = "0"/);
  const z = Number((center.match(/lockSection\.style\.zIndex = "(\d+)"/) || [])[1]);
  assert.ok(z >= 10 && z < 99980, 'z-index above page boxes, below the teacher quick strip (99980)');
});
test('the bar still holds every control with the same ids', () => {
  for (const id of ['gameOpenBtn', 'itemTimerTop', 'gameOpenGroup-', 'gameChooseBtn', 'gameCloseBtn', 'gameSettingsLink']) assert.ok(center.includes(id), id);
});
test('the page loads the new center.js version', () => {
  assert.match(html, /center\.js\?v=openbar-top-20261209/);
});
