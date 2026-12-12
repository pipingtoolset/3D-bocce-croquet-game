import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, resolveStroke, chooseCroquet, target, targetName, wicketsRun, endTurn, SIDES, sideOf, sideName, standings } from '../sims/croquet/rules.js';
import { SEQ, WICKETS } from '../sims/croquet/course.js';

const gate = (ball, g, dir) => ({ type: 'gate', ball, gate: g, dir });
const hit = (a, b) => ({ type: 'hit', a, b });
const post = (ball, p) => ({ type: 'post', ball, post: p });

test('the course: nine wickets, fourteen wicket points and two stakes in order', () => {
  assert.equal(WICKETS.length, 9);
  assert.equal(SEQ.filter(t => t.type === 'wicket').length, 14);
  assert.deepEqual(SEQ.filter(t => t.type === 'stake').map(t => t.post), ['turn', 'start']);
  assert.equal(SEQ[7].post, 'turn'); assert.equal(SEQ[15].post, 'start');
});
test('rotation is Blue, Red, Black, Yellow and a turn is one stroke', () => {
  const s = newMatch({ count: 4 });
  assert.deepEqual(s.players.map(p => p.color), ['Blue', 'Red', 'Black', 'Yellow']);
  for (const who of [0, 1, 2, 3, 0]) { assert.equal(s.turn, who); assert.equal(s.strokes, 1); assert.equal(resolveStroke(s, []).turnOver, true); }
});
test('running the next wicket the right way earns one stroke; two wickets earn two', () => {
  const s = newMatch({ count: 2 });
  let r = resolveStroke(s, [gate(0, 'w1', 1)]);
  assert.equal(r.wickets, 1); assert.equal(s.turn, 0); assert.equal(s.strokes, 1); assert.equal(targetName(s), 'Wicket 2');
  const t = newMatch({ count: 2 });
  r = resolveStroke(t, [gate(0, 'w1', 1), gate(0, 'w2', 1)]);
  assert.equal(r.wickets, 2); assert.equal(t.strokes, 2); assert.equal(t.players[0].next, 2);
});
test('the wrong wicket or the wrong direction earns nothing', () => {
  const s = newMatch({ count: 2 });
  assert.equal(resolveStroke(s, [gate(0, 'w2', 1)]).turnOver, true);
  const t = newMatch({ count: 2 });
  assert.equal(resolveStroke(t, [gate(0, 'w1', -1)]).turnOver, true); assert.equal(t.players[0].next, 0);
});
test('roquet: two strokes, croquet then continuation', () => {
  const s = newMatch({ count: 2 });
  const r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.roquet, 1); assert.equal(s.phase, 'croquet'); assert.equal(s.strokes, 2);
  assert.equal(chooseCroquet(s, 'croquet'), 1); assert.equal(s.croquetShot, true);
  assert.equal(resolveStroke(s, [hit(0, 1)]).turnOver, false);     // the croquet stroke moves both: no new roquet (dead)
  assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
  assert.equal(resolveStroke(s, []).turnOver, true); assert.equal(s.turn, 1);
});
test('the quick option: a mallet head away leaves the continuation stroke only', () => {
  const s = newMatch({ count: 2 });
  resolveStroke(s, [hit(1, 0)]);
  chooseCroquet(s, 'mallet');
  assert.equal(s.strokes, 1); assert.equal(s.croquetShot, false); assert.equal(s.phase, 'stroke');
});
test('deadness: one roquet per ball per turn, cleared by running the next wicket', () => {
  const s = newMatch({ count: 3 });
  resolveStroke(s, [hit(0, 1)]); chooseCroquet(s, 'croquet');
  let r = resolveStroke(s, [hit(0, 1), hit(0, 2)]);                // dead on 1, alive on 2
  assert.equal(r.roquet, 2); assert.deepEqual(s.dead, [1, 2]);
  chooseCroquet(s, 'croquet');
  r = resolveStroke(s, [gate(0, 'w1', 1)]);                        // wicket: deadness cleared, wicket stroke replaces the continuation
  assert.deepEqual(s.dead, []); assert.equal(s.strokes, 1);
  r = resolveStroke(s, [hit(0, 1)]);
  assert.equal(r.roquet, 1);
});
test('a wicket and then a roquet in one stroke: the wicket counts and the roquet is live', () => {
  const s = newMatch({ count: 2 });
  resolveStroke(s, [hit(0, 1)]); chooseCroquet(s, 'mallet');
  const r = resolveStroke(s, [gate(0, 'w1', 1), hit(0, 1)]);
  assert.equal(r.wickets, 1); assert.equal(r.roquet, 1); assert.equal(s.strokes, 2); assert.equal(s.players[0].next, 1);
});
test('deadness ends with the turn', () => {
  const s = newMatch({ count: 2 });
  resolveStroke(s, [hit(0, 1)]); chooseCroquet(s, 'mallet'); resolveStroke(s, []);
  assert.equal(s.turn, 1); assert.deepEqual(s.dead, []);
});
test('another ball knocked through its wicket scores the point but no stroke', () => {
  const s = newMatch({ count: 2 });
  const r = resolveStroke(s, [gate(1, 'w1', 1)]);
  assert.deepEqual(r.others, [1]); assert.equal(s.players[1].next, 1); assert.equal(r.turnOver, true);
});
test('the turning stake earns a stroke; the finishing stake wins', () => {
  const s = newMatch({ count: 2 });
  s.players[0].next = 7;
  assert.equal(target(s).post, 'turn'); assert.equal(targetName(s), 'Turning stake');
  let r = resolveStroke(s, [post(0, 'turn')]);
  assert.equal(r.stake, 'turn'); assert.equal(s.strokes, 1); assert.equal(s.turn, 0); assert.equal(targetName(s), 'Wicket 8');
  s.players[0].next = 15; assert.equal(wicketsRun(s.players[0]), 14); assert.equal(targetName(s), 'Finishing stake');
  r = resolveStroke(s, [post(0, 'start')]);
  assert.equal(s.winner, 0); assert.equal(s.phase, 'over'); assert.deepEqual(r.finished, [0]);
});
test('hitting the finishing stake early does nothing', () => {
  const s = newMatch({ count: 2 });
  resolveStroke(s, [post(0, 'start')]);
  assert.equal(s.winner, null); assert.equal(s.players[0].next, 0);
});

