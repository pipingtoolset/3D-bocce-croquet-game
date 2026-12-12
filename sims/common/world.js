// A small deterministic ball world shared by bocce and croquet: balls that fly, land, roll and collide on a lawn.
// Fixed time step, no randomness: the same stroke always gives the same result (so a match can be replayed or synced).
//
// Frame: x across, z along the court, y up. A ball's y is its height above the turf under it (0 = rolling).
// The lawn may be graded: height(x, z) returns { h, gx, gz } (height and slope); a rolling ball is pulled downhill.
//
// Two kinds of friction. A ball that is ROLLING loses pace slowly (rolling resistance: decel, plus drag in long grass).
// A ball that starts along the ground with no spin (struck by a mallet, knocked on by another ball, or thrown and just come
// down) first SLIDES: kinetic friction, several times stronger, slows it while it spins it up, until the surface speed of
// the ball matches the ground. For a solid sphere that happens at 5/7 of the speed the skid began with, whatever the
// friction; from there it rolls. The skid is off unless a surface asks for it (o.slide).

export const G = 9.81;
/** A solid sphere set sliding without spin is rolling cleanly once it has slowed to this share of its speed. */
export const GRIP = 5 / 7;

/** @typedef {{id:number|string,x:number,z:number,y:number,vx:number,vz:number,vy:number,r:number,m:number,air:boolean,moving:boolean,live:boolean,out:boolean,skid:number}} Ball
 * skid: the speed at which a sliding ball starts to roll (0 when it is rolling already) */

export class World {
  /**
   * @param {object} o
   * @param {number} o.decel            rolling deceleration on the grass, m/s^2
   * @param {number} [o.dt]             time step, s
   * @param {(x:number,z:number)=>{h:number,gx:number,gz:number}} [o.height]
   * @param {number} [o.slide]          sliding (kinetic) friction, m/s^2: a ball set moving without spin skids at this until
   *   it has slowed to 5/7 of the speed it started the skid with, then rolls. 0 or missing: every ball rolls from the start
   * @param {number} [o.drag]           extra rolling deceleration for each m/s of speed, 1/s (long grass bends more under a fast ball)
   * @param {{x0:number,x1:number,z0:number,z1:number,e:number,h?:number,keep?:number}|null} [o.walls]   boards round the court, h high
   *   (a ball flying over them leaves the court for good: it is marked out and the boards no longer touch it); e is the share of
   *   the speed INTO a board that comes back, keep the share of the speed ALONG it that survives the bank (0.8 unless given)
   * @param {{id:string,x:number,z:number,r:number,e:number,h?:number}[]} [o.posts] upright wires and stakes
   * @param {{id:string,x:number,z:number,nx:number,nz:number,half:number}[]} [o.gates] lines a ball can run through
   * @param {number} [o.restitution]    ball on ball
   * @param {number} [o.bounce]         share of vertical speed kept at a landing
   * @param {number} [o.land]           how much a landing ball digs in: the share of its along-ground speed lost is land * sin^2(descent angle)
   */
  constructor(o) {
    this.decel = o.decel; this.dt = o.dt || 1 / 240;
    this.slide = o.slide || 0; this.drag = o.drag || 0;
    this.height = o.height || (() => FLAT);
    this.walls = o.walls || null; this.posts = o.posts || []; this.gates = o.gates || [];
    this.restitution = o.restitution ?? 0.9; this.bounce = o.bounce ?? 0.3; this.land = o.land ?? 0.5;
    /** @type {Ball[]} */ this.balls = [];
    /** @type {object[]} */ this.events = [];
    this.time = 0;
  }
  /** @returns {Ball} */
  add(id, x, z, r, m = 1) {
    const b = { id, x, z, y: 0, vx: 0, vz: 0, vy: 0, r, m, air: false, moving: false, live: true, out: false, skid: 0 };
    this.balls.push(b); return b;
  }
  get(id) { return this.balls.find(b => b.id === id); }
  get moving() { return this.balls.some(b => b.live && (b.moving || b.air)); }
  /** Send a ball rolling along the turf. */
  strike(b, vx, vz) { b.vx = vx; b.vz = vz; b.vy = 0; b.air = false; b.moving = true; this.skid(b); }
  /** Send a ball through the air from height y. */
  launch(b, x, z, y, vx, vy, vz) { b.x = x; b.z = z; b.y = y; b.vx = vx; b.vy = vy; b.vz = vz; b.air = true; b.moving = true; b.skid = 0; }
  /** Ball b has just been set moving along the ground with no spin: it slides until it is down to 5/7 of this speed. */
  skid(b) { b.skid = this.slide > 0 ? GRIP * Math.hypot(b.vx, b.vz) : 0; }

