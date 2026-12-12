// The bocce yard, after the inspiration court: two crushed-shell courts edged in cedar and dark pavers, string lights on
// cedar posts glowing at golden hour, a slatted cedar pergola with blue lounge sofas at the far end, loungers on the lawn,
// a fire pit behind the near end, a big shade tree, palms, a hedge and dry hills on the horizon. A wooden scoreboard
// beside the court shows the live score.
//
// The court the match is played on is the one at x = 0 (the physics walls in court.js); the second court is scenery.
import { THREE, grassTexture } from '../../lib/stage.js';
import { Batch, matte, box, at, tree, palm, hedge, grassTuft, StringLights, shellTexture, horizonRing, rng, vary, V3, lump, disposeTree } from '../../lib/scenery.js';
import { COURT } from './court.js';

/** Golden hour: the sun low beyond the far end, a peach sky, warm haze, the bulbs just starting to glow. */
export const MOOD = {
  sunOff: V3(15, 4.6, 19),
  sky: { top: 0x2d4a7e, mid: 0x93a3c8, horizon: 0xf1cba0, ground: 0x5e5a44, sun: { color: 0xffe2b0, size: 150 } },
  fog: [0xd8c4ae, 55, 260], exposure: 1.0,
  sun: [0xffcf98, 2.1], hemi: [0xb2bde2, 0x5a4a35, 0.92], rim: [0xffd2a0, 0.8],
};

const L = COURT.len, H = COURT.half;
const CEDAR = 0x9a6740, CEDAR_DK = 0x7a4f31, PAVER = 0x4f4c49, PAVER_LT = 0x5f5b57, CUSHION = 0x2f6fb4, WICKER = 0x6b5a48, STONE = 0x8c8478;
export const SECOND = -(2 * H + 1.3);   // the centre of the second court
/** Where the cedar light posts stand across the yard (the camera keeps out of them). */
export const POST_X = [H + 0.09 + 0.7, SECOND - H - 0.09 - 0.7];

