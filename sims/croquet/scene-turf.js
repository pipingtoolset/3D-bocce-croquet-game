// The beach club at night: a short-pile turf lawn with painted white lines set in pale poured concrete, under strands of
// warm bulbs hung from dark timber posts. The ocean runs along the left (+x) with surf lines and moonlight on the water;
// a sand beach with loungers, cabanas and a fire pit lies between. Timber steps at the far end climb to a boardwalk
// that leads away between palms. On the right a timber deck with a fire-pit lounge runs up to the dining terrace of a
// flat-roofed beach house whose glass walls glow warm. Behind the start: a low sea wall, a beach bar and the dunes.
//
// Lawn frame (course.js): x across (+x is the left of a player looking up the lawn), z from the start (0) to the turning
// stake end (LAWN.len), y up. The turf itself is drawn by game.js from LAWN_LOOK: dead level at y = 0, with a short skirt
// that falls 2 cm to meet the concrete coping drawn here.
//
// Cost: about a dozen meshes. Everything matte goes into three batches (paving and decks that take shadows, props,
// plants); everything that shines goes into one unlit batch pushed above 1 so the lens pass blooms it; pools of light
// on the ground are one additive batch; the bulbs are one instanced mesh.
import { THREE } from '../../lib/stage.js';
import { Batch, matte, box, at, palm, hedge, grassTuft, lump, StringLights, rng, vary, V3, disposeTree } from '../../lib/scenery.js';
import { LAWN } from './course.js';

/** Where the moon shows in the sky: low over the water ahead and to the left, on the same bearing as the moonlight but lower, so it rises into view when the camera looks up the lawn. */
const MOON = V3(4.6, 2.9, 14).normalize();
/** Night: a deep navy sky, a low moon over the water ahead and to the left, a cool key light and a warm fill from the bulbs. */
export const MOOD = {
  sunOff: V3(4.6, 7, 14),
  sky: { top: 0x040818, mid: 0x0b1634, horizon: 0x223660, ground: 0x0a1122, sun: { color: 0xdfe8ff, size: 64, dir: MOON } },
  fog: [0x131e3a, 42, 250], exposure: 1.04,
  sun: [0xd6e0ff, 2.15], hemi: [0x93a8dc, 0x54432f, 0.82], rim: [0xffd9a8, 1.5],
};
/** Where the camera may go: inside the seat walls, back to the sea wall and out over the first of the boardwalk. Nothing in here stands taller than 1.8 m (the roof overhang stops at z 20.8, palms near it lean away). */
export const CAMERA_BOX = { x0: -5.6, x1: 5.6, z0: -11, z1: 20.5 };
/** No tree hangs over a corner of this lawn. */
export const CANOPY = null;
/** The low view looks this much higher than the lawn (m), so the night sky, the lights and the club are in the picture. */
export const LOOK_UP = 0.6;
/** How game.js draws the lawn: bright short-pile turf with a faint nap, a 0.4 m skirt that drops 2 cm to the coping. */
export const LAWN_LOOK = { a: '#43a53f', b: '#40a03c', stripes: 4, noise: 0.07, repeat: [3, 6], skirt: 0.4, drop: -0.02, rough: 0.82, line: 0xffffff };

const HX = LAWN.half, LEN = LAWN.len, EDGE = HX + LAWN_LOOK.skirt;      // the boundary, and where the skirt ends
const PLAZA = { x: 7, z0: -11.5, z1: 17.3, y: -0.03 }, SAND = -0.06, SEA = -0.12, SHORE = 21;
const WALL = { x0: 5.4, x1: 5.95, out: 7, h: 0.45 }, FAR = { z0: 17.3, z1: 17.85 }, BACK = { z0: -12.05, z1: -11.5 }, GAP = 1.6;
const DECK = { x0: -13, x1: -7, z0: 2, z1: 18.5, y: 0.3 }, WALK = { half: 1.6, y: 0.45, z0: 18.26 };
const HOUSE = { x0: -19.5, x1: -4.6, z0: 22, z1: 31, h: 3.5 };
const POSTS = [-9.5, -3, 3.5, 10, 16.5], POST_X = 6.45, STRAND = 6.75;
const CONC = 0xb8b5ad, COPING = 0xcbc8c0, PAINT = 0xf7f7f2, TIMBER = 0x6f5137, DARK = 0x2f2218, CREAM = 0xe6dcc4, LINEN = 0xefece2, DUNE = 0x857858;
const WARM = 0xffb463;

/** A canvas texture, seeded, repeating. */
function paint(N, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = N; draw(c.getContext('2d'), N);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const speckle = (g, N, R, n, tones) => { for (let i = 0; i < n; i++) { const s = 0.6 + R() * 1.6; g.fillStyle = `rgba(${tones[Math.floor(R() * tones.length)]},${0.12 + R() * 0.3})`; g.fillRect(R() * N, R() * N, s, s); } };
const blotch = (g, N, R, n, a) => { for (let i = 0; i < n; i++) { const x = R() * N, y = R() * N, r = N * (0.05 + R() * 0.14), gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); } };
/** One poured-concrete paver: pale, faintly mottled, with a dark joint along two edges (the texture repeats once per paver). */
const paverTexture = repeat => paint(512, (g, N) => { const R = rng(31);
  g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, N, N); blotch(g, N, R, 40, 0.05); speckle(g, N, R, 5000, ['255,255,255', '90,86,80', '140,134,124']);
  g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(9, 9, N, 3); g.fillRect(9, 9, 3, N);
  g.fillStyle = '#4c4944'; g.fillRect(0, 0, N, 7); g.fillRect(0, 0, 7, N); }, repeat);
/** Beach sand: pale and warm, with soft hollows, grit and a few wind ripples. */
const sandTexture = repeat => paint(512, (g, N) => { const R = rng(32);
  g.fillStyle = '#93866a'; g.fillRect(0, 0, N, N); blotch(g, N, R, 80, 0.07);
  g.strokeStyle = 'rgba(96,80,56,0.10)'; g.lineWidth = 2;
  for (let i = 0; i < 26; i++) { const y = R() * N, p = R() * 6; g.beginPath(); for (let x = 0; x <= N; x += 16) g.lineTo(x, y + Math.sin(x / N * 6.283 * 2 + p) * 5); g.stroke(); }
  speckle(g, N, R, 9000, ['255,246,226', '110,92,66', '150,130,98']); }, repeat);
