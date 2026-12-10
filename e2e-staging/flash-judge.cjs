'use strict';
// Pure judge for the flash crawl: given what each frame of a page showed during its first seconds (an array of
// { url, top, states:[{ t, text }] }), says which wrong / old / "still deciding" screens were shown before the real one.
// A screen is wrong-first when its text contains one of these phrases and the page's FINAL text for that frame does not.
const WRONG_FIRST = [
  /checking your sign-?in/i,
  /no games are on right now/i,
  /not signed in/i,
  /please sign in/i,
  /sign in to (continue|see|use)/i,
  /nothing is open/i,
  /everything is closed/i,
  /turn games on or off for this class/i,
];
// The small neutral loading state every page uses (see b3-loading.js): never counts as a flash.
const NEUTRAL = /^\s*(loading|b3 is loading)\W*$/i;

function judgeFlash(frames, opts) {
  const out = [];
  const settleMs = (opts && opts.settleMs) || 4000;
  for (const f of frames || []) {
    const states = (f.states || []).filter(s => s && typeof s.text === 'string');
    if (states.length < 2) continue;
    const final = states[states.length - 1].text;
    for (const s of states.slice(0, -1)) {
      if (s.t > settleMs) continue;
      if (NEUTRAL.test(s.text)) continue;
      for (const re of WRONG_FIRST) {
        if (re.test(s.text) && !re.test(final)) { out.push(`${f.top ? 'page' : 'frame ' + f.url} showed "${(s.text.match(re) || [''])[0]}" at ${s.t}ms before the real screen`); break; }
      }
    }
  }
  return Array.from(new Set(out));
}
module.exports = { judgeFlash, WRONG_FIRST };
