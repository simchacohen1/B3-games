// Mockup helper: puts the shared top bar on pages with <body data-top="home">. Pictures only, not the real tool.
document.addEventListener('DOMContentLoaded', function () {
  var b = document.body;
  if (b.getAttribute('data-top') !== 'home') return;
  var d = document.createElement('div');
  d.className = 'top';
  d.innerHTML = '<div class="logo">Shorashim</div><div class="chip">Level 3</div><div class="sp"></div>' +
    '<div class="chip gold">⭐ 1,240</div><div class="tbtn">📖 Booklet</div><div class="tbtn">📜 Perakim</div>';
  b.insertBefore(d, b.firstChild);
});
