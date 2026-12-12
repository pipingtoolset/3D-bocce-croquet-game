// The bocce court and the throw. A backyard court 50 ft long and 12 ft wide inside low boards, played from either end.
// It comes with two surfaces (SURFACES below): crushed oyster shell over packed clay (the inspiration court), and the
// beach club's thin artificial turf on poured concrete.
//
// The throw is an underhand release. Pull (power) sets how fast the hand is moving; how long the player holds before
// letting go (loft, 0..1) sets how high the arm swings through, which both raises the launch angle and, because a
// fuller swing is a faster one, the release speed. A low throw skims and rolls; a full lob (a "volo") flies most of the
// way and lands steeply, digging into the shell and losing most of its pace, so it stops close to where it lands and can
// pass over balls lying in front.
import { World, G } from '../common/world.js';
import { ft } from '../../lib/units.js';

export const COURT = { half: ft(6), len: ft(50), foul: ft(5), board: 0.16 };
export const R = 0.0535, PALLINO_R = 0.03, MASS = 0.92, PALLINO_MASS = 0.2;
export const DECEL = 1.4;          // rolling deceleration on packed shell, m/s^2 (a modelling choice, tuned to the court length)
export const LOFT = 11;            // degrees above level at release with no hold (a rolling throw)
export const LOFT_MAX = 52;        // degrees above level at a full hold (a high lob)
export const LOFT_SPEED = 0.55;    // a full-hold lob leaves the hand this much faster (the fuller arm swing)
export const RELEASE_H = 0.3;      // the hand lets go this high on a rolling throw, m
export const RELEASE_H_MAX = 0.95; // and this high on a full lob (the arm swings up past the hip)
export const SPEED = { min: 1.8, max: 7.3 };  // release speed at the lightest and fullest swing, m/s, with no loft
export const HOLD = { start: 0.45, full: 1.6 }; // seconds of holding: loft starts after the first, is full at the second
export const SHELL = { bounce: 0.16, land: 1.35 }; // a landing on shell: little rebound, and a steep landing kills most pace


// ---- the surfaces: what the ball meets when it comes down, as it runs, and at the edge of the court ----
// decel: rolling resistance, m/s^2. slide: sliding friction, m/s^2, for a ball that has just come down or been knocked on
// (it skids until it is down to 5/7 of its speed, then rolls; 0 = the surface grips at once). bounce: the share of the
// vertical speed a landing gives back. land: how much of its pace a steep landing costs. wall: the edge of the court
// (e: the share of the speed into it that comes back; keep: the share of the speed along it that survives a bank).
export const SURFACES = {
  // Crushed oyster shell on packed clay inside cedar boards. Loose and rough: a ball digs in where it lands and is rolling
  // at once, the roll dies quickly, and the boards soak up a bank.
  shell: { decel: DECEL, slide: 0, restitution: 0.82, bounce: SHELL.bounce, land: SHELL.land, wall: { e: 0.25, keep: 0.8 } },
  // 1/8 in low-pile artificial turf glued to poured concrete, inside a poured concrete kerb. Hard and even: the ball
  // rebounds off the slab and keeps its pace, skids on the short pile (0.35 g) before it grips, then rolls a long way;
  // the kerb gives a lively, true bank. Two things follow that the shell court does not have: a pull of 0.45 rolls a ball
  // past 31 ft and one of 0.5 into the far third, and a full pull thrown as a full lob hops the far kerb and is out
  // (kept on purpose: the flight guide shows it).
  turf: { decel: 0.59, slide: 0.35 * G, restitution: 0.82, bounce: 0.28, land: 0.57, wall: { e: 0.6, keep: 0.93 } },
};
/** The surface for a court id (an id that is not a court plays as the shell court). */
export const surfaceOf = court => (Object.hasOwn(SURFACES, court) ? SURFACES[court] : SURFACES.shell);

