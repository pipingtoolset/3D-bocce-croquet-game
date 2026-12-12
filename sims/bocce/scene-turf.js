// The beach club bocce yard: night by the ocean. Two short-pile turf courts set in pale poured concrete (a kerb round each,
// wide pavers, small warm lights let into the concrete), warm string lights criss-crossing on dark timber posts, sun loungers
// on the sand, a timber boardwalk, fire pits, cabanas with white curtains, tall palms, and a flat-roofed beach house with
// glass walls glowing warm beyond the far end. The ocean lies along the +x side (the player's left looking up the court)
// and wraps round both ends, with pale surf lines and the moon's light on the water. A timber scoreboard beside the court
// shows the live score.
//
// The court the match is played on is the one at x = 0 (the physics walls in court.js); the second court, on the ocean
// side, is scenery. Nearly everything is merged into a handful of meshes (Batch): the whole yard is about twenty.
import { THREE, grassTexture } from '../../lib/stage.js';
import { Batch, matte, box, at, palm, hedge, grassTuft, rock, StringLights, horizonRing, rng, vary, V3, disposeTree } from '../../lib/scenery.js';
import { COURT } from './court.js';

const L = COURT.len, H = COURT.half;
// The moon hangs low over the water, ahead and to the left of a player throwing up the court. Its light comes from the same
// compass direction but from higher up, so the shadows stay short enough to read the court by.
const MOON_AZ = 0.36, MOON_DIR = V3(Math.sin(MOON_AZ), 0.125, Math.cos(MOON_AZ)).normalize();

/** Night at the beach club: a navy sky and a low moon over the water, cool moonlight, warm light from the bulbs and the fires. */
export const MOOD = {
  sunOff: V3(Math.sin(MOON_AZ) * 20, 13.5, Math.cos(MOON_AZ) * 20),
  sky: { top: 0x02040c, mid: 0x050b1f, horizon: 0x111d40, ground: 0x070d1c, sun: { color: 0x8fa6e6, size: 110, dir: MOON_DIR } },
  fog: [0x0d1630, 50, 420], exposure: 1.08,
  sun: [0xb9c9ff, 1.25], hemi: [0x7388cc, 0x4a4036, 0.62], rim: [0xffc890, 0.9],
};

const KW = 0.28, KO = H + KW;                 // the kerb's width, and its outer face
export const SECOND = 2 * KO + 1.5;           // the centre of the second court (a 5 ft concrete walk between the two)
const PAVE = { x0: -KO - 1, x1: SECOND + KO + 0.6, z0: -1.6, z1: L + 1.6 };
/** Where the timber light posts stand, in the sand either side of the paving (the camera keeps out of them). */
export const POST_X = [PAVE.x0 - 0.45, PAVE.x1 + 0.45];

const TIMBER = 0x4b3322, TIMBER_LT = 0x8a5f3c, DECK = 0x6d4c34, CONC = 0xd8dde4, PAVER = 0xb4b9c0, CREAM = 0xece5d4, WHITE = 0xf6f3ec, DARK = 0x221e1b;
const SAND_Y = -0.02, SEA_Y = -0.1;
/** The shoreline: the club sits on a low point, so the water is closest beside the courts and wraps round both ends. */
const SHORE_K = 0.012, shoreX = z => 24 - SHORE_K * (z - L / 2) ** 2;
/** A colour pushed past white so the lens blooms it (bulbs, flames, lit glass). */
const glow = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

