import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, pallinoThrown, ballThrown, nextFrame } from '../sims/bocce/rules.js';
import { frameSummary, TEAMS } from '../sims/bocce/summary.js';

const PAL = { x: 0, z: 10 };
const LOOKS2 = [{ name: 'Brad', look: 'brad' }, { name: 'Coop', look: 'cap' }];
const LOOKS4 = [{ name: 'Brad', look: 'brad' }, { name: 'Coop', look: 'cap' }, { name: 'Haus', look: 'haus' }, { name: 'Polo', look: 'polo' }];
/** Throw a ball that stops d metres short of the pallino (dead: over the boards). */
const throwAt = (s, d, dead = false) => ballThrown(s, PAL, [...s.balls.map(b => ({ x: b.x, z: b.z, dead: b.dead })), { x: 0, z: PAL.z - d, dead }]);
/** Play a frame: distances for each throw in the order the rules call for them, by team. */
function frame(s, near, far) {
  pallinoThrown(s, PAL, true);
  const left = [near.slice(), far.slice()];
  while (s.phase === 'ball') throwAt(s, left[s.turn.team].shift());
  return s;
}

test('1 v 1: the winner by name, the points, the balls closest and the score', () => {
  const s = frame(newMatch({ mode: 2, names: ['Brad', 'Coop'] }), [0.1, 0.2, 3, 3], [1, 1, 1, 1]);
  assert.equal(s.phase, 'frameEnd'); assert.equal(s.last.winner, 0); assert.equal(s.last.points, 2);
  const c = frameSummary(s, LOOKS2);
  assert.equal(c.kind, 'frame');
  assert.equal(c.kicker, 'Frame 1 complete');
  assert.equal(c.title, 'Brad wins the frame! +2 pts');
  assert.equal(c.sub, '2 balls closest to the pallino');
  assert.equal(c.accent, TEAMS[0].hex);
  assert.deepEqual(c.art, [{ look: 'brad', name: 'Brad' }]);
  assert.equal(c.ribbon, 'Frame winner');
  assert.deepEqual(c.rows.map(r => [r.name, r.value, r.note]), [['Brad', 2, '+2 pts this frame'], ['Coop', 0, '']]);
  assert.match(c.foot, /^Brad throws the pallino from the other end\. First to 11 wins\.$/);
});

test('one point reads in the singular', () => {
  const s = frame(newMatch({ mode: 2, names: ['Brad', 'Coop'] }), [2, 2, 2, 2], [0.1, 3, 3, 3]);
  const c = frameSummary(s, LOOKS2);
  assert.equal(c.title, 'Coop wins the frame! +1 pt'); assert.equal(c.sub, '1 ball closest to the pallino');
  assert.equal(c.accent, TEAMS[1].hex); assert.deepEqual(c.art, [{ look: 'cap', name: 'Coop' }]);
});

test('2 v 2: the team by colour with both names, both portraits, and the team-mate whose turn it is to throw the pallino', () => {
  const s = frame(newMatch({ mode: 4, names: LOOKS4.map(p => p.name) }), [3, 3, 3, 3], [0.1, 0.2, 0.3, 4]);
  assert.equal(s.last.winner, 1); assert.equal(s.last.points, 3);
  const c = frameSummary(s, LOOKS4);
  assert.equal(c.title, 'Green team wins the frame! +3 pts');
  assert.equal(c.sub, 'Coop & Polo · 3 balls closest to the pallino');
  assert.deepEqual(c.art.map(a => a.look), ['cap', 'polo']);
  assert.equal(c.ribbon, 'Team winners');
  assert.deepEqual(c.rows.map(r => r.name), ['Red team', 'Green team']);
  assert.equal(c.rows[1].note, 'Coop & Polo · +3 pts this frame');
  // Green has not started a frame yet: its first player throws the pallino
  assert.match(c.foot, /^Green team \(Coop\) throws the pallino from the other end/);
  nextFrame(s); assert.equal(s.turn.player, 1);
});

test('a level frame: no score, no portraits, and the same team keeps the pallino', () => {
  const s = newMatch({ mode: 2, names: ['Brad', 'Coop'] });
  pallinoThrown(s, PAL, true);
  // every ball goes over the boards: nobody is in, nobody scores
  while (s.phase === 'ball') throwAt(s, 1, true);
  assert.equal(s.last.winner, null);
  const c = frameSummary(s, LOOKS2);
  assert.equal(c.kind, 'level'); assert.equal(c.title, 'Level frame: no score');
  assert.deepEqual(c.art, []);
  assert.match(c.foot, /^Brad throws the pallino again from the other end/);
  assert.deepEqual(c.rows.map(r => r.value), [0, 0]);
  assert.match(c.sub, /^No ball stayed in play, so nobody scores/);
  assert.match(frameSummary(JSON.parse(JSON.stringify(s)), LOOKS2).sub, /^No ball stayed in play/);   // as it arrives from another phone
});

test('the frame that wins the match: match won, the final score and the frames played', () => {
  const s = newMatch({ mode: 2, names: ['Brad', 'Coop'], target: 3 });
  frame(s, [0.1, 0.2, 3, 3], [1, 1, 1, 1]); nextFrame(s);   // Brad 2
  frame(s, [0.1, 3, 3, 3], [1, 1, 1, 1]);                   // Brad 3: over
  assert.equal(s.phase, 'over');
  const c = frameSummary(s, LOOKS2);
  assert.equal(c.kind, 'match'); assert.equal(c.kicker, 'Match won');
  assert.equal(c.title, 'Brad wins the match!');
  assert.equal(c.sub, 'Final score 3 to 0 after 2 frames');
  assert.equal(c.ribbon, 'Match winner'); assert.deepEqual(c.art, [{ look: 'brad', name: 'Brad' }]);
});

test('a level frame with balls in play says the closest were level', () => {
  const s = frame(newMatch({ mode: 2, names: ['Brad', 'Coop'] }), [1, 1, 1, 1], [1, 1, 1, 1]);
  assert.equal(s.last.winner, null);
  assert.match(frameSummary(s, LOOKS2).sub, /^The closest balls were level, so nobody scores/);
});
