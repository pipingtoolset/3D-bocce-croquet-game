import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, resolveStroke, chooseCroquet, target, targetName, wicketsRun } from '../sims/croquet/rules.js';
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
