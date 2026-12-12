import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, pallinoThrown, ballThrown, nextFrame, ballsLeft } from '../sims/bocce/rules.js';

const PAL = { x: 0, z: 10 };
/** Throw a ball that stops d metres short of the pallino, leaving the earlier balls where they are. */
function throwAt(s, d) { return ballThrown(s, PAL, [...s.balls.map(b => ({ x: b.x, z: b.z })), { x: 0, z: PAL.z - d }]); }

test('frame start: the starter throws the pallino then the first ball; the opponent answers', () => {
  const s = newMatch({ mode: 2 });
  assert.equal(s.phase, 'pallino'); assert.deepEqual(s.turn, { team: 0, player: 0 });
  pallinoThrown(s, PAL, true);
  assert.equal(s.phase, 'ball'); assert.equal(s.turn.team, 0);
  throwAt(s, 1);
  assert.equal(s.inTeam, 0); assert.equal(s.turn.team, 1);
});
test('a bad pallino goes to the other team but the starter still throws the first ball', () => {
  const s = newMatch({ mode: 2 });
  pallinoThrown(s, PAL, false);
  assert.equal(s.phase, 'pallino'); assert.equal(s.turn.team, 1);
  pallinoThrown(s, PAL, true);
  assert.equal(s.turn.team, 0);
});
test('the OUT team keeps throwing until it gets inside or runs out; then the other team finishes', () => {
  const s = newMatch({ mode: 2 });
  pallinoThrown(s, PAL, true);
  throwAt(s, 0.5);                       // team 0 in at 0.5
  for (const d of [2, 1.5, 1]) { assert.equal(s.turn.team, 1); throwAt(s, d); assert.equal(s.inTeam, 0); }
  assert.equal(s.turn.team, 1); throwAt(s, 0.2);   // team 1's last ball gets inside
  assert.equal(s.inTeam, 1); assert.equal(ballsLeft(s, 1), 0);
  for (const d of [3, 3.1, 3.2]) { assert.equal(s.turn.team, 0); throwAt(s, d); }   // team 0 throws its remaining three
  assert.equal(s.phase, 'frameEnd');
  assert.deepEqual(s.last, { frame: 1, winner: 1, points: 1, closest: s.last.closest });
  assert.deepEqual(s.score, [0, 1]);
});
test('scoring: a point for each IN ball closer than the other team\'s closest, at most four', () => {
  const s = newMatch({ mode: 2 });
  pallinoThrown(s, PAL, true);
  throwAt(s, 0.3);                                   // t0
  for (const d of [2, 2.2, 2.4, 2.6]) throwAt(s, d); // t1 throws all four, never inside
  for (const d of [0.4, 0.5, 1.0]) throwAt(s, d);    // t0 finishes: all four inside 2.0
  assert.equal(s.last.winner, 0); assert.equal(s.last.points, 4); assert.deepEqual(s.score, [4, 0]);
});
test('ends change after each frame and the frame winner throws the pallino', () => {
  const s = newMatch({ mode: 2 });
  assert.equal(s.end, 0);
  pallinoThrown(s, PAL, true); throwAt(s, 1);
  throwAt(s, 0.2);                                   // t1 in
  for (const d of [1.5, 1.6, 1.7]) throwAt(s, d);    // t0 out of balls
  for (const d of [3, 3, 3]) throwAt(s, d);          // t1 finishes
  assert.equal(s.last.winner, 1);
  nextFrame(s);
  assert.equal(s.end, 1); assert.equal(s.frame, 2); assert.equal(s.starter, 1); assert.deepEqual(s.turn, { team: 1, player: 1 }); assert.equal(s.phase, 'pallino');
});
test('2v2: two balls each, team-mates alternate while their team is OUT', () => {
  const s = newMatch({ mode: 4 });
  assert.equal(s.perPlayer, 2); assert.deepEqual(s.players.map(p => p.team), [0, 1, 0, 1]);
  pallinoThrown(s, PAL, true);
  throwAt(s, 0.1);                                   // player 0, team 0 in
  const order = [];
  for (const d of [1, 1.1, 1.2, 1.3]) { order.push(s.turn.player); throwAt(s, d); }
  assert.deepEqual(order, [1, 3, 1, 3]);             // team 1 is OUT: its two players alternate
  const rest = [];
  for (const d of [2, 2, 2]) { rest.push(s.turn.player); throwAt(s, d); }
  assert.deepEqual(rest, [2, 0, 2]);                 // team 0 finishes, alternating from the team-mate who has not thrown
  assert.equal(s.phase, 'frameEnd'); assert.equal(s.last.points, 1);
  nextFrame(s); assert.equal(s.firstPlayer, 2);      // second frame started by team 0: the other team-mate throws the pallino
});
test('level balls: the team that just threw goes again, and a level frame scores nothing', () => {
  const s = newMatch({ mode: 2 });
  pallinoThrown(s, PAL, true); throwAt(s, 1);
  throwAt(s, 1);                                     // team 1 lies level
  assert.equal(s.inTeam, null); assert.equal(s.turn.team, 1);
});
test('the match ends at 11', () => {
  const s = newMatch({ mode: 2 });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 20) {
    pallinoThrown(s, PAL, true);
    const starter = s.starter;
    throwAt(s, 0.1);
    while (s.phase === 'ball') throwAt(s, s.turn.team === starter ? 0.2 + s.balls.length * 0.01 : 2);
    if (s.phase === 'frameEnd') nextFrame(s);
  }
  assert.equal(s.phase, 'over'); assert.equal(s.winner, 0); assert.ok(s.score[0] >= 11); assert.equal(s.score[0], 12);
});

test('a ball out of the court never takes the point and never scores', async () => {
  const R = await import('../sims/bocce/rules.js');
  const s = R.newMatch({ mode: 2, names: ['A', 'B'] });
  R.pallinoThrown(s, { x: 0, z: 10 }, true);
  R.ballThrown(s, { x: 0, z: 10 }, [{ x: 3, z: 10, dead: true }]);          // A's first ball flies over the boards
  assert.equal(s.inTeam, null); assert.equal(s.turn.team, 1, 'nobody is in: B throws');
  R.ballThrown(s, { x: 0, z: 10 }, [{ x: 3, z: 10, dead: true }, { x: 0, z: 12 }]);   // B lands 2 m away
  assert.equal(s.inTeam, 1); assert.equal(s.turn.team, 0);
  R.ballThrown(s, { x: 0, z: 10 }, [{ x: 3, z: 10, dead: true }, { x: 0, z: 12 }, { x: 0.1, z: 10, dead: true }]);   // dead, even though it is close
  assert.equal(s.inTeam, 1, 'a dead ball next to the pallino does not count');
});
