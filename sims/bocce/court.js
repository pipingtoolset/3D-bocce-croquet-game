// The bocce court and the throw. A backyard court 50 ft long and 12 ft wide inside low boards, played from either end.
import { World } from '../common/world.js';
import { ft } from '../../lib/units.js';

export const COURT = { half: ft(6), len: ft(50), foul: ft(5), board: 0.16 };
export const R = 0.0535, PALLINO_R = 0.03, MASS = 0.92, PALLINO_MASS = 0.2;
export const DECEL = 1.4;          // rolling deceleration on the court's grass, m/s^2 (a modelling choice)
export const LOFT = 11;            // degrees above level at release
export const RELEASE_H = 0.3;      // the hand lets go this high, m
export const SPEED = { min: 1.8, max: 6.5 };  // release speed at the lightest and fullest swing, m/s

export function makeWorld() {
  return new World({ decel: DECEL, restitution: 0.82, bounce: 0.3,
    walls: { x0: -COURT.half, x1: COURT.half, z0: 0, z1: COURT.len, e: 0.25 } });
}
/** Release speed for a pull of 0..1. */
export const speedFor = power => SPEED.min + (SPEED.max - SPEED.min) * Math.min(1, Math.max(0, power));
/** dir: +1 throwing up the court from z = 0, -1 throwing back from the far end. Where the thrower's hand lets go. */
export function releasePoint(dir, aimDeg, side = 0) {
  const z0 = dir > 0 ? COURT.foul : COURT.len - COURT.foul, a = aimDeg * Math.PI / 180;
  return { x: side, z: z0, ux: Math.sin(a) * dir, uz: Math.cos(a) * dir };
}
/** Throw ball b: aim in degrees off the centre line (positive toward +x when dir is +1), power 0..1. */
export function throwBall(world, b, dir, aimDeg, power, side = 0) {
  const p = releasePoint(dir, aimDeg, side), v = speedFor(power), l = LOFT * Math.PI / 180;
  world.launch(b, p.x, p.z, RELEASE_H, v * Math.cos(l) * p.ux, v * Math.sin(l), v * Math.cos(l) * p.uz);
  return v;
}
/** How far a lone ball travels from the release point for a given pull (for the aim line). */
export function reach(power) {
  const w = makeWorld(); w.walls = null; const b = w.add('t', 0, 0, R, MASS);
  throwBall(w, b, 1, 0, power); w.settle(20);
  return b.z - COURT.foul;
}
/** A pallino is good when it stops past the centre line and at least 2 ft short of the far board. */
export function pallinoValid(pos, dir) {
  const along = dir > 0 ? pos.z : COURT.len - pos.z;
  return along >= COURT.len / 2 && along <= COURT.len - ft(2);
}
