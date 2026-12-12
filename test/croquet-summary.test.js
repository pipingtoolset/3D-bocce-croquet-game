import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../sims/croquet/rules.js';
import { roundSummary, toTarget } from '../sims/croquet/summary.js';
import { START, WICKETS } from '../sims/croquet/course.js';

// the round card reads the doubles contract of rules.js (standings, sideName); until that is in, these wait
const skip = typeof rules.standings !== 'function' && 'needs the doubles rules (standings, sideName) in sims/croquet/rules.js';
const W = id => WICKETS.find(w => w.id === id);

test('individual: the leader by name and the margin in wickets', { skip }, () => {
  const s = rules.newMatch({ names: ['Brad', 'Coop'] });
  s.round = 2; s.players[0].next = 3; s.players[1].next = 2;   // Brad has run 3 wickets, Coop 2
  const c = roundSummary(s, [{ id: 0, x: 0, z: 5 }, { id: 1, x: 0, z: 4 }]);
  assert.equal(c.kicker, 'Round 1 complete');
  assert.equal(c.title, 'Brad leads by 1 wicket');
  assert.equal(c.sub, '3 wickets run · next: Wicket 4');
  assert.deepEqual(c.rows.map(r => [r.name, r.value, r.note]), [['Brad', 3, 'Next: Wicket 4'], ['Coop', 2, 'Next: Wicket 3']]);
  assert.equal(c.level, false);
});

test('level on wickets: whoever lies closest to their next target, in feet and inches', { skip }, () => {
  const s = rules.newMatch({ names: ['Brad', 'Coop'] });
  s.round = 3;
  const w1 = W('w1'), balls = [{ id: 0, x: w1.x, z: w1.z - 1 }, { id: 1, x: w1.x, z: w1.z - 0.3048 }];
  const c = roundSummary(s, balls);
  assert.equal(c.kicker, 'Round 2 complete');
  assert.equal(c.title, 'Level on wickets'); assert.equal(c.level, true);
  assert.equal(c.sub, 'Coop is closest to the next target: 1 ft from Wicket 1');
  assert.ok(Math.abs(toTarget(s, 0, balls) - 1) < 1e-9);
});

test('doubles: sides by colour, combined wickets, and the per-side line', { skip }, () => {
  const s = rules.newMatch({ names: ['Brad', 'Coop', 'Haus', 'Polo'], count: 4 });
  assert.equal(s.doubles, true);
  s.round = 2; s.players[0].next = 5; s.players[2].next = 4; s.players[1].next = 3; s.players[3].next = 2;   // 9 against 5
  const balls = s.players.map(p => ({ id: p.id, x: START.x, z: START.z }));
  const c = roundSummary(s, balls);
  assert.equal(c.title, 'Blue & Black lead by 4 wickets');
  assert.equal(c.sub, 'Blue & Black (Brad & Haus): wickets 5 & 4');
  assert.deepEqual(c.rows.map(r => [r.name, r.value]), [['Blue & Black', 9], ['Red & Yellow', 5]]);
  assert.equal(c.rows[1].note, 'Coop & Polo: wickets 3 & 2');
});

test('doubles: a ball that is home reads as Home', { skip }, () => {
  const s = rules.newMatch({ names: ['Brad', 'Coop', 'Haus', 'Polo'], count: 4 });
  s.round = 5; s.players[0].next = 16; s.players[0].finished = true; s.players[2].next = 4;
  const c = roundSummary(s, s.players.filter(p => !p.finished).map(p => ({ id: p.id, x: 0, z: 2 })));
  assert.equal(c.rows[0].note, 'Brad home · Haus 4 wickets');
  assert.equal(c.title, 'Blue & Black lead by 18 wickets');
});
