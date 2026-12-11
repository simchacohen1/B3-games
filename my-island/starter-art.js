/* My Island: drawings for the starter shop items (picture "starter:<key>"). Each grows with its level.
   Items the owner adds on the Add item page use their own uploaded pictures instead. */
(function (root) {
  'use strict';
  function svg(body, vb) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (vb || '0 0 120 120') + '" aria-hidden="true">' + body + '</svg>'; }
  function windowAt(x, y, w, h) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="2" fill="#ffe08a" stroke="#7a4a1c" stroke-width="2"/>' +
      '<path d="M' + (x + w / 2) + ' ' + y + 'v' + h + 'M' + x + ' ' + (y + h / 2) + 'h' + w + '" stroke="#7a4a1c" stroke-width="1.5"/>';
  }
  function shadow() { return '<ellipse cx="60" cy="112" rx="48" ry="7" fill="rgba(20,60,30,.25)"/>'; }
  function flowers(y) {
    return '<circle cx="18" cy="' + y + '" r="4" fill="#ff7aa8"/><circle cx="26" cy="' + (y + 2) + '" r="3.5" fill="#ffd34d"/>' +
      '<circle cx="96" cy="' + y + '" r="4" fill="#ff7aa8"/><circle cx="104" cy="' + (y + 2) + '" r="3.5" fill="#b38cff"/>';
  }
  var ART = {
    house: function (lv) {
      var tall = lv >= 2, top = tall ? 26 : 44;
      var b = shadow();
      b += '<rect x="22" y="' + (top + 22) + '" width="76" height="' + (110 - top - 22) + '" rx="4" fill="#fff3dc" stroke="#b07a3a" stroke-width="2.5"/>';
      b += '<path d="M14 ' + (top + 26) + 'L60 ' + top + 'L106 ' + (top + 26) + 'Z" fill="#e2463c" stroke="#9b2a22" stroke-width="2.5" stroke-linejoin="round"/>';
      b += '<rect x="80" y="' + (top + 2) + '" width="10" height="16" fill="#b05a3a"/>';
      b += '<rect x="51" y="86" width="18" height="24" rx="8" fill="#a0612c" stroke="#6b3d16" stroke-width="2"/><circle cx="65" cy="99" r="1.6" fill="#ffd34d"/>';
      b += windowAt(30, 84, 14, 14) + windowAt(76, 84, 14, 14);
      if (tall) b += windowAt(32, top + 32, 14, 14) + windowAt(74, top + 32, 14, 14) + windowAt(53, top + 32, 14, 14);
      if (lv >= 3) b += '<path d="M8 110h104" stroke="#fff" stroke-width="3"/><path d="M8 102v8M20 102v8M100 102v8M112 102v8" stroke="#fff" stroke-width="3"/>' + flowers(104);
      return svg(b);
    },
    bakery: function (lv) {
      var top = lv >= 2 ? 30 : 46;
      var b = shadow();
      b += '<rect x="18" y="' + top + '" width="84" height="' + (110 - top) + '" rx="5" fill="#ffe7b8" stroke="#b07a3a" stroke-width="2.5"/>';
      b += '<rect x="26" y="' + (top - 12) + '" width="68" height="18" rx="9" fill="#fff" stroke="#b07a3a" stroke-width="2"/>';
      b += '<text x="60" y="' + (top + 1) + '" text-anchor="middle" font-family="Segoe UI,Arial" font-weight="800" font-size="11" fill="#8a4a14">Bakery</text>';
      for (var i = 0; i < 6; i++) b += '<path d="M' + (18 + i * 14) + ' ' + (top + 10) + 'h14v12a7 7 0 0 1-14 0z" fill="' + (i % 2 ? '#fff' : '#e2463c') + '" stroke="#9b2a22" stroke-width="1.2"/>';
      b += '<rect x="26" y="' + (top + 34) + '" width="34" height="' + (lv >= 2 ? 30 : 22) + '" rx="3" fill="#bfe6ff" stroke="#7a4a1c" stroke-width="2"/>';
      b += '<ellipse cx="36" cy="' + (top + 52) + '" rx="6" ry="4" fill="#d88a3a"/><ellipse cx="50" cy="' + (top + 54) + '" rx="6" ry="4" fill="#c4742a"/>';
      b += '<rect x="68" y="80" width="22" height="30" rx="3" fill="#a0612c" stroke="#6b3d16" stroke-width="2"/>';
      if (lv >= 2) b += windowAt(70, top + 30, 16, 14);
      if (lv >= 3) b += '<path d="M100 110l4-20h10l-4 20z" fill="#3a2a1a"/><path d="M103 96h8" stroke="#fff" stroke-width="1.5"/>' + flowers(108);
      return svg(b);
    },
    'beis-chabad': function (lv) {
      var top = lv >= 2 ? 22 : 38, wide = lv >= 3 ? 8 : 16;
      var b = shadow();
      b += '<rect x="' + wide + '" y="' + top + '" width="' + (120 - wide * 2) + '" height="' + (110 - top) + '" rx="4" fill="#c8643f" stroke="#7d3520" stroke-width="2.5"/>';
      for (var r = top + 8; r < 108; r += 8) b += '<path d="M' + wide + ' ' + r + 'h' + (120 - wide * 2) + '" stroke="#a9502f" stroke-width="1"/>';
      b += '<rect x="' + (wide - 4) + '" y="' + (top - 6) + '" width="' + (128 - wide * 2) + '" height="8" rx="2" fill="#efe3cf" stroke="#7d3520" stroke-width="2"/>';
      b += '<rect x="30" y="' + (top + 8) + '" width="60" height="15" rx="7" fill="#fff6d6" stroke="#7d3520" stroke-width="2"/>';
      b += '<text x="60" y="' + (top + 19) + '" text-anchor="middle" font-family="Segoe UI,Arial" font-weight="800" font-size="9.5" fill="#3b2a6e">Beis Chabad</text>';
      b += '<path d="M44 110V84a16 16 0 0 1 32 0v26z" fill="#8a4f22" stroke="#5a2f10" stroke-width="2"/><path d="M60 70v40" stroke="#5a2f10" stroke-width="1.5"/>';
      b += '<path d="M40 74h40" stroke="#efe3cf" stroke-width="3"/>';
      b += windowAt(wide + 6, top + 30, 14, 18) + windowAt(120 - wide - 20, top + 30, 14, 18);
      if (lv >= 2) b += windowAt(wide + 6, top + 56, 14, 18) + windowAt(120 - wide - 20, top + 56, 14, 18);
      if (lv >= 3) b += '<circle cx="30" cy="108" r="5" fill="#ffd34d"/><path d="M30 103v-14" stroke="#333" stroke-width="2"/><circle cx="90" cy="108" r="5" fill="#ffd34d"/><path d="M90 103v-14" stroke="#333" stroke-width="2"/><circle cx="30" cy="88" r="3.5" fill="#fff2a8"/><circle cx="90" cy="88" r="3.5" fill="#fff2a8"/>';
      return svg(b);
    },
    tree: function (lv) {
      var s = lv >= 2 ? 1.18 : 1, b = shadow().replace('rx="48"', 'rx="28"');
      b += '<g transform="translate(60 112) scale(' + s + ') translate(-60 -112)">';
      b += '<rect x="54" y="74" width="12" height="38" rx="4" fill="#8a5426" stroke="#5a3010" stroke-width="2"/>';
      b += '<circle cx="60" cy="52" r="28" fill="#43b04a" stroke="#2a7a30" stroke-width="2.5"/><circle cx="42" cy="66" r="18" fill="#4cc054" stroke="#2a7a30" stroke-width="2.5"/><circle cx="78" cy="66" r="18" fill="#4cc054" stroke="#2a7a30" stroke-width="2.5"/>';
      b += '<circle cx="52" cy="44" r="6" fill="#7fdc7f" opacity=".7"/>';
      if (lv >= 3) b += '<circle cx="46" cy="56" r="4" fill="#ff7aa8"/><circle cx="70" cy="48" r="4" fill="#ff7aa8"/><circle cx="78" cy="68" r="4" fill="#ffd34d"/><circle cx="40" cy="72" r="4" fill="#ffd34d"/>';
      b += '</g>';
      return svg(b);
    },
    land: function () {
      return svg('<path d="M14 64l46-24 46 24-46 24z" fill="#55c25a" stroke="#2a7a30" stroke-width="2.5"/><path d="M14 64v12l46 24V88z" fill="#b98a55" stroke="#7a5228" stroke-width="2"/><path d="M106 64v12L60 100V88z" fill="#a0723f" stroke="#7a5228" stroke-width="2"/>' +
        '<path d="M8 30l12 0-4-4M8 30l4 4M112 30h-12l4-4M100 30l4 4M8 104h12l-4-4M8 104l4 4M112 104h-12l4 4M100 104l4-4" stroke="#7447dd" stroke-width="4" fill="none" stroke-linecap="round"/>');
    }
  };
  function draw(picture, level) {
    var k = String(picture || '').replace(/^starter:/, '');
    var f = ART[k];
    return f ? f(Math.max(1, Number(level) || 1)) : '';
  }
  var api = { draw: draw, has: function (p) { return !!ART[String(p || '').replace(/^starter:/, '')]; } };
  root.MyIslandArt = api;
})(window);
