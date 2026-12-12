// Nine-wicket croquet in 3D on a graded lawn, for up to four players: each on their own phone, or sharing one.
// The rules live in rules.js and the course and ball physics in course.js; this file draws the lawn, takes the stroke
// from the player's finger, and walks the turn through wickets, roquets, croquet strokes and the stakes.
import { THREE, mat, mesh, grassTexture } from '../../lib/stage.js';
import { Figure } from '../../lib/figure.js';
import { drawFace, preloadFaces } from '../../lib/portraits.js';
import { roundSummary, sideColor } from './summary.js';
import { ftIn, mph } from '../../lib/units.js';
import { netGateRuns } from '../common/world.js';
import { AimLine, ballMesh, stand, malletMesh, aimMallet, V3, clamp, lerp, ease, heading, headingOf, Clock, label } from '../common/kit.js';
import * as rules from './rules.js';
import { LAWN, R, MASS, WICKET, WICKETS, STAKES, STAKE_R, SEQ, START, COLORS, MALLET_HEAD, heightOn, makeWorld as makeCourseWorld, speedFor, reach as courseReach, inBounds, outOfBounds } from './course.js';
import * as backYard from './scene.js';
import * as turfYard from './scene-turf.js';
import { cleanCourt, courtOf } from '../common/courts.js';

// the stroke: a centre-stance pendulum. The mallet swings about a point just above the hands.
const ZB = 0.3, PY = 1.08, RT = PY - R, HEAD_HALF = 0.115, ZC = ZB - R - HEAD_HALF, TOP_DEG = 38, REACH = 0.82;
const rad = d => d * Math.PI / 180;
const topDeg = f => -TOP_DEG * Math.pow(clamp(f, 0, 1), 0.8);
const tipLocal = th => [0, Math.max(R * 0.8, PY - RT * Math.cos(rad(th))), ZC + RT * Math.sin(rad(th))];
const onShaft = (th, d) => [0, PY - (RT - d) * Math.cos(rad(th)), ZC + (RT - d) * Math.sin(rad(th))];
function joints(th, amp) {
  const s = th / TOP_DEG, lift = Math.max(0, s) * amp * 5;
  return { pelvis: [32, 0, 0], spine: [11 - lift * 0.5, 0, 0], chest: [11 - lift * 0.5, 0, 0], neck: [-8, 0, 0], head: [lift, 0, 0],
    shoulderL: [20, -4, -35], elbowL: [98, 0, 0], wristL: [0, 0, 0], shoulderR: [16, -4, -35], elbowR: [90, 0, 0], wristR: [0, 0, 0],
    hipL: [50, 6, 6], hipR: [50, 6, 6], kneeL: [40, 0, 0], kneeR: [40, 0, 0], ankleL: [8, 0, 0], ankleR: [8, 0, 0] };
}

/**
 * net: null to play on this device, or { mine: [seat, ...], send(event) } when the other players are on their own phones.
 */
