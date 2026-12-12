// The surfaces: rolling against sliding friction in the shared ball world, and the two courts of each game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, rollout, GRIP, G } from '../sims/common/world.js';
import * as court from '../sims/bocce/court.js';
import * as course from '../sims/croquet/course.js';
import { ft, FT_PER_M } from '../lib/units.js';

const feet = m => m * FT_PER_M;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`);
/** Strike a lone ball along z on a bare level world and let it stop. */
const roll = (o, v0) => { const w = new World(o), b = w.add(0, 0, 0, 0.05); w.strike(b, 0, v0); w.settle(120); return { w, b }; };

// ---- the shared world ----
test('world: with no slide and no drag a ball rolls from the start and stops after v^2 / 2a, as before', () => {
  for (const [a, v] of [[1.2, 3], [1.4, 7], [0.5, 1]]) {
    const { w, b } = roll({ decel: a }, v);
    near(b.z, v * v / (2 * a), 0.03, 'stopped at');
    assert.equal(b.skid, 0); assert.ok(!w.events.some(e => e.type === 'grip'), 'no skid, so nothing to grip');
    assert.equal(w.slide, 0); assert.equal(w.drag, 0);
    near(rollout(v, { decel: a }), v * v / (2 * a), 1e-12, 'closed form');
  }
  // the options are off when they are left out, given as 0, or the walls carry no keep: the same numbers to the last bit
  const run = o => { const w = new World({ decel: 1.1, walls: { x0: -1, x1: 1, z0: 0, z1: 6, e: 0.3 }, ...o }), b = w.add(0, 0, 1, 0.05); w.strike(b, 1.3, 4); w.settle(); return [b.x, b.z, w.time]; };
  assert.deepEqual(run({ slide: 0, drag: 0 }), run({}));
  assert.deepEqual(run({ walls: { x0: -1, x1: 1, z0: 0, z1: 6, e: 0.3, keep: 0.8 } }), run({}));
});
test('world: a struck ball skids until it is down to 5/7 of its speed, reports the grip, then rolls', () => {
  assert.equal(GRIP, 5 / 7);
  const v0 = 4, o = { decel: 0.5, slide: 3 }, w = new World(o), b = w.add('s', 0, 0, 0.05);
  w.strike(b, 0, v0);
  near(b.skid, 5 / 7 * v0, 1e-12, 'the speed at which it will grip');
  let vGrip = null, steps = 0;
  while (w.moving) { w.step(); steps++; if (vGrip == null && w.events.some(e => e.type === 'grip')) vGrip = b.vz; }
  const grips = w.events.filter(e => e.type === 'grip');
  assert.equal(grips.length, 1); assert.equal(grips[0].ball, 's'); assert.equal(b.skid, 0);
  near(vGrip, 5 / 7 * v0, 1e-9, 'speed when the skid ended');
  near(grips[0].t, (v0 - 5 / 7 * v0) / o.slide, 2 * w.dt, 'time of the grip');                    // (2/7) v0 / (mu g)
  near(grips[0].z, v0 * v0 * (24 / 49) / (2 * o.slide), 0.02, 'length of the skid');              // (12/49) v0^2 / (mu g)
  near(b.z, rollout(v0, o), 0.02, 'stopped at');
  near(rollout(v0, o), v0 * v0 * (24 / 49) / (2 * o.slide) + (5 / 7 * v0) ** 2 / (2 * o.decel), 1e-12, 'closed form');
  assert.ok(b.z < v0 * v0 / (2 * o.decel), 'the skid costs distance against a ball that rolls from the start');
  assert.ok(steps > 100 && b.moving === false);
});
test('world: a ball knocked on from rest skids, and so does a thrown ball once it is down for good', () => {
  const w = new World({ decel: 0.5, slide: 3, restitution: 0.9 }), a = w.add('a', 0, 0, 0.05), b = w.add('b', 0, 0.5, 0.05);
  w.strike(a, 0, 3);
  while (!w.events.some(e => e.type === 'hit')) w.step();
  near(b.skid, 5 / 7 * b.vz, 1e-12, 'the struck ball skids from the speed the hit gave it'); assert.ok(b.vz > 2);
  w.settle();
  assert.deepEqual(w.events.filter(e => e.type === 'grip').map(e => e.ball), ['a', 'b']);
  // a ball hit in mid-skid keeps its spin: the speed at which it grips moves by 5/7 of the pace the hit gave or took
  const w4 = new World({ decel: 0.5, slide: 3, restitution: 0.9 }), p = w4.add('p', 0, 0, 0.05), q = w4.add('q', 0, 0.11, 0.05);
  w4.strike(p, 0, 5); w4.strike(q, 0, 2);
  let was = null; while (!w4.events.some(e => e.type === 'hit')) { was = { pv: p.vz, ps: p.skid, qv: q.vz, qs: q.skid }; w4.step(); }
  assert.ok(was.ps > 0 && was.qs > 0 && q.vz > was.qv + 2 && p.vz < was.pv - 2, 'both were still skidding when they met');
  assert.ok(q.vz > was.qs / GRIP, 'sent off faster than its skid began'); near(q.skid, GRIP * q.vz, 1e-12, 'so it skids afresh from its new speed');
  // (the pace it had at the contact is one step of skid below what it had at the start of the step)
  near(p.skid, Math.max(0, was.ps + GRIP * (p.vz - (was.pv - w4.slide * w4.dt))), 1e-9, 'slowed: it grips sooner');
  w4.settle(); assert.equal(w4.moving, false); assert.ok(q.z > p.z && p.skid === 0 && q.skid === 0);
  // a throw: no skid in the air or between bounces; it starts when the ball stays down
  const w2 = new World({ decel: 0.5, slide: 3, bounce: 0.5, land: 0.2 }), c = w2.add('c', 0, 0, 0.05);
  w2.launch(c, 0, 0, 0.6, 0, 2, 4);
  let down = null;
  while (w2.moving) { const air = c.air; w2.step(); assert.ok(!c.air || c.skid === 0, 'no skid in the air'); if (air && !c.air) down = { v: c.vz, skid: c.skid, t: w2.time }; }
  assert.ok(w2.events.filter(e => e.type === 'land').length > 1, 'it bounced');
  near(down.skid, 5 / 7 * down.v, 1e-12, 'skid from the speed it came down with');
  const g = w2.events.filter(e => e.type === 'grip');
  assert.equal(g.length, 1); assert.ok(g[0].t > down.t - 1e-9);
  // with the skid off the same hit and the same throw leave no skid behind
  const w3 = new World({ decel: 0.5 }), d = w3.add('d', 0, 0, 0.05); w3.launch(d, 0, 0, 0.6, 0, 2, 4); w3.settle();
  assert.ok(!w3.events.some(e => e.type === 'grip'));
});
test('world: a ball re-hit in mid-skid restarts its skid only when the hit sends it off faster than its skid began', () => {
  // q is skidding toward grip at 5/7 of the speed it was struck at (vq0) and has slowed to vq; p comes up behind it, also
  // skidding, and hits it. The hit hands q most of p's pace.
  const rehit = (vq0, vq, vp) => {
    const w = new World({ decel: 0.5, slide: 3, restitution: 0.9 }), p = w.add('p', 0, 0, 0.05), q = w.add('q', 0, 0.105, 0.05);
    w.strike(p, 0, vp); w.strike(q, 0, vq0); q.vz = vq;
    let was = null; while (!w.events.some(e => e.type === 'hit')) { was = { v: q.vz, skid: q.skid }; w.step(); }
    const after = { v: q.vz, skid: q.skid }; w.settle(); return { was, after, q, w };
  };
  // hit hard: it leaves at about 4.6 m/s, faster than the 2 m/s its skid began at, so it skids from scratch to 5/7 of that
  const hard = rehit(2, 1.7, 5);
  assert.ok(hard.after.v > hard.was.skid / GRIP); near(hard.after.skid, GRIP * hard.after.v, 1e-12, 'a fresh skid');
  assert.equal(hard.w.events.filter(e => e.type === 'grip' && e.ball === 'q').length, 1); assert.equal(hard.q.skid, 0);
  // nudged: it leaves faster than it was going but slower than its skid began, so it keeps its spin and the grip speed
  // moves by 5/7 of the pace gained
  const soft = rehit(2.5, 2, 2.2);
  assert.ok(soft.after.v > soft.was.v && soft.after.v < soft.was.skid / GRIP, `left at ${soft.after.v.toFixed(3)} m/s`);
  const met = soft.was.v - soft.w.slide * soft.w.dt;   // its pace at the contact: one step of skid on from the last look
  near(soft.after.skid, soft.was.skid + GRIP * (soft.after.v - met), 1e-12, 'the same skid, moved on');
  assert.ok(soft.after.skid > GRIP * soft.after.v && soft.after.skid < soft.after.v, 'the spin it carries in brings the grip on sooner than a fresh skid would');
  // either way it grips once and stops
  for (const r of [hard, soft]) { assert.equal(r.w.moving, false); assert.ok(r.q.skid === 0 && r.q.z > 0.105); }
});
test('world: drag takes more off a fast ball, and the closed form agrees with the simulation', () => {
  for (const [v, a, k] of [[6, 1.5, 0.1], [3, 1.8, 0.04], [1, 1, 0.5]]) {
    const { b } = roll({ decel: a, drag: k }, v), d = rollout(v, { decel: a, drag: k });
    near(b.z / d, 1, 0.01, `drag ${k} at ${v} m/s: simulation over closed form`);
    assert.ok(d < v * v / (2 * a), 'drag shortens the roll');
    assert.ok(d > v * v / (2 * (a + k * v)), 'but by less than if the top-speed drag held all the way');
  }
  // twice the speed is less than four times the distance once drag is in play
  assert.ok(rollout(6, { decel: 1.5, drag: 0.1 }) < 4 * rollout(3, { decel: 1.5, drag: 0.1 }));
  near(rollout(6, { decel: 1.5, drag: 1e-9 }), 12, 1e-6, 'a vanishing drag is the plain v^2 / 2a');
});
test('world: walls.keep is the share of the speed along a board that survives a bank (0.8 unless given)', () => {
  const bank = keep => {
    const w = new World({ decel: 0.001, walls: { x0: -1, x1: 1, z0: -50, z1: 50, e: 0.5, ...(keep == null ? {} : { keep }) } }), b = w.add(0, 0.9, 0, 0.05);
    w.strike(b, 1, 2); while (!w.events.some(e => e.type === 'wall')) w.step();
    return [b.vx, b.vz];
  };
  const [vx, vz] = bank(null); near(vz, 2 * 0.8, 1e-3, 'along'); near(vx, -0.5, 1e-3, 'back off the board');
  near(bank(0.95)[1], 2 * 0.95, 1e-3, 'along'); near(bank(1)[1], 2, 1e-3, 'along');
});

// ---- bocce: shell against turf ----
test('bocce surfaces: the shell court is today\'s court, and an unknown court plays as shell', () => {
  const s = court.SURFACES.shell, w = court.makeWorld();
  assert.deepEqual(s, { decel: 1.4, slide: 0, restitution: 0.82, bounce: 0.16, land: 1.35, wall: { e: 0.25, keep: 0.8 } });
  assert.deepEqual([w.decel, w.slide, w.drag, w.restitution, w.bounce, w.land, w.walls.e, w.walls.keep], [1.4, 0, 0, 0.82, 0.16, 1.35, 0.25, 0.8]);
  assert.equal(court.reach(0.5), court.reach(0.5, 0, 'shell')); assert.equal(court.reach(0.5, 0, 'nowhere'), court.reach(0.5));
  assert.equal(court.reach(0.5, 0, 'constructor'), court.reach(0.5));
  assert.deepEqual(court.forecast(1, 3, 0.6, 0.4, 'shell'), court.forecast(1, 3, 0.6, 0.4));
  assert.equal(court.forecast(1, 0, 0.6).grip, null, 'shell grips at once: no skid to mark');
  const t = court.SURFACES.turf;
  assert.ok(t.slide >= 0.3 * G && t.slide <= 0.4 * G, 'the skid is 0.3 to 0.4 g'); assert.ok(t.slide > 4 * t.decel, 'sliding friction is several times the rolling');
  assert.ok(t.decel < s.decel && t.bounce > s.bounce && t.land < s.land / 2);
  assert.ok(t.wall.e >= 0.55 && t.wall.e <= 0.65 && t.wall.keep >= 0.9);
});
test('bocce a) a rolling throw runs 1.6 to 2.2 times as far on turf as on shell', () => {
  for (const p of [0.3, 0.45, 0.6]) {
    const k = court.reach(p, 0, 'turf') / court.reach(p, 0, 'shell');
    assert.ok(k >= 1.6 && k <= 2.2, `pull ${p}: turf over shell ${k.toFixed(3)}`);
  }
  for (const p of [0.1, 0.2, 0.8, 1]) assert.ok(court.reach(p, 0, 'turf') > 1.4 * court.reach(p, 0, 'shell'), `turf is the fast court at pull ${p}`);
});
test('bocce b) on turf a pull of 0.45 rolls past 31 ft and 0.5 into the far third; a full pull reaches the far kerb with pace to spare', () => {
  const L = court.COURT.len, at = p => court.forecast(1, 0, p, 0, 'turf').rest.z;
  assert.ok(at(0.45) >= ft(31), `pull 0.45 stops at ${feet(at(0.45)).toFixed(1)} ft`);
  assert.ok(at(0.5) >= L * 2 / 3, `pull 0.5 stops at ${feet(at(0.5)).toFixed(1)} ft, in the far third`);
  for (const p of [0.5, 0.55, 0.6]) assert.ok(at(p) > L * 2 / 3 && at(p) < L - court.R, `pull ${p} stops in the far third: ${feet(at(p)).toFixed(1)} ft`);
  assert.ok(at(0.4) < L * 2 / 3, 'and a lighter pull still falls short of it');
  assert.ok(court.reach(1, 0, 'turf') > 1.4 * (L - court.COURT.foul), 'a full pull would run well past the kerb');
  const w = court.makeWorld('turf'), b = w.add('b', 0, 0, court.R, court.MASS); court.throwBall(w, b, 1, 0, 1);
  let into = 0; while (w.moving && !w.events.some(e => e.type === 'wall')) { into = b.vz; w.step(); }
  assert.ok(w.events.some(e => e.type === 'wall' && e.side === 'z1'), 'it reached the far kerb');
  assert.ok(into > 2.5, `and met it at ${into.toFixed(2)} m/s`);
  w.settle(); assert.ok(b.z < L - ft(5), 'and came a good way back off it'); assert.equal(b.moving, false);
});
test('bocce c) a lob bites and stops on shell, and runs on across the turf', () => {
  const run = c => { const f = court.forecast(1, 0, 0.6, 1, c); return f.rest.z - f.land.z; };
  assert.ok(run('shell') < 1, `shell: ${run('shell').toFixed(2)} m after it lands`);
  assert.ok(run('turf') >= 3, `turf: ${run('turf').toFixed(2)} m after it lands`);
  // the skid is drawn where it happens: after the landing, before the rest
  const f = court.forecast(1, 0, 0.6, 1, 'turf');
  assert.ok(f.grip && f.grip.z > f.land.z && f.grip.z < f.rest.z); assert.equal(f.grip.x, 0);
  const flat = court.forecast(1, 0, 0.6, 0, 'turf'); assert.ok(flat.grip.z > flat.land.z && flat.grip.z < flat.rest.z);
});
test('bocce: on turf the full-pull full lob hops the far kerb and is out (kept on purpose, and the flight guide shows it)', () => {
  // the hardest, highest lob comes down about a foot from the far kerb and its first hop off the slab clears it, where
  // the shell holds the same throw on the court. Anything short of a full pull stays in.
  const lob = (c, p, loft) => { const w = court.makeWorld(c), b = w.add('b', 0, 0, court.R, court.MASS); court.throwBall(w, b, 1, 0, p, 0, loft); w.settle(); return b; };
  assert.equal(lob('shell', 1, 1).out, false); assert.equal(lob('turf', 1, 1).out, true);
  for (const [p, loft] of [[0.9, 1], [0.8, 1], [0.9, 0.8], [1, 0.6]]) assert.equal(lob('turf', p, loft).out, false, `pull ${p}, loft ${loft} stays on the turf court`);
  // the guide draws the same thing: it lands inside the kerb and comes to rest beyond it
  const f = court.forecast(1, 0, 1, 1, 'turf'), L = court.COURT.len;
  assert.ok(f.land.z < L && L - f.land.z < ft(2), `lands ${feet(L - f.land.z).toFixed(1)} ft short of the kerb`); assert.ok(f.rest.z > L, 'and stops past it');
  assert.ok(court.forecast(1, 0, 1, 1, 'shell').rest.z < L, 'the shell court keeps it');
});
test('bocce d) a ball banked off the turf\'s kerb at 20 degrees keeps clearly more of its speed than off the shell court\'s boards', () => {
  const bank = c => {
    const w = court.makeWorld(c), b = w.add('b', court.COURT.half - court.R - 0.3, 5, court.R, court.MASS), a = 20 * Math.PI / 180;
    w.strike(b, 3 * Math.sin(a), 3 * Math.cos(a)); b.skid = 0;   // already rolling as it comes in
    let before = 0; while (!w.events.some(e => e.type === 'wall')) { before = Math.hypot(b.vx, b.vz); w.step(); }
    return { kept: Math.hypot(b.vx, b.vz) / before, off: Math.atan2(-b.vx, b.vz) * 180 / Math.PI };
  };
  const shell = bank('shell'), turf = bank('turf');
  assert.ok(turf.kept > shell.kept + 0.1, `kept ${turf.kept.toFixed(3)} on turf, ${shell.kept.toFixed(3)} on shell`);
  assert.ok(turf.kept > 0.85 && shell.kept < 0.8);
  assert.ok(turf.off > shell.off + 4 && turf.off < 20, `it comes off the kerb at ${turf.off.toFixed(1)} degrees, off the boards at ${shell.off.toFixed(1)}`);
});
test('bocce e) on both courts the forecast is exactly where a lone throw stops', () => {
  for (const c of ['shell', 'turf']) for (const [dir, aim, p, loft] of [[1, 0, 0.5, 0], [-1, 4, 0.7, 0.6], [1, -9, 1, 0], [1, 14, 0.8, 0.3], [-1, 0, 0.6, 1]]) {
    const f = court.forecast(dir, aim, p, loft, c), w = court.makeWorld(c), b = w.add('b', 0, 0, court.R, court.MASS);
    court.throwBall(w, b, dir, aim, p, 0, loft); w.settle(20);
    assert.ok(Math.hypot(b.x - f.rest.x, b.z - f.rest.z) < 1e-9, `${c} ${dir} ${aim} ${p} ${loft}`);
    const g = w.events.find(e => e.type === 'grip');
    assert.deepEqual(f.grip, g ? { x: g.x, z: g.z } : null);
    assert.ok(f.path.length > 1 && f.peak >= 0 && f.land);
  }
});

// ---- croquet: long grass against turf ----
test('croquet surfaces: the yard is long grass on the old grade, the turf is quick, and an unknown court plays as the yard', () => {
  const y = course.SURFACES.yard, t = course.SURFACES.turf;
  assert.equal(y.decel, course.DECEL); assert.ok(y.drag > 0 && y.slide === 0); assert.equal(y.height, course.height);
  assert.equal(course.heightOn('yard'), course.height); assert.equal(course.heightOn(), course.height); assert.equal(course.heightOn('nowhere'), course.height);
  assert.ok(Math.abs(t.slide - 0.3 * G) < 1e-9 && t.drag === 0 && t.decel < y.decel / 2);
  assert.equal(course.reach(0.5), course.reach(0.5, 'yard')); assert.equal(course.reach(0.5, 'nowhere'), course.reach(0.5, 'yard'));
  const w = course.makeWorld('turf'), w0 = course.makeWorld();
  assert.deepEqual([w.decel, w.drag, w.slide], [t.decel, 0, t.slide]); assert.deepEqual([w0.decel, w0.drag, w0.slide], [y.decel, y.drag, 0]);
  assert.equal(w.posts.length, w0.posts.length); assert.equal(w.gates.length, 9);
  assert.equal(course.V_MAX, 6.2); near(course.speedFor(0.5), 6.2 * 0.5 ** 1.2, 1e-12, 'the same mallet');
});
test('croquet: a full stroke goes 31 to 35 ft in the yard and 66 to 72 ft on turf, and turf is at least twice the yard at any pull', () => {
  const y = feet(course.reach(1, 'yard')), t = feet(course.reach(1, 'turf'));
  assert.ok(y >= 31 && y <= 35, `yard ${y.toFixed(1)} ft`); assert.ok(t >= 66 && t <= 72, `turf ${t.toFixed(1)} ft`);
  assert.ok(course.reach(1, 'turf') > course.LAWN.len, 'a full stroke runs off the end of the lawn');
  for (let p = 0.02; p <= 1.0001; p += 0.02) {
    const k = course.reach(p, 'turf') / course.reach(p, 'yard');
    assert.ok(k >= 2, `pull ${p.toFixed(2)}: turf over yard ${k.toFixed(3)}`);
    assert.ok(course.reach(p, 'yard') < course.reach(p + 0.02, 'yard') || p > 0.99, 'a harder stroke goes further');
  }
  assert.equal(course.reach(0, 'turf'), 0); assert.equal(course.reach(0, 'yard'), 0);
});
test('croquet: reach agrees with a simulation on level ground within 2 percent', () => {
  for (const c of ['yard', 'turf']) for (const p of [0.2, 0.35, 0.5, 0.75, 1]) {
    const s = course.SURFACES[c], w = new World({ decel: s.decel, drag: s.drag, slide: s.slide, dt: 1 / 300 }), b = w.add(0, 0, 0, course.R, course.MASS);
    w.strike(b, 0, course.speedFor(p)); w.settle(60);
    near(b.z / course.reach(p, c), 1, 0.02, `${c} at pull ${p}: simulation over reach`);
    assert.equal(b.moving, false);
  }
  // and on the turf lawn itself (which is level), across it so the ball meets no wire and stays on
  const w = course.makeWorld('turf'), b = w.add(0, -3, ft(21), course.R, course.MASS);
  w.strike(b, course.speedFor(0.45), 0); w.settle(60);
  near((b.x + 3) / course.reach(0.45, 'turf'), 1, 0.02, 'on the turf lawn'); near(b.z, ft(21), 1e-9, 'dead straight');
});
test('croquet: the turf lawn is dead level; the yard keeps its grade', () => {
  const h = course.heightOn('turf');
  for (let x = -course.LAWN.half; x <= course.LAWN.half; x += 0.25) for (let z = 0; z <= course.LAWN.len; z += 0.25) assert.deepEqual(h(x, z), { h: 0, gx: 0, gz: 0 });
  const g = course.heightOn('yard')(2.3, 3.9); assert.ok(g.h > 0.1, 'the first mound is still there');
  // the same stroke past the first mound: it drifts in the yard and runs straight on turf
  const end = c => { const w = course.makeWorld(c), b = w.add(0, 0.4, 3.9, course.R, course.MASS); w.strike(b, 0, 2.5); w.settle(); return b; };
  assert.ok(end('yard').x < 0.4); assert.equal(end('turf').x, 0.4);
});
test('the same stroke gives the same result on both new surfaces', () => {
  const bocce = () => {
    const w = court.makeWorld('turf'), a = w.add('a', 0.05, 9, court.R, court.MASS), p = w.add('p', -0.3, 11, court.PALLINO_R, court.PALLINO_MASS), b = w.add('b', 0, 0, court.R, court.MASS);
    court.throwBall(w, b, 1, 1, 0.7, 0, 0.2); w.settle();
    return JSON.stringify([w.time, w.events, [a, p, b].map(q => [q.x, q.z])]);
  };
  const croquet = c => {
    const w = course.makeWorld(c), a = w.add(0, course.START.x, course.START.z, course.R, course.MASS), b = w.add(1, 0.05, course.START.z + 1.2, course.R, course.MASS);
    w.strike(a, 0.1, 4.6); w.settle();
    return JSON.stringify([w.time, w.events, [a, b].map(q => [q.x, q.z])]);
  };
  assert.equal(bocce(), bocce()); assert.equal(croquet('turf'), croquet('turf')); assert.equal(croquet('yard'), croquet('yard'));
  assert.ok(bocce().includes('"grip"') && croquet('turf').includes('"grip"') && !croquet('yard').includes('"grip"'));
});
test('a ball always comes to rest, on every court', () => {
  // bocce: every pull, loft and aim, with the boards and another ball in the way
  for (const c of ['shell', 'turf']) for (const p of [0.05, 0.3, 0.6, 1]) for (const loft of [0, 0.5, 1]) for (const aim of [0, 9, -24]) {
    const w = court.makeWorld(c), o = w.add('o', 0.02, 8, court.R, court.MASS), b = w.add('b', 0, 0, court.R, court.MASS);
    court.throwBall(w, b, 1, aim, p, 0, loft);
    while (w.moving && w.time < 40) w.step();
    assert.equal(w.moving, false, `bocce ${c} pull ${p} loft ${loft} aim ${aim} still moving after 40 s`);
    for (const q of [o, b]) { assert.equal(q.skid, 0); assert.equal(q.y, 0); assert.ok(Number.isFinite(q.x) && Number.isFinite(q.z)); }
  }
  // croquet: strokes in every direction from the middle of each lawn (through the wickets, over the mounds, off the edge)
  for (const c of ['yard', 'turf']) for (let k = 0; k < 16; k++) for (const p of [0.1, 0.5, 1]) {
    const w = course.makeWorld(c), b = w.add(0, 0.3, ft(21), course.R, course.MASS), a = k * Math.PI / 8, v = course.speedFor(p);
    w.strike(b, v * Math.sin(a), v * Math.cos(a));
    while (w.moving && w.time < 40) w.step();
    assert.equal(w.moving, false, `croquet ${c} pull ${p} direction ${k} still moving after 40 s`); assert.equal(b.skid, 0);
  }
  // a skidding ball on a slope the grass can hold still stops
  const w = new World({ decel: 1, slide: 3, height: () => ({ h: 0, gx: 0, gz: 0.05 }) }), b = w.add(0, 0, 0, 0.05);
  w.strike(b, 0, -3); while (w.moving && w.time < 40) w.step();
  assert.equal(b.moving, false);
});