export function buildYard(stage) {
  const g = new THREE.Group(); g.name = 'bocce-yard';
  const R = rng(41);
  // ---- ground ----
  { const t = grassTexture('#4f8a37', '#4a8433', 8, 0.07); t.repeat.set(40, 40);
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
    yard.rotation.x = -Math.PI / 2; yard.position.set(-2, -0.006, L / 2); yard.receiveShadow = true; g.add(yard); }
  // ---- the two courts ----
  const shell = shellTexture(); shell.repeat.set(1.6, 6.5);
  const shellM = new THREE.MeshStandardMaterial({ map: shell, roughness: 0.97 });
  const wood = new Batch(), near = new Batch(), dark = new Batch(), lines = new Batch();
  for (const cx of [0, SECOND]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, L), shellM); s.rotation.x = -Math.PI / 2; s.position.set(cx, 0.001, L / 2); s.receiveShadow = true; g.add(s);
    // cedar boards, their inner faces on the physics walls
    for (const sx of [-1, 1]) near.add(box(0.09, COURT.board, L + 0.18), at(cx + sx * (H + 0.045), COURT.board / 2, L / 2), vary(CEDAR, R, 0.04));
    for (const z of [-0.045, L + 0.045]) near.add(box(2 * H + 0.18, COURT.board, 0.09), at(cx, COURT.board / 2, z), vary(CEDAR, R, 0.04));
    // chalk lines: the foul lines at each end and the centre line
    for (const [z, w] of [[COURT.foul, 0.05], [L - COURT.foul, 0.05], [L / 2, 0.035]]) lines.add(box(2 * H, 0.002, w), at(cx, 0.004, z), 0xf3efe6);
  }
  // dark pavers round the outside of the boards, two rows (and a full walk between the courts)
  const paverRow = (x0, x1, z0, z1, along) => {
    const len = along === 'z' ? z1 - z0 : x1 - x0, n = Math.round(len / 0.34);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, w = len / n - 0.012;
      if (along === 'z') dark.add(box(x1 - x0 - 0.012, 0.05, w), at((x0 + x1) / 2, 0.02, z0 + t * len), vary(i % 3 ? PAVER : PAVER_LT, R, 0.06));
      else dark.add(box(w, 0.05, z1 - z0 - 0.012), at(x0 + t * len, 0.02, (z0 + z1) / 2), vary(i % 3 ? PAVER : PAVER_LT, R, 0.06));
    }
  };
  const ox = H + 0.09, xs = [[SECOND - ox - 0.44, SECOND - ox - 0.22], [SECOND - ox - 0.22, SECOND - ox], [ox, ox + 0.22], [ox + 0.22, ox + 0.44]];
  for (const [a, b] of xs) paverRow(a, b, -0.53, L + 0.53, 'z');
  for (let k = 0; k < 5; k++) { const a = SECOND + ox + k * 0.24; paverRow(a, a + 0.24, -0.53, L + 0.53, 'z'); }   // the walk between the courts
  for (const z of [-0.53, -0.31, L + 0.09, L + 0.31]) paverRow(SECOND - ox - 0.44, ox + 0.44, z, z + 0.22, 'x');
  // ---- string lights on cedar posts ----
  const PX = POST_X, PZ = [0.9, 5.4, 9.9, 14.4], TOP = 4.3;
  for (const x of PX) for (const z of PZ) {
    near.add(box(0.13, TOP + 0.1, 0.13), at(x, (TOP + 0.1) / 2, z), vary(CEDAR_DK, R, 0.05));
    near.add(box(0.36, 0.1, 0.36), at(x, 0.05, z), 0x6d6a66);   // a footing
  }
  const lights = new StringLights({ spacing: 0.7 });
  const P = (i, side) => V3(PX[side], TOP - 0.12, PZ[i]);
  for (let i = 0; i < PZ.length; i++) {
    lights.add(P(i, 0), P(i, 1), 0.55);                                    // straight across
    if (i < PZ.length - 1) {
      lights.add(P(i, 0), P(i + 1, 1), 0.65);                              // a zigzag over the courts
      lights.add(P(i, 0), P(i + 1, 0), 0.35); lights.add(P(i, 1), P(i + 1, 1), 0.35);   // along each side
    }
  }
  // two strands on to the pergola
  const PG = { z0: L + 5.6, z1: L + 8.4, x0: SECOND - 3.4, x1: 3.3, h: 2.95 };
  lights.add(P(PZ.length - 1, 0), V3(PG.x1 - 0.1, PG.h, PG.z0), 0.4); lights.add(P(PZ.length - 1, 1), V3(PG.x0 + 0.1, PG.h, PG.z0), 0.4);
  // and along the pergola's front beam
  lights.add(V3(PG.x0, PG.h - 0.05, PG.z0 - 0.08), V3(PG.x1, PG.h - 0.05, PG.z0 - 0.08), 0.18);
  // warm pools of light under the strands (no shadows: cheap on a phone)
  const pools = [];
  for (const [x, z] of [[SECOND / 2, 3.5], [SECOND / 2, 11.5], [(PG.x0 + PG.x1) / 2, PG.z0 + 1.2]]) {
    const p = new THREE.PointLight(0xffb86e, 14, 15, 1.7); p.position.set(x, 3.2, z); g.add(p); pools.push(p);
  }
  // ---- the pergola ----
  const fabric = new Batch(), leaves = new Batch(), trunks = new Batch(), stone = new Batch();
  dark.add(box(PG.x1 - PG.x0 + 0.4, 0.14, PG.z1 - PG.z0 + 0.4), at((PG.x0 + PG.x1) / 2, 0.07, (PG.z0 + PG.z1) / 2), 0x5d4a3a);   // the deck
  for (const x of [PG.x0, (PG.x0 + PG.x1) / 2, PG.x1]) for (const z of [PG.z0, PG.z1]) wood.add(box(0.16, PG.h, 0.16), at(x, PG.h / 2, z), vary(CEDAR, R, 0.04));
  for (const z of [PG.z0, PG.z1]) wood.add(box(PG.x1 - PG.x0 + 0.6, 0.22, 0.1), at((PG.x0 + PG.x1) / 2, PG.h - 0.05, z), CEDAR_DK);
  for (let x = PG.x0 - 0.2; x <= PG.x1 + 0.2; x += 0.42) wood.add(box(0.06, 0.16, PG.z1 - PG.z0 + 0.7), at(x, PG.h + 0.13, (PG.z0 + PG.z1) / 2), vary(CEDAR, R, 0.05));
  for (let y = 0.32; y < PG.h - 0.2; y += 0.2) wood.add(box(PG.x1 - PG.x0, 0.12, 0.04), at((PG.x0 + PG.x1) / 2, y, PG.z1), vary(CEDAR, R, 0.06));   // slatted back
  for (let z = PG.z0 + 0.3; z < PG.z1; z += 0.14) wood.add(box(0.03, PG.h - 0.4, 0.07), at(PG.x1 + 0.02, (PG.h - 0.2) / 2 + 0.2, z), vary(CEDAR, R, 0.06));   // a screen of fins at the side
  // two blue lounge sofas, wicker chairs, low tables, planters with small palms
  const sofa = (x, z, ry, seats = 3) => {
    const w = 0.72 * seats + 0.3, m = (px, py, pz) => at(x, 0, z, 0, ry).multiply(at(px, py, pz));
    dark.add(box(w, 0.32, 0.86), m(0, 0.3, 0), WICKER);
    dark.add(box(w, 0.5, 0.16), m(0, 0.62, -0.36), WICKER);
    for (const s of [-1, 1]) dark.add(box(0.16, 0.42, 0.86), m(s * (w / 2 - 0.08), 0.5, 0), WICKER);
    for (let i = 0; i < seats; i++) {
      const px = (i - (seats - 1) / 2) * 0.72;
      fabric.add(box(0.7, 0.14, 0.7), m(px, 0.53, 0.05), vary(CUSHION, R, 0.05));
      fabric.add(box(0.66, 0.46, 0.14), m(px, 0.85, -0.24).multiply(at(0, 0, 0, -0.15)), vary(CUSHION, R, 0.05));
    }
  };
  sofa(SECOND + 0.2, PG.z1 - 0.62, 0); sofa(-0.7, PG.z1 - 0.62, 0);
  sofa(PG.x0 + 0.62, (PG.z0 + PG.z1) / 2, Math.PI / 2, 1); sofa(PG.x1 - 0.62, (PG.z0 + PG.z1) / 2 + 0.3, -Math.PI / 2, 1);
  for (const x of [SECOND + 0.2, -0.7]) { dark.add(new THREE.CylinderGeometry(0.42, 0.38, 0.36, 18), at(x, 0.32, PG.z0 + 1.1), 0x3e342b); }
  for (const [x, z] of [[PG.x0 - 0.45, PG.z0 - 0.4], [PG.x1 + 0.45, PG.z0 - 0.4]]) {
    wood.add(box(0.62, 0.62, 0.62), at(x, 0.31, z), CEDAR_DK);
    palm({ trunk: trunks, leaves }, { x, z, y: 0.6, h: 1.3, lean: 0.05, seed: 7 + Math.round(x), frond: [0x4f7f34, 0x5c8c3b], size: 0.42 });
  }
  // ---- loungers on the lawn beside the court ----
  for (const [z, ry] of [[1.6, -1.9], [3.7, -1.75], [8.6, -1.85], [10.7, -1.7]]) {
    const x = ox + 2.25, m = (px, py, pz) => at(x, 0, z, 0, ry).multiply(at(px, py, pz));
    for (const s of [-1, 1]) near.add(box(0.04, 0.05, 1.9), m(s * 0.33, 0.3, 0), 0xb9b6b0);
    for (const [px, pz] of [[-0.33, -0.85], [0.33, -0.85], [-0.33, 0.85], [0.33, 0.85]]) near.add(box(0.04, 0.3, 0.04), m(px, 0.15, pz), 0xb9b6b0);
    fabric.add(box(0.62, 0.09, 1.2), m(0, 0.38, 0.3), vary(CUSHION, R, 0.05));
    fabric.add(box(0.62, 0.09, 0.78), m(0, 0.62, -0.58).multiply(at(0, 0, 0, 0.85)), vary(CUSHION, R, 0.05));
  }
  for (const z of [2.65, 9.65]) dark.add(new THREE.CylinderGeometry(0.24, 0.2, 0.42, 14), at(ox + 2.25, 0.21, z), 0x3e342b);
  // ---- the fire pit behind the near end ----
  const FP = { x: SECOND / 2, z: -6.2 };
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; stone.add(lump(300 + i, 0.15), at(FP.x + Math.cos(a) * 0.72, 0.17, FP.z + Math.sin(a) * 0.72, 0, -a, 0, 0.2, 0.17, 0.13), vary(STONE, R, 0.12), { flat: true }); }
  const embers = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a1c).multiplyScalar(1.6) }));
  embers.rotation.x = -Math.PI / 2; embers.position.set(FP.x, 0.2, FP.z); g.add(embers);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; dark.add(box(0.5, 0.08, 0.08), at(FP.x + Math.cos(a) * 0.3, 0.26, FP.z + Math.sin(a) * 0.3, 0, -a + 1.2, 0.15), 0x3b2a1e); }
  for (const a of [0.6, 1.9, 3.5, 4.9]) sofa(FP.x + Math.cos(a) * 2.1, FP.z + Math.sin(a) * 2.1, -a - Math.PI / 2, 1);
  // ---- the clubhouse behind the near end: cream stucco, a low tiled roof, windows lit warm, a hedge in front ----
  const lit = new Batch();
  { const C = { x0: SECOND - 4.5, x1: 4.2, z0: -17.5, z1: -12.6, h: 3.3 }, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2, w = C.x1 - C.x0, d = C.z1 - C.z0;
    stone.add(box(w, C.h, d), at(cx, C.h / 2, cz), 0xe6d8bf);
    stone.add(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.5, 1.6, 4, 1), at(cx, C.h + 0.8, cz, 0, Math.PI / 4, 0, 1, 1, d / w), 0x8a4b33);   // hipped tile roof
    stone.add(box(w + 0.5, 0.16, d + 0.5), at(cx, C.h + 0.02, cz), 0x6e3d2a);
    for (let x = C.x0 + 1; x < C.x1 - 0.6; x += 1.45) {
      const door = Math.abs(x - cx) < 0.7;
      lit.add(box(door ? 1.1 : 0.95, door ? 2.1 : 1.15, 0.05), at(x, door ? 1.05 : 1.55, C.z1 + 0.01), door ? 0xffc27a : 0xffb867);
      dark.add(box(door ? 1.25 : 1.1, 0.08, 0.1), at(x, door ? 2.15 : 2.17, C.z1 + 0.03), 0x4a3324);
    }
    // a strand along the eaves
    lights.add(V3(C.x0, C.h - 0.1, C.z1 + 0.35), V3(C.x1, C.h - 0.1, C.z1 + 0.35), 0.22);
    hedge({ leaves }, { x0: C.x0 - 1, z0: -10.2, x1: FP.x - 2.6, z1: -10.2, h: 1.05, seed: 33 });
    hedge({ leaves }, { x0: FP.x + 2.6, z0: -10.2, x1: C.x1 + 1, z1: -10.2, h: 1.05, seed: 34 }); }
  // ---- trees, palms, hedge ----
  const T = { trunk: trunks, leaves };
  tree(T, { x: ox + 8.5, z: L * 0.88, h: 9.5, r: 5.6, seed: 11 });
  tree(T, { x: ox + 7.5, z: -7.5, h: 8, r: 4.6, seed: 12 });
  tree(T, { x: SECOND - 9, z: L + 14, h: 8.5, r: 5, seed: 13, leaf: [0x41682d, 0x507a34, 0x395e28] });
  for (const [x, z, h, lean, dir, seed] of [[SECOND - 6.5, L + 3, 10, 0.12, 2.4, 21], [SECOND - 8.2, 6.5, 9, 0.16, 2, 22], [ox + 11, L + 11, 11.5, 0.1, -0.6, 23],
    [SECOND - 7, -4.5, 8.5, 0.18, 2.6, 24], [SECOND - 3.2, -11.2, 10.5, 0.1, 2.9, 28], [4.6, -11.6, 9.5, 0.12, -0.3, 29], [12, -14, 11, 0.1, 0.5, 30], [ox + 13, 3, 10, 0.12, -1.2, 25], [SECOND - 1, L + 13, 12, 0.08, 0.4, 26], [ox + 4.5, L + 15, 9.5, 0.14, 0.2, 27]]) palm(T, { x, z, h, lean, dir, seed });
  hedge({ leaves }, { x0: SECOND - 3.1, z0: -1.6, x1: SECOND - 3.1, z1: L + 4.6, h: 1.25, seed: 31 });
  hedge({ leaves }, { x0: PG.x1 + 1.2, z0: PG.z1 + 0.6, x1: PG.x0 - 1.2, z1: PG.z1 + 0.6, h: 1.6, w: 1.1, seed: 32 });
  const tufts = new Batch();
  for (let i = 0; i < 34; i++) grassTuft(tufts, { x: ox + 1.1 + R() * 0.6, z: -0.5 + i * 0.5, h: 0.45 + R() * 0.25, seed: 400 + i, color: 0xa3a066 });
  for (let i = 0; i < 18; i++) grassTuft(tufts, { x: SECOND - 3.9 - R() * 0.8, z: -1 + i * 1.05, h: 0.6, seed: 500 + i, color: 0x9a9a5c });
  lights.build(g);
  // ---- the horizon: dry hills, then a tree line and palms nearer ----
  horizonRing(g, { radius: 175, height: 46, y: -4, color: '#8f7d55', kinds: ['hills'], seed: 51 });
  horizonRing(g, { radius: 120, height: 26, y: -2, color: '#465a39', kinds: ['trees', 'palms'], seed: 52 });
  // ---- one mesh per material ----
  g.add(wood.build(matte(0.85)), near.build(matte(0.8), { cast: true }), dark.build(matte(0.8), { receive: true }), lines.build(matte(0.9)),
    fabric.build(matte(0.95), { cast: true }), leaves.build(matte(0.88)), trunks.build(matte(0.95)), stone.build(matte(0.95)), tufts.build(matte(0.9)),
    lit.build(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.5) })));
  // ---- the scoreboard ----
  const board = scoreboard(g, ox + 0.85, L / 2 + 0.6);
  return {
    group: g, pools, board,
    dispose() { disposeTree(g); },
  };
}

