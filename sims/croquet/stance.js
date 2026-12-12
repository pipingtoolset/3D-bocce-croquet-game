// How the striker stands over the ball and swings the mallet. Two stances:
//  centre: facing the line, the mallet swung between the legs (Brad's stroke, as it has always been drawn);
//  putt:   side-on like a right-handed golf putt (everyone else): the ball line runs past the toes, the target on the left.
// Physics never reads any of this: the ball's speed comes from the aim and the power alone, and contact is at th = 0.
//
// th is the swing angle in degrees: negative on the backswing (topDeg(power) at the top), 0 at contact, positive on the
// follow-through. The pose is built in the figure's own frame (it faces +z, its left is +x; see stand() in kit.js) with the
// ball at a fixed point in it, so the figure is placed by where the ball lies and which way the stroke is aimed.
import { stand, aimMallet, V3, clamp } from '../common/kit.js';
import { R } from './course.js';

const D2R = Math.PI / 180;
const rad = d => d * D2R;
/** Half the length of the mallet head (kit.js malletMesh: 0.23 m). */
export const HEAD_HALF = 0.115;
export const TOP_DEG = 38;
/** The top of the backswing for a stroke of power f (0..1): the same for both stances, so the timing feels the same. */
export const topDeg = f => -TOP_DEG * Math.pow(clamp(f, 0, 1), 0.8);

// ---- centre: a pendulum between the legs that swings about a point just above the hands ----
const ZB = 0.3, PY = 1.08, RT = PY - R, ZC = ZB - R - HEAD_HALF, REACH = 0.82;
const tipLocal = th => [0, Math.max(R * 0.8, PY - RT * Math.cos(rad(th))), ZC + RT * Math.sin(rad(th))];
const onShaft = (th, d) => [0, PY - (RT - d) * Math.cos(rad(th)), ZC + (RT - d) * Math.sin(rad(th))];
function centreJoints(th, amp) {
  const s = th / TOP_DEG, lift = Math.max(0, s) * amp * 5;
  return { pelvis: [32, 0, 0], spine: [11 - lift * 0.5, 0, 0], chest: [11 - lift * 0.5, 0, 0], neck: [-8, 0, 0], head: [lift, 0, 0],
    shoulderL: [20, -4, -35], elbowL: [98, 0, 0], wristL: [0, 0, 0], shoulderR: [16, -4, -35], elbowR: [90, 0, 0], wristR: [0, 0, 0],
    hipL: [50, 6, 6], hipR: [50, 6, 6], kneeL: [40, 0, 0], kneeR: [40, 0, 0], ankleL: [8, 0, 0], ankleR: [8, 0, 0] };
}
const centre = {
  yaw: 0,                    // faces along the aim
  ball: [0, R, ZB],          // the ball, in the figure's frame
  side: [1, 0, 0],           // square the head to this (figure frame): the head then lies along the aim
  at(th, amp) {
    return { pelvis: [0, 0.83, -0.25], joints: centreJoints(th, amp), feet: { L: [0.21, 0, 0], R: [-0.21, 0, 0] },
      hands: { L: [0.012, ...onShaft(th, REACH).slice(1)], R: [-0.012, ...onShaft(th, REACH - 0.11).slice(1)] },
      tip: tipLocal(th), shaft: [0, PY, ZC] };
  },
};

