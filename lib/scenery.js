// Scenery kit for the two games: the yard around the court or lawn, built from code, no image files.
//
// Phones draw a scene fastest when it is a few big meshes rather than hundreds of small ones, so almost everything
// here goes into a Batch: pieces of geometry, each with its own colour, merged into one mesh per material. Repeats that
// must stay separate (the light bulbs) use one InstancedMesh. All randomness is seeded, so every phone in a match sees
// the same yard.
import { THREE } from './stage.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Seeded random numbers in [0, 1). */
export function rng(seed) {
  let a = seed | 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
/** A placement: position, rotation (radians, XYZ order unless given) and scale. */
export function at(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, order = 'XYZ') {
  return new THREE.Matrix4().compose(V3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), V3(sx, sy, sz));
}

/** Pieces merged into one mesh: add(geometry, placement, colour), then build(material). */
export class Batch {
  constructor() { this.pos = []; this.nrm = []; this.col = []; this.count = 0; }
  /** @param {THREE.BufferGeometry} geo @param {THREE.Matrix4} m @param {number|THREE.Color} color */
  add(geo, m, color, { flat = false } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    if (flat || !g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.pos.push(p); this.nrm.push(n);
    const cc = new Float32Array(p.length); for (let i = 0; i < cc.length; i += 3) { cc[i] = c.r; cc[i + 1] = c.g; cc[i + 2] = c.b; }
    this.col.push(cc); this.count += p.length / 3; g.dispose();
    return this;
  }
  /** @param {THREE.Material} material */
  build(material, { cast = false, receive = false } = {}) {
    const join = list => { const out = new Float32Array(this.count * 3); let o = 0; for (const a of list) { out.set(a, o); o += a.length; } return out; };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(join(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(join(this.nrm), 3));
    g.setAttribute('color', new THREE.BufferAttribute(join(this.col), 3));
    g.computeBoundingSphere();
    material.vertexColors = true;
    const m = new THREE.Mesh(g, material); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false;
    this.pos = this.nrm = this.col = []; return m;
  }
}
/** A matte material for batches (the colours come from the pieces). */
export const matte = (rough = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0, ...extra });

// ---------- shapes ----------
const BOX = new THREE.BoxGeometry(1, 1, 1);
export const box = (w, h, d) => BOX.clone().scale(w, h, d);
/** A lumpy round shape (a rock, a clump of leaves): an icosahedron pushed in and out smoothly, the same on every load. */
export function lump(seed, amount = 0.25, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, r = rng(seed);
  const k = [0, 1, 2].map(() => [r() * 6.28, 1.3 + r() * 2.2, r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let d = 0; for (const [ph, f, a, b, c] of k) d += Math.sin(ph + f * (a * x + b * y + c * z));
    const s = 1 + amount * d / 3; p.setXYZ(i, x * s, y * s, z * s);
  }
  g.computeVertexNormals(); return g;
}
/** Shade a colour lighter or darker by up to `amt` (seeded). */
export const vary = (hex, r, amt = 0.08) => { const c = new THREE.Color(hex), k = 1 + (r() * 2 - 1) * amt; return c.multiplyScalar(k); };

// ---------- plants ----------
/**
 * A broad shade tree: a forked trunk and a crown of leaf clumps.
 * @param {{trunk: Batch, leaves: Batch}} b
 */
export function tree(b, { x, z, y = 0, h = 7, r = 4, seed = 1, bark = 0x5b4636, leaf = [0x3f6a2f, 0x4f7d36, 0x5f8c3c, 0x365e2a] }) {
  const R = rng(seed), th = h * 0.55, w = 0.16 + r * 0.035;
  b.trunk.add(new THREE.CylinderGeometry(w * 0.7, w, th, 10), at(x, y + th / 2, z), vary(bark, R));
  const forks = 3 + Math.floor(R() * 2);
  for (let i = 0; i < forks; i++) {
    const a = i / forks * Math.PI * 2 + R(), tilt = 0.45 + R() * 0.35, len = h * 0.38;
    const g = new THREE.CylinderGeometry(w * 0.35, w * 0.6, len, 8).translate(0, len / 2, 0);
    b.trunk.add(g, at(x, y + th - 0.2, z, Math.cos(a) * tilt, 0, Math.sin(a) * tilt), vary(bark, R));
  }
  const n = 10 + Math.floor(r * 2);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r * 0.75, s = r * (0.34 + R() * 0.24);
    const cy = y + th + h * 0.12 + (R() - 0.3) * h * 0.32 - d * 0.18;
    b.leaves.add(lump(seed * 31 + i, 0.32), at(x + Math.cos(a) * d, cy, z + Math.sin(a) * d, R(), R(), R(), s, s * 0.78, s), vary(leaf[i % leaf.length], R, 0.1), { flat: true });
  }
}
/** A palm: a leaning ringed trunk and a head of drooping fronds. */
export function palm(b, { x, z, y = 0, h = 9, lean = 0.12, dir = 0, seed = 2, bark = 0x8a7458, frond = [0x4e7a33, 0x5e8a3a, 0x46702d], size = 1 }) {
  const R = rng(seed), seg = 9; let px = x, py = y, pz = z;
  for (let i = 0; i < seg; i++) {
    const len = h / seg, t = (i + 0.5) / seg, bend = lean * t * t;
    const dx = Math.sin(dir) * bend * len * 3, dz = Math.cos(dir) * bend * len * 3;
    const g = new THREE.CylinderGeometry(0.15 - 0.05 * t, 0.17 - 0.05 * t, len * 1.02, 9);
    b.trunk.add(g, at(px + dx / 2, py + len / 2, pz + dz / 2, Math.cos(dir) * bend * 1.6, 0, -Math.sin(dir) * bend * 1.6), vary(i % 2 ? bark : 0x766148, R, 0.05));
    px += dx; py += len; pz += dz;
  }
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + R() * 0.4, droop = 0.35 + R() * 0.5, L = (1.9 + R() * 0.9) * size;
    for (const [k, s, dd] of [[0, 1, 0], [1, 0.8, 0.6]]) {   // the inner half rises, the outer half hangs
      const g = new THREE.SphereGeometry(1, 8, 4).scale(0.32 * s * size, 0.03, L * 0.5);
      const off = (k ? L * 0.92 : L * 0.45), tilt = droop * (k ? 1.9 : 0.4) - 0.25 + dd * 0.2;
      const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(0, 0, 0);
      const offset = V3(0, -Math.sin(tilt) * off * 0.8 + (k ? -0.25 : 0.05) * size, Math.cos(tilt) * off).applyAxisAngle(V3(0, 1, 0), a);
      m.premultiply(new THREE.Matrix4().makeTranslation(px + offset.x, py + offset.y, pz + offset.z));
      b.leaves.add(g, m, vary(frond[i % frond.length], R, 0.1));
    }
  }
}
/** A clipped hedge or a shrub border: a row of leaf clumps. */
export function hedge(b, { x0, z0, x1, z1, h = 1.3, w = 0.9, seed = 3, leaf = [0x335a28, 0x3e6a2e, 0x2f5224] }) {
  const R = rng(seed), L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(L / (w * 0.7)));
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = w * (0.62 + R() * 0.15);
    b.leaves.add(lump(seed * 17 + i, 0.18), at(x0 + (x1 - x0) * t, h * 0.52, z0 + (z1 - z0) * t, R(), R(), R(), s, h * 0.58, s), vary(leaf[i % leaf.length], R), { flat: true });
  }
}
/** Ornamental grass: a fountain of thin blades. */
export function grassTuft(b, { x, z, y = 0, h = 0.6, seed = 4, color = 0x8c9a55 }) {
  const R = rng(seed), blades = 9;
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2, lean = 0.2 + R() * 0.5, hh = h * (0.6 + R() * 0.5);
    const g = new THREE.ConeGeometry(0.018, hh, 3).translate(0, hh / 2, 0);
    b.add(g, at(x, y, z, Math.cos(a) * lean, 0, Math.sin(a) * lean), vary(color, R, 0.14));
  }
}
/** A boulder. */
export function rock(b, { x, y, z, s = 0.6, seed = 5, color = 0xa89780 }) {
  const R = rng(seed);
  b.add(lump(seed, 0.28, 1), at(x, y, z, R() * 0.4, R() * 6.3, R() * 0.4, s * (1.1 + R() * 0.5), s * (0.55 + R() * 0.3), s * (0.9 + R() * 0.4)), vary(color, R, 0.14), { flat: true });
}

