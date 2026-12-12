import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE } from '../lib/stage.js';
import { Figure, LOOK_ORDER } from '../lib/figure.js';
import { malletMesh, heading } from '../sims/common/kit.js';
import { R } from '../sims/croquet/course.js';
import { poseStriker, stanceFor, topDeg, HEAD_HALF } from '../sims/croquet/stance.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const at = o => o.getWorldPosition(V());
const HEAD_R = 0.036, ANKLE = 0.078;   // kit.js: the mallet head's radius, and the ankle height stand() plants the feet at
const THS = [0]; for (let t = topDeg(1); t <= 38; t += 2) THS.push(t);
const figs = Object.fromEntries(LOOK_ORDER.map(id => [id, new Figure({ look: id })]));
const mallet = malletMesh();
/** The mallet head as a segment: its two faces. */
function head() {
  mallet.updateMatrixWorld(true);
  const c = at(mallet), ax = V(0, 0, 1).applyQuaternion(mallet.getWorldQuaternion(new THREE.Quaternion()));
  return { c, ax, a: c.clone().addScaledVector(ax, -HEAD_HALF), b: c.clone().addScaledVector(ax, HEAD_HALF) };
}
/** Closest distance between segments pq and rs. */
function segDist(p, q, r, s) {
  const d1 = q.clone().sub(p), d2 = s.clone().sub(r), w = p.clone().sub(r);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(w), c = d1.dot(w), b = d1.dot(d2), den = a * e - b * b;
  let t1 = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0, t2 = (b * t1 + f) / e;
  if (t2 < 0) { t2 = 0; t1 = Math.min(1, Math.max(0, -c / a)); } else if (t2 > 1) { t2 = 1; t1 = Math.min(1, Math.max(0, (b - c) / a)); }
  return p.clone().addScaledVector(d1, t1).distanceTo(r.clone().addScaledVector(d2, t2));
}
const spots = [{ x: 0, z: 0, aim: 0, h: () => 0 }, { x: 1.4, z: 6.3, aim: 37, h: () => 0 }, { x: -2.2, z: 11, aim: -128, h: () => 0 }];

test('Brad swings between his legs; every other player, and any player added later, putts side-on', () => {
  assert.equal(stanceFor('brad'), 'centre');
  for (const id of LOOK_ORDER.filter(l => l !== 'brad')) assert.equal(stanceFor(id), 'putt', id);
  assert.equal(stanceFor('someone-new'), 'putt');
});

test('at contact the face of the mallet head is against the back of the ball, square to the line', () => {
  for (const id of LOOK_ORDER) for (const sp of spots) {
    const f = figs[id]; poseStriker(f, mallet, { ...sp, th: 0, amp: 0.7 });
    const u = heading(sp.aim), dir = V(u.x, 0, u.z), ball = V(sp.x, sp.h(sp.x, sp.z) + R, sp.z), back = ball.clone().addScaledVector(dir, -R);
    const hd = head(), face = hd.a.distanceTo(ball) < hd.b.distanceTo(ball) ? hd.a : hd.b;
    assert.ok(face.distanceTo(back) < 0.01, `${id} aim ${sp.aim}: face ${(face.distanceTo(back) * 100).toFixed(1)} cm from the ball`);
    const off = Math.acos(Math.min(1, Math.abs(hd.ax.dot(dir)))) * 180 / Math.PI;
    assert.ok(off < 2, `${id} aim ${sp.aim}: head ${off.toFixed(2)} deg off the line`);
  }
});

test('the putt meets the ball on a graded lawn too (the mallet follows the turf under the ball)', () => {
  const h = (x, z) => 0.04 * x - 0.03 * z;
  for (const id of LOOK_ORDER.filter(l => l !== 'brad')) for (const aim of [0, 90, -45]) {
    poseStriker(figs[id], mallet, { x: 0.5, z: 3, aim, th: 0, h });
    const u = heading(aim), ball = V(0.5, h(0.5, 3) + R, 3), back = ball.clone().addScaledVector(V(u.x, 0, u.z), -R), hd = head();
    const face = hd.a.distanceTo(ball) < hd.b.distanceTo(ball) ? hd.a : hd.b;
    assert.ok(face.distanceTo(back) < 0.01, `${id} aim ${aim}: ${(face.distanceTo(back) * 100).toFixed(1)} cm`);
  }
});

