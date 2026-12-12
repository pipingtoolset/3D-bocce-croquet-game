import test from 'node:test';
import assert from 'node:assert/strict';
import { World, netGateRuns, G } from '../sims/common/world.js';
import * as court from '../sims/bocce/court.js';
import * as course from '../sims/croquet/course.js';

test('a rolling ball stops after v^2 / 2a', () => {
  const w = new World({ decel: 1.2 }), b = w.add(0, 0, 0, 0.05);
  w.strike(b, 0, 3); w.settle();
  assert.ok(Math.abs(b.z - 9 / 2.4) < 0.03, `stopped at ${b.z}`);
});
test('a head-on hit passes most of the pace to a ball of the same weight', () => {
  const w = new World({ decel: 1, restitution: 0.9 }), a = w.add(0, 0, 0, 0.05), b = w.add(1, 0, 1, 0.05);
  w.strike(a, 0, 3); w.settle();
  assert.ok(b.z > a.z + 1); assert.ok(w.events.some(e => e.type === 'hit' && e.a === 0 && e.b === 1));
});
test('the same stroke gives the same result', () => {
  const run = () => { const w = course.makeWorld(), b = w.add(0, course.START.x, course.START.z, course.R, course.MASS); w.strike(b, 0.4, 4.1); w.settle(); return [b.x, b.z]; };
  assert.deepEqual(run(), run());
});
test('bocce: a thrown ball lands, rolls and stays inside the boards', () => {
  const w = court.makeWorld(), b = w.add('b', 0, 0, court.R, court.MASS);
  court.throwBall(w, b, 1, 6, 1); w.settle();
  assert.ok(w.events.some(e => e.type === 'land'));
  assert.ok(b.z <= court.COURT.len - court.R + 1e-9 && Math.abs(b.x) <= court.COURT.half - court.R + 1e-9);
  assert.equal(b.y, 0);
});
test('bocce: a harder throw goes further, both directions mirror, and a full swing can reach the far end', () => {
  assert.ok(court.reach(0.3) < court.reach(0.6)); assert.ok(court.reach(0.6) < court.reach(1));
  assert.ok(court.reach(1) > court.COURT.len - court.COURT.foul);
  assert.ok(court.reach(0.1) < court.COURT.len / 2);
  const end = dir => { const w = court.makeWorld(), b = w.add('b', 0, 0, court.R, court.MASS); court.throwBall(w, b, dir, 0, 0.5); w.settle(); return b.z; };
  assert.ok(Math.abs(end(1) - (court.COURT.len - end(-1))) < 1e-6);
});
test('bocce: the pallino zone is past the centre line and short of the far board, from either end', () => {
  const L = court.COURT.len;
  assert.equal(court.pallinoValid({ x: 0, z: L * 0.6 }, 1), true); assert.equal(court.pallinoValid({ x: 0, z: L * 0.4 }, 1), false);
  assert.equal(court.pallinoValid({ x: 0, z: L - 0.1 }, 1), false);
  assert.equal(court.pallinoValid({ x: 0, z: L * 0.4 }, -1), true); assert.equal(court.pallinoValid({ x: 0, z: L * 0.6 }, -1), false);
});
test('croquet: a straight ball from the start runs wicket 1 and reports the gate', () => {
  const w = course.makeWorld(), b = w.add(0, course.START.x, course.START.z, course.R, course.MASS);
  w.strike(b, 0, 2.2); w.settle();
  const runs = netGateRuns(w.events).filter(e => e.type === 'gate');
  assert.deepEqual(runs.map(e => [e.gate, e.dir]), [['w1', 1]]);
});
test('croquet: a ball that hits a wire does not pass through it, and the stake reports a hit', () => {
  const w = course.makeWorld(), wk = course.WICKETS[0], b = w.add(0, wk.x + course.WICKET.width / 2, wk.z - 0.5, course.R, course.MASS);
  w.strike(b, 0, 3); w.settle();
  assert.ok(w.events.some(e => e.type === 'post' && e.post === 'w1:b'));
  assert.equal(netGateRuns(w.events).filter(e => e.type === 'gate').length, 0);
  const w2 = course.makeWorld(), c = w2.add(1, 0, course.STAKES.turn.z - 1, course.R, course.MASS);
  w2.strike(c, 0, 3); w2.settle();
  assert.ok(w2.events.some(e => e.type === 'post' && e.post === 'turn'));
});
test('croquet: a ball that rolls back out of a wicket has not run it', () => {
  const ev = [{ type: 'gate', ball: 0, gate: 'w1', dir: 1 }, { type: 'gate', ball: 0, gate: 'w1', dir: -1 }];
  assert.equal(netGateRuns(ev).length, 0);
  assert.equal(netGateRuns([...ev, { type: 'gate', ball: 0, gate: 'w1', dir: 1 }]).length, 1);
});
test('croquet: the lawn is graded, but nowhere so steep that a ball cannot come to rest', () => {
  let max = 0, lo = Infinity, hi = -Infinity;
  for (let x = -course.LAWN.half; x <= course.LAWN.half; x += 0.1) for (let z = 0; z <= course.LAWN.len; z += 0.1) {
    const g = course.height(x, z); max = Math.max(max, Math.hypot(g.gx, g.gz)); lo = Math.min(lo, g.h); hi = Math.max(hi, g.h);
  }
  assert.ok(hi - lo > 0.2, 'the lawn has real relief');
  assert.ok(G * max < course.DECEL * 0.85, `steepest grade ${max.toFixed(3)}`);
  // the slope matches the height (a numerical check of the gradient)
  const a = course.height(1, 5), b = course.height(1.001, 5), c = course.height(1, 5.001);
  assert.ok(Math.abs((b.h - a.h) / 0.001 - a.gx) < 1e-3); assert.ok(Math.abs((c.h - a.h) / 0.001 - a.gz) < 1e-3);
});
test('croquet: a ball rolled across a slope curves downhill, and every ball stops', () => {
  const w = course.makeWorld(), b = w.add(0, 0.4, 3.9, course.R, course.MASS);   // beside the first mound, which rises toward +x
  w.strike(b, 0, 2.5); w.settle();
  assert.ok(b.x < 0.4, `drifted to ${b.x}`); assert.equal(b.moving, false);
});
test('croquet: a ball off the lawn comes back a mallet head inside', () => {
  const b = { x: course.LAWN.half + 1, z: -2 };
  assert.equal(course.outOfBounds(b), true); assert.equal(course.inBounds(b), true);
  assert.ok(Math.abs(b.x - (course.LAWN.half - course.MALLET_HEAD)) < 1e-9); assert.ok(Math.abs(b.z - course.MALLET_HEAD) < 1e-9);
});

