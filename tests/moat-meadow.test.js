'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var load = require('./load');
var c = require('./contract');

var MM = load.loadGame('moat-meadow', 'MM');
var R = MM.rules;
var HOST = R.HOST;
var plain = load.plain;

function T(id) {
  for (var i = 0; i < R.TILES.length; i++) if (R.TILES[i].id === id) return i;
  throw new Error('no tile ' + id);
}

c.contract('Moat & Meadow', MM, {
  modes: [true, false],
  phases: { online: ['lobby', 'place', 'pawn', 'over'], local: ['setup', 'place', 'pawn', 'over'] },
  hostOnly: ['START_GAME', 'END'],
  hiddenKeys: ['deck'],
  action: function (rand, s) {
    var pick = function (list) { return c.pick(rand, list); };
    var turnId = s.seats.length && s.online ? s.seats[s.turn].id : HOST;
    var mover = rand() < 0.85 && turnId ? turnId : undefined;
    return c.weighted(rand, [
      [1, function () { return { type: 'JOIN', name: pick(c.NAMES) }; }],
      [0.15, function () { return { type: 'LEAVE' }; }],
      [0.3, function () { return { type: 'SET_NAME', name: pick(c.NAMES) }; }],
      [1, function () {
        return { type: 'START_GAME', from: HOST, names: pick([['A', 'B'], ['A', 'B', 'C', 'D', 'E'], ['A'], 'AB', null, ['', '  ', 'x'.repeat(30)]]) };
      }],
      [8, function () {
        if (s.phase !== 'place' || s.tile === null) return { type: 'PLACE', x: 0, y: 1, r: 0, from: mover };
        var sp = R.spots(s.board, s.tile);
        if (!sp.length || rand() < 0.1) return { type: 'PLACE', x: pick([0, 1, 2.5, '1']), y: 1, r: pick([0, 4, -1]), from: mover };
        var one = pick(sp);
        return { type: 'PLACE', x: one.x, y: one.y, r: pick(one.rs), from: mover };
      }],
      [8, function () { return { type: 'PAWN', spot: pick([null, null, 0, 1, 2, 3, R.CHAPEL, 7, '0']), from: mover }; }],
      [2, function () { return { type: 'HOVER', x: pick([0, 1, -1, null, 1.5]), y: pick([0, 1, -1]), r: pick([0, 1, 2, 3, 7]), from: mover }; }],
      [0.5, function () { return { type: 'UNDO', from: mover }; }],
      [0.5, function () { return { type: 'TAKE_SEAT', seat: pick([0, 1, 2, 3, 4, 9, '1']) }; }],
      [0.05, function () { return { type: 'END' }; }],
      [0.2, function () { return { type: pick(['NOPE', 'DRAW', '']) }; }]
    ]);
  }
});

/* ---------- boards built by hand ---------- */
// A two-player game on one computer with the given tiles already down,
// seat 0 to play `tile`, then deck in order. cells: [[x, y, tileId, r, pawn?]]
function setup(cells, tile, deck) {
  var s = plain(R.reduce(R.newState(false), { type: 'START_GAME', from: HOST, names: ['Ann', 'Bo'] }));
  s.board = {};
  s.order = [];
  cells.forEach(function (cl) {
    var k = R.key(cl[0], cl[1]);
    s.board[k] = { t: T(cl[2]), r: cl[3], p: cl[4] || null };
    s.order.push(k);
    if (cl[4]) s.seats[cl[4].seat].pawns -= 1;
  });
  s.tile = T(tile);
  s.deck = (deck || ['straight', 'straight', 'straight']).map(T).reverse(); // drawn from the end
  s.turn = 0;
  s.phase = 'place';
  return s;
}
function turn(s, x, y, r, spot) {
  var next = R.reduce(s, { type: 'PLACE', from: HOST, x: x, y: y, r: r });
  assert.notEqual(next, s, 'PLACE at ' + x + ',' + y + ' turned ' + r + ' was refused');
  if (next.phase !== 'pawn') return next; // nowhere to stand a pawn: the turn already moved on
  var after = R.reduce(next, { type: 'PAWN', from: HOST, spot: spot === undefined ? null : spot });
  assert.notEqual(after, next, 'PAWN ' + spot + ' was refused');
  return after;
}
function scores(s) { return plain(s.seats.map(function (seat) { return seat.score; })); }

