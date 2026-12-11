// Drawing helpers the two games share: balls, the aim line, standing a figure on the lawn, a mallet, labels and a game clock.
import { THREE, mat, mesh } from '../../lib/stage.js';

const D2R = Math.PI / 180;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, u) => a + (b - a) * u;
export const ease = u => u * u * (3 - 2 * u);
/** Unit vector on the lawn for a heading in degrees: 0 looks up the lawn (+z), positive turns toward +x. */
export const heading = deg => ({ x: Math.sin(deg * D2R), z: Math.cos(deg * D2R) });
export const headingOf = (dx, dz) => Math.atan2(dx, dz) / D2R;

export function ballMesh(r, color) {
  const m = mesh(new THREE.SphereGeometry(r, 28, 20), mat(color, { rough: 0.32 }), { cast: true });
  m.material.emissive = new THREE.Color(color); m.material.emissiveIntensity = 0.12;
  return m;
}

/** A row of pale dots on the turf from a point along a heading: where the stroke is pointed and about how far it will go. */
export class AimLine {
  constructor(scene, n = 26) {
    this.n = n; this.group = new THREE.Group(); scene.add(this.group);
    const g = new THREE.CircleGeometry(0.035, 12); g.rotateX(-Math.PI / 2);
    this.m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
    this.dots = Array.from({ length: n }, () => { const d = new THREE.Mesh(g, this.m); this.group.add(d); return d; });
    this.end = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.13, 24).rotateX(-Math.PI / 2), this.m); this.group.add(this.end);
  }
  /** from (x, z) along unit (ux, uz) for len metres; h(x, z) gives the turf height. strong: the player is pulling. */
  set(x, z, ux, uz, len, h = () => 0, strong = false) {
    this.group.visible = true; this.m.opacity = strong ? 0.95 : 0.5;
    const step = Math.max(0.18, len / this.n);
    this.dots.forEach((d, i) => { const s = 0.25 + i * step; d.visible = s < len; d.position.set(x + ux * s, h(x + ux * s, z + uz * s) + 0.012, z + uz * s); });
    this.end.position.set(x + ux * len, h(x + ux * len, z + uz * len) + 0.014, z + uz * len);
  }
  hide() { this.group.visible = false; }
}

/**
 * Stand a figure on the lawn. The stance is given in the figure's own frame (it faces +z, its left is +x, origin on the turf):
 *   pelvis [x, y, z], joints (degrees, see lib/figure.js), feet { L: [x, z, lift], R: [x, z, lift] } planted by leg IK,
 *   hands { L: [x, y, z], R: [x, y, z] } reached by arm IK (optional).
 */
export function stand(fig, { x, z, ground = 0, yaw = 0, pelvis, joints, feet, hands }) {
  const c = Math.cos(yaw * D2R), s = Math.sin(yaw * D2R);
  const W = p => V3(x + p[0] * c + p[2] * s, ground + p[1], z - p[0] * s + p[2] * c);
  const root = W(pelvis);
  fig.setFK({ root: [root.x, pelvis[1], root.z], yaw, joints });
  fig.root.position.y = ground; fig.root.updateMatrixWorld(true);
  const fwd = V3(s, 0, c), left = V3(c, 0, -s), up = V3(0, 1, 0);
  if (feet) for (const side of ['L', 'R']) {
    const f = feet[side]; if (!f) continue;
    fig.ik('leg', side, W([f[0], 0.078 + (f[2] || 0), f[1]]), fwd);
    fig.setWorldBasis(fig.j['ankle' + side], left, up, fwd);
  }
  if (hands) for (const side of ['L', 'R']) {
    const h = hands[side]; if (!h) continue;
    const pole = left.clone().multiplyScalar(side === 'L' ? 0.7 : -0.7).add(V3(0, -0.5, 0)).addScaledVector(fwd, -0.25);
    fig.ik('arm', side, W(h), pole);
  }
  fig.root.updateMatrixWorld(true);
  return W;
}

/** A croquet mallet. Its origin is the centre of the head; the shaft runs up +y; the head lies along z (the swing). */
export function malletMesh(length = 0.9, color = 0xc9a063) {
  const g = new THREE.Group();
  const shaft = mesh(new THREE.CylinderGeometry(0.013, 0.013, length, 12), mat(color, { rough: 0.6 })); shaft.position.y = length / 2; g.add(shaft);
  const grip = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 12), mat(0x2b2b2e, { rough: 0.9 })); grip.position.y = length - 0.13; g.add(grip);
  const head = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.23, 20), mat(0x8a5a2b, { rough: 0.55 })); head.rotation.x = Math.PI / 2; g.add(head);
  for (const s of [-1, 1]) { const band = mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.018, 20), mat(0xe8e2d2, { rough: 0.5 })); band.rotation.x = Math.PI / 2; band.position.z = s * 0.1; g.add(band); }
  return g;
}
/** Put the mallet with its head at `tip` and its shaft toward `pivot` (world points), the head square to `left`. */
export function aimMallet(m, tip, pivot, left) {
  const y = pivot.clone().sub(tip).normalize(), x = left.clone().addScaledVector(y, -left.dot(y)).normalize(), zz = V3().crossVectors(x, y);
  m.position.copy(tip); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, zz));
}

/** A small round label that always faces the camera (wicket numbers, "IN"). */
export function label(text, { bg = '#ffffff', fg = '#15211a', size = 0.3 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(size, size, 1); sp.renderOrder = 5;
  sp.userData.set = (t, b = bg, f = fg) => {
    g.clearRect(0, 0, 128, 128); g.fillStyle = b; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.fillStyle = f; g.font = `800 ${String(t).length > 2 ? 46 : 70}px Archivo, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(t), 64, 70);
    tex.needsUpdate = true;
  };
  sp.userData.set(text); return sp;
}

/** Things that happen later, on the game's own clock (so a test can run the clock by hand). */
export class Clock {
  constructor() { this.t = 0; this.q = []; }
  after(s, fn) { const job = { at: this.t + s, fn }; this.q.push(job); return job; }
  tick(dt) { this.t += dt; const due = this.q.filter(j => j.at <= this.t); this.q = this.q.filter(j => j.at > this.t); for (const j of due.sort((a, b) => a.at - b.at)) j.fn(); }
  clear() { this.q = []; }
}