test('croquet: every target in the sequence can be made in order, ending on the finishing stake', async () => {
  const C = await import('../sims/croquet/course.js');
  const Ru = await import('../sims/croquet/rules.js');
  const { netGateRuns: net } = await import('../sims/common/world.js');
  const s = Ru.newMatch({ names: ['Solo'], count: 1 });
  s.players[0].inPlay = true;
  for (let i = 0; i < C.SEQ.length; i++) {
    const t = C.SEQ[i], w = C.makeWorld();
    let b;
    if (t.type === 'wicket') {
      const k = C.WICKETS.find(q => q.id === t.gate);
      b = w.add(0, k.x, k.z - t.dir * 0.5, C.R, C.MASS); w.strike(b, 0, t.dir * 1.5);
    } else {
      const st = C.STAKES[t.post];
      b = w.add(0, st.x, st.z - 0.6, C.R, C.MASS); w.strike(b, 0, 1.5);
    }
    w.settle();
    const r = Ru.resolveStroke(s, net(w.events));
    assert.equal(s.players[0].next, i + 1, `target ${i} (${t.type} ${t.gate || t.post}) was not made`);
    if (i < C.SEQ.length - 1) { assert.ok(r.earned >= 1, `target ${i} gave no bonus stroke`); assert.equal(s.turn, 0); }
  }
  assert.equal(s.phase, 'over'); assert.equal(s.winner, 0);
});