/** A wooden scoreboard on two posts beside the court; set() paints the live score on both faces. */
function scoreboard(g, x, z) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 });
  const W = 1.05, Hh = 0.66, y = 1.35, frame = new Batch();
  for (const s of [-1, 1]) frame.add(box(0.1, y + Hh / 2 + 0.25, 0.1), at(x, (y + Hh / 2 + 0.25) / 2, z + s * (W / 2 + 0.06)), CEDAR_DK);
  frame.add(box(0.08, Hh + 0.1, W + 0.1), at(x, y, z), CEDAR);
  frame.add(box(0.14, 0.12, W + 0.36), at(x, y + Hh / 2 + 0.25, z), CEDAR_DK);   // a little roof
  g.add(frame.build(matte(0.85), { cast: true }));
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), face); p.rotation.y = s * -Math.PI / 2; p.position.set(x + s * -0.045, y, z); g.add(p);
  }
  const draw = ({ names = ['', ''], colors = ['#d8261c', '#1d8a4a'], score = [0, 0], line = '' } = {}) => {
    const k = c.getContext('2d');
    k.fillStyle = '#20251f'; k.fillRect(0, 0, 512, 320);
    k.strokeStyle = 'rgba(255,255,255,0.12)'; k.lineWidth = 4; k.strokeRect(10, 10, 492, 300);
    for (let i = 0; i < 2; i++) {
      const yy = 70 + i * 120;
      k.fillStyle = colors[i]; k.beginPath(); k.arc(52, yy + 30, 22, 0, 6.29); k.fill();
      k.fillStyle = '#f4efe2'; k.font = '700 44px Archivo, sans-serif'; k.textBaseline = 'middle'; k.fillText(String(names[i]).slice(0, 10), 92, yy + 30);
      k.font = '800 92px Archivo, sans-serif'; k.textAlign = 'right'; k.fillText(String(score[i]), 482, yy + 34); k.textAlign = 'left';
    }
    k.fillStyle = 'rgba(244,239,226,0.65)'; k.font = '600 24px Archivo, sans-serif'; k.textAlign = 'center'; k.fillText(line, 256, 300); k.textAlign = 'left';
    t.needsUpdate = true;
  };
  draw();
  return { set: draw };
}
