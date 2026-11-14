/* Moat & Meadow: the game rules. No DOM, no network, no timers.

   Players take turns drawing a square tile and laying it next to the tiles
   already down, so every edge it touches matches: road to road, city to city,
   meadow to meadow. Then they may stand one of their pawns on a road, city or
   chapel of that tile, as long as nobody already has a pawn on that whole road
   or city. Finished roads, cities and chapels score at once and their pawns
   come home; whatever is unfinished scores less at the end.

     road     1 point per tile (finished or not)
     city     2 per tile and 2 per banner when finished; 1 and 1 at the end
     chapel   1 for itself and 1 per tile around it; 9 when surrounded

   Whoever has the most pawns on a feature gets all its points; a tie pays
   everyone tied.

   reduce(state, action) returns the next state, or the same state if the action
   is not allowed. It only runs on the host's device; everyone else gets a view
   of the result. */
(function (MM) {
  'use strict';

  var HOST = 'host';          // the host's player id, also the one computer in local play
  var MAX_PLAYERS = 16;       // in the room; the first MAX_SEATS of them play, the rest watch
  var MIN_SEATS = 2, MAX_SEATS = 5;
  var PAWNS = 7;
  var CHAPEL = -1;            // a pawn's spot: a segment index, or CHAPEL
  var COLORS = [
    { name: 'Red', hex: '#e8384f' },
    { name: 'Blue', hex: '#3a7bff' },
    { name: 'Yellow', hex: '#ffd23f' },
    { name: 'Pink', hex: '#ff66cc' },
    { name: 'White', hex: '#f4f4f4' }
  ];

  /* ---------- tiles ---------- */
  // Edges: 0 north, 1 east, 2 south, 3 west. A tile's segments are its roads
  // ('r') and cities ('c'); an edge in no segment is meadow. b: the city has a
  // banner. n: how many are in the bag.
  var TILES = [
    { id: 'chapel', n: 4, chapel: true, segs: [] },
    { id: 'chapel-road', n: 2, chapel: true, segs: [{ k: 'r', e: [2] }] },
    { id: 'city-full', n: 1, segs: [{ k: 'c', e: [0, 1, 2, 3], b: true }] },
    { id: 'city-three', n: 3, segs: [{ k: 'c', e: [3, 0, 1] }] },
    { id: 'city-three-banner', n: 1, segs: [{ k: 'c', e: [3, 0, 1], b: true }] },
    { id: 'city-three-road', n: 1, segs: [{ k: 'c', e: [3, 0, 1] }, { k: 'r', e: [2] }] },
    { id: 'city-three-road-banner', n: 2, segs: [{ k: 'c', e: [3, 0, 1], b: true }, { k: 'r', e: [2] }] },
    { id: 'cap', n: 5, segs: [{ k: 'c', e: [0] }] },
    { id: 'cap-straight', n: 3, segs: [{ k: 'c', e: [0] }, { k: 'r', e: [1, 3] }] },  // plus the start tile
    { id: 'cap-left', n: 3, segs: [{ k: 'c', e: [0] }, { k: 'r', e: [2, 3] }] },
    { id: 'cap-right', n: 3, segs: [{ k: 'c', e: [0] }, { k: 'r', e: [1, 2] }] },
    { id: 'cap-cross', n: 3, segs: [{ k: 'c', e: [0] }, { k: 'r', e: [1] }, { k: 'r', e: [2] }, { k: 'r', e: [3] }] },
    { id: 'tube', n: 1, segs: [{ k: 'c', e: [0, 2] }] },
    { id: 'tube-banner', n: 2, segs: [{ k: 'c', e: [0, 2], b: true }] },
    { id: 'corner', n: 3, segs: [{ k: 'c', e: [3, 0] }] },
    { id: 'corner-banner', n: 2, segs: [{ k: 'c', e: [3, 0], b: true }] },
    { id: 'corner-road', n: 3, segs: [{ k: 'c', e: [3, 0] }, { k: 'r', e: [1, 2] }] },
    { id: 'corner-road-banner', n: 2, segs: [{ k: 'c', e: [3, 0], b: true }, { k: 'r', e: [1, 2] }] },
    { id: 'caps-opposite', n: 3, segs: [{ k: 'c', e: [0] }, { k: 'c', e: [2] }] },
    { id: 'caps-corner', n: 2, segs: [{ k: 'c', e: [0] }, { k: 'c', e: [3] }] },
    { id: 'straight', n: 8, segs: [{ k: 'r', e: [0, 2] }] },
    { id: 'bend', n: 9, segs: [{ k: 'r', e: [2, 3] }] },
    { id: 'junction', n: 4, segs: [{ k: 'r', e: [1] }, { k: 'r', e: [2] }, { k: 'r', e: [3] }] },
    { id: 'crossroads', n: 1, segs: [{ k: 'r', e: [0] }, { k: 'r', e: [1] }, { k: 'r', e: [2] }, { k: 'r', e: [3] }] }
  ];
  var START_TILE = 8;         // cap-straight, laid at 0,0 before the first turn
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

  // What each tile's edges are before turning: 'c', 'r' or 'f' (meadow).
  var EDGES = TILES.map(function (tile) {
    var e = ['f', 'f', 'f', 'f'];
    tile.segs.forEach(function (seg) { seg.e.forEach(function (d) { e[d] = seg.k; }); });
    return e;
  });

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function key(x, y) { return x + ',' + y; }
  function isInt(n) { return typeof n === 'number' && Math.floor(n) === n && isFinite(n); }

  function cleanName(name, fallback) {
    var n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
    return n || fallback;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- the board ---------- */
  // board: { "x,y": { t, r, p } }; t indexes TILES, r is quarter turns clockwise,
  // p is null or the pawn standing on it, { seat, s }.

  // The kind of edge d (0..3, after turning) of tile t turned r times.
  function edgeKind(t, r, d) { return EDGES[t][(d - r + 4) % 4]; }

  // A placed tile's segments, with edges turned.
  function segsOf(cell) {
    return TILES[cell.t].segs.map(function (seg) {
      return { k: seg.k, b: !!seg.b, e: seg.e.map(function (d) { return (d + cell.r) % 4; }) };
    });
  }

  // Tile t turned r fits at x,y: the square is free, it touches a tile, and
  // every edge it touches matches.
  function fits(board, t, x, y, r) {
    if (has(board, key(x, y))) return false;
    var touches = false;
    for (var d = 0; d < 4; d++) {
      var n = board[key(x + DX[d], y + DY[d])];
      if (!n) continue;
      touches = true;
      if (edgeKind(t, r, d) !== edgeKind(n.t, n.r, (d + 2) % 4)) return false;
    }
    return touches;
  }

  // Every place tile t can go: [{ x, y, rs: [turns that fit] }].
  function spots(board, t) {
    var out = [], seen = {};
    Object.keys(board).forEach(function (k) {
      var xy = k.split(',').map(Number);
      for (var d = 0; d < 4; d++) {
        var x = xy[0] + DX[d], y = xy[1] + DY[d], nk = key(x, y);
        if (seen[nk] || has(board, nk)) continue;
        seen[nk] = true;
        var rs = [0, 1, 2, 3].filter(function (r) { return fits(board, t, x, y, r); });
        if (rs.length) out.push({ x: x, y: y, rs: rs });
      }
    });
    return out;
  }

  // The whole road or city that segment si of the tile at x,y belongs to.
  // { kind, open, tiles, banners, parts: [[x, y, si]], pawns: [seat] }
  function feature(board, x, y, si) {
    var first = board[key(x, y)];
    var out = { kind: segsOf(first)[si].k, open: false, tiles: 0, banners: 0, parts: [], pawns: [] };
    var seen = {}, tiles = {};
    var stack = [[x, y, si]];
    while (stack.length) {
      var at = stack.pop();
      var id = at[0] + ',' + at[1] + '#' + at[2];
      if (seen[id]) continue;
      seen[id] = true;
      var ck = key(at[0], at[1]);
      var cell = board[ck];
      var seg = segsOf(cell)[at[2]];
      out.parts.push(at);
      if (!tiles[ck]) { tiles[ck] = true; out.tiles += 1; }
      if (seg.b) out.banners += 1;
      if (cell.p && cell.p.s === at[2]) out.pawns.push(cell.p.seat);
      seg.e.forEach(function (d) {
        var nx = at[0] + DX[d], ny = at[1] + DY[d];
        var n = board[key(nx, ny)];
        if (!n) { out.open = true; return; }
        var back = (d + 2) % 4;
        var nsegs = segsOf(n);
        for (var j = 0; j < nsegs.length; j++) {
          if (nsegs[j].e.indexOf(back) > -1) { stack.push([nx, ny, j]); return; }
        }
        out.open = true; // can't happen on a legal board
      });
    }
    return out;
  }

  // Tiles in the 3 by 3 around x,y, counting itself.
  function around(board, x, y) {
    var n = 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (has(board, key(x + dx, y + dy))) n++;
    return n;
  }

  // Where a pawn may go on the tile at x,y: segment indexes whose road or city
  // has no pawn yet, and CHAPEL if it has a chapel.
  function pawnSpots(board, x, y) {
    var cell = board[key(x, y)];
    if (!cell) return [];
    var out = [];
    TILES[cell.t].segs.forEach(function (seg, si) {
      if (!feature(board, x, y, si).pawns.length) out.push(si);
    });
    if (TILES[cell.t].chapel) out.push(CHAPEL);
    return out;
  }

  function points(f, end) {
    if (f.kind === 'r') return f.tiles;
    return end ? f.tiles + f.banners : 2 * (f.tiles + f.banners);
  }

  /* ---------- scoring ---------- */
  // Pays whoever has the most pawns on it, then sends those pawns home.
  // pawns: [{ x, y }] cells whose pawn stands on this feature.
  function award(s, cells, pts, kind, end) {
    var count = {};
    cells.forEach(function (c) {
      var p = s.board[key(c.x, c.y)].p;
      count[p.seat] = (count[p.seat] || 0) + 1;
    });
    var most = 0;
    Object.keys(count).forEach(function (seat) { most = Math.max(most, count[seat]); });
    var winners = Object.keys(count).filter(function (seat) { return count[seat] === most; }).map(Number).sort();
    winners.forEach(function (w) { s.seats[w].score += pts; });
    cells.forEach(function (c) {
      var cell = s.board[key(c.x, c.y)];
      s.seats[cell.p.seat].pawns += 1;
      cell.p = null;
    });
    s.log.push({ seats: winners, pts: pts, kind: kind, end: !!end });
    if (s.log.length > 60) s.log.shift();
  }

  function scoreFeature(s, f, end) {
    var cells = f.parts.filter(function (part) {
      var p = s.board[key(part[0], part[1])].p;
      return p && p.s === part[2];
    }).map(function (part) { return { x: part[0], y: part[1] }; });
    if (cells.length) award(s, cells, points(f, end), f.kind === 'r' ? 'road' : 'city', end);
  }

  // After a turn: anything the new tile finished.
  function scoreTurn(s) {
    var xy = s.last.split(',').map(Number);
    var cell = s.board[s.last];
    var done = {};
    TILES[cell.t].segs.forEach(function (seg, si) {
      if (done[xy[0] + ',' + xy[1] + '#' + si]) return;
      var f = feature(s.board, xy[0], xy[1], si);
      f.parts.forEach(function (p) { done[p[0] + ',' + p[1] + '#' + p[2]] = true; });
      if (!f.open) scoreFeature(s, f, false);
    });
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        var x = xy[0] + dx, y = xy[1] + dy;
        var c = s.board[key(x, y)];
        if (c && c.p && c.p.s === CHAPEL && around(s.board, x, y) === 9) award(s, [{ x: x, y: y }], 9, 'chapel', false);
      }
    }
  }

  // End of the game: every pawn still out scores what it stands on.
  function scoreEnd(s) {
    Object.keys(s.board).forEach(function (k) {
      var cell = s.board[k];
      if (!cell.p) return; // already paid with an earlier pawn on the same feature
      var xy = k.split(',').map(Number);
      if (cell.p.s === CHAPEL) award(s, [{ x: xy[0], y: xy[1] }], around(s.board, xy[0], xy[1]), 'chapel', true);
      else scoreFeature(s, feature(s.board, xy[0], xy[1], cell.p.s), true);
    });
  }

  /* ---------- turns ---------- */
  // Takes tiles off the bag until one fits somewhere; ones that fit nowhere are
  // thrown away. Returns false when the bag is empty.
  function drawTile(s) {
    while (s.deck.length) {
      var t = s.deck.pop();
      if (spots(s.board, t).length) { s.tile = t; return true; }
      s.discards += 1;
    }
    s.tile = null;
    return false;
  }

  function nextSeat(s) {
    var n = s.seats.length;
    for (var i = 1; i <= n; i++) {
      var j = (s.turn + i) % n;
      if (!s.seats[j].gone) { s.turn = j; return; }
    }
  }

  function endGame(s) {
    scoreEnd(s);
    s.tile = null;
    s.phase = 'over';
  }

  function finishTurn(s) {
    scoreTurn(s);
    if (!drawTile(s)) return endGame(s);
    nextSeat(s);
    s.phase = 'place';
  }

  function deal(s, names) {
    s.seats = names.map(function (n, i) {
      return { name: n.name, id: n.id, score: 0, pawns: PAWNS, gone: false, color: i };
    });
    var deck = [];
    TILES.forEach(function (tile, t) { for (var i = 0; i < tile.n; i++) deck.push(t); });
    s.deck = shuffle(deck);
    s.board = {};
    s.board[key(0, 0)] = { t: START_TILE, r: 0, p: null };
    s.order = [key(0, 0)];
    s.last = null;
    s.log = [];
    s.discards = 0;
    s.turn = Math.floor(Math.random() * s.seats.length);
    drawTile(s);
    s.phase = 'place';
  }

  /* ---------- state ---------- */
  function newState(online) {
    return {
      online: online,
      phase: online ? 'lobby' : 'setup',   // setup | lobby | place | pawn | over
      players: [],                // online: [{ id, name }]
      seats: [],                  // [{ name, id, score, pawns, gone, color }]; id null on one computer
      turn: 0,                    // whose seat is playing
      board: {},
      order: [],                  // board keys in the order they were laid
      deck: [],                   // the bag, secret
      tile: null,                 // the tile being placed
      hover: null,                // { turn, x, y, r }: where the mover is trying it, shown to the others
      last: null,                 // the board key of the newest tile
      discards: 0,                // tiles thrown away because they fit nowhere
      log: []                     // [{ seats, pts, kind, end }]
    };
  }

  function findPlayer(s, id) {
    for (var i = 0; i < s.players.length; i++) if (s.players[i].id === id) return s.players[i];
    return null;
  }
  function seatOf(s, id) {
    if (!s.online) return null;
    for (var i = 0; i < s.seats.length; i++) if (s.seats[i].id === id) return i;
    return null;
  }
  function playing(s) { return s.phase === 'place' || s.phase === 'pawn'; }
  function canAct(s, id) {
    if (!playing(s)) return false;
    return s.online ? s.seats[s.turn].id === id : id === HOST;
  }
  function canStart(s) { return s.online ? s.players.length >= MIN_SEATS : true; }

  // action: { type, from, ...data }. "from" is filled in by the session, never
  // trusted from the sender.
  function reduce(state, a) {
    var s = clone(state);
    var isHost = a.from === HOST;
    var me = findPlayer(s, a.from);

    switch (a.type) {
      case 'JOIN':
        if (!s.online) return state;
        if (me) { me.name = cleanName(a.name, me.name); return s; }
        if (s.players.length >= MAX_PLAYERS) return state;
        s.players.push({ id: a.from, name: cleanName(a.name, 'Player ' + (s.players.length + 1)) });
        return s;

      case 'LEAVE': {
        if (!me) return state;
        s.players = s.players.filter(function (p) { return p.id !== a.from; });
        s.hover = null;
        var seat = seatOf(s, a.from);
        if (seat === null) return s;
        s.seats[seat].id = null;
        s.seats[seat].gone = true;
        if (playing(s) && s.turn === seat) {
          // Their tile stays where they laid it, with no pawn.
          if (s.phase === 'pawn') finishTurn(s);
          else nextSeat(s);
        }
        return s;
      }

      case 'SET_NAME':
        if (!me) return state;
        me.name = cleanName(a.name, me.name);
        var mine = seatOf(s, a.from);
        if (mine !== null) s.seats[mine].name = me.name;
        return s;

      // Someone in the room takes over the seat of a player who left.
      case 'TAKE_SEAT': {
        if (!me || !playing(s) || seatOf(s, a.from) !== null) return state;
        var taken = s.seats[a.seat];
        if (!isInt(a.seat) || !taken || !taken.gone) return state;
        taken.id = a.from;
        taken.gone = false;
        taken.name = me.name;
        return s;
      }

      // Online: the first MAX_SEATS players in the room play. One computer:
      // names is the list of players, in seat order.
      case 'START_GAME': {
        if (!isHost || playing(s)) return state;
        var names;
        if (s.online) {
          if (!canStart(s)) return state;
          names = s.players.slice(0, MAX_SEATS).map(function (p) { return { name: p.name, id: p.id }; });
        } else {
          if (!Array.isArray(a.names) || a.names.length < MIN_SEATS || a.names.length > MAX_SEATS) return state;
          names = a.names.map(function (n, i) { return { name: cleanName(n, COLORS[i].name), id: null }; });
        }
        deal(s, names);
        return s;
      }

      // Where the mover is trying the tile, or null. Only shown to the other players.
      case 'HOVER': {
        if (!s.online || s.phase !== 'place' || !canAct(s, a.from) || s.tile === null) return state;
        var h = null;
        if (a.x !== null && a.x !== undefined) {
          if (!isInt(a.x) || !isInt(a.y) || [0, 1, 2, 3].indexOf(a.r) < 0 || !fits(s.board, s.tile, a.x, a.y, a.r)) return state;
          h = { turn: s.turn, x: a.x, y: a.y, r: a.r };
        }
        if (JSON.stringify(h) === JSON.stringify(s.hover || null)) return state;
        s.hover = h;
        return s;
      }

      case 'PLACE':
        if (s.phase !== 'place' || !canAct(s, a.from) || s.tile === null) return state;
        if (!isInt(a.x) || !isInt(a.y) || [0, 1, 2, 3].indexOf(a.r) < 0) return state;
        if (!fits(s.board, s.tile, a.x, a.y, a.r)) return state;
        s.hover = null;
        s.last = key(a.x, a.y);
        s.board[s.last] = { t: s.tile, r: a.r, p: null };
        s.order.push(s.last);
        s.tile = null;
        s.phase = 'pawn';
        // Nothing to decide: go straight to the next turn.
        if (s.seats[s.turn].pawns < 1 || !pawnSpots(s.board, a.x, a.y).length) finishTurn(s);
        return s;

      // Pick the tile back up, before deciding on a pawn.
      case 'UNDO': {
        if (s.phase !== 'pawn' || !canAct(s, a.from)) return state;
        s.tile = s.board[s.last].t;
        delete s.board[s.last];
        s.order.pop();
        s.last = s.order.length > 1 ? s.order[s.order.length - 1] : null;
        s.phase = 'place';
        return s;
      }

      // spot: where on the new tile to stand a pawn, or null for none.
      case 'PAWN': {
        if (s.phase !== 'pawn' || !canAct(s, a.from)) return state;
        if (a.spot !== null) {
          var xy = s.last.split(',').map(Number);
          if (s.seats[s.turn].pawns < 1 || pawnSpots(s.board, xy[0], xy[1]).indexOf(a.spot) < 0) return state;
          s.board[s.last].p = { seat: s.turn, s: a.spot };
          s.seats[s.turn].pawns -= 1;
        }
        finishTurn(s);
        return s;
      }

      case 'END':
        if (!isHost || s.phase === 'lobby' || s.phase === 'setup') return state;
        s.phase = s.online ? 'lobby' : 'setup';
        return s;
    }
    return state;
  }

  // What one player sees: everything but the order of the bag.
  function viewFor(s, id) {
    var mySeat = seatOf(s, id);
    var act = canAct(s, id);
    var spotsHere = [];
    if (s.phase === 'pawn' && act && s.seats[s.turn].pawns > 0) {
      var xy = s.last.split(',').map(Number);
      spotsHere = pawnSpots(s.board, xy[0], xy[1]);
    }
    var best = Math.max.apply(null, s.seats.map(function (seat) { return seat.score; }).concat([0]));
    return {
      online: s.online,
      phase: s.phase,
      me: id,
      isHost: id === HOST,
      players: s.players.map(function (p) { return { id: p.id, name: p.name, seat: seatOf(s, p.id) }; }),
      seats: s.seats.map(function (seat) {
        return { name: seat.name, score: seat.score, pawns: seat.pawns, gone: seat.gone, color: seat.color, you: s.online && seat.id === id };
      }),
      mySeat: mySeat,
      turn: s.turn,
      board: s.board,
      order: s.order,
      last: s.last,
      tile: s.tile,
      hover: s.hover && s.phase === 'place' && s.hover.turn === s.turn && !act ? { x: s.hover.x, y: s.hover.y, r: s.hover.r } : null,
      tilesLeft: s.deck.length,
      discards: s.discards,
      myTurn: act,
      pawnSpots: spotsHere,
      canStart: canStart(s),
      canSit: s.online && playing(s) && mySeat === null && !!findPlayer(s, id) && s.seats.some(function (seat) { return seat.gone; }),
      winners: s.phase === 'over' ? s.seats.map(function (seat, i) { return seat.score === best ? i : -1; }).filter(function (i) { return i > -1; }) : [],
      log: s.log
    };
  }

  MM.rules = {
    HOST: HOST, TILES: TILES, COLORS: COLORS, CHAPEL: CHAPEL, PAWNS: PAWNS,
    MIN_SEATS: MIN_SEATS, MAX_SEATS: MAX_SEATS, DX: DX, DY: DY,
    key: key, segsOf: segsOf, fits: fits, spots: spots, feature: feature, around: around,
    newState: newState, reduce: reduce, viewFor: viewFor
  };
})(window.MM = window.MM || {});