test('bocce loft: holding longer lofts the ball higher, it carries further and rolls less, and power still sets the length', () => {
  const { forecast, loftFor, angleFor, COURT: C } = court;
  assert.equal(loftFor(0.2), 0); assert.equal(loftFor(0.45), 0); assert.equal(loftFor(1.6), 1); assert.equal(loftFor(3), 1);
  assert.ok(loftFor(0.8) > 0 && loftFor(0.8) < loftFor(1.2) && loftFor(1.2) < 1, 'loft rises with the hold');
  assert.equal(angleFor(0), 11); assert.ok(angleFor(1) > 45);
  for (const p of [0.4, 0.7, 1]) {
    const flat = forecast(1, 0, p, 0), lob = forecast(1, 0, p, 1);
    const carry = f => f.land.z - C.foul, roll = f => f.rest.z - f.land.z;
    assert.ok(carry(lob) > carry(flat) * 2, `lob carries further at ${p}`);
    assert.ok(roll(lob) < roll(flat) * 0.3, `lob rolls less at ${p}: ${roll(lob)} vs ${roll(flat)}`);
    assert.ok(lob.peak > flat.peak + 1, 'lob flies higher');
    const rf = flat.rest.z - C.foul, rl = lob.rest.z - C.foul;
    if (p >= 0.7) assert.ok(Math.abs(rl - rf) / rf < 0.25, `a long pull stops at about the same length either way: ${rf} vs ${rl}`);
  }
});
test('bocce loft: a lob flies over a ball lying in front; a rolling throw knocks it', () => {
  const { makeWorld, throwBall, forecast, R, MASS, COURT: C } = court;
  const p = 0.6, mid = C.foul + 3;
  for (const [loft, hits] of [[0, true], [1, false]]) {
    const w = makeWorld(), block = w.add('block', 0, mid, R, MASS), b = w.add('b', 0, 0, R, MASS);
    throwBall(w, b, 1, 0, p, 0, loft); w.settle();
    const hit = w.events.some(e => e.type === 'hit');
    assert.equal(hit, hits, `loft ${loft}: hit ${hit}`);
    if (!hits) assert.ok(Math.abs(block.z - mid) < 1e-9, 'the ball in front did not move');
  }
  // the guide shows exactly where a lone throw stops
  const f = forecast(-1, 4, 0.7, 0.6), w = makeWorld(), b = w.add('b', 0, 0, R, MASS);
  throwBall(w, b, -1, 4, 0.7, 0, 0.6); w.settle();
  assert.ok(Math.hypot(b.x - f.rest.x, b.z - f.rest.z) < 1e-9);
});

test('bocce: a lob that clears the side boards is out of the court; a rolling ball still bounces off them', () => {
  const { makeWorld, throwBall, R, MASS } = court;
  let w = makeWorld(), b = w.add('b', 0, 0, R, MASS);
  throwBall(w, b, 1, 20, 1, 0, 1); w.settle();
  assert.ok(b.out, 'flew over the boards'); assert.ok(Math.abs(b.x) > court.COURT.half, `lands outside: x ${b.x}`);
  assert.ok(w.events.some(e => e.type === 'out')); assert.ok(!w.events.some(e => e.type === 'wall'));
  assert.equal(court.pallinoValid({ x: b.x, z: 10, out: true }, 1), false);
  w = makeWorld(); b = w.add('b', 0, 0, R, MASS);
  throwBall(w, b, 1, 20, 1, 0, 0); w.settle();
  assert.ok(!b.out && Math.abs(b.x) <= court.COURT.half, 'a low throw stays in'); assert.ok(w.events.some(e => e.type === 'wall'));
});
test('a lob landing on a resting ball rebounds upward from it, and the resting ball stays on the ground', () => {
  const { makeWorld, R, MASS } = court, w = makeWorld();
  const low = w.add('low', 0, 5, R, MASS), top = w.add('top', 0.01, 5, R, MASS);
  w.launch(top, 0.01, 5, 0.5, 0, -3, 0.2);
  let up = false; for (let i = 0; i < 120; i++) { w.step(); if (top.air && top.vy > 0) up = true; }
  assert.ok(up, 'the falling ball bounced back up'); assert.equal(low.air, false); assert.equal(low.y, 0);
});