  step() {
    const dt = this.dt, ev = this.events;
    for (const b of this.balls) {
      if (!b.live || !(b.moving || b.air)) continue;
      const px = b.x, pz = b.z;
      if (b.air) {
        b.vy -= G * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
        if (b.y <= 0 && b.vy < 0) {
          const vh = Math.hypot(b.vx, b.vz), a = Math.atan2(-b.vy, vh), keep = Math.max(0.1, 1 - this.land * Math.sin(a) ** 2);
          b.y = 0; b.vx *= keep; b.vz *= keep; b.vy = -this.bounce * b.vy;
          ev.push({ type: 'land', ball: b.id, t: this.time, x: b.x, z: b.z, angle: a * 180 / Math.PI, speed: Math.hypot(vh, b.vy / this.bounce) });
          if (b.vy < 0.7) { b.vy = 0; b.air = false; this.skid(b); }   // down for good: it meets the ground sliding
        }
      } else {
        const g = this.height(b.x, b.z), ax = -G * g.gx, az = -G * g.gz, v = Math.hypot(b.vx, b.vz), slope = Math.hypot(ax, az);
        let grip = b.skid > 0 && v < 0.02;
        if (v < 0.02) {
          if (slope <= this.decel * 0.9) { b.vx = b.vz = 0; b.skid = 0; b.moving = false; continue; }
          const k = (slope - this.decel) > 0 ? (slope - this.decel) / slope : 0.02; // creeps downhill only where the grade beats the grass
          b.vx += ax * k * dt; b.vz += az * k * dt;
        } else {
          // rolling resistance, or while the ball skids the sliding friction: that takes it down to the speed at which
          // it grips and no further, and the step in which it gets there is the end of the skid
          let f = this.decel + this.drag * v;
          if (b.skid) { f = Math.min(this.slide, Math.max(0, v - b.skid) / dt); grip = f < this.slide; }
          const nvx = b.vx + (ax - f * b.vx / v) * dt, nvz = b.vz + (az - f * b.vz / v) * dt;
          if (nvx * b.vx + nvz * b.vz <= 0 && slope <= this.decel * 0.9) { b.vx = b.vz = 0; b.skid = 0; b.moving = false; continue; }
          b.vx = nvx; b.vz = nvz;
        }
        b.x += b.vx * dt; b.z += b.vz * dt;
        if (grip) { b.skid = 0; ev.push({ type: 'grip', ball: b.id, x: b.x, z: b.z, t: this.time }); }
      }
      // gates: the centre of a rolling ball crossing the line between a wicket's wires
      if (!b.air) for (const gt of this.gates) {
        const d0 = (px - gt.x) * gt.nx + (pz - gt.z) * gt.nz, d1 = (b.x - gt.x) * gt.nx + (b.z - gt.z) * gt.nz;
        if ((d0 < 0) === (d1 < 0)) continue;
        const u = d0 / (d0 - d1), cx = px + (b.x - px) * u, cz = pz + (b.z - pz) * u;
        const lat = (cx - gt.x) * gt.nz - (cz - gt.z) * gt.nx;
        if (Math.abs(lat) < gt.half) ev.push({ type: 'gate', ball: b.id, gate: gt.id, dir: d1 > 0 ? 1 : -1, t: this.time });
      }
      // wires and stakes
      for (const p of this.posts) {
        if (p.h != null && b.y > p.h) continue;
        const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), min = b.r + p.r;
        if (d >= min || d === 0) continue;
        const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz;
        b.x = p.x + nx * min; b.z = p.z + nz * min;
        if (vn < 0) { b.vx -= (1 + p.e) * vn * nx; b.vz -= (1 + p.e) * vn * nz; ev.push({ type: 'post', ball: b.id, post: p.id, speed: -vn, t: this.time }); }
      }
      // boards
      const w = this.walls;
      if (w && !b.out && w.h != null && b.y > w.h && (b.x - b.r < w.x0 || b.x + b.r > w.x1 || b.z - b.r < w.z0 || b.z + b.r > w.z1)) {
        b.out = true; ev.push({ type: 'out', ball: b.id, t: this.time });   // over the boards
      }
      if (w && !b.out) {
        const keep = w.keep ?? 0.8;
        if (b.x - b.r < w.x0 && b.vx < 0) { b.x = w.x0 + b.r; b.vx *= -w.e; b.vz *= keep; ev.push({ type: 'wall', ball: b.id, side: 'x0', t: this.time }); }
        if (b.x + b.r > w.x1 && b.vx > 0) { b.x = w.x1 - b.r; b.vx *= -w.e; b.vz *= keep; ev.push({ type: 'wall', ball: b.id, side: 'x1', t: this.time }); }
        if (b.z - b.r < w.z0 && b.vz < 0) { b.z = w.z0 + b.r; b.vz *= -w.e; b.vx *= keep; ev.push({ type: 'wall', ball: b.id, side: 'z0', t: this.time }); }
        if (b.z + b.r > w.z1 && b.vz > 0) { b.z = w.z1 - b.r; b.vz *= -w.e; b.vx *= keep; ev.push({ type: 'wall', ball: b.id, side: 'z1', t: this.time }); }
      }
    }
    // ball on ball
    const n = this.balls.length;
    for (let i = 0; i < n; i++) {
      const a = this.balls[i]; if (!a.live) continue;
      for (let k = i + 1; k < n; k++) {
        const b = this.balls[k]; if (!b.live) continue;
        if (!(a.moving || a.air || b.moving || b.air)) continue;
        const dx = b.x - a.x, dz = b.z - a.z, dy = (b.y + b.r) - (a.y + a.r), min = a.r + b.r;
        const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        const ia = 1 / a.m, ib = 1 / b.m, push = (min - d) / (ia + ib);
        a.x -= nx * push * ia; a.z -= nz * push * ia; b.x += nx * push * ib; b.z += nz * push * ib;
        if (vn < 0) {
          const still = !(a.moving || a.air) ? a : !(b.moving || b.air) ? b : null;   // a ball knocked on from rest starts without spin
          const J = -(1 + this.restitution) * vn / (ia + ib);
          const sa = a.skid ? Math.hypot(a.vx, a.vz) : 0, sb = b.skid ? Math.hypot(b.vx, b.vz) : 0;   // the pace of a ball hit in mid-skid
          a.vx -= J * ia * nx; a.vz -= J * ia * nz; b.vx += J * ib * nx; b.vz += J * ib * nz;
          // a ball in the air meeting one on the ground: the ground takes the up-and-down part, so the flying ball
          // rebounds from it as from something fixed (and is lifted clear of it)
          if (a.air && !b.air) { a.vy += (1 + this.restitution) * vn * ny; a.y += Math.max(0, min - d) * Math.abs(ny); }
          else if (b.air && !a.air) { b.vy -= (1 + this.restitution) * vn * ny; b.y += Math.max(0, min - d) * Math.abs(ny); }
          else { if (a.air) a.vy -= J * ia * ny; if (b.air) b.vy += J * ib * ny; }
          a.moving = b.moving = true;
          if (still && this.slide > 0) this.skid(still);
          // a ball hit in mid-skid keeps the spin it has, so the speed at which it will grip moves by 5/7 of the pace
          // the hit gave it or took from it; one sent off faster than its skid began has had a fresh start, so it skids
          // from its new speed (a turn of its heading by the hit is not modelled; nor is the spin a rolling ball carries
          // through a hit: only a ball hit from rest or in mid-skid slides afterwards)
          if (sa) a.skid = reskid(a.skid, sa, Math.hypot(a.vx, a.vz));
          if (sb) b.skid = reskid(b.skid, sb, Math.hypot(b.vx, b.vz));
          ev.push({ type: 'hit', a: a.id, b: b.id, speed: -vn, t: this.time });
        }
      }
    }
    this.time += dt;
  }
  /** Step until every ball is at rest (or maxT seconds pass, when whatever still creeps is stopped). Returns the events. */
  settle(maxT = 30) {
    const end = this.time + maxT;
    while (this.moving && this.time < end) this.step();
    this.halt();
    return this.events;
  }
  halt() { for (const b of this.balls) { b.vx = b.vz = b.vy = 0; b.skid = 0; b.moving = false; if (b.air) { b.air = false; b.y = 0; } } }
}
const FLAT = { h: 0, gx: 0, gz: 0 };
/** The grip speed of a ball hit in mid-skid: it was skidding toward grip at speed was, and leaves the hit at now. */
const reskid = (grip, was, now) => (now * GRIP > grip ? GRIP * now : Math.max(0, grip + GRIP * (now - was)));

