/* Moat & Meadow: drawing the screens. render(view) shows whatever the rules say
   is happening; the board itself is board.js. */
(function (MM) {
  'use strict';

  var R = MM.rules, art = MM.art, board = MM.board;
  var COLORS = R.COLORS;

  function $(id) { return document.getElementById(id); }

  /* ---------- screens ---------- */
  var SCREENS = ['s-mode', 's-setup', 's-join', 's-lobby', 's-game'];
  var current = 's-mode';
  function show(id) {
    if (id === current) return;
    current = id;
    SCREENS.forEach(function (s) { $(s).hidden = (s !== id); });
    if (id === 's-game') board.resize();
  }

  function busy(id, text) {
    var b = $(id);
    if (text) { b.dataset.label = b.textContent; b.textContent = text; b.disabled = true; }
    else { if (b.dataset.label) b.textContent = b.dataset.label; b.disabled = false; }
  }

  function swatch(color) {
    var s = document.createElement('span');
    s.className = 'swatch';
    s.style.background = COLORS[color].hex;
    return s;
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function listNames(names) {
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  /* ---------- setup (same computer) ---------- */
  function setupNames(count, names) {
    var box = $('seatNames');
    var old = readNames();
    box.textContent = '';
    for (var i = 0; i < count; i++) {
      var row = document.createElement('label');
      row.className = 'name-row';
      row.appendChild(swatch(i));
      var input = document.createElement('input');
      input.className = 'input';
      input.type = 'text';
      input.maxLength = 16;
      input.placeholder = COLORS[i].name;
      input.value = old[i] !== undefined ? old[i] : (names[i] || '');
      input.setAttribute('aria-label', COLORS[i].name + ' player\'s name');
      row.appendChild(input);
      box.appendChild(row);
    }
    document.querySelectorAll('input[name="seats"]').forEach(function (r) { r.checked = Number(r.value) === count; });
  }
  function readNames() {
    return Array.prototype.map.call($('seatNames').querySelectorAll('input'), function (i) { return i.value.trim(); });
  }

  /* ---------- lobby ---------- */
  var roomCode = '';
  function setRoom(code) { roomCode = code; $('lobbyCode').textContent = code; }

  function renderLobby(v) {
    $('lobbyCode').textContent = roomCode;
    var list = $('lobbyPlayers');
    list.textContent = '';
    v.players.forEach(function (p, i) {
      var li = document.createElement('li');
      if (i < R.MAX_SEATS) li.appendChild(swatch(i));
      else li.classList.add('watching');
      var name = document.createElement('span');
      name.textContent = p.name + (i >= R.MAX_SEATS ? ' (watching)' : '');
      if (p.id === v.me) name.className = 'you';
      li.appendChild(name);
      list.appendChild(li);
    });
    $('btnLobbyStart').hidden = !v.isHost;
    $('btnLobbyStart').disabled = !v.canStart;
    var status;
    if (!v.isHost) status = 'Waiting for the host to start.';
    else if (!v.canStart) status = 'Waiting for at least one more player. Share the code or the invite link.';
    else status = 'Start when everyone is in.';
    $('lobbyStatus').textContent = status;
  }

  /* ---------- game ---------- */
  var handG = $('hand').getContext('2d');
  function drawHand(v) {
    var c = $('hand');
    var b = c.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var px = Math.max(40, Math.round((b.width || 120) * dpr));
    if (c.width !== px) { c.width = px; c.height = px; }
    handG.setTransform(1, 0, 0, 1, 0, 0);
    handG.clearRect(0, 0, px, px);
    if (v.tile === null) return;
    handG.scale(px, px);
    art.paintTile(handG, v.tile, v.myTurn ? board.handTurn() : 0, 7);
  }

  function kindName(k) { return k === 'road' ? 'road' : k === 'city' ? 'city' : 'chapel'; }

  function drawLog(v) {
    var list = $('log');
    list.textContent = '';
    v.log.slice().reverse().forEach(function (e) {
      var li = document.createElement('li');
      e.seats.forEach(function (s) { li.appendChild(swatch(v.seats[s].color)); });
      var t = document.createElement('span');
      t.textContent = listNames(e.seats.map(function (s) { return v.seats[s].name; })) + ' +' + e.pts + ' ' +
        kindName(e.kind) + (e.end ? ' (unfinished)' : '');
      li.appendChild(t);
      list.appendChild(li);
    });
    if (!v.log.length) {
      var none = document.createElement('li');
      none.className = 'empty';
      none.textContent = 'Nothing finished yet.';
      list.appendChild(none);
    }
  }

  function drawScores(v) {
    var list = $('scores');
    list.textContent = '';
    var over = v.phase === 'over';
    var order = v.seats.map(function (s, i) { return i; });
    if (over) order.sort(function (a, b) { return v.seats[b].score - v.seats[a].score; });
    order.forEach(function (i) {
      var s = v.seats[i];
      var li = document.createElement('li');
      if (!over && i === v.turn) li.className = 'now';
      if (over && v.winners.indexOf(i) > -1) li.className = 'won';
      if (s.gone) li.classList.add('gone');
      li.appendChild(swatch(s.color));
      var name = document.createElement('span');
      name.className = 'name' + (s.you ? ' you' : '');
      name.textContent = s.name + (s.gone ? ' (left)' : '');
      li.appendChild(name);
      var pawns = document.createElement('span');
      pawns.className = 'pawns';
      pawns.title = plural(s.pawns, 'pawn') + ' left';
      for (var p = 0; p < R.PAWNS; p++) {
        var dot = document.createElement('i');
        if (p < s.pawns) dot.style.background = COLORS[s.color].hex;
        pawns.appendChild(dot);
      }
      li.appendChild(pawns);
      var score = document.createElement('span');
      score.className = 'pts';
      score.textContent = String(s.score);
      li.appendChild(score);
      list.appendChild(li);
    });
  }

  function statusFor(v) {
    var who = v.seats[v.turn];
    if (v.phase === 'place') {
      if (v.myTurn) {
        return board.pending()
          ? 'Click the tile again or press R to turn it, then Place tile.'
          : 'Click a glowing square to try your tile there.';
      }
      return who.name + ' is laying a tile…';
    }
    if (v.phase === 'pawn') {
      if (v.myTurn) {
        if (!v.seats[v.turn].pawns) return 'No pawns left. They come home when what they stand on is finished.';
        if (!v.pawnSpots.length) return 'Nowhere free for a pawn on this tile.';
        return 'Click a circle to stand a pawn there, or play on without one.';
      }
      return who.name + ' is deciding on a pawn…';
    }
    return '';
  }

  function sitButtons(v) {
    var row = $('sitRow');
    row.textContent = '';
    row.hidden = !v.canSit;
    if (!v.canSit) return;
    v.seats.forEach(function (s, i) {
      if (!s.gone) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn solid slim';
      b.dataset.seat = String(i);
      b.textContent = 'Play as ' + COLORS[s.color].name;
      row.appendChild(b);
    });
  }

  function renderGame(v) {
    var over = v.phase === 'over';
    var who = v.seats[v.turn];
    var line = $('turnLine');
    line.textContent = '';
    if (over) {
      line.textContent = 'Game over';
    } else {
      line.appendChild(swatch(who.color));
      var t = document.createElement('span');
      t.textContent = v.myTurn && v.online ? 'Your turn' : who.name + '\'s turn';
      line.appendChild(t);
    }

    $('handBox').hidden = over;
    $('tilesLeft').textContent = plural(v.tilesLeft, 'tile') + ' left' +
      (v.discards ? ' · ' + v.discards + ' thrown away' : '');
    var placing = v.myTurn && v.phase === 'place';
    $('btnRotL').disabled = !placing;
    $('btnRotR').disabled = !placing;
    drawHand(v);

    $('turnLine').hidden = over;
    $('turnActions').hidden = over;
    $('status').hidden = over;
    $('status').textContent = statusFor(v);
    $('btnPlace').hidden = !placing;
    $('btnPlace').disabled = !board.pending();
    $('btnSkip').hidden = !(v.myTurn && v.phase === 'pawn');
    $('btnSkip').textContent = v.pawnSpots.length ? 'No pawn' : 'Next turn';
    $('btnUndo').hidden = !(v.myTurn && v.phase === 'pawn');
    sitButtons(v);

    $('overBox').hidden = !over;
    if (over) {
      var names = v.winners.map(function (i) { return v.seats[i].name; });
      $('overTitle').textContent = names.length > 1 ? listNames(names) + ' tie!' : names[0] + ' wins!';
      $('btnAgain').hidden = !v.isHost;
      $('btnAgain').disabled = !v.canStart;
      $('btnBack').hidden = !v.isHost;
      $('btnBack').textContent = v.online ? 'Back to lobby' : 'Change players';
      $('overHint').textContent = v.isHost ? 'Unfinished roads, cities and chapels were scored at the end.' : 'Waiting for the host to start a new game.';
    }

    drawScores(v);
    drawLog(v);
    $('btnEnd').hidden = !v.isHost || over;
  }

  var SCREEN_FOR = { setup: 's-setup', lobby: 's-lobby', place: 's-game', pawn: 's-game', over: 's-game' };

  var last = null;
  function render(v) {
    last = v;
    if (v.phase === 'setup') { show('s-setup'); return; }
    if (v.phase === 'lobby') renderLobby(v);
    else {
      show('s-game'); // first, so the board knows its size
      board.setView(v);
      renderGame(v);
    }
    show(SCREEN_FOR[v.phase]);
  }
  // The board's tile-in-hand changed (picked a spot, turned it): redraw the bits that depend on it.
  function refresh() { if (last && last.phase !== 'lobby' && last.phase !== 'setup') renderGame(last); }

  function reset() {
    last = null;
    roomCode = '';
    board.reset();
  }

  MM.ui = {
    $: $, show: show, render: render, refresh: refresh, reset: reset, setRoom: setRoom, busy: busy,
    setupNames: setupNames, readNames: readNames, view: function () { return last; }
  };
})(window.MM = window.MM || {});