// ---------- string lights ----------
/** Bulbs along hanging strands. add(from, to, sag) for each strand, then build() once. */
export class StringLights {
  constructor({ spacing = 0.85, color = 0xffc983, glow = 2.6 } = {}) { this.spacing = spacing; this.color = color; this.glow = glow; this.bulbs = []; this.wire = new Batch(); }
  add(a, b, sag = 0.45) {
    const pts = [], n = Math.max(2, Math.round(a.distanceTo(b) / this.spacing));
    for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
    const curve = new THREE.CatmullRomCurve3(pts);
    this.wire.add(new THREE.TubeGeometry(curve, n * 3, 0.007, 4, false), new THREE.Matrix4(), 0x1d1a17);
    for (let i = 1; i < n; i++) this.bulbs.push(pts[i].clone().add(V3(0, -0.07, 0)));
    return this;
  }
  build(group) {
    group.add(this.wire.build(matte(0.6)));
    const c = new THREE.Color(this.color).multiplyScalar(this.glow);
    const m = new THREE.MeshBasicMaterial({ color: c });
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 7, 5).scale(1, 1.3, 1), m, this.bulbs.length);
    const sock = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0x1d1a17, roughness: 0.5 }), this.bulbs.length);
    this.bulbs.forEach((p, i) => { bulbs.setMatrixAt(i, at(p.x, p.y, p.z)); sock.setMatrixAt(i, at(p.x, p.y + 0.06, p.z)); });
    bulbs.frustumCulled = sock.frustumCulled = false;
    group.add(bulbs, sock);
    this.mesh = bulbs; return bulbs;
  }
}

