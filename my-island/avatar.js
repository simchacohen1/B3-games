/* My Island: draws a boy's avatar as one small SVG from his look (MyIslandLayout.AVATAR_PARTS). Used on the island,
   in the avatar editor and (later) when visiting a classmate's island. */
(function (root) {
  'use strict';
  var L = root.MyIslandLayout;
  function color(part, id) { var o = L.avatarOption(part, id); return (o && o.color) || '#888'; }
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var m = function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); };
    return '#' + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1);
  }
  function svg(lookIn) {
    var look = L.cleanAvatar({ look: lookIn, owned: allOwned() }).look;
    var skin = color('skin', look.skin), hair = color('hairColor', look.hairColor), eye = color('eyes', look.eyes);
    var kip = color('kippahColor', look.kippahColor), shirt = color('clothesColor', look.clothesColor);
    var suit = look.clothes === 'suit', white = '#f7f6f1', b = '';
    var pants = suit ? '#1b1d24' : '#262b3d';
    b += '<ellipse cx="30" cy="81" rx="15" ry="3" fill="rgba(0,0,0,.25)"/>';
    // legs and shoes
    b += '<rect x="20" y="55" width="8.5" height="22" rx="3" fill="' + pants + '"/><rect x="31.5" y="55" width="8.5" height="22" rx="3" fill="' + pants + '"/>';
    b += '<ellipse cx="24" cy="78" rx="6" ry="2.8" fill="#111"/><ellipse cx="36" cy="78" rx="6" ry="2.8" fill="#111"/>';
    // tzitzis strings at the hips
    b += '<path d="M17.5 55v12M19.5 55v10M40.5 55v10M42.5 55v12" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>';
    // torso
    var body = look.clothes === 'white-shirt' || look.clothes === 'vest' || suit ? white : shirt;
    var sleeve = suit ? '#1b1d24' : body;
    b += '<rect x="9" y="33" width="7.5" height="21" rx="3.7" fill="' + sleeve + '"/><rect x="43.5" y="33" width="7.5" height="21" rx="3.7" fill="' + sleeve + '"/>';
    b += '<circle cx="12.7" cy="55" r="3.4" fill="' + skin + '"/><circle cx="47.3" cy="55" r="3.4" fill="' + skin + '"/>';
    b += '<rect x="15" y="31" width="30" height="28" rx="8" fill="' + body + '" stroke="' + shade(body, 0.85) + '" stroke-width="1"/>';
    if (look.clothes === 'white-shirt') b += '<path d="M30 33v24" stroke="#d9d8d0" stroke-width="1"/><circle cx="30" cy="40" r=".9" fill="#bbb"/><circle cx="30" cy="46" r=".9" fill="#bbb"/><circle cx="30" cy="52" r=".9" fill="#bbb"/>';
    if (look.clothes === 'polo') b += '<path d="M25 31l5 6 5-6" fill="' + shade(shirt, 0.8) + '"/><circle cx="30" cy="40" r=".9" fill="#fff"/>';
    if (look.clothes === 'sweater') b += '<path d="M15 44h30M15 48h30" stroke="' + shade(shirt, 0.7) + '" stroke-width="2.2"/><path d="M26 31l4 5 4-5z" fill="' + white + '"/>';
    if (look.clothes === 'vest') b += '<path d="M15 39q0-8 8-8h3l2 28h-5q-8 0-8-6z" fill="' + shirt + '"/><path d="M45 39q0-8-8-8h-3l-2 28h5q8 0 8-6z" fill="' + shirt + '"/><circle cx="30" cy="44" r=".9" fill="#999"/><circle cx="30" cy="50" r=".9" fill="#999"/>';
    if (suit) b += '<path d="M15 39q0-8 8-8h4l1 28h-5q-8 0-8-6z" fill="#1b1d24"/><path d="M45 39q0-8-8-8h-4l-1 28h5q8 0 8-6z" fill="#1b1d24"/><path d="M27 31l3 9 3-9" fill="none" stroke="#3a3d48" stroke-width="1.2"/>';
    // neck, head, ears
    b += '<rect x="26" y="27" width="8" height="6" fill="' + shade(skin, 0.92) + '"/>';
    b += '<circle cx="18.5" cy="21" r="2.6" fill="' + shade(skin, 0.94) + '"/><circle cx="41.5" cy="21" r="2.6" fill="' + shade(skin, 0.94) + '"/>';
    b += '<circle cx="30" cy="20" r="12" fill="' + skin + '"/>';
    // hair
    if (look.hair === 'short') b += '<path d="M18 21C17 8 43 8 42 21C39 14 21 14 18 21Z" fill="' + hair + '"/>';
    if (look.hair === 'buzz') b += '<path d="M18.4 19C19 9 41 9 41.6 19C38 14.5 22 14.5 18.4 19Z" fill="' + hair + '" opacity=".75"/>';
    if (look.hair === 'wavy') b += '<path d="M17.5 24C15 8 45 8 42.5 24C41 19 40 16 37 15C33 17 27 17 23 15C20 16 19 19 17.5 24Z" fill="' + hair + '"/>';
    if (look.hair === 'curly') {
      b += '<path d="M18 20C17 9 43 9 42 20C39 15 21 15 18 20Z" fill="' + hair + '"/>';
      [[19, 15], [23, 11], [28, 9.5], [33, 9.8], [37.5, 11.5], [41, 15.5], [18, 19], [42, 19.5]].forEach(function (p) { b += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.4" fill="' + hair + '"/>'; });
    }
    // eyes
    [26, 34].forEach(function (x) {
      b += '<ellipse cx="' + x + '" cy="21" rx="2.3" ry="2.6" fill="#fff"/><circle cx="' + x + '" cy="21.3" r="1.6" fill="' + eye + '"/><circle cx="' + x + '" cy="21.3" r=".75" fill="#111"/><circle cx="' + (x + 0.6) + '" cy="20.6" r=".45" fill="#fff"/>';
    });
    // beard (the same color as the hair)
    if (look.beard === 'short') b += '<path d="M18.5 21Q19 32.5 30 33.5Q41 32.5 41.5 21Q39.5 29 30 29.5Q20.5 29 18.5 21Z" fill="' + hair + '"/>';
    if (look.beard === 'full') b += '<path d="M18.3 20Q18 38 30 40Q42 38 41.7 20Q40 29 34 28.5Q30 27.5 26 28.5Q20 29 18.3 20Z" fill="' + hair + '"/>';
    b += '<path d="M26.5 ' + (look.beard === 'full' ? '30.5' : '26.5') + 'q3.5 2.6 7 0" stroke="' + (look.beard === 'full' ? '#f3d9c6' : '#a0522d') + '" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
    // kippah
    var dome = '<path d="M21.5 11.2a8.5 4.6 0 0 1 17 0z" fill="' + kip + '"/>';
    if (look.kippah === 'velvet') b += dome + '<path d="M24 9.2a7 3 0 0 1 9 -1.6" stroke="rgba(255,255,255,.25)" stroke-width="1" fill="none"/>';
    if (look.kippah === 'knitted') b += dome + '<path d="M22.3 10.2h15.4" stroke="' + (kip === '#f4f4f0' ? '#2f6fe0' : '#f4f4f0') + '" stroke-width="1.3" stroke-dasharray="1.6 1.2"/>';
    if (look.kippah === 'gold-rim') b += dome + '<path d="M21.6 11.1h16.8" stroke="#e4b43a" stroke-width="1.6"/><path d="M25 8.6h10" stroke="#e4b43a" stroke-width=".8" stroke-dasharray="1 1"/>';
    return '<svg viewBox="0 0 60 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + b + '</svg>';
  }
  // Drawing only: any real option may be shown (the editor previews things before he buys them).
  function allOwned() {
    var o = {};
    L.AVATAR_PARTS.forEach(function (p) { p.options.forEach(function (x) { if (x.price) o[p.id + ':' + x.id] = true; }); });
    return o;
  }
  root.MyIslandAvatar = { svg: svg };
})(window);
