/* Admin > Activities: the owner sets each game's category (Learning Games or Recess Games).
   The teacher's "Open all Learning Games / Recess Games" buttons use these. Owner only.
   Saved at multiplayerCenter/workspaces/<workspace>/gameGroups/<game> = "learning" | "recess".
   A game with no saved choice uses its starting category from arcade-open-policy.js. */
(function (root) {
  'use strict';
  function mount(doc, db, workspaceId) {
    var policy = root.B3ArcadeOpen;
    var host = doc && doc.getElementById('admin-section-activities');
    if (!policy || !host || !db || doc.getElementById('gameGroupsCard')) return;
    var path = 'multiplayerCenter/workspaces/' + workspaceId + '/gameGroups';
    var card = doc.createElement('div');
    card.id = 'gameGroupsCard';
    card.style.cssText = 'margin:14px 0;padding:12px 14px;border:1px solid #cbd5e1;border-radius:14px;background:#f8fafc';
    var h = doc.createElement('h3');
    h.textContent = 'Game categories';
    h.style.margin = '0 0 4px';
    var help = doc.createElement('p');
    help.className = 'admin-message';
    help.textContent = 'Each game is either a Learning Game or a Recess Game. Teachers get an "Open all" button for each category. Pick a category for every game.';
    var status = doc.createElement('p');
    status.id = 'gameGroupsStatus';
    status.setAttribute('role', 'status');
    status.style.cssText = 'margin:4px 0;font-size:14px';
    var grid = doc.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px 14px';
    var reset = doc.createElement('button');
    reset.type = 'button'; reset.id = 'gameGroupsReset'; reset.textContent = 'Reset all to the suggested categories';
    reset.style.cssText = 'margin-top:8px;padding:6px 12px;border-radius:14px';
    card.append(h, help, status, grid, reset);
    host.insertBefore(card, host.firstChild);

    var saved = {};
    function draw() {
      grid.replaceChildren();
      policy.ITEMS.filter(function (item) { return item.group === 'game'; }).forEach(function (item) {
        var row = doc.createElement('label');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px';
        var name = doc.createElement('span');
        name.textContent = item.name;
        var select = doc.createElement('select');
        select.setAttribute('data-game-group', item.id);
        select.setAttribute('aria-label', 'Category for ' + item.name);
        policy.GROUPS.forEach(function (g) {
          var opt = doc.createElement('option');
          opt.value = g.id; opt.textContent = g.name + (policy.SUGGESTED[item.id] === g.id || (g.id === 'recess' && policy.SUGGESTED[item.id] !== 'learning') ? ' (suggested)' : '');
          select.appendChild(opt);
        });
        select.value = policy.groupOf(item.id, saved);
        select.addEventListener('change', function () {
          select.disabled = true; status.textContent = 'Saving…';
          db.ref(path + '/' + item.id).set(select.value)
            .then(function () { status.textContent = item.name + ' is now a ' + (select.value === 'learning' ? 'Learning' : 'Recess') + ' Game.'; })
            .catch(function () { status.textContent = 'Could not save. Only the owner can change categories.'; select.value = policy.groupOf(item.id, saved); })
            .then(function () { select.disabled = false; });
        });
        row.append(name, select);
        grid.appendChild(row);
      });
    }
    reset.addEventListener('click', function () {
      var w = {};
      policy.ITEMS.forEach(function (item) { if (item.group === 'game') w[item.id] = null; });
      status.textContent = 'Saving…';
      db.ref(path).update(w).then(function () { status.textContent = 'Back to the suggested categories.'; }).catch(function () { status.textContent = 'Could not save.'; });
    });
    db.ref(path).on('value', function (snap) { saved = snap.val() || {}; draw(); }, function () { status.textContent = 'Could not read the categories.'; });
    draw();
  }
  root.B3AdminGameGroups = { mount: mount };
})(typeof window !== 'undefined' ? window : this);