export function buildYard(stage) {
  const g = new THREE.Group(); g.name = 'bocce-yard-turf';
  const R = rng(73);
  // one mesh per kind of stuff: conc (concrete and paint), solid (timber and anything else hard), soft (cushions, canvas),
  // leaves, trunks, and lit (everything that glows)
  const conc = new Batch(), solid = new Batch(), soft = new Batch(), leaves = new Batch(), trunks = new Batch(), lit = new Batch();
  const T = { trunk: trunks, leaves };
  /** A block with its top at y. */
  const slab = (b, x0, x1, z0, z1, top, h, color) => b.add(box(x1 - x0, h, z1 - z0), at((x0 + x1) / 2, top - h / 2, (z0 + z1) / 2), color);

  // ---- sand and sea: two strips that meet along the shoreline ----
  { const sand = [], sea = []; let arc = 0, px = 0, pz = 0;
    for (let i = 0; i <= 58; i++) {
      const z = L / 2 - 232 + i * 8, x = shoreX(z), dx = -2 * SHORE_K * (z - L / 2), k = Math.hypot(1, dx), nx = 1 / k, nz = -dx / k;   // n: out to sea
      if (i) arc += Math.hypot(x - px, z - pz); px = x; pz = z;
      sand.push([[-700, SAND_Y, z, -100, z / 7], [x, SAND_Y, z, x / 7, z / 7]]);
      sea.push([[x - nx * 1.5, SEA_Y, z - nz * 1.5, arc / 48, 0], [x + nx * 34, SEA_Y, z + nz * 34, arc / 48, 0.55], [x + nx * 1500, SEA_Y, z + nz * 1500, arc / 48, 1]]);
    }
    const beach = new THREE.Mesh(strip(sand), new THREE.MeshStandardMaterial({ map: sandTexture(), roughness: 1, side: THREE.DoubleSide }));
    beach.receiveShadow = true; g.add(beach);
    // the water gives back a little of the sky's light on its own, so the surf lines stay pale under a dim moon
    const st = seaTexture();
    g.add(new THREE.Mesh(strip(sea), new THREE.MeshStandardMaterial({ map: st, roughness: 0.55, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.45, side: THREE.DoubleSide }))); }
  // the moon's light on the water: a streak of glitter lying toward the moon, kept in line with the camera every frame
  // (it lies between the sand and the sea, so the beach hides it where there is no water)
  const glitter = new THREE.Mesh(wedge(8, 620, 1.6, 34), new THREE.MeshBasicMaterial({ map: glitterTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glitter.rotation.y = MOON_AZ; glitter.renderOrder = 1; g.add(glitter);
  const follow = () => { const c = stage.camera.position; glitter.position.set(c.x, (SAND_Y + SEA_Y) / 2, c.z); };
  follow(); const unfollow = stage.onFrame(follow);

  // ---- the two courts: turf, a concrete kerb, painted lines ----
  { const t = grassTexture('#479c3a', '#419436', 16, 0.035);
    const turf = new THREE.Mesh(strip([0, SECOND].flatMap(cx => [[[cx - H, 0.001, 0, 0, 0], [cx + H, 0.001, 0, 0, 1]], [[cx - H, 0.001, L, L / (2 * H), 0], [cx + H, 0.001, L, L / (2 * H), 1]]]), true),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
    turf.receiveShadow = true; g.add(turf); }
  for (const cx of [0, SECOND]) {
    // the kerb in poured lengths, its inner faces on the physics walls and its flat top at the height a ball must clear
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) conc.add(box(KW, COURT.board, (L + 2 * KW) / 6), at(cx + s * (H + KW / 2), COURT.board / 2, -KW + (i + 0.5) * (L + 2 * KW) / 6), vary(CONC, R, 0.035));
    for (const z of [-KW / 2, L + KW / 2]) conc.add(box(2 * H, COURT.board, KW), at(cx, COURT.board / 2, z), vary(CONC, R, 0.035));
    // white paint: the foul lines at each end and the centre line
    for (const [z, w] of [[COURT.foul, 0.05], [L - COURT.foul, 0.05], [L / 2, 0.04]]) conc.add(box(2 * H, 0.002, w), at(cx, 0.004, z), 0xffffff);
    // small warm lights let into the kerb: along the inside and the outside of each long run
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const z = 1.27 + i * 2.54;
      lit.add(box(0.012, 0.03, 0.16), at(cx + s * (H - 0.003), 0.1, z), glow(0xffd9a0, 2.2));
      lit.add(box(0.012, 0.03, 0.16), at(cx + s * (KO + 0.003), 0.1, z + 1.27), glow(0xffd9a0, 2.2));
    }
  }
  // wide concrete pavers round the courts and down the walk between them, with a light set into every third one of the walk
  const pave = (x0, x1, z0, z1, n) => { for (let i = 0; i < n; i++) slab(conc, x0 + 0.006, x1 - 0.006, z0 + (z1 - z0) * i / n + 0.006, z0 + (z1 - z0) * (i + 1) / n - 0.006, 0.04, 0.07, vary(PAVER, R, 0.07)); };
  pave(PAVE.x0, -KO, PAVE.z0, PAVE.z1, 15); pave(SECOND + KO, PAVE.x1, PAVE.z0, PAVE.z1, 15);
  pave(KO, KO + 0.75, PAVE.z0, PAVE.z1, 15); pave(KO + 0.75, SECOND - KO, PAVE.z0, PAVE.z1, 15);
  for (const cx of [0, SECOND]) { pave(cx - KO, cx + KO, PAVE.z0, -KW, 1); pave(cx - KO, cx + KO, L + KW, PAVE.z1, 1); }
  for (let i = 0; i < 6; i++) lit.add(box(0.1, 0.006, 0.1), at(KO + 0.75, 0.043, 0.2 + i * 2.97), glow(0xffd9a0, 2));
  // a step down to the sand at each end of the paving
  for (const z of [PAVE.z0 - 0.2, PAVE.z1 + 0.2]) slab(conc, PAVE.x0 + 0.4, PAVE.x1 - 0.4, z - 0.2, z + 0.2, 0.0, 0.1, vary(CONC, R, 0.03));

  // ---- string lights on dark timber posts ----
  const PZ = [0.6, 5.3, 10, 14.7], TOP = 4.5;
  for (const x of POST_X) for (const z of PZ) {
    solid.add(box(0.16, TOP, 0.16), at(x, TOP / 2, z), vary(TIMBER, R, 0.06));
    conc.add(box(0.42, 0.14, 0.42), at(x, 0.05, z), PAVER);   // a footing
  }
  const lights = new StringLights({ spacing: 0.72, glow: 2.9 });
  const P = (i, side) => V3(POST_X[side], TOP - 0.1, PZ[i]);
  for (let i = 0; i < PZ.length; i++) {
    lights.add(P(i, 0), P(i, 1), 0.6);                                     // straight across (the lowest bulb hangs 3.7 m up)
    if (i < PZ.length - 1) {
      lights.add(i % 2 ? P(i, 1) : P(i, 0), i % 2 ? P(i + 1, 0) : P(i + 1, 1), 0.62);   // a zigzag over the courts
      lights.add(P(i, 0), P(i + 1, 0), 0.3); lights.add(P(i, 1), P(i + 1, 1), 0.3);   // along each side
    }
  }

  // ---- furniture ----
  const lounger = (x, z, ry, y = 0) => {
    const m = (px, py, pz) => at(x, y, z, 0, ry).multiply(at(px, py, pz));
    for (const s of [-1, 1]) solid.add(box(0.07, 0.09, 2), m(s * 0.34, 0.27, 0), TIMBER_LT);
    for (const [px, pz] of [[-0.34, -0.88], [0.34, -0.88], [-0.34, 0.88], [0.34, 0.88]]) solid.add(box(0.07, 0.24, 0.07), m(px, 0.12, pz), TIMBER_LT);
    soft.add(box(0.7, 0.13, 1.28), m(0, 0.36, 0.34), vary(CREAM, R, 0.03));
    soft.add(box(0.7, 0.13, 0.8), m(0, 0.6, -0.6).multiply(at(0, 0, 0, 0.85)), vary(CREAM, R, 0.03));
  };
  const chair = (x, z, ry, y = 0, w = 0.86) => {
    const m = (px, py, pz) => at(x, y, z, 0, ry).multiply(at(px, py, pz));
    solid.add(box(w, 0.1, 0.8), m(0, 0.25, 0), TIMBER_LT);
    for (const s of [-1, 1]) { solid.add(box(0.09, 0.56, 0.8), m(s * (w / 2 - 0.045), 0.28, 0), TIMBER_LT); solid.add(box(0.11, 0.05, 0.84), m(s * (w / 2 - 0.045), 0.58, 0), TIMBER_LT); }
    solid.add(box(w, 0.42, 0.08), m(0, 0.5, -0.36), TIMBER_LT);
    soft.add(box(w - 0.2, 0.16, 0.64), m(0, 0.38, 0.03), vary(CREAM, R, 0.03));
    soft.add(box(w - 0.2, 0.42, 0.15), m(0, 0.62, -0.25).multiply(at(0, 0, 0, -0.14)), vary(CREAM, R, 0.03));
  };
  const table = (x, z, r = 0.24, h = 0.4, y = 0) => solid.add(new THREE.CylinderGeometry(r, r * 0.9, h, 14), at(x, y + h / 2, z), TIMBER);
  const umbrella = (x, z, seed) => {
    solid.add(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 6), at(x, 1.25, z), TIMBER);
    soft.add(new THREE.ConeGeometry(1.7, 0.55, 8), at(x, 2.55, z, 0, seed), vary(CREAM, R, 0.04), { flat: true });
  };
  /** A fire pit: a poured concrete bowl, embers, and a flame the lens blooms. */
  const firePit = (x, z) => {
    conc.add(new THREE.CylinderGeometry(0.85, 0.74, 0.42, 22), at(x, 0.21, z), CONC);
    solid.add(new THREE.CylinderGeometry(0.66, 0.66, 0.02, 22), at(x, 0.425, z), 0x191513);
    lit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 16), at(x, 0.44, z), glow(0xff6a1c, 1.5));
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283 + R(), d = i < 3 ? 0.08 : 0.2 + R() * 0.16, h = i < 3 ? 0.62 + R() * 0.25 : 0.28 + R() * 0.26;
      lit.add(new THREE.ConeGeometry(i < 3 ? 0.14 : 0.1, h, 6), at(x + Math.cos(a) * d, 0.44 + h / 2, z + Math.sin(a) * d, (R() - 0.5) * 0.25, 0, (R() - 0.5) * 0.25), i < 3 ? glow(0xffc24a, 2.4) : glow(0xff7a22, 2));
    }
    for (const a of [0.5, 1.75, 3.1, 4.4, 5.6]) solid.add(box(0.5, 0.07, 0.08), at(x + Math.cos(a) * 0.25, 0.47, z + Math.sin(a) * 0.25, 0, -a + 1.1, 0.2), 0x2c1d14);
  };
  /** A cabana: four timber posts, a white canvas top, curtains tied back at each post and a daybed inside. */
  const cabana = (x, z, ry) => {
    const m = (px, py, pz, rx = 0, yy = 0) => at(x, 0, z, 0, ry).multiply(at(px, py, pz, rx, yy)), w = 1.6, hh = 2.7;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      solid.add(box(0.13, hh, 0.13), m(sx * w, hh / 2, sz * w), TIMBER);
      soft.add(new THREE.CylinderGeometry(0.24, 0.1, 1.15, 8), m(sx * (w - 0.16), hh - 0.72, sz * (w - 0.16)), vary(WHITE, R, 0.03));
      soft.add(new THREE.CylinderGeometry(0.1, 0.22, 1.25, 8), m(sx * (w - 0.16), hh - 1.92, sz * (w - 0.16)), vary(WHITE, R, 0.03));
    }
    for (const s of [-1, 1]) { solid.add(box(2 * w + 0.3, 0.14, 0.1), m(0, hh - 0.02, s * w), TIMBER); solid.add(box(0.1, 0.14, 2 * w + 0.3), m(s * w, hh - 0.02, 0), TIMBER); }
    soft.add(box(2 * w + 0.36, 0.05, 2 * w + 0.36), m(0, hh + 0.08, 0), WHITE);
    soft.add(box(2 * w - 0.5, hh - 0.5, 0.04), m(0, hh / 2 + 0.2, -w + 0.05), vary(WHITE, R, 0.03));   // the back curtain, drawn
    solid.add(box(1.9, 0.26, 2.1), m(0, 0.13, -0.3), TIMBER_LT);
    soft.add(box(1.8, 0.16, 2), m(0, 0.34, -0.3), CREAM);
    for (const s of [-1, 1]) soft.add(box(0.7, 0.2, 0.4), m(s * 0.45, 0.5, -1.05, -0.5), vary(WHITE, R, 0.03));
    lit.add(box(0.14, 0.2, 0.14), m(1.15, 0.12, 0.9), glow(0xffc27a, 1.9));   // a lantern on the sand
    solid.add(box(0.18, 0.03, 0.18), m(1.15, 0.24, 0.9), DARK);
  };

  // loungers on the sand beside the court, feet toward the play, a small table between each pair
  for (const [z, tilt] of [[1.5, 0.06], [3.5, -0.05], [8, 0.04], [10, -0.07]]) lounger(-5.75, z, Math.PI / 2 + tilt);
  table(-5.4, 2.5); table(-5.4, 9);
  // ---- the boardwalk: beside the loungers up to the house terrace, and across beyond the far end to the fire ----
  const BW = { x0: -11.4, x1: -8.1, z0: -6, z1: L + 4.6 };
  for (let z = BW.z0; z < BW.z1 - 0.1; z += 0.2) slab(solid, BW.x0, BW.x1, z + 0.008, z + 0.192, 0.07, 0.07, vary(DECK, R, 0.09));
  for (let x = BW.x1; x < 7.5; x += 0.2) slab(solid, x + 0.008, x + 0.192, L + 2.75, L + 4.6, 0.07, 0.07, vary(DECK, R, 0.09));
  // low path lights along the boardwalk
  for (let z = BW.z0 + 1; z < BW.z1; z += 3.6) for (const x of [BW.x1 + 0.2, BW.x0 - 0.2]) {
    solid.add(box(0.09, 0.5, 0.09), at(x, 0.25, z), DARK); lit.add(box(0.1, 0.07, 0.1), at(x, 0.5, z), glow(0xffd9a0, 2.2));
  }
  // ---- beyond the far end: a fire pit ringed with armchairs ----
  const F1 = { x: 2.6, z: L + 9.4 }, F2 = { x: -0.6, z: -10.2 };
  firePit(F1.x, F1.z); firePit(F2.x, F2.z);
  for (const a of [0.35, 1.5, 2.75, 3.95, 5.2]) chair(F1.x + Math.cos(a) * 2.1, F1.z + Math.sin(a) * 2.1, Math.PI * 1.5 - a);
  for (const a of [0.9, 2.2, 3.6, 5.4]) chair(F2.x + Math.cos(a) * 2.1, F2.z + Math.sin(a) * 2.1, Math.PI * 1.5 - a);
  table(F1.x + 2.9, F1.z + 0.3); table(F2.x - 2.9, F2.z - 0.2);
  // ---- beyond the near end and along the beach: cabanas, loungers under umbrellas ----
  cabana(-6.4, -12.6, 0.25); cabana(6.6, -13.6, -0.3); cabana(14.2, 5.2, -Math.PI / 2 - 0.15);
  for (const [x, z, ry, seed] of [[15.5, -5.5, -1.75, 1], [13.6, L + 3.2, -1.4, 2], [9.5, L + 15.5, -0.9, 3], [14.5, -17, -2.1, 4]]) {
    umbrella(x, z, seed);
    for (const s of [-1, 1]) lounger(x + Math.cos(ry) * 0.9 * s, z - Math.sin(ry) * 0.9 * s, ry + s * 0.05);
  }

  // ---- the beach house beyond the far end: flat roofs, timber cladding, glass walls glowing warm, a dining terrace ----
  { const X0 = -21, X1 = -7, Z0 = L + 10.5, Z1 = L + 19, TZ = L + 5.6, FL = 0.45, WH = 3.3, CE = FL + WH, GX = X0 + 3.5, RZ = Z0 + 4.5;
    const warm = k => glow(0xffab5e, k * 0.8);
    slab(conc, X0 - 0.3, X1 + 0.3, TZ, Z1, FL - 0.05, FL + 0.1, CONC);                         // the plinth
    for (let z = TZ; z < Z0 - 0.1; z += 0.2) slab(solid, X0 - 0.3, X1 + 0.3, z + 0.008, z + 0.192, FL, 0.05, vary(DECK, R, 0.09));   // the terrace deck
    for (let k = 0; k < 2; k++) slab(conc, -12.2, X1 + 0.3, TZ - 0.4 * (k + 1), TZ - 0.4 * k, FL - 0.15 * (k + 1), 0.15, vary(CONC, R, 0.03));   // steps down to the boardwalk
    for (let k = 0; k < 2; k++) slab(conc, X1 + 0.3 + 0.4 * k, X1 + 0.7 + 0.4 * k, TZ + 0.6, Z0 - 0.6, FL - 0.15 * (k + 1), 0.15, vary(CONC, R, 0.03));   // and to the sand
    // the lit room behind the glass: back wall and side wall in bands (brightest under the ceiling), floor and ceiling
    for (const [y0, y1, k] of [[FL, FL + 1.1, 0.75], [FL + 1.1, FL + 2.4, 1.05], [FL + 2.4, CE, 1.45]]) {
      lit.add(box(X1 - GX, y1 - y0, 0.05), at((GX + X1) / 2, (y0 + y1) / 2, RZ), warm(k));
      lit.add(box(0.05, y1 - y0, RZ - Z0), at(GX, (y0 + y1) / 2, (Z0 + RZ) / 2), warm(k * 0.9));
    }
    lit.add(box(X1 - GX, 0.04, RZ - Z0), at((GX + X1) / 2, FL + 0.02, (Z0 + RZ) / 2), warm(0.5));
    lit.add(box(X1 - GX, 0.04, RZ - Z0), at((GX + X1) / 2, CE - 0.02, (Z0 + RZ) / 2), warm(1.25));
    // what stands in the room, seen against the light: a sofa, a kitchen island, shelves, three hanging lamps
    solid.add(box(2.6, 0.75, 0.95), at(-10, FL + 0.38, Z0 + 1.6), 0x3a2c22); solid.add(box(2.6, 0.5, 0.25), at(-10, FL + 0.95, Z0 + 2), 0x3a2c22);
    solid.add(box(2.8, 0.95, 0.9), at(-14.6, FL + 0.48, Z0 + 2.8), 0x2f2620); solid.add(box(0.4, 2.2, 1.6), at(GX + 0.3, FL + 1.1, Z0 + 3.4), 0x33271f);
    for (const x of [-15.4, -14.6, -13.8]) { lit.add(new THREE.SphereGeometry(0.13, 8, 6), at(x, CE - 0.95, Z0 + 2.8), warm(2.6)); solid.add(box(0.015, 0.85, 0.015), at(x, CE - 0.45, Z0 + 2.8), DARK); }
    // the glass walls' frames
    for (let i = 0; i <= 6; i++) solid.add(box(0.08, WH, 0.08), at(GX + (X1 - GX) * i / 6, FL + WH / 2, Z0), DARK);
    for (let i = 1; i <= 3; i++) solid.add(box(0.08, WH, 0.08), at(X1, FL + WH / 2, Z0 + (RZ - Z0) * i / 3), DARK);
    solid.add(box(X1 - GX, 0.16, 0.1), at((GX + X1) / 2, CE - 0.08, Z0), DARK); solid.add(box(0.1, 0.16, RZ - Z0), at(X1, CE - 0.08, (Z0 + RZ) / 2), DARK);
    // the rest of the ground floor and the upper room, clad in timber battens
    slab(solid, X0, X1, RZ + 0.05, Z1, CE, WH, TIMBER); slab(solid, X0, GX, Z0, RZ + 0.05, CE, WH, TIMBER);
    for (let x = X0 + 0.1; x < GX; x += 0.22) solid.add(box(0.12, WH, 0.06), at(x, FL + WH / 2, Z0 - 0.03), vary(TIMBER_LT, R, 0.12));
    for (let z = RZ + 0.15; z < Z1; z += 0.22) solid.add(box(0.06, WH, 0.12), at(X1 + 0.03, FL + WH / 2, z), vary(TIMBER_LT, R, 0.12));
    const UZ = Z0 + 1.5, UX = X0 + 7.5, UH = 2.6, UY = CE + 0.28;
    slab(solid, X0, UX, UZ, Z1, UY + UH, UH, TIMBER);
    for (let x = X0 + 0.1; x < UX; x += 0.22) if (x < X0 + 1.1 || x > X0 + 6.4) solid.add(box(0.12, UH, 0.06), at(x, UY + UH / 2, UZ - 0.03), vary(TIMBER_LT, R, 0.12));
    for (let z = UZ + 0.1; z < Z1; z += 0.22) solid.add(box(0.06, UH, 0.12), at(UX + 0.03, UY + UH / 2, z), vary(TIMBER_LT, R, 0.12));
    lit.add(box(5.3, 1.5, 0.05), at(X0 + 3.75, UY + 1.35, UZ - 0.04), warm(1.15)); lit.add(box(5.3, 0.45, 0.05), at(X0 + 3.75, UY + 0.38, UZ - 0.04), warm(0.8));
    for (let i = 0; i <= 3; i++) solid.add(box(0.07, 2, 0.07), at(X0 + 1.1 + 5.3 * i / 3, UY + 1.15, UZ - 0.07), DARK);
    // flat roofs with a deep overhang; the lower one runs out over the terrace on timber posts, with lights in its soffit
    slab(solid, X0 - 0.6, X1 + 1, TZ - 0.3, Z1 + 0.4, CE + 0.28, 0.28, DARK); slab(solid, X0 - 0.5, UX + 0.6, UZ - 0.7, Z1 + 0.4, UY + UH + 0.24, 0.24, DARK);
    slab(solid, X0 - 0.5, X1 + 0.9, TZ - 0.2, Z0, CE + 0.002, 0.04, TIMBER_LT);
    for (const x of [X0, -16.3, -11.7, X1]) solid.add(box(0.16, WH, 0.16), at(x, FL + WH / 2, TZ + 0.1), TIMBER);
    for (const x of [-19, -15.5, -12, -8.5]) for (const z of [TZ + 1.2, TZ + 3.4]) lit.add(box(0.16, 0.03, 0.16), at(x, CE - 0.045, z), warm(2.6));
    for (const x of [X0 + 0.9, X0 + 2.6]) lit.add(box(0.12, 0.3, 0.06), at(x, FL + 1.9, Z0 - 0.09), warm(2.4));   // wall lights on the cladding
    // the dining terrace: a long table with candles and chairs, and two armchairs
    const TX = -12.6, TZc = TZ + 2.4;
    solid.add(box(3, 0.07, 1.05), at(TX, FL + 0.75, TZc), TIMBER_LT);
    for (const sx of [-1, 1]) solid.add(box(0.1, 0.72, 0.8), at(TX + sx * 1.25, FL + 0.36, TZc), TIMBER);
    for (let i = 0; i < 3; i++) { lit.add(box(0.05, 0.1, 0.05), at(TX - 0.9 + i * 0.9, FL + 0.84, TZc), glow(0xffc86a, 2.6));
      for (const s of [-1, 1]) { solid.add(box(0.46, 0.45, 0.46), at(TX - 1 + i, FL + 0.225, TZc + s * 0.85), TIMBER); soft.add(box(0.44, 0.07, 0.44), at(TX - 1 + i, FL + 0.48, TZc + s * 0.85), CREAM);
        solid.add(box(0.46, 0.5, 0.06), at(TX - 1 + i, FL + 0.7, TZc + s * 1.08), TIMBER); } }
    chair(-18.6, TZ + 1.5, 0.5, FL); chair(-17.2, TZ + 3.4, 2.6, FL); table(-17.9, TZ + 2.5, 0.3, 0.4, FL);
    lights.add(V3(X0 - 0.4, CE - 0.12, TZ - 0.1), V3(X1 + 0.8, CE - 0.12, TZ - 0.1), 0.2);   // a strand along the terrace eave
    lights.add(P(PZ.length - 1, 0), V3(X1 + 0.8, CE - 0.1, TZ - 0.1), 0.5);                  // and one from the last post to the house
    hedge({ leaves }, { x0: X1 + 1.6, z0: Z0 + 0.5, x1: X1 + 1.6, z1: Z1, h: 1.1, seed: 61 });
  }

  // ---- warm pools of light: over the court, by each fire and under the terrace roof (no shadows: cheap on a phone) ----
  const pools = [];
  for (const [x, y, z, hex, power, reach] of [[1.4, 3.5, L * 0.3, 0xffc27e, 20, 17], [1.4, 3.5, L * 0.74, 0xffc27e, 20, 17], [F1.x, 1.3, F1.z, 0xff9448, 16, 12], [F2.x, 1.3, F2.z, 0xff9448, 16, 12]]) {
    const p = new THREE.PointLight(hex, power, reach, 1.6); p.position.set(x, y, z); g.add(p); pools.push(p);
  }

  // ---- palms, shrubs, beach grass, rocks ----
  for (const [x, z, h, lean, dir, seed] of [[11.6, 1.2, 9.5, 0.14, 1.2, 21], [12.6, 10.4, 10.5, 0.12, 0.6, 22], [10.8, L + 5.2, 9, 0.16, 1.9, 23], [6.6, L + 14.5, 11, 0.1, 0.4, 24],
    [-2.4, L + 15.5, 10, 0.14, -0.5, 25], [-4.6, L + 9.2, 8.5, 0.12, 2.4, 26], [17.5, -9, 10, 0.16, 1.4, 27], [-7.6, -8.2, 9.5, 0.13, 2.9, 28], [9.4, -9.4, 10.5, 0.12, 0.2, 29],
    [2.2, -18, 11, 0.1, -0.3, 30], [-13.4, -2.5, 10, 0.12, -1.6, 31], [-13.2, 8.6, 11.5, 0.1, -1.2, 32], [-12.8, L + 1.5, 9.5, 0.15, -2, 33], [-23.5, L + 8, 11, 0.1, 0.5, 34], [15.5, L + 12, 9, 0.18, 1.2, 35], [-16, -12, 10.5, 0.12, 2, 36]]) {
    palm(T, { x, z, h, lean, dir, seed, frond: [0x4f8236, 0x5f9240, 0x467430] });
    lit.add(box(0.12, 0.05, 0.12), at(x + 0.45, 0.03, z + 0.2), glow(0xffd9a0, 2));   // a light at its foot
  }
  hedge({ leaves }, { x0: PAVE.x1 + 1.1, z0: -1.4, x1: PAVE.x1 + 1.1, z1: L + 1.4, h: 0.95, w: 1, seed: 41, leaf: [0x3d6a30, 0x4a7a36, 0x35602a] });
  hedge({ leaves }, { x0: BW.x0 - 0.9, z0: -5, x1: BW.x0 - 0.9, z1: L + 2, h: 1.2, w: 1.1, seed: 42 });
  hedge({ leaves }, { x0: -4, z0: L + 6, x1: -6.4, z1: L + 8.6, h: 0.8, seed: 43 }); hedge({ leaves }, { x0: 6.5, z0: L + 6.2, x1: 9.5, z1: L + 7.4, h: 0.8, seed: 44 });
  for (let i = 0; i < 18; i++) grassTuft(leaves, { x: PAVE.x0 - 0.5 - R() * 1, z: -2 + i * 1.1 + R() * 0.4, h: 0.3 + R() * 0.25, seed: 400 + i, color: 0xa9b274 });
  for (let i = 0; i < 16; i++) grassTuft(leaves, { x: BW.x1 + 0.3 + R() * 0.5, z: -5 + i * 1.5 + R(), h: 0.5 + R() * 0.3, seed: 440 + i, color: 0xb0b87c });
  for (let i = 0; i < 22; i++) grassTuft(leaves, { x: -6 + R() * 16, z: (i % 2 ? L + 5.2 + R() * 1.6 : -3.2 - R() * 3), h: 0.5 + R() * 0.4, seed: 470 + i, color: 0xa9b274 });
  for (let i = 0; i < 18; i++) grassTuft(leaves, { x: PAVE.x1 + 2 + R() * 3.5, z: -3 + i * 1.3, h: 0.5 + R() * 0.4, seed: 500 + i, color: 0xb0b87c });
  for (const [x, z, s, seed] of [[-4.4, L + 6.6, 0.5, 5], [-5.2, L + 7.3, 0.36, 6], [7.4, L + 6.4, 0.45, 7], [PAVE.x1 + 2.4, -2.6, 0.5, 8], [-3.9, -3.4, 0.4, 9], [11.5, L + 9, 0.6, 10]]) rock(conc, { x, y: s * 0.3, z, s, seed, color: 0x9d9486 });

  lights.build(g);
  // ---- the sky: stars, the moon, and the dark shore (palms, trees) on the land side ----
  g.add(stars(R));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(20, 28), new THREE.MeshBasicMaterial({ color: glow(0xf3f1e4, 1.7), fog: false }));
  moon.position.copy(MOON_DIR).multiplyScalar(1500); moon.lookAt(0, 0, 0); g.add(moon);
  { const ring = horizonRing(g, { radius: 170, height: 34, y: -7.5, color: '#0a1122', kinds: ['trees', 'palms'], seed: 57 });
    ring.geometry.dispose(); ring.geometry = new THREE.CylinderGeometry(170, 170, 34, 40, 1, true, Math.PI * 1.17, Math.PI * 0.66);   // only where there is land
    ring.material.map.repeat.x = 0.33; }
  // a scatter of far lights along that shore
  for (let i = 0; i < 46; i++) { const a = Math.PI * (1.2 + 0.6 * R()), d = 110 + R() * 50; lit.add(box(0.7, 0.5, 0.7), at(Math.sin(a) * d, 0.8 + R() * 5, L / 2 + Math.cos(a) * d), glow(R() < 0.7 ? 0xffc27a : 0xcfe0ff, 1.6)); }

  // ---- the scoreboard, in the row of light posts beside the court (between two posts, clear of the cameras) ----
  const board = scoreboard(g, solid, POST_X[0], L / 2);
  // ---- one mesh per material ----
  // the concrete gets a faint cool fill of its own, so it stays pale grey (not tan) under the warm lamps and in the moon shadow
  g.add(conc.build(matte(0.9, { emissive: 0x262b33 }), { cast: true, receive: true }), solid.build(matte(0.82), { cast: true, receive: true }), soft.build(matte(0.95), { cast: true }),
    leaves.build(matte(0.88)), trunks.build(matte(0.95)), lit.build(new THREE.MeshBasicMaterial({ color: 0xffffff })));
  return {
    group: g, pools, board,
    dispose() { unfollow(); disposeTree(g); },
  };
}