test('the croquet stroke itself is not a new roquet on the same ball, even after a wicket cleared deadness', async () => {
  const R = await import('../sims/croquet/rules.js');
  const s = R.newMatch({ names: ['A', 'B', 'C'], count: 3 });
  s.players.forEach(p => { p.inPlay = true; });
  // wicket 1, then a roquet on B in the same stroke: deadness was cleared before the roquet, B is dead after it
  let r = R.resolveStroke(s, [{ type: 'gate', ball: 0, gate: 'w1', dir: 1 }, { type: 'hit', a: 0, b: 1 }]);
  assert.equal(r.roquet, 1); assert.deepEqual(s.dead, [1]);
  R.chooseCroquet(s, 'croquet');
  r = R.resolveStroke(s, [{ type: 'hit', a: 0, b: 1 }]);
  assert.equal(r.roquet, null); assert.equal(s.phase, 'stroke'); assert.equal(s.strokes, 1); assert.equal(s.turn, 0);
});
test('a wicket run after the roquet in the same stroke does not count, and the ball stays dead', async () => {
  const R = await import('../sims/croquet/rules.js');
  const s = R.newMatch({ names: ['A', 'B'], count: 2 });
  s.players.forEach(p => { p.inPlay = true; });
  const r = R.resolveStroke(s, [{ type: 'hit', a: 0, b: 1 }, { type: 'gate', ball: 0, gate: 'w1', dir: 1 }]);
  assert.equal(r.roquet, 1); assert.equal(r.wickets, 0); assert.equal(s.players[0].next, 0); assert.deepEqual(s.dead, [1]);
  R.chooseCroquet(s, 'croquet');
  // in the croquet stroke the striker runs wicket 1 and then runs into a third ball: there is none, so one bonus stroke
  const r2 = R.resolveStroke(s, [{ type: 'hit', a: 0, b: 1 }, { type: 'gate', ball: 0, gate: 'w1', dir: 1 }]);
  assert.equal(r2.roquet, null); assert.equal(r2.wickets, 1); assert.equal(s.strokes, 1); assert.deepEqual(s.dead, []);
});
test('a third live ball hit during the croquet stroke is a roquet', async () => {
  const R = await import('../sims/croquet/rules.js');
  const s = R.newMatch({ names: ['A', 'B', 'C'], count: 3 });
  s.players.forEach(p => { p.inPlay = true; });
  R.resolveStroke(s, [{ type: 'hit', a: 0, b: 1 }]); R.chooseCroquet(s, 'croquet');
  const r = R.resolveStroke(s, [{ type: 'hit', a: 0, b: 1 }, { type: 'hit', a: 2, b: 0 }]);
  assert.equal(r.roquet, 2); assert.equal(s.phase, 'croquet'); assert.deepEqual(s.dead, [1, 2]);
});

// ---- doubles and rounds ----
const home = (s, ...ids) => ids.forEach(i => { s.players[i].next = SEQ.length - 1; });   // on the finishing stake