/**
 * How far a ball set moving at v0 along level ground travels before it stops, in closed form: the skid from v0 down to
 * 5/7 v0 at the sliding friction (if the surface has one), then the roll against decel + drag * v.
 * @param {number} v0
 * @param {{decel:number, slide?:number, drag?:number}} s
 */
export function rollout(v0, s) {
  const v = s.slide > 0 ? GRIP * v0 : v0, k = s.drag || 0, a = s.decel;
  const skid = s.slide > 0 ? (v0 * v0 - v * v) / (2 * s.slide) : 0;
  // the roll: v dv / (a + k v) integrated from 0 to v (the plain v^2 / 2a when there is no drag, or too little to matter)
  return skid + (k * v < 1e-6 * a ? v * v / (2 * a) : v / k - a / (k * k) * Math.log1p(k * v / a));
}

/** Wicket runs worth counting: a ball that crosses and rolls back out through the same wicket has not run it. */
export function netGateRuns(events) {
  const out = [];
  for (const e of events) {
    if (e.type !== 'gate') { out.push(e); continue; }
    let k = out.length - 1;
    while (k >= 0 && !(out[k].type === 'gate' && out[k].ball === e.ball && out[k].gate === e.gate)) k--;
    if (k >= 0 && out[k].dir === -e.dir) out.splice(k, 1); else out.push(e);
  }
  return out;
}