test.describe('Moat & Meadow', function () {
  test.it('online, only the other players see where the mover hovers the tile', function () {
    var s = setup([[0, 0, 'cap-straight', 0]], 'straight');
    s.online = true;
    s.seats[0].id = 'a'; s.seats[1].id = 'b';
    s.players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    var spot = R.spots(s.board, s.tile)[0];
    var h = R.reduce(s, { type: 'HOVER', from: 'a', x: spot.x, y: spot.y, r: spot.rs[0] });
    assert.notEqual(h, s);
    assert.deepEqual(plain(R.viewFor(h, 'b').hover), { x: spot.x, y: spot.y, r: spot.rs[0] });
    assert.equal(R.viewFor(h, 'a').hover, null);
    assert.equal(R.reduce(h, { type: 'HOVER', from: 'b', x: spot.x, y: spot.y, r: spot.rs[0] }), h, 'not their turn');
    assert.equal(R.reduce(h, { type: 'HOVER', from: 'a', x: 40, y: 40, r: 0 }), h, 'does not fit');
    var placed = R.reduce(h, { type: 'PLACE', from: 'a', x: spot.x, y: spot.y, r: spot.rs[0] });
    assert.equal(R.viewFor(placed, 'b').hover, null);
  });
  test.it('the bag has 71 tiles plus the start tile', function () {
    var n = R.TILES.reduce(function (sum, t) { return sum + t.n; }, 0);
    assert.equal(n, 71);
    var s = R.reduce(R.newState(false), { type: 'START_GAME', from: HOST, names: ['A', 'B'] });
    assert.equal(s.deck.length + 1 + s.discards, 71);
    assert.deepEqual(plain(s.order), ['0,0']);
    assert.equal(s.phase, 'place');
  });

  test.it('edges must match: road to road, city to city, meadow to meadow', function () {
    var b = { '0,0': { t: T('cap-straight'), r: 0, p: null } }; // city north, road east-west
    assert.ok(R.fits(b, T('straight'), 1, 0, 1), 'a road east-west joins the road');
    assert.ok(!R.fits(b, T('straight'), 1, 0, 0), 'a road north-south has meadow against the road');
    assert.ok(R.fits(b, T('cap'), 0, -1, 2), 'a city facing south closes the city');
    assert.ok(!R.fits(b, T('cap'), 0, -1, 0), 'meadow against the city');
    assert.ok(!R.fits(b, T('straight'), 5, 5, 1), 'must touch a tile');
    assert.ok(!R.fits(b, T('straight'), 0, 0, 1), 'the square is taken');
  });

  test.it('a finished city pays 2 a tile, and the pawn comes home', function () {
    var s = setup([[0, 0, 'cap-straight', 0]], 'cap');
    s = turn(s, 0, -1, 2, 0);
    assert.deepEqual(scores(s), [4, 0]);
    assert.equal(s.seats[0].pawns, R.PAWNS);
    assert.equal(s.board['0,-1'].p, null);
    assert.deepEqual(plain(s.log), [{ seats: [0], pts: 4, kind: 'city', end: false }]);
  });

  test.it('a finished road pays 1 a tile to the pawn on it, whoever finishes it', function () {
    // junction: road ends east, south and west.
    var s = setup([[0, 0, 'cap-straight', 0]], 'junction', ['junction', 'straight', 'straight']);
    s = turn(s, 1, 0, 0, 2);          // Ann: pawn on its west road, which runs into the start tile
    assert.deepEqual(scores(s), [0, 0]);
    assert.equal(s.turn, 1);
    s = turn(s, -1, 0, 2);            // Bo closes the west end, no pawn
    assert.deepEqual(scores(s), [3, 0]);
    assert.equal(s.seats[0].pawns, R.PAWNS);
  });

  test.it('banners count in a finished city', function () {
    var s = setup([[0, 0, 'cap-straight', 0]], 'corner-banner', ['cap', 'straight', 'straight']);
    // The corner city (west + north before turning) turned twice faces east + south.
    // At 0,-1 its south edge closes the start tile's city; its east edge needs a cap facing west.
    s = turn(s, 0, -1, 2, 0);
    assert.deepEqual(scores(s), [0, 0]);
    s = turn(s, 1, -1, 3);
    // 3 tiles + 1 banner, doubled
    assert.deepEqual(scores(s), [8, 0]);
  });

  test.it('most pawns takes it all; a tie pays everyone tied', function () {
    // Two separate road ends, then one tile joins them.
    var tie = setup([
      [0, 0, 'junction', 0, { seat: 0, s: 1 }],      // south road end, Ann's
      [0, 2, 'junction', 2, { seat: 1, s: 1 }]       // north road end, Bo's
    ], 'straight');
    tie = turn(tie, 0, 1, 0);
    assert.deepEqual(scores(tie), [3, 3]);

    var most = setup([
      [0, 0, 'junction', 0, { seat: 0, s: 1 }],
      [0, 2, 'bend', 1, { seat: 0, s: 0 }],            // bend: north and west ends
      [-1, 2, 'junction', 0, { seat: 1, s: 0 }]        // its east end meets the bend
    ], 'straight');
    most = turn(most, 0, 1, 0);
    assert.deepEqual(scores(most), [4, 0]);
    assert.equal(most.seats[1].pawns, R.PAWNS);
  });

  test.it('a pawn may not join a road or city someone already holds', function () {
    var s = setup([[0, 0, 'cap-straight', 0, { seat: 1, s: 1 }]], 'straight');
    s = R.reduce(s, { type: 'PLACE', from: HOST, x: 1, y: 0, r: 1 });
    // Nowhere free for a pawn: straight on to the next turn.
    assert.equal(s.phase, 'place');
    assert.equal(s.turn, 1);
  });

  test.it('a surrounded chapel pays 9', function () {
    var cells = [[0, 0, 'chapel', 0, { seat: 1, s: R.CHAPEL }]];
    [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1]].forEach(function (xy) {
      cells.push([xy[0], xy[1], 'chapel', 0]);
    });
    var s = setup(cells, 'chapel');
    s = turn(s, 1, 1, 0);
    // The chapel at 0,0 is surrounded; the others aren't, and have no pawns anyway.
    assert.deepEqual(scores(s), [0, 9]);
    assert.equal(s.seats[1].pawns, R.PAWNS);
  });

  test.it('the end pays for what is unfinished, then the game is over', function () {
    var s = setup([[0, 0, 'cap-straight', 0]], 'corner-banner', []);
    s = turn(s, 0, -1, 2, 0);    // unfinished city: 2 tiles + 1 banner
    assert.equal(s.phase, 'over');
    assert.deepEqual(scores(s), [3, 0]);
    assert.deepEqual(plain(R.viewFor(s, HOST).winners), [0]);

    var ch = setup([[0, 0, 'cap-straight', 0]], 'chapel-road', []);
    ch = turn(ch, 1, 0, 1, R.CHAPEL);  // the chapel's road (south) turned to face west
    assert.deepEqual(scores(ch), [2, 0]);
  });

  test.it('tiles that fit nowhere are thrown away', function () {
    // Two all-city tiles: every open edge is city, so a straight road fits nowhere.
    var only = setup([[0, 0, 'city-full', 0]], 'city-full', ['straight', 'straight']);
    only = turn(only, 1, 0, 0);
    assert.equal(only.phase, 'over');
    assert.equal(only.discards, 2);
  });

  test.it('taking the tile back puts it in hand again', function () {
    var s = setup([[0, 0, 'cap-straight', 0]], 'straight');
    var placed = R.reduce(s, { type: 'PLACE', from: HOST, x: 1, y: 0, r: 1 });
    var back = R.reduce(placed, { type: 'UNDO', from: HOST });
    assert.equal(back.phase, 'place');
    assert.equal(back.tile, s.tile);
    assert.deepEqual(plain(back.board), plain(s.board));
    assert.deepEqual(plain(back.order), plain(s.order));
  });

  test.it('online: only the player whose turn it is may play', function () {
    var s = load.play(R, R.newState(true), [[HOST, 'JOIN'], ['p1', 'JOIN'], ['p2', 'JOIN'], [HOST, 'START_GAME']]);
    var ids = [HOST, 'p1', 'p2'];
    var mover = ids[s.turn], other = ids[(s.turn + 1) % 3];
    var sp = R.spots(s.board, s.tile)[0];
    var a = { type: 'PLACE', x: sp.x, y: sp.y, r: sp.rs[0] };
    assert.equal(R.reduce(s, Object.assign({ from: other }, a)), s);
    var next = R.reduce(s, Object.assign({ from: mover }, a));
    assert.equal(next.phase, 'pawn');
    assert.equal(R.viewFor(next, mover).myTurn, true);
    assert.equal(R.viewFor(next, other).myTurn, false);
    assert.ok(!('deck' in R.viewFor(next, other)));
  });

  test.it('online: a player leaving on their turn passes it on, and someone can take their seat', function () {
    var s = load.play(R, R.newState(true), [[HOST, 'JOIN'], ['p1', 'JOIN'], ['p2', 'JOIN'], [HOST, 'START_GAME']]);
    s = plain(s);
    s.turn = 1; // p1's turn
    s = R.reduce(s, { type: 'LEAVE', from: 'p1' });
    assert.equal(s.turn, 2);
    assert.equal(s.seats[1].gone, true);
    s = R.reduce(s, { type: 'JOIN', from: 'p9', name: 'Late' });
    assert.equal(R.viewFor(s, 'p9').canSit, true);
    s = R.reduce(s, { type: 'TAKE_SEAT', from: 'p9', seat: 1 });
    assert.equal(s.seats[1].id, 'p9');
    assert.equal(s.seats[1].name, 'Late');
    assert.equal(R.viewFor(s, 'p9').mySeat, 1);
  });

  test.it('online: only the first five play', function () {
    var steps = [[HOST, 'JOIN']];
    for (var i = 1; i < 7; i++) steps.push(['p' + i, 'JOIN']);
    steps.push([HOST, 'START_GAME']);
    var s = load.play(R, R.newState(true), steps);
    assert.equal(s.seats.length, 5);
    assert.equal(R.viewFor(s, 'p6').mySeat, null);
  });
});