test('doubles flag by player count, sides and names', () => {
  for (const [n, d] of [[1, false], [2, false], [3, false], [4, true]]) assert.equal(newMatch({ count: n }).doubles, d);
  const s = newMatch({ count: 4 }), i = newMatch({ count: 3 });
  assert.equal(s.round, 1); assert.equal(s.winSide, null);
  assert.deepEqual(SIDES, [[0, 2], [1, 3]]);
  assert.deepEqual([0, 1, 2, 3].map(id => sideOf(s, id)), [0, 1, 0, 1]);
  assert.equal(sideOf(i, 1), null);
  assert.equal(sideName(s, 0), 'Blue & Black'); assert.equal(sideName(s, 1), 'Red & Yellow');
});
test('standings: sides in doubles, players otherwise, sorted by wickets, stable by id', () => {
  const s = newMatch({ count: 4 });
  assert.deepEqual(standings(s).map(r => r.side), [0, 1]);          // tie: id order
  s.players[1].next = 3; s.players[3].next = 2; s.players[0].next = 1;
  let st = standings(s);
  assert.deepEqual(st[0], { side: 1, ids: [1, 3], name: 'Red & Yellow', wickets: 5, home: 0 });
  assert.equal(st[1].wickets, 1);
  const m = newMatch({ names: ['A', 'B', 'C'], count: 3 });
  m.players[2].next = 4; m.players[1].next = 4; home(m, 0); m.players[0].finished = true;
  st = standings(m);
  assert.deepEqual(st.map(r => r.ids[0]), [0, 1, 2]);                 // 0 has 14 wickets, then the 4-4 tie by id
  assert.deepEqual(st[0], { side: null, ids: [0], name: 'A', wickets: 14, home: 1 });
  assert.equal(st[2].home, 0);
});
test('doubles: roquet on a partner gives two strokes', () => {
  const s = newMatch({ count: 4 });
  const r = resolveStroke(s, [hit(0, 2)]);
  assert.equal(r.roquet, 2); assert.equal(s.phase, 'croquet'); assert.equal(s.strokes, 2);
});
test('doubles: one partner home is out of play, the turn ends, later turns skip them, match goes on', () => {
  const s = newMatch({ count: 4 });
  home(s, 0); s.strokes = 2;
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.deepEqual(r.finished, [0]); assert.deepEqual(r.outOfPlay, [0]);
  assert.equal(r.turnOver, true); assert.equal(s.phase, 'stroke'); assert.equal(s.winner, null); assert.equal(s.winSide, null);
  assert.equal(s.turn, 1);
  for (const who of [2, 3, 1, 2]) { resolveStroke(s, []); assert.equal(s.turn, who); }   // 0 is never up again
});
test('doubles: a ball knocked home by someone else is out of play too', () => {
  const s = newMatch({ count: 4 });
  home(s, 2);
  const r = resolveStroke(s, [post(2, 'start')]);
  assert.deepEqual(r.outOfPlay, [2]); assert.equal(s.players[2].finished, true); assert.equal(s.phase, 'stroke');
  assert.equal(r.turnOver, true); assert.equal(s.turn, 1);
});
test('doubles: both partners home ends the match for that side', () => {
  const s = newMatch({ count: 4 });
  home(s, 0, 2); s.players[0].finished = true;                       // Blue already home
  s.turn = 2;
  const r = resolveStroke(s, [post(2, 'start')]);
  assert.equal(s.phase, 'over'); assert.equal(s.winSide, 0); assert.equal(s.winner, 2);
  assert.deepEqual(r.outOfPlay, []); assert.equal(r.turnOver, true);
});
test('doubles: both partners home in one stroke, the last one completes the side', () => {
  const s = newMatch({ count: 4 });
  home(s, 0, 2);
  const r = resolveStroke(s, [post(2, 'start'), post(0, 'start')]);
  assert.equal(s.winSide, 0); assert.equal(s.winner, 0); assert.equal(s.phase, 'over'); assert.deepEqual(r.outOfPlay, []);
});
test('doubles: an opponent getting home alone does not end the match', () => {
  const s = newMatch({ count: 4 });
  home(s, 1);
  resolveStroke(s, []);                                              // Blue's turn passes
  const r = resolveStroke(s, [post(1, 'start')]);
  assert.equal(s.phase, 'stroke'); assert.equal(s.winner, null); assert.equal(s.winSide, null);
  assert.deepEqual(r.outOfPlay, [1]);
});
test('a finished ball can never be roqueted', () => {
  const s = newMatch({ count: 4 });
  s.players[2].finished = true;
  assert.equal(resolveStroke(s, [hit(0, 2)]).roquet, null);
});
test('individual play: first ball home wins and winSide stays null', () => {
  const s = newMatch({ count: 3 });
  home(s, 0);
  const r = resolveStroke(s, [post(0, 'start')]);
  assert.equal(s.winner, 0); assert.equal(s.winSide, null); assert.equal(s.phase, 'over'); assert.deepEqual(r.outOfPlay, []);
});
test('round counter increments when the turn order wraps, for 1 to 4 players', () => {
  for (const n of [1, 2, 3, 4]) {
    const s = newMatch({ count: n });
    for (let i = 0; i < n - 1; i++) { endTurn(s); assert.equal(s.round, 1, `${n} players mid-round`); }
    endTurn(s); assert.equal(s.round, 2, `${n} players wrap`);
    for (let i = 0; i < n; i++) endTurn(s);
    assert.equal(s.round, 3);
  }
});
test('round counter with a finished player skipped, and with an old snapshot', () => {
  const s = newMatch({ count: 4 });
  s.players[3].finished = true; s.players[0].finished = true;
  s.turn = 2; endTurn(s);                                            // 3 and 0 skipped, wraps to 1
  assert.equal(s.turn, 1); assert.equal(s.round, 2);
  endTurn(s); assert.equal(s.turn, 2); assert.equal(s.round, 2);
  const old = newMatch({ count: 2 }); delete old.round;
  old.turn = 1; endTurn(old); assert.equal(old.round, 2);          // missing round counts as 1
});