export function createCroquet({ stage, hud, players, onExit, net = null, court: courtId = '' }) {
  // the court: its surface sets the ball physics and the grade (course.js) and its yard the scene
  const court = cleanCourt('croquet', courtId), place = courtOf('croquet', court), turf = court === 'turf';
  const { buildYard, MOOD, CAMERA_BOX, CANOPY = null, LAWN_LOOK = {}, LOOK_UP = 0 } = /** @type {any} */ (turf ? turfYard : backYard);
  const makeWorld = () => makeCourseWorld(court), reach = p => courseReach(p, court), height = heightOn(court);
  // how the lawn itself is drawn: grass colours, how far the skirt runs out and how far it drops to meet the yard
  const look = { a: '#6aa946', b: '#5e9c3d', stripes: 10, noise: 0.05, repeat: [4, 7], skirt: 5, drop: -0.35, rough: 0.95, line: 0xf6f6ee, ...LAWN_LOOK };
  const S = stage.scene, clock = new Clock(), root = new THREE.Group(); S.add(root);
  let s = rules.newMatch({ names: players.map(p => p.name), count: players.length });
  /** @type {any[]} */ const queue = [];
  let stance = { x: START.x, z: START.z }, step = 'aim', shot = null, playing = null;
  let world = makeWorld();
  let phase = 'idle';          // aim | swing | roll | pause | choose | wait | summary | over
  let aim = 0, pull = 0, anim = null, camMode = 'behind', disposed = false, placing = null, rollT = 0, struck = 0;
  const hAt = (x, z) => height(x, z).h;

  // ---- the lawn ----
  stage.controls.enabled = false;
  // the yard round the lawn (scene.js: Coop's backyard on a summer afternoon; scene-turf.js: the beach club at night)
  stage.setMood(MOOD);
  const yard = buildYard(); root.add(yard.group);
  { // the graded lawn, with a skirt that runs out to the yard so the grade reads against the horizon
    const M = look.skirt, w = LAWN.half * 2 + M * 2, l = LAWN.len + M * 2, g = new THREE.PlaneGeometry(w, l, 96, 160); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i) + LAWN.len / 2, ex = Math.max(0, Math.abs(x) - LAWN.half), ez = Math.max(0, -z, z - LAWN.len), out = clamp(Math.hypot(ex, ez) / M, 0, 1);
      p.setXYZ(i, x, lerp(hAt(clamp(x, -LAWN.half, LAWN.half), clamp(z, 0, LAWN.len)), look.drop, ease(out)), z);
    }
    g.computeVertexNormals();
    const t = grassTexture(look.a, look.b, look.stripes, look.noise); t.repeat.set(look.repeat[0], look.repeat[1]);
    const turf = mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: look.rough }), { cast: false, receive: true }); root.add(turf);
    // boundary string
    const pts = []; const edge = (x0, z0, x1, z1) => { for (let i = 0; i <= 40; i++) { const x = lerp(x0, x1, i / 40), z = lerp(z0, z1, i / 40); pts.push(V3(x, hAt(x, z) + 0.02, z)); } };
    edge(-LAWN.half, 0, LAWN.half, 0); edge(LAWN.half, 0, LAWN.half, LAWN.len); edge(LAWN.half, LAWN.len, -LAWN.half, LAWN.len); edge(-LAWN.half, LAWN.len, -LAWN.half, 0);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: look.line })));
  }
  const wire = mat(0xf4f3ef, { rough: 0.4, metal: 0.2 });
  for (const w of WICKETS) {
    const g = new THREE.Group(), y = hAt(w.x, w.z), half = WICKET.width / 2, leg = WICKET.height - half;
    for (const sx of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(WICKET.wire, WICKET.wire, leg + 0.08, 8), wire); c.position.set(sx * half, leg / 2 - 0.04, 0); g.add(c); }
    const arch = mesh(new THREE.TorusGeometry(half, WICKET.wire, 8, 20, Math.PI), wire); arch.position.y = leg; g.add(arch);
    g.position.set(w.x, y, w.z); root.add(g);
  }
  for (const id of ['start', 'turn']) {
    const st = STAKES[id], y = hAt(st.x, st.z), g = new THREE.Group();
    const post = mesh(new THREE.CylinderGeometry(STAKE_R, STAKE_R, 0.46, 12), mat(0xf2ead8, { rough: 0.6 })); post.position.y = 0.23; g.add(post);
    COLORS.forEach((c, i) => { const band = mesh(new THREE.CylinderGeometry(STAKE_R + 0.002, STAKE_R + 0.002, 0.045, 12), mat(c.hex, { rough: 0.5 })); band.position.y = 0.42 - i * 0.05; g.add(band); });
    g.position.set(st.x, y, st.z); root.add(g);
  }
  // the next target: a ring on the turf, an arrow showing which way to run it, and its number
  const mark = new THREE.Group(); root.add(mark);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 32).rotateX(-Math.PI / 2), ringM); mark.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 3).rotateX(Math.PI / 2), ringM); mark.add(arrow);
  const num = label('1', { size: 0.22 }); mark.add(num);

  const aimLine = new AimLine(root, 30);
  const figs = players.map(p => { const f = new Figure({ look: p.look }); f.root.visible = false; root.add(f.root); return f; });
  const facesReady = preloadFaces(players.map(p => p.look));   // the faces on the round map's pins
  const mallet = malletMesh(); mallet.visible = false; root.add(mallet);
  /** @type {(THREE.Mesh|null)[]} */ const meshes = players.map(() => null);
  const body = id => world.get(id);
  const mine = (id = s.turn) => !net || net.mine.includes(id);
  const newGame = () => rules.newMatch({ names: players.map(p => p.name), count: players.length });
  function syncMeshes() { for (const b of world.balls) { const m = meshes[b.id]; if (m) m.position.set(b.x, hAt(b.x, b.z) + b.r, b.z); } }
  function targetPoint(id = s.turn) {
    const t = rules.target(s, id); if (!t) return null;
    if (t.type === 'stake') return { x: STAKES[t.post].x, z: STAKES[t.post].z, dir: 0 };
    const w = WICKETS.find(q => q.id === t.gate); return { x: w.x, z: w.z, dir: t.dir };
  }
  const wicketNo = i => (i < 7 ? i + 1 : i);   // 1 to 7 going out, 8 to 14 coming home
  /** Every number a wicket is run as (w1 is 1 and 14, w3 only 3), for the round map. */
  const VISITS = {}; SEQ.forEach((t, i) => { if (t.type === 'wicket') (VISITS[t.gate] = VISITS[t.gate] || []).push(wicketNo(i)); });
  function placeMark() {
    const p = targetPoint(); mark.visible = !!p && phase !== 'over'; if (!p) return;
    const y = hAt(p.x, p.z); ringM.color.set(COLORS[s.turn].hex === '#1b1b1f' ? '#ffffff' : COLORS[s.turn].hex);
    ring.position.set(p.x, y + 0.015, p.z);
    arrow.visible = p.dir !== 0; arrow.position.set(p.x, y + 0.03, p.z - p.dir * 0.42); arrow.rotation.y = p.dir > 0 ? 0 : Math.PI;
    num.position.set(p.x, y + (p.dir === 0 ? 0.66 : 0.52), p.z);
    num.userData.set(p.dir === 0 ? '★' : wicketNo(s.players[s.turn].next), COLORS[s.turn].hex, s.turn === 3 ? '#15211a' : '#ffffff');
  }

  // ---- camera: on the line of aim, with the point being aimed at in the centre of the screen ----
  const turnTo = (a, b) => ((a - b + 540) % 360) - 180;   // signed degrees from b to a
  /** How far ahead the view centres: the next target when the aim is on it (or near it), otherwise a few paces. */
  function aimDist() {
    const b = body(s.turn), p = targetPoint(); if (!b || !p) return 4;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    return Math.abs(turnTo(aim, headingOf(p.x - b.x, p.z - b.z))) < 14 ? clamp(d, 1.2, 16) : clamp(d, 3, 6);
  }
  function cameraFor(b, a, d = 3) {
    const u = heading(a), k = stage.camera.aspect < 0.8 ? 1.12 : 1, y = hAt(b.x, b.z), high = camMode === 'high';
    const back = (high ? 2.5 + 0.5 * d : 3.4 + 0.75 * d) * k, up = (high ? 7 + 0.55 * d : 2.0 + 0.2 * d) * k;
    const tx = clamp(b.x + u.x * d, -LAWN.half - 2, LAWN.half + 2), tz = clamp(b.z + u.z * d, -2, LAWN.len + 2);
    // never through the fence or into a house: the camera stays inside the yard
    const cx = clamp(b.x - u.x * back, CAMERA_BOX.x0, CAMERA_BOX.x1); let cz = clamp(b.z - u.z * back, CAMERA_BOX.z0, CAMERA_BOX.z1);
    if (CANOPY && cx > CANOPY.x && cz < CANOPY.z) cz = CANOPY.z;
    // LOOK_UP (a yard may set it) lifts the low view's aim point so the sky and the yard beyond the lawn are in the picture
    return { pos: V3(cx, y + up, cz), tgt: V3(tx, hAt(clamp(tx, -LAWN.half, LAWN.half), clamp(tz, 0, LAWN.len)) + 0.1 + (high ? 0 : LOOK_UP), tz) };
  }
  const glide = (c, dur = 0.8) => stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { dur });

  // ---- the striker: stands where the ball lay when the stroke was set up, and stays there ----
  function pose(th, a) {
    const f = figs[s.turn], u = heading(a), ox = stance.x - u.x * ZB, oz = stance.z - u.z * ZB, g = hAt(ox, oz);
    const W = stand(f, { x: ox, z: oz, ground: g, yaw: a, pelvis: [0, 0.83, -0.25], joints: joints(th, clamp(pull, 0.3, 1)),
      feet: { L: [0.21, 0, 0], R: [-0.21, 0, 0] }, hands: { L: [0.012, ...onShaft(th, REACH).slice(1)], R: [-0.012, ...onShaft(th, REACH - 0.11).slice(1)] } });
    aimMallet(mallet, W(tipLocal(th)), W([0, PY, ZC]), V3(Math.cos(rad(a)), 0, -Math.sin(rad(a))));
  }
  function showStriker(on = true) { figs.forEach((f, i) => { f.root.visible = on && i === s.turn; f.setGrip('L', 0.9); f.setGrip('R', 0.9); }); mallet.visible = on; }
  /** While aiming, the striker is drawn see-through so the ball, the line and the wicket stay in view. */
  const solid = new Map();
  function ghost(on) {
    for (const [m, v] of solid) { m.transparent = v[0]; m.opacity = v[1]; m.depthWrite = v[2]; m.needsUpdate = true; }
    solid.clear(); if (!on) return;
    for (const o of [figs[s.turn].root, mallet]) o.traverse(n => {
      const m = /** @type {any} */ (n).material; if (!m || Array.isArray(m) || solid.has(m)) return;
      solid.set(m, [m.transparent, m.opacity, m.depthWrite]); m.transparent = true; m.opacity = 0.28; m.depthWrite = false; m.needsUpdate = true;
    });
  }

  // ---- HUD ----
  const P = (id = s.turn) => s.players[id];
  const sideLabel = id => rules.sideName(s, rules.sideOf(s, id));   // doubles: "Blue & Black"
  function paint() {
    // doubles: the two sides, each with its two balls' wickets together; otherwise every player
    if (s.doubles) hud.score(rules.SIDES.map((ids, side) => { const home = ids.filter(id => P(id).finished).length;
      return { name: rules.sideName(s, side), color: sideColor(ids), value: ids.reduce((a, id) => a + rules.wicketsRun(P(id)), 0), sub: home ? `${home} home` : '' }; }), 'Wickets run by each side · a side wins when both its balls are home');
    else hud.score(s.players.map(p => ({ name: p.name, color: COLORS[p.id].hex, value: rules.wicketsRun(p), sub: p.finished ? 'home' : '' })), 'Wickets run · 14 and both stakes to win');
    if (phase !== 'over') {
      const dead = s.dead.map(i => P(i).name).join(', ');
      hud.turn({ name: mine() && net ? `${P().name} (you)` : P().name, color: COLORS[s.turn].hex, detail: `${s.doubles ? `${sideLabel(s.turn)} · ` : ''}${rules.targetName(s)} · ${s.strokes} stroke${s.strokes === 1 ? '' : 's'}${dead ? ` · dead: ${dead}` : ''}` });
    }
    hud.stats([{ title: 'Players', rows: s.players.map(p => ({ name: p.name, color: COLORS[p.id].hex, cells: [s.doubles ? `${COLORS[p.id].name}, ${sideLabel(p.id)}` : COLORS[p.id].name, p.finished ? (s.doubles ? 'Home' : 'Finished') : `Next: ${rules.targetName(s, p.id)}`, `${rules.wicketsRun(p)} of 14`] })) }]);
    hud.map(drawMap);
  }
  /** The compass (which way the stroke points, and how far off the next target) above a plan of the lawn. */
  function drawMap(g, w, h) {
    g.clearRect(0, 0, w, h);
    const b = body(s.turn), tp = targetPoint(), live = phase === 'aim' || phase === 'wait' || phase === 'choose';
    // compass: up is toward the turning stake
    const cr = Math.min(30, w / 2 - 14), cx = w / 2, cy = cr + 8;
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(cx, cy, cr, 0, 7); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '700 10px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', cx, cy - cr + 8);
    for (let i = 1; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(cx + Math.sin(a) * cr, cy - Math.cos(a) * cr); g.lineTo(cx + Math.sin(a) * (cr - 5), cy - Math.cos(a) * (cr - 5)); g.stroke(); }
    let note = '';
    if (b && live) {
      const dirTo = a => [-Math.sin(rad(a)), -Math.cos(rad(a))];   // the plan is drawn as seen from the start: +x to the left
      if (tp) { const tb = headingOf(tp.x - b.x, tp.z - b.z), [tx, ty] = dirTo(tb); g.fillStyle = '#ffe14a'; g.beginPath(); g.arc(cx + tx * (cr - 1), cy + ty * (cr - 1), 4.5, 0, 7); g.fill();
        const off = turnTo(aim, tb); note = Math.abs(off) < 0.75 ? 'On target' : `${Math.abs(off).toFixed(0)}° ${off > 0 ? 'left' : 'right'}`; }
      const [nx, ny] = dirTo(aim); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - nx * 6, cy - ny * 6); g.lineTo(cx + nx * (cr - 7), cy + ny * (cr - 7)); g.stroke();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, 2.5, 0, 7); g.fill();
    }
    g.fillStyle = note === 'On target' ? '#ffe14a' : '#ffffff'; g.font = '700 11px Archivo, sans-serif'; g.fillText(note, cx, cy + cr + 11);
    // plan of the lawn
    const top = cy + cr + 24;
    if (h < top + 90) return;   // too short for the plan (a phone on its side): the compass alone
    drawPlan(g, 0, top, w, h - top, false);
  }
  /**
   * The plan of the lawn in the box (x0, y0, w, h), as seen from the start: the turning stake at the top and +x to the left.
   * Small (the corner map): the striker's wickets numbered in the order they still have to be run, the target ringed, the aim.
   * Big (the round summary): every ball with its player's face on a pin, a tag with their next target and a dashed line to it,
   * and every wicket with all its numbers. A wide box lays the lawn on its side, the turning stake to the right.
   */
  function drawPlan(g, x0, y0, w, h, big = false) {
    const across = LAWN.half * 2, flat = big && w > h * 1.15;
    const fr = big ? 15 : 0, mTop = big ? fr * 2 + 26 : 0, mBot = big ? 12 : 7, mx = big ? 14 : 7;   // big: room above the lawn for the pins
    const k = flat ? Math.min((w - mx * 2) / LAWN.len, (h - mTop - mBot) / across) : Math.min((w - mx * 2) / across, (h - mTop - mBot) / LAWN.len);
    const lw = (flat ? LAWN.len : across) * k, lh = (flat ? across : LAWN.len) * k;
    const left = x0 + (w - lw) / 2, top = big ? y0 + mTop + (h - mTop - mBot - lh) / 2 : y0;
    /** Lawn metres to the canvas. */
    const at = (x, z) => (flat ? [left + z * k, top + (LAWN.half - x) * k] : [left + (LAWN.half - x) * k, top + (LAWN.len - z) * k]);
    g.fillStyle = turf ? '#2a9a3a' : '#2f7a35'; g.fillRect(left, top, lw, lh);
    if (big) { g.fillStyle = 'rgba(255,255,255,.045)'; for (let i = 0; i < 10; i += 2) { if (flat) g.fillRect(left + lw * i / 10, top, lw / 10, lh); else g.fillRect(left, top + lh * i / 10, lw, lh / 10); } }   // mown stripes
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1; g.strokeRect(left, top, lw, lh);
    const b = body(s.turn), tp = big ? null : targetPoint();
    // each wicket carries the number of this player's next visit to it (big: all its numbers); the one to run now is ringed
    const me = P(), visit = {};
    if (!big) for (let i = SEQ.length - 1; i >= me.next; i--) if (SEQ[i].type === 'wicket') visit[SEQ[i].gate] = i;
    g.font = big ? '800 11px Archivo, sans-serif' : '700 9px Archivo, sans-serif'; g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const wk of WICKETS) {
      const hw = Math.max(5, 0.42 * k) / k, now = tp && tp.dir !== 0 && wk.x === tp.x && wk.z === tp.z, todo = big || visit[wk.id] != null;
      const [ax, ay] = at(wk.x - hw, wk.z), [bx, by] = at(wk.x + hw, wk.z);
      g.strokeStyle = now ? '#ffe14a' : todo ? '#ffffff' : 'rgba(255,255,255,.4)'; g.lineWidth = now || big ? 4 : 3; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      if (!todo) continue;
      const out = wk.x > 0.5 ? 1 : -1, [tx, ty] = at(wk.x + out * (hw + 3 / k), wk.z), text = big ? VISITS[wk.id].join(' · ') : String(wicketNo(visit[wk.id]));
      g.textAlign = flat ? 'center' : out > 0 ? 'right' : 'left'; g.textBaseline = flat ? (out > 0 ? 'bottom' : 'top') : 'middle';
      g.fillStyle = now ? '#ffe14a' : big ? '#ffffff' : 'rgba(255,255,255,.85)';
      // on its side the wickets on the centre line stand close together: their numbers go one above the other
      const lines = flat ? VISITS[wk.id].map(String) : [text], step = 12 * (out > 0 ? -1 : 1);
      (out > 0 ? lines.slice().reverse() : lines).forEach((l, i) => {
        if (big) { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeText(l, tx, ty + i * step); }
        g.fillText(l, tx, ty + i * step);
      });
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const id of ['start', 'turn']) { const [x, z] = at(STAKES[id].x, STAKES[id].z), now = tp && tp.dir === 0 && tp.z === STAKES[id].z;
      g.fillStyle = now ? '#ffe14a' : '#f2ead8'; g.strokeStyle = '#b3261e'; g.lineWidth = 2; g.beginPath(); g.arc(x, z, big ? 6 : now ? 5 : 4, 0, 7); g.fill(); g.stroke(); }
    if (big) return drawPins(g, x0, y0, w, h, at, k);
    if (tp) { const [x, z] = at(tp.x, tp.z); g.strokeStyle = '#ffe14a'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, z, 9, 0, 7); g.stroke(); }
    if (b && phase === 'aim') { const u = heading(aim), len = step === 'power' && pull > 0 ? reach(pull) : Math.max(2, aimDist()); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(...at(b.x, b.z)); g.lineTo(...at(b.x + u.x * len, b.z + u.z * len)); g.stroke(); g.setLineDash([]); }
    for (const o of world.balls) { const cur = o.id === s.turn, [x, z] = at(o.x, o.z); g.fillStyle = COLORS[o.id].hex; g.strokeStyle = '#ffffff'; g.lineWidth = cur ? 2 : 1; g.beginPath(); g.arc(x, z, cur ? 5 : 4, 0, 7); g.fill(); g.stroke(); }
  }
  /** The round map's balls: a dashed line to each one's next target, and a pin above it with the player's face and a tag. */
  function drawPins(g, x0, y0, w, h, at, k) {
    const dark = id => COLORS[id].hex === '#1b1b1f';
    for (const o of world.balls) {   // the lines first, under everything
      const t = targetPoint(o.id); if (!t || !s.players[o.id] || s.players[o.id].finished) continue;
      const [bx, by] = at(o.x, o.z), [tx, ty] = at(t.x, t.z);
      g.setLineDash([6, 5]); g.lineCap = 'round';
      g.strokeStyle = dark(o.id) ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      g.strokeStyle = COLORS[o.id].hex; g.lineWidth = 2.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      g.setLineDash([]); g.lineWidth = 2; g.beginPath(); g.arc(tx, ty, 7, 0, 7); g.stroke();
    }
    g.setLineDash([]);
    const fr = Math.max(13, Math.min(19, k * 0.6)), lift = fr * 2.2, pad = 3, font = '700 12px Archivo, sans-serif'; g.font = font;
    const pins = world.balls.filter(o => s.players[o.id]).map(o => {
      const p = s.players[o.id], [bx, by] = at(o.x, o.z), tag = `${p.name} · ${p.finished ? 'Home' : rules.targetName(s, o.id)}`, tw = g.measureText(tag).width + 14;
      const hx = clamp(bx, x0 + fr + 3, x0 + w - fr - 3), right = hx + fr + 6 + tw < x0 + w - 2;
      return { o, p, bx, by, hx, hy: by - lift, tag, tw, right };
    });
    // keep the pins and their tags apart: push overlapping ones up and down until they clear (a few rounds is plenty for four)
    const box = q => [q.right ? q.hx - fr : q.hx - fr - 6 - q.tw, q.hy - fr, q.right ? q.hx + fr + 6 + q.tw : q.hx + fr, q.hy + fr];
    for (let n = 0; n < 24; n++) {
      let moved = false;
      for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) {
        const a = box(pins[i]), c = box(pins[j]); if (a[2] + pad <= c[0] || c[2] + pad <= a[0] || a[3] + pad <= c[1] || c[3] + pad <= a[1]) continue;
        const [up, dn] = pins[i].hy <= pins[j].hy ? [pins[i], pins[j]] : [pins[j], pins[i]], need = (up.hy + fr * 2 + pad - dn.hy) / 2 + 0.5;
        up.hy -= need; dn.hy += need; moved = true;
      }
      for (const q of pins) q.hy = clamp(q.hy, y0 + fr + 3, y0 + h - fr - 3);
      if (!moved) break;
    }
    pins.sort((a, c) => a.hy - c.hy);
    for (const q of pins) {
      const id = q.o.id, col = COLORS[id].hex, ring = dark(id) ? '#ffffff' : col, next = id === s.turn;
      // the pin: a stem from the ball up to the face, the face ringed in the ball's colour
      g.lineCap = 'round'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(q.bx, q.by); g.lineTo(q.hx, q.hy + fr); g.stroke();
      g.strokeStyle = ring; g.lineWidth = 2.5; g.beginPath(); g.moveTo(q.bx, q.by); g.lineTo(q.hx, q.hy + fr); g.stroke();
      g.fillStyle = col; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(q.bx, q.by, 5, 0, 7); g.fill(); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(q.hx, q.hy, fr + 3.5, 0, 7); g.fill();
      if (dark(id)) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.stroke(); }
      drawFace(g, players[id].look, q.p.name, q.hx, q.hy, fr, '#2f7a35');
      // the tag: name and next target; the player who plays next is outlined in gold
      const tx = q.right ? q.hx + fr + 6 : q.hx - fr - 6 - q.tw, ty = q.hy - 11;
      g.fillStyle = 'rgba(16,14,13,.88)'; g.beginPath(); if (g.roundRect) g.roundRect(tx, ty, q.tw, 22, 6); else g.rect(tx, ty, q.tw, 22); g.fill();
      g.strokeStyle = next ? '#e9c46a' : ring; g.lineWidth = next ? 2 : 1.5; g.stroke();
      g.fillStyle = '#ffffff'; g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(q.tag, tx + 7, ty + 11.5);
    }
  }
  function actions() {
    if (phase === 'choose') { hud.actions([{ label: 'Croquet stroke', primary: true, onClick: () => choose('croquet') }, { label: 'Mallet head away', onClick: () => choose('mallet') }]); return; }
    if (phase !== 'aim') { hud.actions([]); return; }
    const turn = k => n => { aim += k * Math.min(3, 0.25 + n * 0.08); replace(); refresh(true); };
    hud.actions(step === 'aim'
      ? [{ label: '◀', hold: turn(1), aria: 'Turn left' }, { label: '▶', hold: turn(-1), aria: 'Turn right' },
        { label: 'Target', onClick: () => { autoAim(); replace(); refresh(true); }, aria: 'Aim at the next target' },
        { label: 'Set power', primary: true, onClick: () => setStep('power'), aria: 'Lock the aim and set the power' }]
      : [{ label: 'Back to aim', onClick: () => setStep('aim') },
        { label: camMode === 'behind' ? 'High view' : 'Low view', onClick: () => { camMode = camMode === 'behind' ? 'high' : 'behind'; refresh(true); actions(); }, aria: 'Change the view' }]);
  }

  // ---- a turn: aim first, then power ----
  function autoAim() {
    const b = body(s.turn), p = targetPoint(); if (!p || !b) return;
    aim = headingOf(p.x - b.x, p.z - b.z);
  }
  /** During a croquet or mallet-head placement the striker's ball sits against (or a mallet head from) the ball it hit, on the line of aim. */
  function replace() {
    const b = body(s.turn);
    if (placing) {
      const o = body(placing.ball), u = heading(aim), mal = placing.option === 'mallet', d = o.r + b.r + (mal ? MALLET_HEAD : 0.0005);
      // croquet stroke: behind the other ball, to drive both. Mallet head away: in front of it, so the stroke is clear of it.
      const k = mal ? 1 : -1;
      b.x = clamp(o.x + k * u.x * d, -LAWN.half + b.r, LAWN.half - b.r); b.z = clamp(o.z + k * u.z * d, b.r, LAWN.len - b.r); syncMeshes();
    }
    stance = { x: b.x, z: b.z };
  }
  function setStep(to) {
    if (phase !== 'aim') return;
    step = to; pull = 0; actions();
    hud.hint(to === 'aim' ? (placing ? (placing.option === 'croquet' ? 'Croquet stroke: drag left or right to choose the line for both balls' : 'Your ball is a mallet head away. Drag left or right to aim') : 'Drag left or right to aim, then set the power') : 'Pull down for power and let go to strike');
    refresh(true);
  }
  function refresh(moveCam = false) {
    if (phase !== 'aim') return;
    const b = body(s.turn), u = heading(aim), power = step === 'power';
    pose(topDeg(power ? pull : 0), aim);
    aimLine.set(b.x, b.z, u.x, u.z, power && pull > 0 ? Math.max(0.8, reach(pull)) : Math.max(2, aimDist()), hAt, power && pull > 0);
    hud.power(power ? { value: pull, text: pull > 0 ? `${mph(speedFor(pull))} · about ${ftIn(reach(pull))} on the level` : 'Pull down to set the power' } : null);
    hud.map(drawMap);
    if (moveCam) glide(cameraFor(b, aim, aimDist()), 0.18);
    stage.shadowFocus(V3(b.x, hAt(b.x, b.z), b.z), 8); stage.invalidate();
  }
  function enter(p) { // a ball comes into play in front of the start stake, beside any ball already lying there
    let x = START.x; while (world.balls.some(o => Math.hypot(o.x - x, o.z - START.z) < 2 * R + 0.01)) x += 2 * R + 0.02;
    addBall(p.id, x, START.z); p.inPlay = true;
  }
  function addBall(id, x, z) {
    if (!body(id)) world.add(id, x, z, R, MASS); else { const b = body(id); b.x = x; b.z = z; }
    if (!meshes[id]) { const m = ballMesh(R, COLORS[id].hex); root.add(m); meshes[id] = m; }
    syncMeshes();
  }
  /** Whatever comes next: the win, the choice after a roquet, the next stroke, or waiting for someone else's. */
  function proceed(first = true) {
    if (disposed) return;
    ghost(false); paint(); placeMark();
    if (s.phase === 'over') { phase = 'over'; showStriker(false); mark.visible = false; aimLine.hide(); hud.turn(null); hud.actions([]); hud.power(null); hud.hint('');
      const side = s.doubles && s.winSide != null ? rules.SIDES[s.winSide] : null;
      hud.banner({ title: side ? `${rules.sideName(s, s.winSide)} win!` : `${P(s.winner).name} wins!`,
        lines: [side ? `${side.map(id => P(id).name).join(' and ')}: both balls home in ${s.turns} turns` : `All 14 wickets and both stakes in ${s.turns} turns`], actions: [{ label: 'Rematch', primary: true, onClick: () => { rematch(); if (net) net.send({ t: 'rematch' }); } }, { label: net ? 'Leave' : 'Change game', onClick: onExit }] }); pump(); return; }
    if (!mine() || queue.length) return wait();   // someone else's turn, or strokes from the room still to show
    if (s.phase === 'croquet') { phase = 'choose'; showStriker(false); aimLine.hide(); hud.power(null); actions(); hud.hint(`You hit ${P(s.pending.ball).name}. Take the croquet stroke, or place a mallet head away.`);
      const o = body(s.pending.ball); glide(cameraFor(o, aim, 3), 0.7); return; }
    beginStroke(first);
  }
  function wait() { // someone else's turn, on their own phone
    phase = 'wait'; anim = null; aimLine.hide(); hud.power(null); hud.actions([]);
    const p = P(); if (!p.inPlay) enter(p);
    const b = body(s.turn); stance = { x: b.x, z: b.z }; autoAim(); showStriker(); pose(0, aim);
    glide(cameraFor(b, aim, aimDist()), 0.9); paint(); placeMark();
    hud.hint(`Waiting for ${p.name} to play`); stage.invalidate();
    pump();
  }
  function beginStroke(first = false) {
    if (disposed) return;
    const p = P(); if (!p.inPlay) enter(p);
    phase = 'aim'; step = 'aim'; pull = 0; anim = null;
    if (first || !placing) autoAim();
    replace(); showStriker(); ghost(true); placeMark(); paint();
    glide(cameraFor(body(s.turn), aim, aimDist()), first ? 1.0 : 0.7);
    if (net) hud.attention('Your turn');
    setStep('aim');
  }
  function release(power) {
    if (phase !== 'aim') return;
    replace(); const v = clamp(power, 0.04, 1);
    phase = 'swing'; pull = v; ghost(false); aimLine.hide(); hud.power(null); hud.actions([]); hud.hint('');
    anim = { t: 0, a: aim, v, hit: false };
  }
  function strike(a, v) {
    const b = body(s.turn), u = heading(a), sp = speedFor(v);
    shot = { t: 'stroke', by: s.turn, a, p: v, from: { x: b.x, z: b.z } };
    world.events.length = 0; world.strike(b, u.x * sp, u.z * sp);
    phase = 'roll'; rollT = 0; struck = sp; placing = null;
  }
  function settled() {
    if (playing) { // someone else's stroke, shown here: take their result as it stands
      const ev = playing, was = roundOf(); playing = null; applySnap(ev.after); hud.log(ev.line); hud.toast(ev.toast); phase = 'pause';
      const go = () => { if (queue.length) { phase = 'wait'; pump(); } else proceed(true); };
      clock.after(0.9, () => (roundDone(was) ? roundEnd(go) : go())); return;
    }
    const name = P().name, events = netGateRuns(world.events), was = roundOf();
    const before = P().next, turnsBefore = s.turns, r = rules.resolveStroke(s, events), again = s.turns === turnsBefore;
    for (const id of r.outOfPlay) takeOff(id);   // doubles: a ball home while its partner plays on leaves the lawn
    const moved = world.balls.filter(b => outOfBounds(b));
    for (const b of moved) {   // a ball off the lawn comes back a mallet head inside the boundary, clear of any ball already there
      inBounds(b); const along = Math.abs(b.x) > LAWN.half - MALLET_HEAD - 0.001 ? 'z' : 'x'; let n = 0;
      while (n++ < 8 && world.balls.some(o => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r + 0.005)) b[along] += (b[along] < (along === 'z' ? LAWN.len / 2 : 0) ? 1 : -1) * (2 * R + 0.01);
    }
    syncMeshes();
    const bits = [];
    if (r.wickets) bits.push(r.wickets === 2 ? 'Two wickets in one stroke: two more strokes' : `Through wicket ${wicketNo(before)}: one more stroke`);
    if (r.stake === 'turn') bits.push('Hit the turning stake: one more stroke');
    if (r.roquet !== null) bits.push(`Roquet on ${P(r.roquet).name}: two strokes`);
    for (const id of r.others) bits.push(`${P(id).name} was knocked on to the next target`);
    for (const id of r.outOfPlay) bits.push(`${P(id).name} is home and leaves the lawn`);
    if (moved.length) bits.push(`${moved.map(b => P(b.id).name).join(' and ')} went off the lawn and comes back in`);
    if (s.phase === 'over') bits.push(`${P(s.winner).name} hits the finishing stake${s.doubles && s.winSide != null ? `: ${rules.sideName(s, s.winSide)} win` : ''}`);
    const line = `${name}: ${mph(struck)}${bits.length ? ' · ' + bits.join(' · ') : again ? ' · continuation stroke' : ' · turn over'}`;
    const toast = bits.length ? bits.join('. ') + '.' : (again ? `${name}: one stroke left` : players.length === 1 ? 'Turn over. New turn: one stroke' : `${P().name} to play`);
    hud.log(line); hud.toast(toast);
    if (net) net.send({ ...shot, line, toast, after: snap() });
    phase = 'pause'; showStriker(false); paint(); placeMark();
    clock.after(s.phase === 'stroke' ? (r.turnOver ? 1.4 : 0.8) : 0.5, () => (roundDone(was) ? roundEnd(() => proceed(true)) : proceed(true)));
  }
  /** A ball that has finished leaves the lawn: out of the physics and off the screen (and so out of the snapshot the others get). */
  function takeOff(id) {
    world.balls = world.balls.filter(b => b.id !== id);
    const m = meshes[id]; if (m) { root.remove(m); m.geometry.dispose(); meshes[id] = null; }
  }
  // ---- the end of a round (every player has had a turn): the plan of the lawn, large, for 5 s ----
  const roundOf = () => s.round ?? 1;   // a snapshot from before rounds were counted has none: round 1
  /** Did the stroke just settled finish a round? Only with company, and not when it won the match. */
  const roundDone = was => players.length >= 2 && s.phase !== 'over' && roundOf() > was;
  /**
   * The round card: the corner map grows to the middle with every ball's player on it. The next stroke (ours or a replay
   * of one from the room, which waits in the queue: pump needs 'wait') only starts when it closes; then.
   */
  function roundEnd(then) {
    if (disposed) return;
    phase = 'summary'; anim = null; showStriker(false); mark.visible = false; aimLine.hide(); hud.actions([]); hud.power(null); hud.hint(''); stage.invalidate();
    const card = roundSummary(s, world.balls), label = `Map of the lawn: ${card.rows.map(r => `${r.name} ${r.value}`).join(', ')}`;
    const shown = hud.summary({ ...card, canvas: { draw: (g, w, h) => drawPlan(g, 0, 0, w, h, true), label, fromMap: true }, seconds: 5,
      onDone: () => { if (!disposed && phase === 'summary') { phase = 'pause'; then(); } } });
    if (!shown) { phase = 'pause'; then(); return; }   // nothing on screen (someone left): carry on
    facesReady.then(() => shown.redraw());
  }
  function choose(option) {
    if (phase !== 'choose') return;
    const ball = rules.chooseCroquet(s, option); placing = { ball, option };
    hud.log(`${P().name} ${option === 'croquet' ? 'takes the croquet stroke' : 'places a mallet head away'}`);
    // start pointed at the next target, the roqueted ball going with it
    const o = body(ball), p = targetPoint(); aim = p ? headingOf(p.x - o.x, p.z - o.z) : aim;
    beginStroke(false);
  }
  function rematch() {
    hud.banner(null); hud.summary(null); clock.clear(); queue.length = 0; playing = null; anim = null; for (const m of meshes) if (m) root.remove(m); meshes.fill(null);
    world = makeWorld(); s = newGame(); placing = null; hud.log('New match'); proceed(true);
  }

  // ---- playing with people on other phones: every stroke travels as its aim, its power and the lie it left ----
  const snap = () => ({ s: JSON.parse(JSON.stringify(s)), balls: world.balls.map(b => ({ id: b.id, x: b.x, z: b.z })) });
  function applySnap(o) {
    s = JSON.parse(JSON.stringify(o.s)); world = makeWorld(); placing = null;
    meshes.forEach((m, id) => { if (m && !o.balls.some(b => b.id === id)) { root.remove(m); meshes[id] = null; } });
    for (const b of o.balls) addBall(b.id, b.x, b.z);
  }
  /** Strokes arriving from the room. One at a time they are shown as they were played; a backlog is skipped to its last lie. */
  function pump() {
    if (disposed || !queue.length || playing || (phase !== 'wait' && phase !== 'over')) return;
    if (queue.length > 1 || queue[0].t !== 'stroke') {
      const all = queue.splice(0), reset = all.map(e => e.t).lastIndexOf('rematch'), last = all.filter((e, i) => i > reset && e.t === 'stroke').pop();
      if (reset >= 0) { hud.banner(null); world = makeWorld(); s = newGame(); meshes.forEach((m, id) => { if (m) { root.remove(m); meshes[id] = null; } }); hud.log('New match'); }
      const was = roundOf();
      if (last) { applySnap(last.after); hud.log(last.line); }
      if (reset < 0 && !last) return;
      hud.banner(null); if (roundDone(was)) roundEnd(() => proceed(true)); else proceed(true); return;
    }
    const ev = queue.shift();
    if (ev.by !== s.turn || s.phase === 'over') { const was = roundOf(); applySnap(ev.after); hud.log(ev.line); if (roundDone(was)) roundEnd(() => proceed(true)); else proceed(true); return; }   // out of step: take their lie
    playing = ev; P().inPlay = true; addBall(ev.by, ev.from.x, ev.from.z); stance = { x: ev.from.x, z: ev.from.z };
    aim = ev.a; pull = ev.p; showStriker(); ghost(false); hud.hint(`${P().name} plays`);
    glide(cameraFor(body(ev.by), aim, 4), 0.5);
    phase = 'swing'; anim = { t: 0, a: ev.a, v: ev.p, hit: false };
  }

  // ---- the frame loop ----
  function frame(dt) {
    if (disposed) return;
    clock.tick(dt);
    if (anim) {
      anim.t += dt; const { a, v } = anim, top = topDeg(v), TF = 0.16 + 0.1 * (1 - v), fin = 12 + 26 * v, TT = 0.3 + 0.2 * v;
      let th;
      if (anim.t < TF) { const u = anim.t / TF; th = top * (1 - u * u); }
      else { if (!anim.hit) { anim.hit = true; strike(a, v); } const u = clamp((anim.t - TF) / TT, 0, 1); th = fin * (1 - (1 - u) * (1 - u)); }
      if (figs[s.turn].root.visible) pose(th, a);   // the striker finishes the swing where they stand; only the ball travels
      stage.invalidate();
      if (anim.t > TF + TT + 0.5) anim = null;
    }
    if (phase === 'roll') {
      let n = Math.max(1, Math.round(dt / world.dt)); while (n-- > 0 && world.moving) world.step();
      for (const b of world.balls) if (Math.abs(b.x) > LAWN.half + 2.5 || b.z < -2.5 || b.z > LAWN.len + 2.5) { b.vx = b.vz = 0; b.moving = false; }
      syncMeshes(); rollT += dt;
      const b = body(s.turn), sp = Math.hypot(b.vx, b.vz), k = 1 - Math.pow(0.06, dt);
      if (sp > 0.3) { const c = cameraFor(b, headingOf(b.vx, b.vz), 3); stage.place(c.pos, c.tgt, k * 0.6); } else stage.place(stage.camera.position, V3(b.x, hAt(b.x, b.z), b.z), k);
      stage.shadowFocus(V3(b.x, 0, b.z), 8); stage.invalidate();
      if (!world.moving || rollT > 30) { world.halt(); settled(); }
    }
  }
  const off = stage.onFrame(frame);
  let from = 0;
  const drag = hud.drag({
    enabled: () => phase === 'aim',
    onStart() { from = aim; },
    onMove(d) {
      if (phase !== 'aim') return;   // the turn moved on under the finger
      if (step === 'aim') { aim = from - d.dx * 80; replace(); refresh(true); }
      else { pull = clamp(d.py / Math.min(280, d.h * 0.36), 0, 1); refresh(); }
    },
    onEnd(d, ok) { if (phase !== 'aim' || step !== 'power') return; if (ok && pull >= 0.06) release(pull); else { pull = 0; refresh(); } },
    onKey(key) {
      if (step === 'aim') {
        if (key === 'ArrowLeft' || key === 'ArrowRight') { aim += key === 'ArrowLeft' ? 1 : -1; replace(); refresh(true); return true; }
        if (key === 'Enter') { setStep('power'); return true; }
      } else {
        if (key === 'ArrowDown' || key === 'ArrowUp') { pull = clamp(pull + (key === 'ArrowDown' ? 0.05 : -0.05), 0, 1); refresh(); return true; }
        if (key === 'Enter' && pull >= 0.06) { release(pull); return true; }
        if (key === 'Escape') { setStep('aim'); return true; }
      }
      return false;
    },
  });
  hud.howTo([['Aim', 'Drag left or right on the lawn, or hold the arrows, to turn. Your next wicket starts in the middle of the screen; Target puts it back there.'],
    ['Power', 'Tap Set power, then pull down and let go. The further you pull, the harder the stroke.'],
    ['Compass and map', 'The yellow dot on the compass is your next wicket; the white needle is your aim. The map numbers the wickets in the order you still have to run them.'],
    ['Wickets', 'Run your next wicket the way the arrow points for one more stroke. Two in one stroke gives two. The turning stake gives one.'],
    ['Roquet', 'Hit another ball for two strokes: the croquet stroke with the balls touching, then one more. Or place your ball a mallet head away and play one.'],
    ['Deadness', 'You can roquet each ball once a turn. Running your next wicket lets you hit them all again.'],
    ['Doubles', 'With four players it is two against two: Blue & Black against Red & Yellow, partners taking turns in colour order. A side wins when both its balls have hit the finishing stake. A ball that gets home first leaves the lawn while its partner plays on. You may roquet your partner\'s ball.'],
    ['The lawn', `${place.name}: ${place.surface.toLowerCase()}. ${turf ? 'It is level and fast: a ball runs a long way and keeps its line, and one that leaves the lawn comes back a mallet head inside.' : 'The long grass slows every ball, so strike firmly. The lawn is graded: balls curve down the mounds and into the hollows.'} Hit the finishing stake after all 14 wickets to win.`]]);
  hud.log(`Croquet: ${players.length} player${players.length === 1 ? '' : 's'}, nine wickets, ${ftIn(LAWN.len)} lawn`);
  hud.log(`${place.name}: ${place.surface.toLowerCase()}, ${place.pace.toLowerCase()}`);
  hud.map(drawMap, { open: true });
  { const c = cameraFor(START, 0, 4); stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { instant: true }); }
  clock.after(0.2, () => proceed(true));

  return {
    id: 'croquet', court, get state() { return s; }, get phase() { return phase; }, get step() { return step; }, get aim() { return aim; }, world: () => world,
    tick(sec) { for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60); stage.stepAnim(1 / 60); } stage.invalidate(); },
    /** Tests: set the power without a finger. */
    pull(p) { if (phase !== 'aim') return; if (step !== 'power') setStep('power'); pull = p; refresh(); },
    /** Tests: aim (degrees, or null to keep the aim) and strike. */
    stroke(power, aimDeg) { if (aimDeg != null) { aim = aimDeg; replace(); } release(power); },
    choose, snapshot: snap,
    /** Tests: is the end-of-round card holding the game? */
    get summary() { return phase === 'summary'; },
    /** Strokes played on other phones, in order. */
    remote(events) {
      queue.push(...events);
      // the room is ahead of this phone (it rejoined, or fell out of step): stop waiting for a stroke here and take the room's
      if (phase === 'aim' || phase === 'choose') { ghost(false); aimLine.hide(); hud.power(null); hud.actions([]); phase = 'wait'; }
      pump();
    },
    dispose() { disposed = true; ghost(false); off(); drag(); clock.clear(); hud.banner(null); hud.summary(null); hud.map(null); S.remove(root); yard.dispose(); stage.resetMood(); },
  };
}