export function makeWorld(court = 'shell') {
  const s = surfaceOf(court);
  return new World({ decel: s.decel, slide: s.slide, restitution: s.restitution, bounce: s.bounce, land: s.land,
    walls: { x0: -COURT.half, x1: COURT.half, z0: 0, z1: COURT.len, e: s.wall.e, keep: s.wall.keep, h: COURT.board } });
}
const clamp01 = v => Math.min(1, Math.max(0, v || 0));
/** Loft 0..1 for a hold of t seconds (ease in, so a short hold barely lifts the ball). */
export const loftFor = t => { const u = clamp01((t - HOLD.start) / (HOLD.full - HOLD.start)); return u * u * (3 - 2 * u); };
/** Launch angle in degrees for a loft of 0..1. */
export const angleFor = loft => LOFT + (LOFT_MAX - LOFT) * clamp01(loft);
/** Release speed for a pull of 0..1 and a loft of 0..1. */
export const speedFor = (power, loft = 0) => (SPEED.min + (SPEED.max - SPEED.min) * clamp01(power)) * (1 + LOFT_SPEED * clamp01(loft));
/** Release height for a loft of 0..1. */
export const heightFor = loft => RELEASE_H + (RELEASE_H_MAX - RELEASE_H) * clamp01(loft);
/** dir: +1 throwing up the court from z = 0, -1 throwing back from the far end. Where the thrower's hand lets go. */
export function releasePoint(dir, aimDeg, side = 0) {
  const z0 = dir > 0 ? COURT.foul : COURT.len - COURT.foul, a = aimDeg * Math.PI / 180;
  return { x: side, z: z0, ux: Math.sin(a) * dir, uz: Math.cos(a) * dir };
}
/** Throw ball b: aim in degrees off the centre line (positive toward +x when dir is +1), power 0..1, loft 0..1. */
export function throwBall(world, b, dir, aimDeg, power, side = 0, loft = 0) {
  const p = releasePoint(dir, aimDeg, side), v = speedFor(power, loft), l = angleFor(loft) * Math.PI / 180;
  world.launch(b, p.x, p.z, heightFor(loft), v * Math.cos(l) * p.ux, v * Math.sin(l), v * Math.cos(l) * p.uz);
  return v;
}
/**
 * Where a lone throw goes, for the aim guide: points along the flight (every few hundredths of a second, until the ball
 * first lands), the landing spot, the spot where it stops skidding and starts to roll (grip: null on a surface with no
 * skid), the resting spot and the flight's peak height. Runs the same physics as the real throw on that court, with the
 * boards, but none of the other balls.
 */
export function forecast(dir, aimDeg, power, loft = 0, court = 'shell') {
  const w = makeWorld(court), b = w.add('f', 0, 0, R, MASS);
  throwBall(w, b, dir, aimDeg, power, 0, loft);
  const path = [{ x: b.x, y: b.y + R, z: b.z }]; let land = null, peak = b.y, n = 0;
  while (w.moving && w.time < 20) {
    w.step(); n++;
    if (!land) { peak = Math.max(peak, b.y); if (n % 6 === 0 || !b.air) path.push({ x: b.x, y: b.y + R, z: b.z }); }
    if (!land && w.events.some(e => e.type === 'land')) land = { x: b.x, z: b.z };
  }
  w.halt();
  const g = w.events.find(e => e.type === 'grip');
  return { path, land: land || { x: b.x, z: b.z }, grip: g ? { x: g.x, z: g.z } : null, rest: { x: b.x, z: b.z }, peak };
}
/** How far a lone ball travels from the release point for a given pull and loft on that court (no boards). */
export function reach(power, loft = 0, court = 'shell') {
  const w = makeWorld(court); w.walls = null; const b = w.add('t', 0, 0, R, MASS);
  throwBall(w, b, 1, 0, power, 0, loft); w.settle(20);
  return b.z - COURT.foul;
}
/** A pallino is good when it stops on the court, past the centre line and at least 2 ft short of the far board. */
export function pallinoValid(pos, dir) {
  const along = dir > 0 ? pos.z : COURT.len - pos.z;
  return !pos.out && Math.abs(pos.x) <= COURT.half && along >= COURT.len / 2 && along <= COURT.len - ft(2);
}
