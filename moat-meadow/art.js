/* Moat & Meadow: drawing tiles and pawns on a canvas. Everything is drawn from
   code in a unit square (0..1, north at the top), then scaled and turned.
   Used by the board and by the tile-in-hand preview. */
(function (MM) {
  'use strict';

  var R = MM.rules;
  var TILES = R.TILES;
  var MID = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];  // middle of each edge
  var IN = [[0, 1], [-1, 0], [0, -1], [1, 0]];         // from each edge toward the middle

  var C = {
    grass: '#5c9a3c', grassDark: '#4a8530', grassLight: '#79b64f',
    road: '#eadcb0', roadEdge: '#7a6440',
    city: '#c8955a', cityDark: '#a8763f', wall: '#5b3b22',
    roof: '#b8402c', roofDark: '#8a2c1e', house: '#efe2c4',
    chapel: '#f2ecdc', chapelRoof: '#4a5fb0', banner: '#2f55c8',
    line: 'rgba(0,0,0,.28)'
  };

  /* ---------- city shapes ---------- */
  // Each shape is drawn for one way round; turn() finds how far to turn it to
  // match a segment's edges. fill: the city's outline; wall: the inner edge only
  // (the tile's own edges get no wall, so neighbouring cities join up).
  var SHAPES = {
    cap: {
      edges: [0],
      fill: function (g) { g.moveTo(0, 0); g.lineTo(1, 0); g.quadraticCurveTo(0.5, 0.55, 0, 0); },
      wall: function (g) { g.moveTo(1, 0); g.quadraticCurveTo(0.5, 0.55, 0, 0); },
      houses: [[0.5, 0.11]], banner: [0.22, 0.1]
    },
    corner: {
      edges: [0, 1],
      fill: function (g) { g.moveTo(0, 0); g.lineTo(1, 0); g.lineTo(1, 1); g.quadraticCurveTo(0.42, 0.58, 0, 0); },
      wall: function (g) { g.moveTo(1, 1); g.quadraticCurveTo(0.42, 0.58, 0, 0); },
      houses: [[0.5, 0.12], [0.87, 0.5], [0.86, 0.13]], banner: [0.64, 0.3]
    },
    tube: {
      edges: [0, 2],
      fill: function (g) {
        g.moveTo(0, 0); g.lineTo(1, 0); g.quadraticCurveTo(0.62, 0.5, 1, 1);
        g.lineTo(0, 1); g.quadraticCurveTo(0.38, 0.5, 0, 0);
      },
      wall: function (g) {
        g.moveTo(1, 0); g.quadraticCurveTo(0.62, 0.5, 1, 1);
        g.moveTo(0, 1); g.quadraticCurveTo(0.38, 0.5, 0, 0);
      },
      houses: [[0.5, 0.13], [0.5, 0.86]], banner: [0.5, 0.3]
    },
    three: {
      edges: [3, 0, 1],
      fill: function (g) { g.moveTo(0, 0); g.lineTo(1, 0); g.lineTo(1, 1); g.quadraticCurveTo(0.5, 0.4, 0, 1); },
      wall: function (g) { g.moveTo(1, 1); g.quadraticCurveTo(0.5, 0.4, 0, 1); },
      houses: [[0.2, 0.15], [0.8, 0.15], [0.12, 0.6], [0.88, 0.6]], banner: [0.5, 0.14]
    },
    full: {
      edges: [0, 1, 2, 3],
      fill: function (g) { g.rect(0, 0, 1, 1); },
      wall: function () {},
      houses: [[0.2, 0.18], [0.8, 0.18], [0.2, 0.82], [0.8, 0.82], [0.5, 0.82]], banner: [0.5, 0.18]
    }
  };

  function sameSet(a, b) {
    return a.length === b.length && a.every(function (x) { return b.indexOf(x) > -1; });
  }
  // [shape, turns] for a city segment's edges (already turned).
  function shapeFor(edges) {
    for (var name in SHAPES) {
      var sh = SHAPES[name];
      if (sh.edges.length !== edges.length) continue;
      for (var k = 0; k < 4; k++) {
        if (sameSet(sh.edges.map(function (d) { return (d + k) % 4; }), edges)) return [sh, k];
      }
    }
    return [SHAPES.full, 0];
  }

  /* ---------- small pieces ---------- */
  function rotateAbout(g, k) {
    g.translate(0.5, 0.5);
    g.rotate(k * Math.PI / 2);
    g.translate(-0.5, -0.5);
  }
  // A point in the unit square turned k quarter turns clockwise.
  function turnPoint(p, k) {
    var x = p[0], y = p[1];
    for (var i = 0; i < k; i++) { var t = x; x = 1 - y; y = t; }
    return [x, y];
  }

  // Cheap repeatable noise so each tile's grass looks a bit different.
  function rng(seed) {
    var t = seed >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      var r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function house(g, x, y, s) {
    s = s || 1;
    var w = 0.11 * s, h = 0.07 * s;
    g.fillStyle = C.house;
    g.fillRect(x - w / 2, y - h / 2, w, h);
    g.fillStyle = C.roof;
    g.beginPath();
    g.moveTo(x - w / 2 - 0.012, y - h / 2);
    g.lineTo(x, y - h / 2 - 0.06 * s);
    g.lineTo(x + w / 2 + 0.012, y - h / 2);
    g.closePath();
    g.fill();
    g.lineWidth = 0.01;
    g.strokeStyle = C.roofDark;
    g.stroke();
    g.fillStyle = C.wall;
    g.fillRect(x - 0.012 * s, y, 0.024 * s, h / 2);
  }

  function banner(g, x, y) {
    g.beginPath();
    g.moveTo(x - 0.06, y - 0.06);
    g.lineTo(x + 0.06, y - 0.06);
    g.lineTo(x + 0.06, y + 0.01);
    g.quadraticCurveTo(x + 0.05, y + 0.06, x, y + 0.08);
    g.quadraticCurveTo(x - 0.05, y + 0.06, x - 0.06, y + 0.01);
    g.closePath();
    g.fillStyle = C.banner;
    g.fill();
    g.lineWidth = 0.012;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#ffd23f';
    g.fillRect(x - 0.012, y - 0.045, 0.024, 0.1);
  }

  function chapel(g) {
    // A little garden round it, then the building with a bell tower.
    g.fillStyle = C.grassLight;
    g.beginPath(); g.arc(0.5, 0.52, 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.chapel;
    g.strokeStyle = '#6a6250';
    g.lineWidth = 0.012;
    g.fillRect(0.36, 0.46, 0.22, 0.17); g.strokeRect(0.36, 0.46, 0.22, 0.17);
    g.fillRect(0.56, 0.34, 0.09, 0.29); g.strokeRect(0.56, 0.34, 0.09, 0.29);
    g.fillStyle = C.chapelRoof;
    g.beginPath(); g.moveTo(0.34, 0.47); g.lineTo(0.47, 0.37); g.lineTo(0.6, 0.47); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(0.545, 0.35); g.lineTo(0.605, 0.25); g.lineTo(0.665, 0.35); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffd23f';
    g.beginPath(); g.arc(0.605, 0.41, 0.022, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5b3b22';
    g.fillRect(0.44, 0.55, 0.05, 0.08);
  }

  function roadPath(g, edges) {
    g.beginPath();
    if (edges.length === 1) {
      var m = MID[edges[0]];
      g.moveTo(m[0], m[1]);
      g.lineTo(0.5, 0.5);
    } else {
      var a = MID[edges[0]], b = MID[edges[1]];
      g.moveTo(a[0], a[1]);
      if ((edges[0] + 2) % 4 === edges[1]) g.lineTo(b[0], b[1]);
      else g.quadraticCurveTo(0.5, 0.5, b[0], b[1]);
    }
  }

  /* ---------- a whole tile ---------- */
  // Draws tile t turned r into the unit square already set up on g.
  function paintTile(g, t, r, seed) {
    var tile = TILES[t];
    var segs = R.segsOf({ t: t, r: r });
    var rand = rng(seed || 1);

    g.fillStyle = C.grass;
    g.fillRect(0, 0, 1, 1);
    g.strokeStyle = C.grassDark;
    g.lineWidth = 0.012;
    g.lineCap = 'round';
    for (var i = 0; i < 14; i++) {
      var x = 0.06 + rand() * 0.88, y = 0.06 + rand() * 0.88;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 0.015, y - 0.035); g.moveTo(x, y); g.lineTo(x + 0.015, y - 0.03); g.stroke();
    }
    for (i = 0; i < 4; i++) {
      g.fillStyle = rand() < 0.5 ? '#ffe36e' : '#ffffff';
      g.beginPath(); g.arc(0.08 + rand() * 0.84, 0.08 + rand() * 0.84, 0.012, 0, Math.PI * 2); g.fill();
    }

    // Roads: a dark edge under a light middle.
    var roads = segs.filter(function (s) { return s.k === 'r'; });
    [[C.roadEdge, 0.15], [C.road, 0.1]].forEach(function (pen) {
      g.strokeStyle = pen[0];
      g.lineWidth = pen[1];
      g.lineCap = 'butt';
      roads.forEach(function (s) { roadPath(g, s.e); g.stroke(); });
    });
    // Three or four road ends meet at a little village.
    if (roads.length >= 3 && !tile.chapel) {
      g.fillStyle = C.road;
      g.beginPath(); g.arc(0.5, 0.5, 0.1, 0, Math.PI * 2); g.fill();
      house(g, 0.5, 0.52, 1.1);
    }

    // Cities
    segs.forEach(function (s) {
      if (s.k !== 'c') return;
      var found = shapeFor(s.e), sh = found[0], k = found[1];
      g.save();
      rotateAbout(g, k);
      g.beginPath(); sh.fill(g); g.closePath();
      g.fillStyle = C.city;
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = C.cityDark;
      g.lineWidth = 0.008;
      for (var yy = 0.05; yy < 1; yy += 0.07) {
        g.beginPath(); g.moveTo(0, yy); g.lineTo(1, yy); g.stroke();
      }
      g.restore();
      g.beginPath(); sh.wall(g);
      g.strokeStyle = C.wall;
      g.lineWidth = 0.05;
      g.lineCap = 'round';
      g.stroke();
      g.strokeStyle = '#8b6440';
      g.lineWidth = 0.02;
      g.setLineDash([0.025, 0.02]);
      g.stroke();
      g.setLineDash([]);
      g.restore();
      // Houses and banners stay upright: only their spots turn.
      sh.houses.forEach(function (p) { var q = turnPoint(p, k); house(g, q[0], q[1] + 0.02); });
      if (s.b) { var q = turnPoint(sh.banner, k); banner(g, q[0], q[1]); }
    });

    if (tile.chapel) chapel(g);

    g.strokeStyle = C.line;
    g.lineWidth = 0.012;
    g.strokeRect(0, 0, 1, 1);
  }

  /* ---------- pawns ---------- */
  // Where a pawn stands on segment si (or the chapel) of tile t turned r.
  function anchor(t, r, si) {
    if (si === R.CHAPEL) return [0.5, 0.56];
    var seg = R.segsOf({ t: t, r: r })[si];
    var e = seg.e;
    if (e.length === 4) return [0.5, 0.5];
    if (seg.k === 'r') {
      if (e.length === 1) { var m = MID[e[0]], v = IN[e[0]]; return [m[0] + v[0] * 0.17, m[1] + v[1] * 0.17]; }
      if ((e[0] + 2) % 4 === e[1]) return [0.5, 0.5];
      var a = MID[e[0]], b = MID[e[1]];
      return [0.25 * a[0] + 0.25 + 0.25 * b[0], 0.25 * a[1] + 0.25 + 0.25 * b[1]]; // the bend's midpoint
    }
    var sx = 0, sy = 0;
    e.forEach(function (d) { sx += MID[d][0]; sy += MID[d][1]; });
    sx /= e.length; sy /= e.length;
    if (e.length === 1) { var mm = MID[e[0]], vv = IN[e[0]]; return [mm[0] + vv[0] * 0.15, mm[1] + vv[1] * 0.15]; }
    if (e.length === 2 && (e[0] + 2) % 4 === e[1]) return [0.5, 0.5];
    var pull = e.length === 3 ? 0.6 : 0.85;
    return [0.5 + (sx - 0.5) * pull, 0.5 + (sy - 0.5) * pull];
  }

  // A pawn, its foot at x,y, size s (the tile's width is 1).
  function pawn(g, x, y, s, color) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.beginPath();
    g.moveTo(-0.5, 0.5);
    g.quadraticCurveTo(-0.45, -0.05, -0.15, -0.12);
    g.arc(0, -0.38, 0.24, Math.PI * 0.65, Math.PI * 2.35);
    g.quadraticCurveTo(0.45, -0.05, 0.5, 0.5);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 0.09;
    g.strokeStyle = '#10104a';
    g.stroke();
    g.restore();
  }

  MM.art = { paintTile: paintTile, anchor: anchor, pawn: pawn, colors: C };
})(window.MM = window.MM || {});
