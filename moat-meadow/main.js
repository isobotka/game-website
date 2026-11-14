/* Moat & Meadow: buttons and keys. Picks how we're playing, then turns clicks
   into actions for the rules. Nothing in here decides what an action does to the game. */
(function (MM) {
  'use strict';

  var ui = MM.ui, net = MM.net, board = MM.board, R = MM.rules;
  var $ = ui.$;
  var NAME_KEY = 'moat-meadow-name';
  var SEATS_KEY = 'moat-meadow-seats';

  var mode = null;      // 'local' | 'host' | 'guest'
  var game = null;      // whatever net gave us: has send() and close()

  function onView(v) { ui.render(v); }
  function send(action) { if (game) game.send(action); }

  function leave() {
    if (game) game.close();
    game = null;
    mode = null;
    ui.reset();
    ui.show('s-mode');
  }

  /* ---------- kept on this device ---------- */
  function load(k, fallback) {
    try { var v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ }
  }
  function loadName() { var n = load(NAME_KEY, ''); return typeof n === 'string' ? n : ''; }

  /* ---------- the board ---------- */
  board.init($('board'), {
    change: ui.refresh,
    pawn: function (spot) { send({ type: 'PAWN', spot: spot }); },
    hover: sendHover
  });

  // Online, the others see where my tile hovers. At most ~8 updates a second, the last one always sent.
  var hoverTimer = null, hoverLast = 0, hoverNext = null;
  function sendHover(h) {
    if (mode === 'local') return;
    hoverNext = h;
    if (hoverTimer) return;
    hoverTimer = setTimeout(function () {
      hoverTimer = null;
      hoverLast = Date.now();
      send(hoverNext ? { type: 'HOVER', x: hoverNext.x, y: hoverNext.y, r: hoverNext.r } : { type: 'HOVER', x: null });
    }, Math.max(0, 120 - (Date.now() - hoverLast)));
  }

  function place() {
    var v = ui.view(), p = board.pending();
    if (v && v.myTurn && v.phase === 'place' && p) send({ type: 'PLACE', x: p.x, y: p.y, r: p.r });
  }
  function skip() {
    var v = ui.view();
    if (v && v.myTurn && v.phase === 'pawn') send({ type: 'PAWN', spot: null });
  }
  function undo() {
    var v = ui.view();
    if (v && v.myTurn && v.phase === 'pawn') send({ type: 'UNDO' });
  }

  /* ---------- mode screen ---------- */
  $('btnLocal').addEventListener('click', function () {
    mode = 'local';
    var saved = load(SEATS_KEY, null);
    var names = saved && Array.isArray(saved.names) ? saved.names : [];
    var count = saved && saved.count >= R.MIN_SEATS && saved.count <= R.MAX_SEATS ? saved.count : 2;
    $('seatNames').textContent = '';
    ui.setupNames(count, names);
    ui.show('s-setup');
  });

  $('btnHost').addEventListener('click', function () {
    mode = 'host';
    $('modeStatus').textContent = '';
    ui.busy('btnHost', 'Opening a room…');
    net.host(loadName(), onView, function (message) { $('lobbyStatus').textContent = message; })
      .then(function (session) {
        ui.busy('btnHost');
        if (mode !== 'host') { session.close(); return; }
        game = session;
        ui.setRoom(session.code);
        $('myName').value = loadName();
      })
      .catch(function (err) {
        ui.busy('btnHost');
        mode = null;
        $('modeStatus').textContent = err.message;
      });
  });

  $('btnJoin').addEventListener('click', function () { openJoin(''); });

  /* ---------- setup (same computer) ---------- */
  $('seatCount').addEventListener('change', function (e) {
    if (e.target.name === 'seats') ui.setupNames(Number(e.target.value), []);
  });
  function startLocal() {
    var names = ui.readNames();
    save(SEATS_KEY, { count: names.length, names: names });
    if (!game) game = net.local(onView);
    send({ type: 'START_GAME', names: names });
  }
  $('btnStart').addEventListener('click', startLocal);
  $('seatNames').addEventListener('keydown', function (e) { if (e.key === 'Enter') startLocal(); });
  $('btnSetupBack').addEventListener('click', leave);

  /* ---------- join screen ---------- */
  function openJoin(code, message) {
    $('joinCode').value = code;
    $('joinStatus').textContent = message || '';
    ui.show('s-join');
    if (!message) { try { $('joinCode').focus(); } catch (e) { /* ignore */ } }
  }

  function join() {
    var code = net.cleanCode($('joinCode').value);
    $('joinStatus').textContent = '';
    ui.busy('btnJoinGo', 'Connecting…');
    mode = 'guest';
    net.guest(code, loadName(), onView, function (message) {
      leave();
      openJoin(code, message);
    })
      .then(function (api) {
        ui.busy('btnJoinGo');
        if (mode !== 'guest') { api.close(); return; }
        game = api;
        ui.setRoom(api.code);
        $('myName').value = loadName();
      })
      .catch(function (err) {
        ui.busy('btnJoinGo');
        mode = null;
        $('joinStatus').textContent = err.message;
      });
  }

  $('btnJoinGo').addEventListener('click', join);
  $('joinCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('joinCode').addEventListener('input', function () {
    var clean = net.cleanCode($('joinCode').value);
    if (clean !== $('joinCode').value) $('joinCode').value = clean;
  });
  $('btnJoinBack').addEventListener('click', leave);

  /* ---------- lobby ---------- */
  var nameTimer = null;
  function sendName() {
    clearTimeout(nameTimer);
    var name = $('myName').value.trim();
    save(NAME_KEY, name);
    if (name) send({ type: 'SET_NAME', name: name });
  }
  $('myName').addEventListener('input', function () {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(sendName, 400);
  });
  $('myName').addEventListener('change', sendName);

  $('btnLobbyStart').addEventListener('click', function () { send({ type: 'START_GAME' }); });
  $('btnLeave').addEventListener('click', leave);

  $('btnShare').addEventListener('click', function () {
    var code = $('lobbyCode').textContent;
    var url = location.origin + location.pathname + '?join=' + code;
    var btn = $('btnShare');
    function done(text) {
      btn.textContent = text;
      setTimeout(function () { btn.textContent = 'Copy invite link'; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done('Link copied'); }, function () { done(url); });
    } else {
      done(url);
    }
  });

  /* ---------- game ---------- */
  $('btnPlace').addEventListener('click', place);
  $('btnSkip').addEventListener('click', skip);
  $('btnUndo').addEventListener('click', undo);
  $('btnRotL').addEventListener('click', function () { board.rotate(-1); });
  $('btnRotR').addEventListener('click', function () { board.rotate(1); });
  $('btnCenter').addEventListener('click', board.center);
  $('btnZoomIn').addEventListener('click', function () { board.zoom(1.25); });
  $('btnZoomOut').addEventListener('click', function () { board.zoom(0.8); });
  $('sitRow').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-seat]');
    if (b) send({ type: 'TAKE_SEAT', seat: Number(b.dataset.seat) });
  });
  $('btnEnd').addEventListener('click', function () {
    if (confirm(mode === 'local' ? 'End this game?' : 'End this game for everyone and go back to the lobby?')) send({ type: 'END' });
  });
  $('btnAgain').addEventListener('click', function () {
    if (mode === 'local') send({ type: 'START_GAME', names: ui.readNames() });
    else send({ type: 'START_GAME' });
  });
  $('btnBack').addEventListener('click', function () { send({ type: 'END' }); });

  var PAN = 80;
  document.addEventListener('keydown', function (e) {
    if ($('s-game').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    var k = e.key;
    var used = true;
    if (k === 'r' || k === 'R' || k === 'e' || k === 'E') board.rotate(1);
    else if (k === 'q' || k === 'Q') board.rotate(-1);
    else if (k === 'Enter') {
      // Buttons handle their own Enter.
      if (e.target.tagName === 'BUTTON') return;
      var v = ui.view();
      if (v && v.phase === 'place') place(); else skip();
    }
    else if (k === 'Backspace' || k === 'z' || k === 'Z') undo();
    else if (k === 'c' || k === 'C') board.center();
    else if (k === '+' || k === '=') board.zoom(1.25);
    else if (k === '-' || k === '_') board.zoom(0.8);
    else if (k === 'ArrowLeft') board.pan(PAN, 0);
    else if (k === 'ArrowRight') board.pan(-PAN, 0);
    else if (k === 'ArrowUp') board.pan(0, PAN);
    else if (k === 'ArrowDown') board.pan(0, -PAN);
    else used = false;
    if (used) e.preventDefault();
  });

  // Close the connection when leaving the page, so the host notices right away.
  window.addEventListener('pagehide', function (e) { if (!e.persisted && game && mode !== 'local') game.close(); });

  // An invite link (?join=ABCD) goes straight to the join screen.
  var invite = net.cleanCode(new URLSearchParams(location.search).get('join'));
  if (invite) openJoin(invite);
})(window.MM = window.MM || {});