/** A flat sheet through rows of points [x, y, z, u, v] (each row the same length), facing up. `pairs`: every two rows are their own sheet. */
function strip(rows, pairs = false) {
  const n = rows[0].length, pos = [], uv = [], nrm = [], idx = [];
  for (const r of rows) for (const [x, y, z, u, v] of r) { pos.push(x, y, z); uv.push(u, v); nrm.push(0, 1, 0); }
  for (let i = 0; i < rows.length - 1; i += pairs ? 2 : 1) for (let k = 0; k < n - 1; k++) {
    const a = i * n + k, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
/** A flat wedge lying along +z from z0 to z1, w0 wide at the near end and w1 at the far end (the moon's path on the water). */
function wedge(z0, z1, w0, w1) {
  return strip([[[-w0 / 2, 0, z0, 0, 0], [w0 / 2, 0, z0, 1, 0]], [[-w1 / 2, 0, z1, 0, 1], [w1 / 2, 0, z1, 1, 1]]]);
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return /** @type {[HTMLCanvasElement, CanvasRenderingContext2D]} */ ([c, c.getContext('2d')]); }
function tex(c, wrapT = THREE.RepeatWrapping) { const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapT; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
/** Beach sand: pale, with soft drifts, wind ripples, footprints and grain. One tile covers 7 m. */
function sandTexture() {
  const N = 512, [c, g] = canvas(N, N), R = rng(81);
  g.fillStyle = '#cfbe9c'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) { const x = R() * N, y = R() * N, r = 30 + R() * 80, d = R() < 0.5;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, d ? 'rgba(110,88,58,0.16)' : 'rgba(255,246,226,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } }
  for (let i = 0; i < 46; i++) { const y = R() * N, ph = R() * 6.28, k = 1 + Math.floor(R() * 3), a = 3 + R() * 5;   // wind ripples (whole waves across the tile, so it repeats cleanly)
    g.strokeStyle = `rgba(96,76,50,${0.05 + R() * 0.07})`; g.lineWidth = 1 + R() * 2; g.beginPath();
    for (let x = 0; x <= N; x += 8) g.lineTo(x, y + Math.sin(ph + x / N * 6.283 * k) * a); g.stroke(); }
  for (let i = 0; i < 150; i++) { const x = R() * N, y = R() * N, r = 3 + R() * 5; g.fillStyle = `rgba(84,66,44,${0.1 + R() * 0.12})`; g.beginPath(); g.ellipse(x, y, r, r * 0.65, R() * 3, 0, 6.29); g.fill();
    g.fillStyle = 'rgba(255,248,230,0.12)'; g.beginPath(); g.ellipse(x + 1.5, y + 1.5, r, r * 0.65, 0, 0, 6.29); g.fill(); }
  for (let i = 0; i < 6000; i++) { g.fillStyle = R() < 0.5 ? `rgba(255,250,236,${R() * 0.3})` : `rgba(90,72,50,${R() * 0.28})`; g.fillRect(R() * N, R() * N, 1 + R(), 1 + R()); }
  return tex(c);
}
/**
 * The sea, drawn once: along the tile is along the shore (it repeats), up the tile is out to sea. The bottom half is the
 * surf (foam at the water's edge, then lines of breaking waves, about 110 ft of it); the top half is open water with faint
 * crests, stretched to the horizon.
 */
function seaTexture() {
  const N = 512, [c, g] = canvas(N, N), R = rng(82), Y = v => N * (1 - v);
  const gr = g.createLinearGradient(0, 0, 0, N);
  gr.addColorStop(0, '#070f22'); gr.addColorStop(0.45, '#0a1933'); gr.addColorStop(0.9, '#0f2742'); gr.addColorStop(0.975, '#1d425a'); gr.addColorStop(0.992, '#a9c6d2'); gr.addColorStop(1, '#eef4f6');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) { const y = R() * Y(0.55), x = R() * N, w = 30 + R() * 140; g.fillStyle = `rgba(150,180,225,${0.05 + R() * 0.12})`; for (const ox of [-N, 0]) g.fillRect(x + ox, y, w, 1 + R()); }
  for (const [v, thick, al, k] of [[0.06, 5, 1, 2], [0.2, 6, 0.95, 3], [0.36, 5, 0.8, 2], [0.5, 3, 0.5, 4]]) {
    const ph = R() * 6.28, ph2 = R() * 6.28;
    for (let x = 0; x < N; x++) {
      const u = x / N * 6.283, y = Y(v) + Math.sin(ph + u * k) * 9 + Math.sin(ph2 + u * (k + 3)) * 4, a = al * (0.55 + 0.45 * Math.sin(ph2 + u * (k + 2))), t = thick * (0.6 + 0.4 * Math.sin(ph + u * 5));
      g.fillStyle = `rgba(226,238,250,${a})`; g.fillRect(x, y, 1, t);
      const tail = g.createLinearGradient(0, y + t, 0, y + t + 12); tail.addColorStop(0, `rgba(190,215,232,${a * 0.3})`); tail.addColorStop(1, 'rgba(190,215,232,0)'); g.fillStyle = tail; g.fillRect(x, y + t, 1, 12);
    }
  }
  return tex(c, THREE.ClampToEdgeWrapping);
}
/** The moon's path on the water: broken bright dashes, thickest down the middle, fading out at both ends and both edges. */
function glitterTexture() {
  const W = 64, Hh = 256, [c, g] = canvas(W, Hh), R = rng(83);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 520; i++) {
    const y = R() * Hh, v = 1 - y / Hh, x = W / 2 + (R() + R() + R() - 1.5) * W * 0.36, w = 3 + R() * 10;
    const far = Math.min(1, v / 0.12) * Math.min(1, (1 - v) / 0.1);
    g.fillStyle = `rgba(200,216,255,${(0.35 + R() * 0.65) * far})`; g.fillRect(x - w / 2, y, w, 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** The stars: one set of points far overhead, a few of them bright. */
function stars(R) {
  const n = 800, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, y = 0.04 + R() * 0.96, r = Math.sqrt(1 - y * y), k = 0.5 + R() * R() * 2.4, tint = R();
    pos.set([Math.cos(a) * r * 1800, y * 1800, Math.sin(a) * r * 1800], i * 3);
    col.set([k * (tint < 0.2 ? 1 : 0.86), k * 0.92, k * (tint < 0.2 ? 0.8 : 1)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  p.frustumCulled = false; return p;
}

/** A dark timber scoreboard on two posts beside the court, its lit faces looking down the court to each end; set() paints the live score on both. */
function scoreboard(g, frame, x, z) {
  const [c] = canvas(512, 320);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.85 });
  const W = 1.05, Hh = 0.66, y = 1.35;
  for (const s of [-1, 1]) frame.add(box(0.1, y + Hh / 2 + 0.25, 0.1), at(x + s * (W / 2 + 0.06), (y + Hh / 2 + 0.25) / 2, z), TIMBER);
  frame.add(box(W + 0.1, Hh + 0.1, 0.08), at(x, y, z), 0x3a281b);
  frame.add(box(W + 0.4, 0.08, 0.2), at(x, y + Hh / 2 + 0.25, z), DARK);   // a little flat roof, like the house's
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), face); p.rotation.y = s > 0 ? 0 : Math.PI; p.position.set(x, y, z + s * 0.045); g.add(p);
  }
  const draw = ({ names = ['', ''], colors = ['#d8261c', '#1d8a4a'], score = [0, 0], line = '' } = {}) => {
    const k = c.getContext('2d');
    const bg = k.createLinearGradient(0, 0, 0, 320); bg.addColorStop(0, '#4a2f1a'); bg.addColorStop(1, '#2a1a10');
    k.fillStyle = bg; k.fillRect(0, 0, 512, 320);
    k.strokeStyle = 'rgba(255,206,140,0.45)'; k.lineWidth = 4; k.strokeRect(10, 10, 492, 300);
    for (let i = 0; i < 2; i++) {
      const yy = 70 + i * 120;
      k.fillStyle = colors[i]; k.beginPath(); k.arc(52, yy + 30, 22, 0, 6.29); k.fill();
      k.strokeStyle = '#fff3dc'; k.lineWidth = 3; k.stroke();
      k.fillStyle = '#fff0d6'; k.font = '700 44px Archivo, sans-serif'; k.textBaseline = 'middle'; k.fillText(String(names[i]).slice(0, 10), 92, yy + 30);
      k.font = '800 92px Archivo, sans-serif'; k.textAlign = 'right'; k.fillText(String(score[i]), 482, yy + 34); k.textAlign = 'left';
    }
    k.fillStyle = 'rgba(255,224,178,0.8)'; k.font = '600 24px Archivo, sans-serif'; k.textAlign = 'center'; k.fillText(line, 256, 300); k.textAlign = 'left';
    t.needsUpdate = true;
  };
  draw();
  return { set: draw };
}