// ---------- textures ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = [1, 1]) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
/** Crushed oyster shell over clay: warm sand with flecks of white shell and darker grit. */
export function shellTexture(seed = 7) {
  const N = 512, [c, g] = canvas(N, N), R = rng(seed);
  g.fillStyle = '#d6c3a0'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) { const x = R() * N, y = R() * N, r = 20 + R() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r), d = R() < 0.5;
    gr.addColorStop(0, d ? 'rgba(120,96,64,0.12)' : 'rgba(255,248,232,0.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 5200; i++) { const x = R() * N, y = R() * N, s = 0.6 + R() * 1.8, t = R();
    g.fillStyle = t < 0.45 ? `rgba(250,246,236,${0.5 + R() * 0.5})` : t < 0.8 ? `rgba(140,118,86,${0.35 + R() * 0.4})` : `rgba(96,84,70,${0.4 + R() * 0.4})`;
    g.fillRect(x, y, s, s * (0.6 + R())); }
  return tex(c);
}
/** Lap siding: horizontal boards with a shadow line under each. */
export function sidingTexture(hex = '#5f6f86', seed = 8) {
  const N = 256, [c, g] = canvas(N, N), R = rng(seed), rows = 16, h = N / rows;
  for (let i = 0; i < rows; i++) {
    g.fillStyle = hex; g.fillRect(0, i * h, N, h);
    const gr = g.createLinearGradient(0, i * h, 0, (i + 1) * h); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.8, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = gr; g.fillRect(0, i * h, N, h);
    for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(0,0,0,${R() * 0.04})`; g.fillRect(R() * N, i * h, 20 + R() * 60, h); }
  }
  return tex(c);
}
/** Roof shingles: staggered tabs. */
export function shingleTexture(hex = '#3b3d42', seed = 9) {
  const N = 256, [c, g] = canvas(N, N), R = rng(seed), rows = 12, h = N / rows;
  g.fillStyle = hex; g.fillRect(0, 0, N, N);
  for (let i = 0; i < rows; i++) for (let x = (i % 2) * 16 - 16; x < N; x += 32) {
    g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${R() * 0.09})`; g.fillRect(x + 1, i * h + 1, 30, h - 2);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, i * h + h - 2, 32, 2); g.fillRect(x, i * h, 1, h);
  }
  return tex(c);
}
/**
 * A far-off skyline painted on the inside of a ring round the yard: hills, a tree line, palms or rooftops, softened by the
 * fog so it sits between the yard and the sky.
 */
export function horizonRing(group, { radius = 140, height = 30, y = -2, color = '#3f5a3a', kinds = ['trees'], seed = 10, opacity = 1 }) {
  const W = 2048, H = 256, [c, g] = canvas(W, H), R = rng(seed);
  g.fillStyle = color;
  for (const kind of kinds) {
    if (kind === 'hills') {
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.55 - 0.16 * Math.sin(x / W * 6.28 * 2 + 1) - 0.08 * Math.sin(x / W * 6.28 * 5 + 2)));
      g.lineTo(W, H); g.fill();
    }
    if (kind === 'trees') for (let i = 0; i < 260; i++) { const x = R() * W, r = 14 + R() * 30, yb = H * (0.68 + R() * 0.12); g.beginPath(); g.ellipse(x, yb - r * 0.6, r, r * (0.9 + R() * 0.5), 0, 0, 6.29); g.fill(); g.fillRect(x - r * 0.7, yb - r * 0.4, r * 1.4, H); }
    if (kind === 'palms') for (let i = 0; i < 26; i++) { const x = R() * W, top = H * (0.18 + R() * 0.25), lean = (R() - 0.5) * 30;
      g.fillRect(x, top, 4, H - top); g.beginPath(); g.moveTo(x, top); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; g.lineTo(x + Math.cos(a) * 34 + lean * 0.2, top + Math.sin(a) * 12 + 8); g.lineTo(x, top); } g.fill(); }
    if (kind === 'roofs') for (let x = 0; x < W;) { const w = 70 + R() * 120, h = H * (0.16 + R() * 0.14), base = H * 0.72; g.beginPath(); g.moveTo(x, base); g.lineTo(x, base - h); g.lineTo(x + w / 2, base - h - 28 - R() * 22); g.lineTo(x + w, base - h); g.lineTo(x + w, base); g.fill(); x += w + R() * 120; }
  }
  g.fillRect(0, H * 0.78, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 72, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity, side: THREE.BackSide, depthWrite: false }));
  m.position.y = y + height / 2; m.renderOrder = -1; group.add(m); return m;
}

/** Free a group's geometries, materials and textures (scenery is rebuilt for every match). */
export function disposeTree(o) {
  o.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
    for (const m of ms) { for (const k of ['map', 'emissiveMap']) if (m[k]) m[k].dispose(); m.dispose(); }
  });
}