test('through the whole swing both hands stay on the shaft and both feet stay on the turf', () => {
  for (const id of LOOK_ORDER) for (const sp of spots.slice(0, 2)) for (const th of THS) {
    const f = figs[id], r = poseStriker(f, mallet, { ...sp, th, amp: 1 });
    for (const s of ['L', 'R']) {
      const miss = at(f.j['wrist' + s]).distanceTo(r.grips[s]);
      assert.ok(miss < 0.02, `${id} th ${th.toFixed(1)}: ${s} hand ${(miss * 100).toFixed(1)} cm off its grip`);
      const ank = at(f.j['ankle' + s]);
      assert.ok(Math.abs(ank.y - (r.origin.ground + ANKLE)) < 0.005, `${id} th ${th.toFixed(1)}: ${s} ankle at ${ank.y.toFixed(3)}`);
    }
    if (r.kind === 'putt') { // the lead (left) hand is above the trail hand on the shaft
      assert.ok(r.grips.L.distanceTo(r.tip) > r.grips.R.distanceTo(r.tip), `${id}: lead hand above trail hand`);
    }
  }
});

test('the putter stands beside the line, clear of the mallet head all the way through the stroke', () => {
  for (const id of LOOK_ORDER.filter(l => l !== 'brad')) for (const sp of spots) {
    const f = figs[id], k = f.size, u = heading(sp.aim), dir = V(u.x, 0, u.z);
    for (const th of THS) {
      const r = poseStriker(f, mallet, { ...sp, th, amp: 1 }), hd = head();
      // the head stays on the line of aim
      const rel = hd.c.clone().sub(V(sp.x, 0, sp.z)), across = Math.abs(rel.x * dir.z - rel.z * dir.x);
      assert.ok(across < 0.005, `${id} th ${th.toFixed(1)}: head ${(across * 100).toFixed(1)} cm off the line`);
      // the hips are well to the side of the line
      const p = at(f.j.torso).sub(V(sp.x, 0, sp.z)), side = Math.abs(p.x * dir.z - p.z * dir.x);
      assert.ok(side >= 0.25, `${id}: pelvis only ${side.toFixed(2)} m from the line`);
      for (const s of ['L', 'R']) {
        const ank = at(f.j['ankle' + s]), knee = at(f.j['knee' + s]), fwd = V(0, 0, 1).transformDirection(f.j['ankle' + s].matrixWorld);
        const sole = ank.clone().add(V(0, -0.04 * k, 0)), toe = sole.clone().addScaledVector(fwd, 0.21 * k), heel = sole.clone().addScaledVector(fwd, -0.08 * k);
        const foot = segDist(heel, toe, hd.a, hd.b) - HEAD_R - 0.06 * k, shin = segDist(knee, ank, hd.a, hd.b) - HEAD_R - 0.07 * k;
        assert.ok(foot >= R + 0.03, `${id} th ${th.toFixed(1)}: ${s} foot ${(foot * 100).toFixed(1)} cm from the head`);
        assert.ok(shin >= R + 0.03, `${id} th ${th.toFixed(1)}: ${s} shin ${(shin * 100).toFixed(1)} cm from the head`);
      }
      // backswing away from the target, follow-through toward it
      const along = hd.c.clone().sub(V(sp.x, 0, sp.z)).dot(dir);
      if (th < -1) assert.ok(along < -(R + HEAD_HALF), `${id} th ${th.toFixed(1)}: backswing goes back`);
      if (th > 1) assert.ok(along > -(R + HEAD_HALF), `${id} th ${th.toFixed(1)}: follow-through goes on`);
      assert.equal(r.kind, 'putt');
    }
  }
});

test("Brad's centre stroke is exactly the stroke drawn before the putt was added", () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/centre-stance.json', import.meta.url), 'utf8'));
  assert.ok(snap.cases.length >= 60);
  const pq = o => { const P = V(), Q = new THREE.Quaternion(), S = V(); o.updateMatrixWorld(true); o.matrixWorld.decompose(P, Q, S); return [P.x, P.y, P.z, Q.x, Q.y, Q.z, Q.w]; };
  let worst = 0;
  /** Position and turn of one bone against the snapshot (a turn q is the same as -q). */
  const cmp = (got, want) => {
    for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
    const same = Math.max(...[3, 4, 5, 6].map(i => Math.abs(got[i] - want[i]))), flip = Math.max(...[3, 4, 5, 6].map(i => Math.abs(got[i] + want[i])));
    worst = Math.max(worst, Math.min(same, flip));
  };
  for (const c of snap.cases) {
    const f = figs[c.look], h = (x, z) => c.slope[0] * x + c.slope[1] * z;
    const r = poseStriker(f, mallet, { x: c.x, z: c.z, aim: c.aim, th: c.th, amp: c.pull, h });
    assert.equal(r.kind, 'centre');
    for (const [name, want] of Object.entries(c.bones)) cmp(pq(f.j[name]), want);
    cmp(pq(mallet), c.mallet);
  }
  assert.ok(worst < 1e-6, `largest difference from the old pose: ${worst}`);
});