// ---- putt: side-on, the stroke a shoulder rock with the arms and mallet swinging as one piece ----
// Written in the aim frame [along, up, across]: origin on the turf under the ball, along toward the target, across toward
// the striker (who stands on the left of the line seen from behind it, so the target is on their left).
export const PUTT = {
  across: 0.51,     // the ball line to the line of the ankles: the toes are about 0.30 m from the ball line
  feetAt: -0.09,    // the middle of the stance, along the line: the ball is 9 cm toward the target from it
  feet: 0.21,       // each ankle from the middle of the stance (0.42 m apart, about shoulder width)
  pelvis: [-0.03, 0.98, 0.58],   // hips a touch back of the heels
  lean: 12,         // the shaft leans this far from upright toward the striker, so the hands are inboard of the ball line
  gripL: 0.87,      // lead (left) hand, metres up the shaft from the middle of the head (the shaft is 0.9 m)
  gripR: 0.78,      // trail (right) hand, below it
  pivot: 1.2,       // height of the swing's centre (mid-chest, a little under the shoulders), so the hands' arc keeps them in reach
  rock: 0.72,       // how far the shoulders turn for each degree the mallet swings
};
const HX = -(R + HEAD_HALF);  // along: the middle of the head at contact, its face against the back of the ball
/** Swing a point of the address position (aim frame) through th about the centre of the stroke. */
function swing(p, th) {
  const c = Math.cos(rad(th)), s = Math.sin(rad(th)), a = p[0] - HX, u = p[1] - PUTT.pivot;
  return [HX + a * c - u * s, PUTT.pivot + a * s + u * c, p[2]];
}
const lean = rad(PUTT.lean), shaftAt = d => [HX, R + d * Math.cos(lean), d * Math.sin(lean)];
/** Aim frame to the figure's frame (the figure faces across the line toward it; its left is the target). */
const local = p => [p[0] - PUTT.feetAt, p[1], PUTT.across - p[2]];
const putt = {
  yaw: -90,
  ball: local([0, R, 0]),
  side: [0, 0, 1],
  at(th, amp, size) {
    const turn = PUTT.rock * th;   // backswing (th < 0): the shoulders turn toward the striker's right
    return { pelvis: local([PUTT.pelvis[0], PUTT.pelvis[1] * size, PUTT.pelvis[2]]),
      joints: { pelvis: [24, 0, 0], spine: [9, turn * 0.25, 0], chest: [9, turn * 0.75, 0], wristL: [-10, 0, 0], wristR: [-25, 0, 0] },
      feet: { L: [PUTT.feet, 0, 0], R: [-PUTT.feet, 0, 0] },
      grips: { L: local(swing(shaftAt(PUTT.gripL), th)), R: local(swing(shaftAt(PUTT.gripR), th)) },
      tip: local(swing(shaftAt(0), th)), shaft: local(swing(shaftAt(0.9), th)) };
  },
};

export const STANCES = { centre, putt };
/** Brad swings between his legs; every other player (and any player added later) putts side-on. */
export const stanceFor = look => (look === 'brad' ? 'centre' : 'putt');

/**
 * Pose the striker and the mallet for a stroke aimed at `aim` degrees (kit.js heading()) from the ball at (x, z).
 * h(x, z) is the turf height. amp is the stroke's power (0..1). Returns the points the pose was built to, in world space.
 */
export function poseStriker(fig, mallet, { x, z, aim, th, amp = 1, h = () => 0, kind = stanceFor(fig.look) }) {
  const S = STANCES[kind] || putt, yaw = aim + S.yaw, c = Math.cos(yaw * D2R), s = Math.sin(yaw * D2R);
  const ox = x - (S.ball[0] * c + S.ball[2] * s), oz = z - (-S.ball[0] * s + S.ball[2] * c), g = h(ox, oz);
  const k = S.at(th, clamp(amp, 0.3, 1), fig.size || 1);
  const W = stand(fig, { x: ox, z: oz, ground: g, yaw, pelvis: k.pelvis, joints: k.joints, feet: k.feet, hands: k.hands });
  // the putt's mallet and hands follow the turf under the ball, which can sit a little above or below the striker's feet
  const lift = k.grips ? h(x, z) - g : 0, Wb = p => W([p[0], p[1] + lift, p[2]]);
  const across = W(S.side).sub(W([0, 0, 0]));
  const tip = Wb(k.tip), shaft = Wb(k.shaft);
  aimMallet(mallet, tip, shaft, across);
  const grips = k.grips ? { L: Wb(k.grips.L), R: Wb(k.grips.R) } : { L: W(k.hands.L), R: W(k.hands.R) };
  if (k.grips) {
    // arms from the turned shoulders to the hands on the shaft, the elbows bent back toward the hips; eyes on the ball
    const fwd = W([0, 0, 1]).sub(W([0, 0, 0])), left = W([1, 0, 0]).sub(W([0, 0, 0]));
    for (const side of ['L', 'R']) fig.ik('arm', side, grips[side], left.clone().multiplyScalar(side === 'L' ? 0.35 : -0.35).addScaledVector(fwd, -0.8).add(V3(0, -0.2, 0)));
    fig.lookAt(V3(x, h(x, z) + R, z), 0.45);
    fig.root.updateMatrixWorld(true);
  }
  return { W, origin: { x: ox, z: oz, ground: g }, tip, shaft, grips, kind: S === centre ? 'centre' : 'putt' };
}
