/* Moat & Meadow: the board you look at. A canvas you can drag around and zoom
   with the wheel. On your turn it shows where the tile can go; you click a spot
   to try the tile there, click it again (or right-click, or R) to turn it, then
   confirm with the Place button. After placing, it shows where a pawn may stand.

   Nothing here changes the game: main.js sends PLACE / PAWN when asked. */
(function (MM) {
  'use strict';

  var R = MM.rules, art = MM.art;
  var BASE = 104;             // a tile's size in CSS pixels at zoom 1
  var MIN_Z = 0.3, MAX_Z = 2.6;
  var PAWN_SIZE = 0.2;        // of a tile
  var PICK = 0.16;            // how close to a pawn spot a click must be, in tiles

  var cv, g, dpr = 1, W = 0, H = 0;
  var view = null;
  var cam = { x: 0, y: 0, z: 1 };
  var legal = {};             // board key -> turns that fit, while it's my turn to place
  var pending = null;         // { x, y, r }: where I'm trying the tile
  var pref = 0;               // the turn the tile in hand shows
  var hover = null;           // { x, y, wx, wy } under the mouse
  var turnKey = null;         // changes when a new turn starts
  var onChange = function () {};
  var onPawn = function () {};
  var onHover = function () {};
  var sentGhost = '';         // the ghost last reported to onHover
  var cache = {}, cachePx = 0; // painted tiles at the current size
  var queued = false;

  /* ---------- coordinates ---------- */
  // Tile x,y covers world x-0.5 .. x+0.5.
  function S() { return BASE * cam.z; }
  function toScreen(wx, wy) { return [(wx - cam.x) * S() + W / 2, (wy - cam.y) * S() + H / 2]; }
  function toWorld(sx, sy) { return [(sx - W / 2) / S() + cam.x, (sy - H / 2) / S() + cam.y]; }

  function seedFor(x, y) { return ((x * 73856093) ^ (y * 19349663)) >>> 0; }

  /* ---------- drawing ---------- */
  function tileImage(t, r, x, y, px) {
    if (px !== cachePx) { cache = {}; cachePx = px; }
    var k = t + ':' + r + ':' + x + ',' + y;
    if (cache[k]) return cache[k];
    var c = document.createElement('canvas');
    c.width = c.height = px;
    var cg = c.getContext('2d');
    cg.scale(px, px);
    art.paintTile(cg, t, r, seedFor(x, y));
    cache[k] = c;
    return c;
  }

  function drawTileAt(t, r, x, y, alpha) {
    var px = Math.max(8, Math.round(S() * dpr));
    var p = toScreen(x - 0.5, y - 0.5);
    g.globalAlpha = alpha === undefined ? 1 : alpha;
    g.drawImage(tileImage(t, r, x, y, px), p[0], p[1], S(), S());
    g.globalAlpha = 1;
  }

  function outline(x, y, color, width, dash) {
    var p = toScreen(x - 0.5, y - 0.5);
    g.save();
    g.strokeStyle = color;
    g.lineWidth = width;
    if (dash) g.setLineDash(dash);
    g.strokeRect(p[0] + width / 2, p[1] + width / 2, S() - width, S() - width);
    g.restore();
  }

  function drawPawn(x, y, t, r, spot, color, alpha) {
    var a = art.anchor(t, r, spot);
    var p = toScreen(x - 0.5 + a[0], y - 0.5 + a[1]);
    g.save();
    g.globalAlpha = alpha === undefined ? 1 : alpha;
    art.pawn(g, p[0], p[1] - S() * PAWN_SIZE * 0.1, S() * PAWN_SIZE, color);
    g.restore();
  }

  function seatColor(i) { return R.COLORS[view.seats[i].color].hex; }

  function placing() { return !!view && view.myTurn && view.phase === 'place' && view.tile !== null; }
  function pawning() { return !!view && view.myTurn && view.phase === 'pawn'; }
  function lastXY() { return view && view.last ? view.last.split(',').map(Number) : null; }

  // The pawn spot under the mouse on the new tile, or null.
  function hoverSpot() {
    if (!pawning() || !hover || !view.pawnSpots.length) return null;
    var xy = lastXY();
    var cell = view.board[view.last];
    var best = null, bestD = PICK;
    view.pawnSpots.forEach(function (spot) {
      var a = art.anchor(cell.t, cell.r, spot);
      var d = Math.hypot(xy[0] - 0.5 + a[0] - hover.wx, xy[1] - 0.5 + a[1] - hover.wy);
      if (d < bestD) { best = spot; bestD = d; }
    });
    return best;
  }

  function draw() {
    queued = false;
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0a0a36';
    g.fillRect(0, 0, W, H);
    if (!view || !view.board) return;

    // A faint grid of dots where tiles could go.
    var tl = toWorld(0, 0), br = toWorld(W, H);
    g.fillStyle = 'rgba(136,136,255,.25)';
    for (var gx = Math.floor(tl[0]) - 1; gx <= Math.ceil(br[0]) + 1; gx++) {
      for (var gy = Math.floor(tl[1]) - 1; gy <= Math.ceil(br[1]) + 1; gy++) {
        var c = toScreen(gx - 0.5, gy - 0.5);
        g.fillRect(c[0] - 1, c[1] - 1, 2, 2);
      }
    }

    var keys = view.order;
    keys.forEach(function (k) {
      var xy = k.split(',').map(Number);
      var cell = view.board[k];
      if (cell) drawTileAt(cell.t, cell.r, xy[0], xy[1]);
    });

    if (view.last && view.board[view.last]) {
      var lxy = lastXY();
      outline(lxy[0], lxy[1], '#ffff66', Math.max(2, S() * 0.035));
    }

    keys.forEach(function (k) {
      var cell = view.board[k];
      if (!cell || !cell.p) return;
      var xy = k.split(',').map(Number);
      drawPawn(xy[0], xy[1], cell.t, cell.r, cell.p.s, seatColor(cell.p.seat));
    });

    if (placing()) {
      Object.keys(legal).forEach(function (k) {
        var xy = k.split(',').map(Number);
        var p = toScreen(xy[0] - 0.5, xy[1] - 0.5);
        g.fillStyle = 'rgba(255,255,102,.12)';
        g.fillRect(p[0], p[1], S(), S());
        outline(xy[0], xy[1], 'rgba(255,255,102,.8)', 2, [6, 5]);
      });
      if (pending) {
        drawTileAt(view.tile, pending.r, pending.x, pending.y, 0.92);
        outline(pending.x, pending.y, '#00ffff', Math.max(3, S() * 0.04));
      }
      if (hover && legal[R.key(hover.x, hover.y)] && !(pending && pending.x === hover.x && pending.y === hover.y)) {
        drawTileAt(view.tile, firstTurn(hover.x, hover.y), hover.x, hover.y, 0.55);
      }
    }

    if (view.hover && !placing() && view.phase === 'place' && view.tile !== null) {
      drawTileAt(view.tile, view.hover.r, view.hover.x, view.hover.y, 0.6);
      outline(view.hover.x, view.hover.y, seatColor(view.turn), Math.max(3, S() * 0.04), [8, 5]);
    }

    if (pawning()) {
      var xy2 = lastXY();
      var cell2 = view.board[view.last];
      var hs = hoverSpot();
      var mine = seatColor(view.turn);
      view.pawnSpots.forEach(function (spot) {
        var a = art.anchor(cell2.t, cell2.r, spot);
        var p = toScreen(xy2[0] - 0.5 + a[0], xy2[1] - 0.5 + a[1]);
        g.beginPath();
        g.arc(p[0], p[1], S() * 0.09, 0, Math.PI * 2);
        g.fillStyle = spot === hs ? 'rgba(0,255,255,.45)' : 'rgba(16,16,74,.55)';
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = spot === hs ? '#00ffff' : '#ffff66';
        g.stroke();
      });
      if (hs !== null) drawPawn(xy2[0], xy2[1], cell2.t, cell2.r, hs, mine, 0.85);
    }
  }

  // Tell the others where I'm trying the tile once I've clicked a spot (not on plain mouse-over).
  function reportGhost() {
    var h = placing() && pending ? pending : null;
    var k = h ? h.x + ',' + h.y + ',' + h.r : '';
    if (k === sentGhost) return;
    sentGhost = k;
    onHover(h);
  }

  function redraw() {
    reportGhost();
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  /* ---------- turning the tile ---------- */
  // The turn to show at x,y: the one in hand if it fits there, else the first that does.
  function firstTurn(x, y) {
    var rs = legal[R.key(x, y)];
    if (!rs) return pref;
    return rs.indexOf(pref) > -1 ? pref : rs[0];
  }

  function rotate(dir) {
    if (!placing()) return;
    if (pending) {
      var rs = legal[R.key(pending.x, pending.y)];
      var i = rs.indexOf(pending.r);
      pending.r = rs[(i + dir + rs.length) % rs.length];
      pref = pending.r;
    } else {
      pref = (pref + dir + 4) % 4;
    }
    onChange();
    redraw();
  }

  function pick(x, y) {
    if (!legal[R.key(x, y)]) return;
    if (pending && pending.x === x && pending.y === y) { rotate(1); return; }
    pending = { x: x, y: y, r: firstTurn(x, y) };
    pref = pending.r;
    onChange();
    redraw();
  }

  /* ---------- camera ---------- */
  function center() {
    if (!view || !view.order.length) { cam.x = 0; cam.y = 0; redraw(); return; }
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    view.order.forEach(function (k) {
      var xy = k.split(',').map(Number);
      x0 = Math.min(x0, xy[0]); x1 = Math.max(x1, xy[0]);
      y0 = Math.min(y0, xy[1]); y1 = Math.max(y1, xy[1]);
    });
    cam.x = (x0 + x1) / 2;
    cam.y = (y0 + y1) / 2;
    // Room for a ring of free spots around the tiles.
    var fit = Math.min(W / ((x1 - x0 + 3) * BASE), H / ((y1 - y0 + 3) * BASE));
    cam.z = Math.max(MIN_Z, Math.min(1.3, fit));
    redraw();
  }

  function zoomAt(sx, sy, factor) {
    var before = toWorld(sx, sy);
    cam.z = Math.max(MIN_Z, Math.min(MAX_Z, cam.z * factor));
    var after = toWorld(sx, sy);
    cam.x += before[0] - after[0];
    cam.y += before[1] - after[1];
    redraw();
  }
  function pan(dx, dy) {
    cam.x -= dx / S();
    cam.y -= dy / S();
    redraw();
  }

  /* ---------- the mouse ---------- */
  var drag = null;            // { x, y, moved }

  function local(e) {
    var b = cv.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function setHover(e) {
    var p = local(e);
    var w = toWorld(p[0], p[1]);
    hover = { x: Math.round(w[0]), y: Math.round(w[1]), wx: w[0], wy: w[1] };
  }
  function updateCursor() {
    var c = 'grab';
    if (drag && drag.moved) c = 'grabbing';
    else if (placing() && hover && legal[R.key(hover.x, hover.y)]) c = 'pointer';
    else if (hoverSpot() !== null) c = 'pointer';
    cv.style.cursor = c;
  }

  function bind() {
    cv.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('mousemove', function (e) {
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.moved) { pan(dx, dy); drag.x = e.clientX; drag.y = e.clientY; }
      }
    });
    cv.addEventListener('mousemove', function (e) {
      setHover(e);
      updateCursor();
      redraw();
    });
    cv.addEventListener('mouseleave', function () { hover = null; redraw(); });
    window.addEventListener('mouseup', function (e) {
      if (!drag) return;
      var wasClick = !drag.moved && e.target === cv;
      drag = null;
      if (!wasClick) { updateCursor(); return; }
      setHover(e);
      if (placing()) pick(hover.x, hover.y);
      else {
        var spot = hoverSpot();
        if (spot !== null) onPawn(spot);
      }
      updateCursor();
    });
    cv.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      rotate(1);
    });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = local(e);
      zoomAt(p[0], p[1], Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
    }, { passive: false });

    new ResizeObserver(resize).observe(cv);
  }

  function resize() {
    var b = cv.getBoundingClientRect();
    if (!b.width || !b.height) return;
    var first = !W;
    dpr = window.devicePixelRatio || 1;
    W = b.width; H = b.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    if (first) center();
    draw();
  }

  /* ---------- from the outside ---------- */
  function init(canvas, handlers) {
    cv = canvas;
    g = cv.getContext('2d');
    onChange = handlers.change || onChange;
    onPawn = handlers.pawn || onPawn;
    onHover = handlers.hover || onHover;
    bind();
  }

  function setView(v) {
    var fresh = !view || v.order.length < view.order.length || (v.order.length === 1 && view.order.length !== 1);
    view = v;
    var tk = v.order.length + ':' + v.tile + ':' + v.turn + ':' + v.phase;
    if (tk !== turnKey) {
      turnKey = tk;
      sentGhost = '';
      legal = {};
      if (placing()) R.spots(v.board, v.tile).forEach(function (sp) { legal[R.key(sp.x, sp.y)] = sp.rs; });
      // pending stays through placing, so taking the tile back puts it where it was.
      // Once that square is filled for good it no longer fits, which clears it.
      if (placing() && pending && !legal[R.key(pending.x, pending.y)]) pending = null;
    }
    if (fresh && W) center();
    if (cv) updateCursor();
    redraw();
  }

  function reset() {
    view = null;
    pending = null;
    turnKey = null;
    legal = {};
    pref = 0;
    sentGhost = '';
    redraw();
  }

  MM.board = {
    init: init, setView: setView, reset: reset, center: center, rotate: rotate,
    pan: pan, zoom: function (f) { zoomAt(W / 2, H / 2, f); },
    pending: function () { return pending; },
    handTurn: function () { return pending ? pending.r : pref; },
    // Where tile x,y's middle is on the page, in client pixels (used by the browser tests).
    screenOf: function (x, y) { var b = cv.getBoundingClientRect(), p = toScreen(x, y); return [b.left + p[0], b.top + p[1]]; },
    resize: resize
  };
})(window.MM = window.MM || {});