/** The sea at night: near-black navy with broken pale crests running along the shore. */
const seaTexture = repeat => paint(512, (g, N) => { const R = rng(33);
  g.fillStyle = '#0b1930'; g.fillRect(0, 0, N, N); blotch(g, N, R, 50, 0.08);
  for (let i = 0; i < 420; i++) { const x = R() * N, y = R() * N, l = 14 + R() * 60; g.fillStyle = `rgba(${R() < 0.3 ? '170,196,236' : '70,104,160'},${0.05 + R() * 0.16})`; g.fillRect(x, y, 1 + R() * 2.5, l); } }, repeat);

export function buildYard() {
  const g = new THREE.Group(); g.name = 'croquet-beach-club';
  const R = rng(4107);
  // flat: paving, walls, decks (they take the players' shadows); props: everything else that is matte; leaves: plants;
  // lit: bulbs, flames, lit glass, foam (unlit, some pushed above 1 to bloom); glow: light falling on things (added on top)
  const flat = new Batch(), props = new Batch(), leaves = new Batch(), lit = new Batch(), glow = new Batch();
  const hot = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
  const put = (b, w, h, d, x, y, z, color, ry = 0, rx = 0) => b.add(box(w, h, d), at(x, y, z, rx, ry), color);
  const on = (base, ...a) => base.clone().multiply(at(...a));                        // a placement inside another
  /** Light falling on the ground (or a deck): a soft-edged disc, or the half of one in front of a wall light. ry turns the half disc: 0 spills toward -z. */
  const pool = (x, y, z, r, color, { ry = 0, half = false, deep = 1 } = {}) => {
    const geo = new THREE.RingGeometry(0, r, 20, 4, 0, half ? Math.PI : Math.PI * 2).rotateX(-Math.PI / 2).toNonIndexed(), p = geo.attributes.position;
    glow.add(geo, at(x, y, z, 0, ry, 0, 1, 1, deep), color);
    const cc = glow.col[glow.col.length - 1];                                        // fade each corner of the disc toward its rim
    for (let i = 0; i < p.count; i++) { const k = (1 - Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / r)) ** 2; cc[i * 3] *= k; cc[i * 3 + 1] *= k; cc[i * 3 + 2] *= k; }
  };
  const AMBER = new THREE.Color(0.31, 0.19, 0.075), EMBER = new THREE.Color(0.5, 0.21, 0.06);

  // ---- ground: sand everywhere, the sea beyond the shore, the paved plaza round the lawn ----
  const plane = (x0, x1, z0, z1, y, m, receive = false) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), m);
    o.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); o.receiveShadow = receive; o.matrixAutoUpdate = false; o.updateMatrix(); g.add(o); return o; };
  plane(-260, SHORE, -260, 320, SAND, new THREE.MeshStandardMaterial({ map: sandTexture([(260 + SHORE) / 5, 580 / 5]), roughness: 1 }));
  plane(SHORE - 0.5, 700, -400, 600, SEA, new THREE.MeshStandardMaterial({ map: seaTexture([720 / 36, 1000 / 36]), roughness: 0.42, metalness: 0.25 }));
  const PAVER = 1.4;
  plane(-PLAZA.x, PLAZA.x, PLAZA.z0, PLAZA.z1, PLAZA.y, new THREE.MeshStandardMaterial({ map: paverTexture([2 * PLAZA.x / PAVER, (PLAZA.z1 - PLAZA.z0) / PAVER]), roughness: 0.9 }), true);

  // ---- the lawn's edge: a concrete coping flush with the foot of the skirt, and the painted lines and corner arcs ----
  { const c = 0.5, top = LAWN_LOOK.drop, t = 0.06;
    for (const s of [-1, 1]) put(flat, c, t, LEN + 2 * (LAWN_LOOK.skirt + c), s * (EDGE + c / 2), top - t / 2, LEN / 2, COPING);
    put(flat, 2 * EDGE, t, c, 0, top - t / 2, -LAWN_LOOK.skirt - c / 2, COPING); put(flat, 2 * EDGE, t, c, 0, top - t / 2, LEN + LAWN_LOOK.skirt + c / 2, COPING);
    const lw = 0.07, inset = lw / 2, lx = HX - inset, arc = 0.9;   // the paint's outer edge is the boundary itself, so the game's boundary line lies along it
    for (const s of [-1, 1]) put(flat, lw, 0.006, LEN - 2 * inset + lw, s * lx, 0.003, LEN / 2, PAINT);
    put(flat, 2 * lx - lw, 0.006, lw, 0, 0.003, inset, PAINT); put(flat, 2 * lx - lw, 0.006, lw, 0, 0.003, LEN - inset, PAINT);
    // a quarter circle inside each corner; the ring as made spans +x and -z, so each corner is a quarter turn of it
    for (const [x, z, ry] of [[-lx, LEN - inset, 0], [lx, LEN - inset, Math.PI / 2], [lx, inset, Math.PI], [-lx, inset, -Math.PI / 2]])
      flat.add(new THREE.RingGeometry(arc - lw / 2, arc + lw / 2, 20, 1, 0, Math.PI / 2).rotateX(-Math.PI / 2), at(x, 0.0065, z, 0, ry), PAINT); }

  // ---- seat walls with planters behind them down both long sides, and low walls across both ends ----
  // a recessed light: a warm slot in the face of a wall and the light it throws on the paving in front (ry as for pool)
  const wallLight = (x, z, ry) => { const nx = -Math.sin(ry), nz = -Math.cos(ry);
    put(props, 0.36, 0.1, 0.03, x + nx * 0.004, 0.25, z + nz * 0.004, 0x55514a, ry); put(lit, 0.3, 0.045, 0.03, x + nx * 0.012, 0.245, z + nz * 0.012, hot(WARM, 2.6), ry);
    pool(x + nx * 0.02, -0.014, z + nz * 0.02, 1.25, AMBER, { ry, half: true, deep: 1.15 }); };
  const sides = { 1: [[-6, FAR.z1]], [-1]: [[BACK.z0, 6.2], [8.8, FAR.z1]] };
  for (const s of [1, -1]) for (const [z0, z1] of sides[s]) {
    const L = z1 - z0, zc = (z0 + z1) / 2, soil = WALL.out - WALL.x1 - 0.15;
    put(flat, WALL.x1 - WALL.x0, WALL.h, L, s * (WALL.x0 + WALL.x1) / 2, WALL.h / 2 + PLAZA.y, zc, vary(CONC, R, 0.03));
    put(flat, 0.15, WALL.h, L, s * (WALL.out - 0.075), WALL.h / 2 + PLAZA.y, zc, vary(CONC, R, 0.03));
    for (const z of [z0 + 0.075, z1 - 0.075]) put(flat, soil, WALL.h, 0.15, s * (WALL.x1 + soil / 2), WALL.h / 2 + PLAZA.y, z, CONC);
    put(props, soil, 0.04, L - 0.3, s * (WALL.x1 + soil / 2), 0.33, zc, 0x3b3026);
    if (s > 0) glow.add(new THREE.PlaneGeometry(L, WALL.h - 0.02).rotateY(-Math.PI / 2), at(WALL.x0 - 0.006, WALL.h / 2 + PLAZA.y, zc), new THREE.Color(0.105, 0.085, 0.06));   // this face is turned from the moon: the bulbs overhead light it
    for (let z = z0 + 1.3; z < z1 - 0.8; z += 2.6) wallLight(s * WALL.x0, z, s * Math.PI / 2);
    for (let z = z0 + 0.4; z < z1 - 0.3; z += 0.42 + R() * 0.3) {
      const x = s * (WALL.x1 + 0.2 + R() * (soil - 0.4));
      if (POSTS.some(p => Math.abs(p - z) < 0.45)) continue;
      if (R() < 0.8) grassTuft(leaves, { x, z, y: 0.35, h: 0.5 + R() * 0.45, seed: 2000 + Math.round(z * 40) + s, color: R() < 0.5 ? 0x8fa05a : 0x6f8f4c });
      else leaves.add(lump(2300 + Math.round(z * 30), 0.25), at(x, 0.5, z, 0, R() * 6, 0, 0.34 + R() * 0.16, 0.24, 0.34 + R() * 0.14), vary(0x4f7a3a, R, 0.12), { flat: true });
    }
  }
  for (const [zc, ry] of [[(FAR.z0 + FAR.z1) / 2, 0], [(BACK.z0 + BACK.z1) / 2, Math.PI]]) for (const s of [-1, 1]) {
    const x0 = GAP, x1 = s > 0 ? WALL.x0 : WALL.out;                                // the right-hand long wall stops short of the far wall's face; fill to the planter there
    put(flat, x1 - x0, WALL.h, FAR.z1 - FAR.z0, s * (x0 + x1) / 2, WALL.h / 2 + PLAZA.y, zc, vary(CONC, R, 0.03));
    for (const x of [2.7, 4.5]) wallLight(s * x, zc - Math.cos(ry) * (FAR.z1 - FAR.z0) / 2, ry);
  }
  put(flat, WALL.out - WALL.x0, WALL.h, FAR.z1 - FAR.z0, WALL.x0 + (WALL.out - WALL.x0) / 2, WALL.h / 2 + PLAZA.y, (BACK.z0 + BACK.z1) / 2, CONC);   // the sea wall runs on to the corner on the beach side

  // ---- timber: the steps and the boardwalk beyond the far end, the deck and terrace on the right ----
  const plank = (x0, x1, z, y, w = 0.19) => put(flat, x1 - x0, 0.05, w, (x0 + x1) / 2, y - 0.025, z, vary(TIMBER, R, 0.13));
  for (let i = 0; i < 3; i++) { const top = WALK.y * (i + 1) / 3, h = top - PLAZA.y; put(flat, 2 * GAP, h, 0.32, 0, PLAZA.y + h / 2, FAR.z0 + 0.16 + 0.32 * i, vary(TIMBER, R, 0.08)); }
  for (let z = WALK.z0 + 0.1; z < 46; z += 0.2) plank(-WALK.half, WALK.half, z, WALK.y);
  put(flat, 2 * WALK.half, 0.05, 70, 0, WALK.y - 0.025, 81, TIMBER);
  for (const s of [-1, 1]) put(props, 0.07, WALK.y - SAND, 98, s * (WALK.half - 0.035), (WALK.y + SAND) / 2 - 0.03, WALK.z0 + 49, DARK);
  for (let z = 20; z < 74; z += 4.5) for (const s of [-1, 1]) {                       // bollard lights down the boardwalk
    put(props, 0.09, 0.8, 0.09, s * (WALK.half + 0.14), SAND + 0.4, z, 0x24201c); put(lit, 0.1, 0.07, 0.1, s * (WALK.half + 0.14), SAND + 0.74, z, hot(WARM, 2.4));
    pool(s * (WALK.half - 0.35), WALK.y + 0.006, z, 1.0, AMBER); pool(s * (WALK.half + 0.5), SAND + 0.01, z, 1.1, AMBER.clone().multiplyScalar(0.6));
  }
  for (let z = DECK.z0 + 0.1; z < DECK.z1; z += 0.2) plank(DECK.x0, DECK.x1, z, DECK.y);
  for (let z = DECK.z1 + 0.1; z < HOUSE.z0; z += 0.2) plank(HOUSE.x0, -6.5, z, DECK.y);
  put(props, DECK.x1 - DECK.x0, 0.34, 0.06, (DECK.x0 + DECK.x1) / 2, DECK.y - 0.2, DECK.z0, DARK); put(props, 0.06, 0.34, DECK.z1 - DECK.z0, DECK.x0, DECK.y - 0.2, (DECK.z0 + DECK.z1) / 2, DARK);
  put(props, DECK.x0 - HOUSE.x0, 0.34, 0.06, (DECK.x0 + HOUSE.x0) / 2, DECK.y - 0.2, DECK.z1, DARK); put(props, 0.06, 0.34, HOUSE.z0 - DECK.z1, -6.5, DECK.y - 0.2, (DECK.z1 + HOUSE.z0) / 2, DARK);
  // two timber steps up to the deck through the gap in the right-hand wall
  put(flat, 0.8, 0.165 - PLAZA.y, 2.6, -WALL.x0 - 0.4, (0.165 + PLAZA.y) / 2, 7.5, vary(TIMBER, R, 0.06)); put(flat, 0.8, DECK.y - PLAZA.y, 2.6, -WALL.x0 - 1.2, (DECK.y + PLAZA.y) / 2, 7.5, vary(TIMBER, R, 0.06));

  // ---- string lights: dark timber posts on concrete footings outside the camera's box, strands zig-zagging over the lawn ----
  const strings = new StringLights({ spacing: 0.8, color: 0xffc27a, glow: 2.8 }), top = (s, i) => V3(s * POST_X, STRAND, POSTS[i]);
  for (const s of [-1, 1]) POSTS.forEach((z, i) => {
    put(flat, 0.5, 0.62, 0.5, s * POST_X, 0.31 + PLAZA.y, z, CONC); put(props, 0.2, STRAND + 0.15 - 0.59, 0.2, s * POST_X, (STRAND + 0.15 + 0.59) / 2, z, vary(0x3a291c, R, 0.08));
    if (i % 2) {                                                                    // a small flood lamp on every other post, turned to the lawn
      put(props, 0.5, 0.05, 0.07, s * (POST_X - 0.3), 6.5, z, DARK); put(props, 0.36, 0.06, 0.24, s * (POST_X - 0.55), 6.47, z, 0x1c1a18); put(lit, 0.3, 0.02, 0.18, s * (POST_X - 0.55), 6.43, z, hot(0xfff1d6, 3));
    }
    if (i < POSTS.length - 1) { strings.add(top(s, i), top(s, i + 1), 0.28); strings.add(top(s, i), top(-s, i + 1), 0.5); }
  });
  strings.add(top(-1, 4), V3(-6.3, HOUSE.h + 0.75, HOUSE.z0 - 1.2), 0.5);              // on to the house roof, and to the first cabana
  strings.add(top(1, 4), V3(7.5, 2.75, 20.0), 0.4);

  // ---- fire pits: a concrete bowl, flames, the glow on the ground and one real light each ----
  let lights = 0;
  const firePit = (x, y, z, lamp = true) => {
    props.add(new THREE.CylinderGeometry(0.62, 0.5, 0.42, 20), at(x, y + 0.21, z), CONC); props.add(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 20), at(x, y + 0.425, z), 0x191512);
    for (let i = 0; i < 7; i++) { const a = R() * 6.283, d = i ? 0.12 + R() * 0.2 : 0, h = i ? 0.3 + R() * 0.35 : 0.62;
      lit.add(new THREE.ConeGeometry(0.1 + R() * 0.07, h, 6), at(x + Math.cos(a) * d, y + 0.43 + h / 2, z + Math.sin(a) * d, (R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2), i % 3 ? new THREE.Color(0.95, 0.17, 0.01) : new THREE.Color(1.3, 0.5, 0.06)); }
    pool(x, y + 0.012, z, 3.4, EMBER);
    if (lamp && lights++ < 4) { const p = new THREE.PointLight(0xff9a4a, 15, 13, 1.7); p.position.set(x, y + 1.15, z); g.add(p); }
  };
  // a low lounge chair with a cream cushion, facing ry
  const chair = (x, y, z, ry, w = 0.75) => { const m = at(x, y, z, 0, ry);
    props.add(box(w, 0.26, 0.74), on(m, 0, 0.17, 0), vary(TIMBER, R, 0.08)); props.add(box(w - 0.08, 0.1, 0.62), on(m, 0, 0.35, 0.03), CREAM);
    props.add(box(w, 0.5, 0.1), on(m, 0, 0.5, -0.36, -0.22), vary(TIMBER, R, 0.08)); props.add(box(w - 0.1, 0.36, 0.1), on(m, 0, 0.56, -0.29, -0.22), CREAM); };
  const ring = (x, y, z, n, r, from = 0, span = 6.283) => { for (let i = 0; i < n; i++) { const a = from + span * (i + 0.5) / n; chair(x + Math.sin(a) * r, y, z + Math.cos(a) * r, a + Math.PI); } };
  firePit(9.6, SAND, 12.4); ring(9.6, SAND, 12.4, 5, 1.75, 0.4, 4.6);                  // on the beach
  firePit(-10, DECK.y, 11.6); ring(-10, DECK.y, 11.6, 2, 1.7, 0.9, 1.6);               // the lounge on the deck: two chairs and an L of sofa
  { const sofa = (x, z, w, d) => { put(props, w, 0.3, d, x, DECK.y + 0.15, z, vary(TIMBER, R, 0.06)); put(props, w - 0.06, 0.14, d - 0.06, x, DECK.y + 0.37, z, CREAM); };
    sofa(-12.3, 11.6, 0.85, 4); put(props, 0.2, 0.42, 3.9, -12.62, DECK.y + 0.62, 11.6, CREAM); sofa(-10.6, 13.85, 2.6, 0.85); put(props, 2.5, 0.42, 0.2, -10.6, DECK.y + 0.62, 14.17, CREAM);
    for (const [x, z] of [[-12.35, 10.3], [-12.35, 12.4], [-10.9, 13.9]]) put(props, 0.42, 0.14, 0.42, x, DECK.y + 0.5, z, 0x9fb7c4, R()); }
  firePit(4.9, SAND, -15.2); ring(4.9, SAND, -15.2, 5, 1.75, 1.2, 4.4);                // behind the start, by the bar
  // the head of the boardwalk: the strip of the far end that the playing camera keeps in the top of the frame. A fire bowl
  // each side of the walk (no lamp of their own) and a tall timber floor lantern each side of the top step, so that strip glows
  firePit(3.15, SAND, 21.4, false); firePit(-3.15, SAND, 21.4, false);
  for (const s of [-1, 1]) { const x = s * 2.05, z = 18.75, y = SAND, H = 1.05;
    put(props, 0.42, 0.08, 0.42, x, y + 0.04, z, DARK); put(props, 0.4, 0.06, 0.4, x, y + H - 0.03, z, DARK);
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) put(props, 0.05, H - 0.1, 0.05, x + dx * 0.17, y + H / 2, z + dz * 0.17, vary(TIMBER, R, 0.06));
    put(lit, 0.3, H - 0.24, 0.3, x, y + H / 2, z, new THREE.Color(1.15, 0.42, 0.08)); pool(x, y + 0.014, z, 2.0, AMBER); pool(-s * 0.6, WALK.y + 0.008, z + 0.4, 1.4, AMBER.clone().multiplyScalar(0.7)); }

  // ---- the beach: sun loungers in pairs facing the water, side tables, cabanas with white curtains ----
  const lounger = (x, z, ry) => { const m = at(x, SAND, z, 0, ry);
    props.add(box(0.64, 0.07, 1.95), on(m, 0, 0.27, 0), vary(TIMBER, R, 0.08)); for (const s of [-1, 1]) props.add(box(0.06, 0.24, 1.7), on(m, s * 0.26, 0.12, 0), DARK);
    props.add(box(0.58, 0.09, 1.25), on(m, 0, 0.35, 0.33), CREAM); props.add(box(0.58, 0.09, 0.72), on(m, 0, 0.5, -0.6, 0.62), CREAM); props.add(box(0.64, 0.05, 0.74), on(m, 0, 0.44, -0.62, 0.62), vary(TIMBER, R, 0.08)); };
  for (const [x, z] of [[10.2, -3.6], [10.4, 1.2], [9.9, 5.6], [13.2, 16.6], [15.5, 10.6], [-9.2, -3.2]]) {
    const ry = x > 0 ? Math.PI / 2 + (R() - 0.5) * 0.25 : -0.5;
    lounger(x, z - 0.5, ry); lounger(x + 0.1, z + 0.5, ry);
    props.add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), at(x - 0.75, SAND + 0.42, z), 0xd9d3c4); props.add(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), at(x - 0.75, SAND + 0.21, z), DARK);
    lit.add(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 8), at(x - 0.75, SAND + 0.49, z), hot(WARM, 2.2)); pool(x - 0.75, SAND + 0.012, z, 1.5, AMBER.clone().multiplyScalar(0.55));
  }
  const cabana = (x, z, ry = 0) => { const m = at(x, SAND, z, 0, ry), W = 1.5, H = 2.7;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      props.add(box(0.11, H, 0.11), on(m, sx * W, H / 2, sz * W), vary(0x7a5a3c, R, 0.08));
      props.add(box(0.07, H - 0.5, 0.34), on(m, sx * (W - 0.02), (H - 0.5) / 2 + 0.2, sz * (W - 0.24)), LINEN); props.add(box(0.34, H - 0.5, 0.07), on(m, sx * (W - 0.24), (H - 0.5) / 2 + 0.2, sz * (W - 0.02)), LINEN);   // curtains tied back at each post
      props.add(box(0.13, 0.08, 0.2), on(m, sx * (W - 0.02), 1.25, sz * (W - 0.2)), TIMBER);
    }
    for (const s of [-1, 1]) { props.add(box(2 * W + 0.3, 0.12, 0.1), on(m, 0, H, s * W), TIMBER); props.add(box(0.1, 0.12, 2 * W + 0.3), on(m, s * W, H, 0), TIMBER); }
    props.add(box(2 * W + 0.2, 0.04, 2 * W + 0.2), on(m, 0, H + 0.08, 0), LINEN); props.add(box(2 * W - 0.1, 0.5, 0.04), on(m, 0, H - 0.3, W), LINEN); props.add(box(0.04, 2.0, 2 * W - 0.6), on(m, W, 1.3, 0), LINEN);
    props.add(box(1.9, 0.3, 2.1), on(m, 0, 0.15, 0), vary(TIMBER, R, 0.06)); props.add(box(1.8, 0.16, 2.0), on(m, 0, 0.38, 0), CREAM);
    for (const s of [-1, 1]) props.add(box(0.6, 0.16, 0.36), on(m, s * 0.45, 0.52, 0.72, 0.5), s > 0 ? 0x9fb7c4 : LINEN);
    lit.add(new THREE.SphereGeometry(0.1, 10, 8), on(m, 0, H - 0.45, 0), hot(WARM, 2.6));
    pool(x, SAND + 0.55, z, 1.3, AMBER.clone().multiplyScalar(0.8)); pool(x, SAND + 0.012, z, 3.0, AMBER.clone().multiplyScalar(0.5)); };
  cabana(9.1, 21.6, 0.06); cabana(13.4, 20.2, -0.1); cabana(14.2, 6.2, 0.12);

  // ---- the beach house: glass walls glowing warm under a flat roof, timber cladding, a dining terrace in front ----
  { const H = HOUSE, w = H.x1 - H.x0, d = H.z1 - H.z0, y0 = DECK.y, cx = (H.x0 + H.x1) / 2, cz = (H.z0 + H.z1) / 2, roofY = y0 + H.h;
    put(props, w, 0.4, d, cx, y0 - 0.2, cz, 0x4a443d); put(props, w - 0.1, H.h, d - 0.1, cx, y0 + H.h / 2, cz, 0x5d4129);
    const glass = k => new THREE.Color(0.98, 0.5, 0.19).multiplyScalar(k);
    // the face toward the lawn: six bays of glass, each with something of the room showing against the light
    const bays = 6, bw = w / bays;
    for (let i = 0; i < bays; i++) { const x = H.x0 + (i + 0.5) * bw, z = H.z0 - 0.03;
      put(lit, bw - 0.14, H.h - 0.4, 0.04, x, y0 + (H.h - 0.4) / 2 + 0.05, z, glass(0.72 + R() * 0.3));
      put(lit, bw - 0.14, 0.9, 0.05, x, y0 + 0.5, z - 0.01, glass(0.42 + R() * 0.12));
      for (let k = 0; k < 2; k++) { const fw = 0.35 + R() * 0.8, fh = 0.7 + R() * 0.9; put(props, fw, fh, 0.03, x + (k - 0.5) * bw * 0.45 + (R() - 0.5) * 0.3, y0 + fh / 2 + 0.05, z - 0.04, 0x2a1a10); }
      for (const s of [-0.25, 0.25]) put(lit, 0.2, 0.12, 0.03, x + s * bw, y0 + H.h - 0.75, z - 0.04, glass(2.6));
      put(lit, 0.14, 0.03, 0.14, x, roofY - 0.012, H.z0 - 1.0, hot(0xffd9a6, 3)); pool(x, y0 + 0.008, H.z0 - 1.0, 1.5, AMBER.clone().multiplyScalar(0.8)); }
    for (let i = 0; i <= bays; i++) put(props, 0.13, H.h, 0.16, H.x0 + i * bw, y0 + H.h / 2, H.z0 - 0.04, DARK);
    put(props, w + 0.1, 0.3, 0.18, cx, roofY - 0.15, H.z0 - 0.05, DARK); put(props, w, 0.05, 0.1, cx, y0 + 2.45, H.z0 - 0.07, DARK);
    // the end toward the boardwalk: two bays of glass, then vertical cedar boards and a wall light
    for (let i = 0; i < 2; i++) { put(lit, 0.04, H.h - 0.4, 2.36, H.x1 + 0.03, y0 + (H.h - 0.4) / 2 + 0.05, H.z0 + 1.25 + i * 2.5, glass(0.75 + R() * 0.25)); put(lit, 0.05, 0.9, 2.36, H.x1 + 0.04, y0 + 0.5, H.z0 + 1.25 + i * 2.5, glass(0.45)); }
    for (let i = 0; i <= 2; i++) put(props, 0.16, H.h, 0.13, H.x1 + 0.04, y0 + H.h / 2, H.z0 + i * 2.5, DARK);
    for (let z = H.z0 + 5.12; z < H.z1; z += 0.25) put(props, 0.04, H.h, 0.235, H.x1 + 0.02, y0 + H.h / 2, z + 0.12, vary(0x7b5633, R, 0.16));
    put(lit, 0.06, 0.22, 0.12, H.x1 + 0.07, y0 + 2.2, H.z0 + 7.1, hot(WARM, 2.8));
    // the roof: a dark slab that sails out over the terrace on timber columns, with a cedar soffit
    const r0 = H.x0 - 0.6, r1 = H.x1 + 0.6, rz0 = H.z0 - 1.2, rz1 = H.z1 + 0.4;   // the overhang stops 0.3 m short of the camera's box (z1 20.5)
    put(props, r1 - r0, 0.28, rz1 - rz0, (r0 + r1) / 2, roofY + 0.14, (rz0 + rz1) / 2, 0x2b211a); put(props, r1 - r0 - 0.1, 0.03, rz1 - rz0 - 0.1, (r0 + r1) / 2, roofY - 0.012, (rz0 + rz1) / 2, 0x94683c);
    for (let i = 0; i < 4; i++) put(props, 0.16, H.h, 0.16, H.x0 + 0.4 + i * (w - 0.2) / 3, y0 + H.h / 2, rz0 + 0.3, 0x6b4a2e);
    // the upper room at the back: cedar, a ribbon of window
    const u = { x0: H.x0, x1: -12.4, z0: 25.6, z1: H.z1, y0: roofY + 0.28, y1: roofY + 2.95 }, ux = (u.x0 + u.x1) / 2, uz = (u.z0 + u.z1) / 2, uy = (u.y0 + u.y1) / 2;
    put(props, u.x1 - u.x0, u.y1 - u.y0, u.z1 - u.z0, ux, uy, uz, 0x6f4d2f); put(props, u.x1 - u.x0 + 1.2, 0.16, u.z1 - u.z0 + 1.2, ux, u.y1 + 0.08, uz, 0x2b211a);
    put(lit, u.x1 - u.x0 - 1.2, 1.25, 0.04, ux, uy + 0.1, u.z0 - 0.02, glass(0.7)); put(lit, 0.04, 1.25, 3.2, u.x1 + 0.02, uy + 0.1, uz - 0.6, glass(0.7));
    for (let i = 0; i <= 4; i++) put(props, 0.08, 1.35, 0.07, u.x0 + 0.6 + i * (u.x1 - u.x0 - 1.2) / 4, uy + 0.1, u.z0 - 0.04, DARK);
    // the terrace: dining tables with candles, a big cream umbrella
    for (const [x, z, brolly] of [[-8.6, 19.9, 0], [-12.3, 20.1, 1], [-16.2, 19.8, 0]]) {
      put(props, 1.7, 0.05, 0.95, x, y0 + 0.75, z, vary(0x8a623c, R, 0.06)); for (const s of [-1, 1]) put(props, 0.08, 0.72, 0.7, x + s * 0.65, y0 + 0.36, z, DARK);
      for (const sx of [-0.42, 0.42]) for (const sz of [-1, 1]) { put(props, 0.44, 0.05, 0.44, x + sx, y0 + 0.46, z + sz * 0.72, 0x3a2c20); put(props, 0.44, 0.46, 0.04, x + sx, y0 + 0.71, z + sz * 0.93, 0x3a2c20); for (const l of [-0.19, 0.19]) put(props, 0.04, 0.46, 0.04, x + sx + l, y0 + 0.23, z + sz * 0.72, 0x3a2c20); }
      lit.add(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), at(x, y0 + 0.84, z), hot(WARM, 2.6)); glow.add(new THREE.CircleGeometry(0.6, 14).rotateX(-Math.PI / 2), at(x, y0 + 0.782, z), new THREE.Color(0.22, 0.13, 0.05));
      if (brolly) { props.add(new THREE.CylinderGeometry(0.03, 0.03, 2.7, 6), at(x, y0 + 1.35, z), 0x2a2420); props.add(new THREE.ConeGeometry(1.9, 0.55, 8), at(x, y0 + 2.75, z, 0, 0.39), LINEN); }
    }
    if (lights++ < 4) { const p = new THREE.PointLight(0xffc27a, 20, 17, 1.7); p.position.set(-12, y0 + 2.7, H.z0 - 1.1); g.add(p); }
    hedge({ leaves }, { x0: H.x1 + 0.8, z0: H.z0 + 0.4, x1: H.x1 + 0.8, z1: H.z1, h: 0.75, w: 0.7, seed: 51, leaf: [0x2f5a30, 0x3a6a36, 0x27502a] }); }

  // ---- behind the start: the beach bar under its own flat roof, stools along the counter ----
  { const b = { x0: -6.6, x1: -1.2, z0: -17.6, z1: -14.6 }, cx = (b.x0 + b.x1) / 2, w = b.x1 - b.x0;
    put(props, w, 1.05, 0.55, cx, SAND + 0.52, b.z1 - 0.3, vary(0x7b5633, R, 0.05)); put(props, w + 0.2, 0.06, 0.75, cx, SAND + 1.08, b.z1 - 0.3, 0xd8d2c4);
    for (const s of [-1, 1]) put(props, 0.5, 1.05, 2.4, cx + s * (w / 2 - 0.25), SAND + 0.52, b.z0 + 1.4, 0x7b5633);
    put(props, w, 2.7, 0.18, cx, SAND + 1.35, b.z0, 0x4a3423);
    for (const y of [1.25, 1.7, 2.15]) { put(lit, w - 0.5, 0.05, 0.16, cx, SAND + y, b.z0 + 0.17, hot(WARM, 2.0));
      for (let x = b.x0 + 0.4; x < b.x1 - 0.3; x += 0.16 + R() * 0.12) put(props, 0.07, 0.2 + R() * 0.12, 0.07, x, SAND + y + 0.16, b.z0 + 0.2, [0x2f4a3a, 0x5a3520, 0x1e2a3a, 0x6a5a2a][Math.floor(R() * 4)]); }
    put(lit, w - 0.5, 1.5, 0.02, cx, SAND + 1.8, b.z0 + 0.1, new THREE.Color(0.5, 0.26, 0.1));
    put(lit, w - 0.2, 0.03, 0.03, cx, SAND + 0.1, b.z1 - 0.01, hot(WARM, 2.4)); pool(cx, SAND + 0.012, b.z1, 2.6, AMBER, { ry: Math.PI, half: true, deep: 0.8 }); pool(cx - 1.6, SAND + 0.014, b.z1, 2.2, AMBER, { ry: Math.PI, half: true }); pool(cx + 1.6, SAND + 0.014, b.z1, 2.2, AMBER, { ry: Math.PI, half: true });
    put(props, w + 1.6, 0.18, 4.4, cx, SAND + 2.95, (b.z0 + b.z1) / 2 + 0.5, 0x2b211a); put(props, w + 1.5, 0.03, 4.3, cx, SAND + 2.85, (b.z0 + b.z1) / 2 + 0.5, 0x94683c);
    for (const sx of [-1, 1]) for (const z of [b.z0 + 0.1, b.z1 + 0.9]) put(props, 0.14, 2.9, 0.14, cx + sx * (w / 2 + 0.5), SAND + 1.45, z, 0x6b4a2e);
    for (let i = 0; i < 4; i++) { const x = b.x0 + 0.8 + i * (w - 1.6) / 3; lit.add(new THREE.SphereGeometry(0.09, 10, 8), at(x, SAND + 2.2, b.z1 - 0.3), hot(WARM, 2.8)); put(props, 0.012, 0.62, 0.012, x, SAND + 2.56, b.z1 - 0.3, DARK);
      glow.add(new THREE.CircleGeometry(0.55, 14).rotateX(-Math.PI / 2), at(x, SAND + 1.116, b.z1 - 0.3), new THREE.Color(0.24, 0.14, 0.055)); }
    for (let i = 0; i < 5; i++) { const x = b.x0 + 0.6 + i * (w - 1.2) / 4; props.add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12), at(x, SAND + 0.76, b.z1 + 0.45), CREAM); props.add(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 6), at(x, SAND + 0.37, b.z1 + 0.45), DARK); props.add(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), at(x, SAND + 0.01, b.z1 + 0.45), DARK); } }

  // ---- palms on every side (none over the camera's box), shrubs, beach grass and the dunes that close the view ----
  const T = { trunk: props, leaves }, fronds = [0x3f6f33, 0x4d7f39, 0x386428];
  const palms = [[8.7, -1.6, 9.6], [9.0, 8.6, 8.8], [8.6, 15.4, 9.4], [12.2, 13.6, 8.2], [15.6, 2.2, 9], [11.4, 24.6, 9.2], [17, 23, 8], [3.5, 23.6, 8.6], [4.2, 33, 9.4], [-3.4, 23.6, 8.4], [3.6, 45, 9], [-3.4, 37, 9.2], [-3.2, 52, 8.6],
    [-8.9, 0.4, 9.2], [-14.6, 4.6, 9.6], [-14.4, 14.2, 8.8], [-21.6, 20, 9.6], [-23, 30, 9], [-10, 34, 10], [-16, -6, 8.6], [-9.2, -14.6, 9], [1.6, -19.4, 9.4], [9.4, -17, 8.8], [-3.6, -23, 9.6], [12.6, -9.2, 9], [19, -20, 8.4], [18, 34, 8.6]];
  // a palm within reach of the camera's box leans away from it, so no frond hangs over where the camera flies
  const away = (x, z, d) => { const nx = Math.min(Math.max(x, CAMERA_BOX.x0), CAMERA_BOX.x1), nz = Math.min(Math.max(z, CAMERA_BOX.z0), CAMERA_BOX.z1);
    return Math.hypot(x - nx, z - nz) < 8 ? Math.atan2(x - nx, z - nz) + (d - 3.14) * 0.08 : d; };
  palms.forEach(([x, z, h], i) => { const lean = 0.08 + R() * 0.12, dir = away(x, z, R() * 6.283);
    palm(T, { x, z, y: SAND, h, lean, dir, seed: 700 + i, bark: 0x7c684f, frond: fronds, size: 1 + R() * 0.15 }); });
  const scrub = [[7.4, 18.6, 16, 18.2], [-6.2, 18.4, -2.2, 18.6], [2.2, 18.5, 6.4, 18.5], [7.6, -6.4, 7.8, -11.2], [-8, -12.6, -15, -12.2]];
  scrub.forEach(([x0, z0, x1, z1], i) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.5);
    for (let k = 0; k <= n; k++) { const t = k / n, x = x0 + (x1 - x0) * t + (R() - 0.5) * 0.7, z = z0 + (z1 - z0) * t + (R() - 0.5) * 0.7;
      if (R() < 0.7) grassTuft(leaves, { x, z, y: SAND, h: 0.55 + R() * 0.5, seed: 3000 + i * 100 + k, color: R() < 0.5 ? 0x93a260 : 0x748f4e });
      else leaves.add(lump(3500 + i * 100 + k, 0.25), at(x, SAND + 0.22, z, 0, R() * 6, 0, 0.4 + R() * 0.3, 0.3, 0.4 + R() * 0.3), vary(0x3f6a34, R, 0.12), { flat: true }); } });
  hedge({ leaves }, { x0: -22, z0: -14, x1: -21, z1: 17, h: 2.2, w: 2.2, seed: 52, leaf: [0x22442a, 0x2b5030, 0x1d3a24] });
  hedge({ leaves }, { x0: -24, z0: 32.5, x1: -2, z1: 33.5, h: 2.4, w: 2.4, seed: 53, leaf: [0x22442a, 0x2b5030, 0x1d3a24] });
  const dune = (x, z, sx, sy, sz, seed) => { props.add(lump(seed, 0.2, 2), at(x, SAND - sy * 0.25, z, 0, R() * 6.283, 0, sx, sy, sz), vary(DUNE, R, 0.08));
    for (let k = 0; k < 7; k++) { const a = R() * 6.283, d = R() * 0.6; grassTuft(leaves, { x: x + Math.cos(a) * sx * d, z: z + Math.sin(a) * sz * d, y: SAND + sy * (0.72 - d * 0.5), h: 0.7 + R() * 0.5, seed: seed * 9 + k, color: 0x8a9658 }); } };
  for (let i = 0; i < 12; i++) dune(-44 + i * 7.4 + R() * 3, -26 - R() * 7, 5 + R() * 4, 1.3 + R() * 1.1, 3.5 + R() * 2.5, 4000 + i);
  for (let i = 0; i < 7; i++) dune(-30 - R() * 8, -18 + i * 9 + R() * 3, 4 + R() * 3, 1.4 + R() * 1.2, 5 + R() * 3, 4100 + i);
  for (let i = 0; i < 6; i++) dune(-34 + i * 9 + R() * 4, 58 + R() * 14, 7 + R() * 4, 1.6 + R(), 5 + R() * 3, 4200 + i);
  // the coast curls round to a far headland with a few lights on it
  for (let i = 0; i < 9; i++) { const x = -30 + i * 24 + R() * 10, z = 205 + R() * 30 - i * 5, s = 22 + R() * 16;
    props.add(lump(4300 + i, 0.25, 1), at(x, -1, z, 0, R() * 6, 0, s, 5 + R() * 6 + (i > 3 ? 3 : 0), 14), 0x10192b, { flat: true });
    for (let k = 0; k < 5; k++) glow.add(new THREE.IcosahedronGeometry(0.34 + R() * 0.22, 0), at(x + (R() - 0.5) * s * 1.2, 1 + R() * 3.5, z - 12 - R() * 3), new THREE.Color(0.9, 0.62, 0.3)); }

  // ---- the water: surf lines along the shore, and the moon's path on the sea ----
  [[SHORE + 0.3, 0.5, 0.74], [SHORE + 2.6, 0.9, 0.6], [SHORE + 6.5, 1.2, 0.46], [SHORE + 12, 1.5, 0.36], [SHORE + 20, 1.8, 0.28], [SHORE + 31, 2.2, 0.22]].forEach(([x0, amp, k], j) => {
    const f = z => x0 + amp * Math.sin(z * 0.07 + j * 1.7) + amp * 0.5 * Math.sin(z * 0.19 + j);
    for (let z = -130; z < 230;) { const len = 2.5 + R() * 6, zc = z + len / 2; z += len * (0.75 + R() * 0.9 + j * 0.25);
      const w = (0.3 + R() * 0.5) * (j ? 1 : 2.2), c = k * (0.7 + R() * 0.3);
      lit.add(new THREE.SphereGeometry(1, 8, 4), at(f(zc), SEA + 0.012 + j * 0.002, zc, 0, Math.atan2(f(zc + 1.5) - f(zc - 1.5), 3), 0, w, 0.012, len / 2), new THREE.Color(0.6 * c, 0.7 * c, 0.86 * c)); } });
  { const az = Math.atan2(MOOD.sunOff.x, MOOD.sunOff.z), dx = Math.sin(az), dz = Math.cos(az);
    for (let i = 0; i < 190; i++) { const t = 48 + Math.pow(R(), 1.6) * 420, off = (R() - 0.5) * (5 + t * 0.11), k = (0.35 + R() * 0.65) * (1 - Math.abs(off) / (5 + t * 0.11));
      glow.add(new THREE.PlaneGeometry(1.6 + R() * 4 + t * 0.02, 0.7 + t * 0.012).rotateX(-Math.PI / 2), at(dx * t + dz * off, SEA + 0.03, -6 + dz * t - dx * off, 0, az), new THREE.Color(0.15 * k, 0.19 * k, 0.28 * k)); } }

  // ---- the moon: a pale disc far off in the glow the sky paints round it, bright enough for the lens pass to bloom ----
  { const d = 1100, p = MOON.clone().multiplyScalar(d), face = new THREE.Matrix4().lookAt(V3(), p, V3(0, 1, 0)).setPosition(p);
    glow.add(new THREE.CircleGeometry(13, 28), face, new THREE.Color(1.5, 1.52, 1.45)); glow.add(new THREE.CircleGeometry(24, 28), face.clone().multiply(at(0, 0, -2)), new THREE.Color(0.1, 0.12, 0.17)); }

  // ---- the stars: one cloud of points high over everything ----
  { const n = 650, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = R() * 6.283, y = 0.05 + Math.pow(R(), 0.8) * 0.93, r = Math.sqrt(1 - y * y), k = 0.35 + Math.pow(R(), 3) * 0.9;
      p.set([Math.cos(a) * r * 1400, y * 1400, Math.sin(a) * r * 1400], i * 3); c.set([k * 0.86, k * 0.92, k * (0.9 + R() * 0.2)], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })); stars.frustumCulled = false; stars.matrixAutoUpdate = false; g.add(stars); }

  strings.build(g);
  const shine = lit.build(new THREE.MeshBasicMaterial({ color: 0xffffff })), wash = glow.build(new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  wash.renderOrder = 2;
  g.add(flat.build(matte(0.9), { receive: true }), props.build(matte(0.86)), leaves.build(matte(0.82)), shine, wash);
  return { group: g, dispose() { g.traverse(n => { const m = /** @type {any} */ (n); if (m.isInstancedMesh) m.dispose(); }); disposeTree(g); } };
}
