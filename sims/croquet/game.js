// Nine-wicket croquet in 3D on a graded lawn, for one to four players passing one device.
// The rules live in rules.js and the course and ball physics in course.js; this file draws the lawn, takes the stroke
// from the player's finger, and walks the turn through wickets, roquets, croquet strokes and the stakes.
import { THREE, mat, mesh, grassTexture } from '../../lib/stage.js';
import { Figure } from '../../lib/figure.js';
import { ftIn, mph } from '../../lib/units.js';
import { netGateRuns } from '../common/world.js';
import { AimLine, ballMesh, stand, malletMesh, aimMallet, V3, clamp, lerp, ease, heading, headingOf, Clock, label } from '../common/kit.js';
import * as rules from './rules.js';
import { LAWN, R, MASS, WICKET, WICKETS, STAKES, STAKE_R, START, COLORS, MALLET_HEAD, height, makeWorld, speedFor, reach, inBounds, outOfBounds } from './course.js';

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

export function createCroquet({ stage, hud, players, onExit }) {
  const S = stage.scene, clock = new Clock(), root = new THREE.Group(); S.add(root);
  let s = rules.newMatch({ names: players.map(p => p.name), count: players.length });
  let world = makeWorld();
  let phase = 'idle';          // aim | swing | roll | pause | choose | over
  let aim = 0, pull = 0, drag = 0, anim = null, camMode = 'behind', disposed = false, placing = null, rollT = 0, struck = 0;
  const hAt = (x, z) => height(x, z).h;

  // ---- the lawn ----
  stage.controls.enabled = false;
  stage.scene.fog.near = 45; stage.scene.fog.far = 280;
  const yard = mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map: (() => { const t = grassTexture('#4c8838', '#478234', 8, 0.07); t.repeat.set(34, 34); return t; })(), roughness: 1 }), { cast: false, receive: true });
  yard.rotation.x = -Math.PI / 2; yard.position.set(0, -0.35, LAWN.len / 2); root.add(yard);
  { // the graded lawn, with a skirt that runs out to the yard so the grade reads against the horizon
    const M = 5, w = LAWN.half * 2 + M * 2, l = LAWN.len + M * 2, g = new THREE.PlaneGeometry(w, l, 96, 160); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i) + LAWN.len / 2, ex = Math.max(0, Math.abs(x) - LAWN.half), ez = Math.max(0, -z, z - LAWN.len), out = clamp(Math.hypot(ex, ez) / M, 0, 1);
      p.setXYZ(i, x, lerp(hAt(clamp(x, -LAWN.half, LAWN.half), clamp(z, 0, LAWN.len)), -0.35, ease(out)), z);
    }
    g.computeVertexNormals();
    const t = grassTexture('#6aa946', '#5e9c3d', 10, 0.05); t.repeat.set(4, 7);
    const turf = mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), { cast: false, receive: true }); root.add(turf);
    // boundary string
    const pts = []; const edge = (x0, z0, x1, z1) => { for (let i = 0; i <= 40; i++) { const x = lerp(x0, x1, i / 40), z = lerp(z0, z1, i / 40); pts.push(V3(x, hAt(x, z) + 0.02, z)); } };
    edge(-LAWN.half, 0, LAWN.half, 0); edge(LAWN.half, 0, LAWN.half, LAWN.len); edge(LAWN.half, LAWN.len, -LAWN.half, LAWN.len); edge(-LAWN.half, LAWN.len, -LAWN.half, 0);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf6f6ee })));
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
  const mallet = malletMesh(); mallet.visible = false; root.add(mallet);
  /** @type {(THREE.Mesh|null)[]} */ const meshes = players.map(() => null);
  const body = id => world.get(id);
  function syncMeshes() { for (const b of world.balls) { const m = meshes[b.id]; if (m) m.position.set(b.x, hAt(b.x, b.z) + b.r, b.z); } }
  function targetPoint(id = s.turn) {
    const t = rules.target(s, id); if (!t) return null;
    if (t.type === 'stake') return { x: STAKES[t.post].x, z: STAKES[t.post].z, dir: 0 };
    const w = WICKETS.find(q => q.id === t.gate); return { x: w.x, z: w.z, dir: t.dir };
  }
  function placeMark() {
    const p = targetPoint(); mark.visible = !!p && phase !== 'over'; if (!p) return;
    const y = hAt(p.x, p.z); ringM.color.set(COLORS[s.turn].hex === '#1b1b1f' ? '#ffffff' : COLORS[s.turn].hex);
    ring.position.set(p.x, y + 0.015, p.z);
    arrow.visible = p.dir !== 0; arrow.position.set(p.x, y + 0.03, p.z - p.dir * 0.42); arrow.rotation.y = p.dir > 0 ? 0 : Math.PI;
    num.position.set(p.x, y + (p.dir === 0 ? 0.66 : 0.52), p.z);
    const i = s.players[s.turn].next; num.userData.set(p.dir === 0 ? '★' : (i < 7 ? i + 1 : i), COLORS[s.turn].hex, s.turn === 3 ? '#15211a' : '#ffffff');
  }

  // ---- camera ----
  function cameraFor(b, a) {
    const u = heading(a), narrow = stage.camera.aspect < 0.8, y = hAt(b.x, b.z), high = camMode === 'high';
    // behind the striker and a step to the right, so the body does not hide the ball or the line to the wicket
    const back = high ? 5.5 : narrow ? 4.6 : 3.9, up = high ? 8.5 : narrow ? 2.8 : 2.2, side = high ? 0 : narrow ? 1.15 : 1.35, ahead = high ? 2.2 : 3.4;
    return { pos: V3(b.x - u.x * back - u.z * side, y + up, b.z - u.z * back + u.x * side), tgt: V3(b.x + u.x * ahead, y + 0.15, b.z + u.z * ahead) };
  }
  const glide = (c, dur = 0.8) => stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { dur });

  // ---- the striker ----
  function pose(th, a) {
    const b = body(s.turn), f = figs[s.turn], u = heading(a), ox = b.x - u.x * ZB, oz = b.z - u.z * ZB, g = hAt(ox, oz);
    const W = stand(f, { x: ox, z: oz, ground: g, yaw: a, pelvis: [0, 0.83, -0.25], joints: joints(th, clamp(pull, 0.3, 1)),
      feet: { L: [0.21, 0, 0], R: [-0.21, 0, 0] }, hands: { L: [0.012, ...onShaft(th, REACH).slice(1)], R: [-0.012, ...onShaft(th, REACH - 0.11).slice(1)] } });
    aimMallet(mallet, W(tipLocal(th)), W([0, PY, ZC]), V3(Math.cos(rad(a)), 0, -Math.sin(rad(a))));
    stage.shadowFocus(V3(b.x, g, b.z), 8);
  }
  function showStriker(on = true) { figs.forEach((f, i) => { f.root.visible = on && i === s.turn; f.setGrip('L', 0.9); f.setGrip('R', 0.9); }); mallet.visible = on; }

  // ---- HUD ----
  const P = (id = s.turn) => s.players[id];
  function paint() {
    hud.score(s.players.map(p => ({ name: p.name, color: COLORS[p.id].hex, value: rules.wicketsRun(p), sub: p.finished ? 'home' : '' })), 'Wickets run · 14 and both stakes to win');
    if (phase !== 'over') {
      const dead = s.dead.map(i => P(i).name).join(', ');
      hud.turn({ name: P().name, color: COLORS[s.turn].hex, detail: `${rules.targetName(s)} · ${s.strokes} stroke${s.strokes === 1 ? '' : 's'}${dead ? ` · dead: ${dead}` : ''}` });
    }
    hud.stats([{ title: 'Players', rows: s.players.map(p => ({ name: p.name, color: COLORS[p.id].hex, cells: [COLORS[p.id].name, p.finished ? 'Finished' : `Next: ${rules.targetName(s, p.id)}`, `${rules.wicketsRun(p)} of 14`] })) }]);
    hud.map(drawMap);
  }
  function drawMap(g, w, h) {
    const pad = 8, k = Math.min((w - pad * 2) / (LAWN.half * 2), (h - pad * 2) / LAWN.len), X = x => w / 2 - x * k, Z = z => h - pad - z * k;
    g.clearRect(0, 0, w, h); g.fillStyle = '#4f9440'; g.fillRect(X(LAWN.half), Z(LAWN.len), LAWN.half * 2 * k, LAWN.len * k);
    g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.strokeRect(X(LAWN.half), Z(LAWN.len), LAWN.half * 2 * k, LAWN.len * k);
    const tp = targetPoint();
    for (const wk of WICKETS) { g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(wk.x - 0.35), Z(wk.z)); g.lineTo(X(wk.x + 0.35), Z(wk.z)); g.stroke(); }
    for (const id of ['start', 'turn']) { g.fillStyle = '#f2ead8'; g.beginPath(); g.arc(X(STAKES[id].x), Z(STAKES[id].z), 3, 0, 7); g.fill(); }
    if (tp) { g.strokeStyle = '#ffe14a'; g.lineWidth = 2; g.beginPath(); g.arc(X(tp.x), Z(tp.z), 7, 0, 7); g.stroke(); }
    for (const b of world.balls) { g.fillStyle = COLORS[b.id].hex; g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.arc(X(b.x), Z(b.z), 4, 0, 7); g.fill(); g.stroke(); }
  }
  function actions() {
    if (phase === 'choose') { hud.actions([{ label: 'Croquet stroke', primary: true, onClick: () => choose('croquet') }, { label: 'Mallet head away', onClick: () => choose('mallet') }]); return; }
    hud.actions(phase === 'aim' ? [{ label: '◀', hold: n => { aim += Math.min(4, 0.5 + n * 0.12); replace(); refresh(true); }, aria: 'Turn left' },
      { label: 'Aim', onClick: () => { autoAim(); replace(); refresh(true); }, aria: 'Aim at the next target' },
      { label: camMode === 'behind' ? 'High' : 'Low', onClick: () => { camMode = camMode === 'behind' ? 'high' : 'behind'; refresh(true); actions(); }, aria: 'Change the view' },
      { label: '▶', hold: n => { aim -= Math.min(4, 0.5 + n * 0.12); replace(); refresh(true); }, aria: 'Turn right' }] : []);
  }

  // ---- a turn ----
  function autoAim() {
    const b = body(s.turn), p = targetPoint(); if (!p || !b) return;
    // aim at the mouth of the wicket from the side it must be run from; once past that line, at the wicket itself
    const tz = p.dir && (p.z - b.z) * p.dir > 0.5 ? p.z - p.dir * 0.15 : p.z;
    aim = headingOf(p.x - b.x, tz - b.z);
  }
  /** During a croquet or mallet-head placement the striker's ball sits behind the roqueted ball on the line of aim. */
  function replace() {
    if (!placing) return;
    const o = body(placing.ball), b = body(s.turn), u = heading(aim), mal = placing.option === 'mallet', d = o.r + b.r + (mal ? MALLET_HEAD : 0.0005);
    // croquet stroke: behind the other ball, to drive both. Mallet head away: in front of it, so the stroke is clear of it.
    const k = mal ? 1 : -1;
    b.x = clamp(o.x + k * u.x * d, -LAWN.half + b.r, LAWN.half - b.r); b.z = clamp(o.z + k * u.z * d, b.r, LAWN.len - b.r); syncMeshes();
  }
  function refresh(moveCam = false) {
    if (phase !== 'aim') return;
    const b = body(s.turn), a = aim + drag, u = heading(a);
    pose(topDeg(pull), a);
    aimLine.set(b.x, b.z, u.x, u.z, Math.max(0.8, reach(pull > 0 ? pull : 0.45)), hAt, pull > 0);
    hud.power(pull > 0 ? { value: pull, text: `${mph(speedFor(pull))} · about ${ftIn(reach(pull))} on the level` } : null);
    if (moveCam) glide(cameraFor(b, aim), 0.35);
    stage.invalidate();
  }
  function beginStroke(first = false) {
    if (disposed) return;
    const p = P();
    if (!p.inPlay) { // a ball comes into play in front of the start stake, beside any ball already lying there
      let x = START.x; while (world.balls.some(o => Math.hypot(o.x - x, o.z - START.z) < 2 * R + 0.01)) x += 2 * R + 0.02;
      world.add(p.id, x, START.z, R, MASS); p.inPlay = true;
      const m = ballMesh(R, COLORS[p.id].hex); root.add(m); meshes[p.id] = m; syncMeshes();
    }
    phase = 'aim'; pull = 0; drag = 0; anim = null;
    if (first || !placing) autoAim();
    replace(); showStriker(); placeMark(); paint(); actions();
    glide(cameraFor(body(s.turn), aim), first ? 1.1 : 0.7);
    hud.hint(placing ? (placing.option === 'croquet' ? 'Croquet stroke: turn to choose the line, then play both balls' : 'Your ball is a mallet head away: play the continuation stroke') : 'Pull down for power, slide to aim, let go to strike');
    refresh();
  }
  function release(power, aimDelta) {
    if (phase !== 'aim') return;
    aim += aimDelta; drag = 0; replace(); const a = aim, v = clamp(power, 0.04, 1);
    phase = 'swing'; pull = v; aimLine.hide(); hud.power(null); hud.actions([]); hud.hint('');
    anim = { t: 0, a, v, hit: false };
  }
  function strike(a, v) {
    const b = body(s.turn), u = heading(a), sp = speedFor(v);
    world.events.length = 0; world.strike(b, u.x * sp, u.z * sp);
    phase = 'roll'; rollT = 0; struck = sp; placing = null;
  }
  function settled() {
    const name = P().name, events = netGateRuns(world.events);
    const before = P().next, turnsBefore = s.turns, r = rules.resolveStroke(s, events), again = s.turns === turnsBefore;
    const moved = world.balls.filter(b => outOfBounds(b));
    for (const b of moved) {   // a ball off the lawn comes back a mallet head inside the boundary, clear of any ball already there
      inBounds(b); const along = Math.abs(b.x) > LAWN.half - MALLET_HEAD - 0.001 ? 'z' : 'x'; let n = 0;
      while (n++ < 8 && world.balls.some(o => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r + 0.005)) b[along] += (b[along] < (along === 'z' ? LAWN.len / 2 : 0) ? 1 : -1) * (2 * R + 0.01);
    }
    syncMeshes();
    const bits = [];
    if (r.wickets) bits.push(r.wickets === 2 ? 'Two wickets in one stroke: two more strokes' : `Through wicket ${before < 7 ? before + 1 : before}: one more stroke`);
    if (r.stake === 'turn') bits.push('Hit the turning stake: one more stroke');
    if (r.roquet !== null) bits.push(`Roquet on ${P(r.roquet).name}: two strokes`);
    for (const id of r.others) bits.push(`${P(id).name} was knocked on to the next target`);
    if (moved.length) bits.push(`${moved.map(b => P(b.id).name).join(' and ')} went off the lawn and comes back in`);
    if (s.phase === 'over') bits.push(`${P(s.winner).name} hits the finishing stake`);
    const line = `${name}: ${mph(struck)}${bits.length ? ' · ' + bits.join(' · ') : again ? ' · continuation stroke' : ' · turn over'}`;
    hud.log(line); hud.toast(bits.length ? bits.join('. ') + '.' : (again ? 'One stroke left' : players.length === 1 ? 'Turn over. New turn: one stroke' : `${P().name} to play`));
    paint(); placeMark();
    if (s.phase === 'over') { phase = 'over'; showStriker(false); mark.visible = false; hud.turn(null);
      hud.banner({ title: `${P(s.winner).name} wins!`, lines: [`All 14 wickets and both stakes in ${s.turns} turns`], actions: [{ label: 'Rematch', primary: true, onClick: rematch }, { label: 'Change game', onClick: onExit }] }); return; }
    if (s.phase === 'croquet') { phase = 'choose'; showStriker(false); actions(); hud.hint(`You hit ${P(s.pending.ball).name}. Take the croquet stroke, or place a mallet head away.`);
      const o = body(s.pending.ball); glide(cameraFor(o, aim), 0.7); return; }
    phase = 'pause'; showStriker(false);
    clock.after(r.turnOver ? 1.4 : 0.8, () => beginStroke(true));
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
    hud.banner(null); clock.clear(); for (const m of meshes) if (m) root.remove(m); meshes.fill(null);
    world = makeWorld(); s = rules.newMatch({ names: players.map(p => p.name), count: players.length }); placing = null; hud.log('New match'); beginStroke(true);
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
      if (figs[s.turn].root.visible) pose(th, a);
      stage.invalidate();
      if (anim.t > TF + TT + 0.5) anim = null;
    }
    if (phase === 'roll') {
      let n = Math.max(1, Math.round(dt / world.dt)); while (n-- > 0 && world.moving) world.step();
      for (const b of world.balls) if (Math.abs(b.x) > LAWN.half + 2.5 || b.z < -2.5 || b.z > LAWN.len + 2.5) { b.vx = b.vz = 0; b.moving = false; }
      syncMeshes(); rollT += dt;
      const b = body(s.turn), c = cameraFor(b, headingOf(b.vx, b.vz) || aim), k = 1 - Math.pow(0.06, dt);
      if (Math.hypot(b.vx, b.vz) > 0.3) stage.place(c.pos, c.tgt, k * 0.6); else stage.place(stage.camera.position, V3(b.x, hAt(b.x, b.z), b.z), k);
      stage.shadowFocus(V3(b.x, 0, b.z), 8); stage.invalidate();
      if (!world.moving || rollT > 30) { world.halt(); settled(); }
    }
  }
  const off = stage.onFrame(frame);
  const swing = hud.swing({
    enabled: () => phase === 'aim',
    onPull(p, a) { pull = p; drag = a; refresh(); },
    onRelease(p, a) { release(p, a); },
    onCancel() { pull = 0; drag = 0; refresh(); },
  });
  hud.howTo([['Pull down', 'anywhere on the lawn to swing the mallet back. The further you pull, the harder the stroke.'],
    ['Slide sideways', 'while you pull to steer. The arrows turn you; Aim points you at your next wicket.'],
    ['Wickets', 'Run your next wicket the way the arrow points for one more stroke. Two in one stroke gives two. The turning stake gives one.'],
    ['Roquet', 'Hit another ball for two strokes: the croquet stroke with the balls touching, then one more. Or place your ball a mallet head away and play one.'],
    ['Deadness', 'You can roquet each ball once a turn. Running your next wicket lets you hit them all again.'],
    ['The lawn', 'It is graded: balls curve down the mounds and into the hollows. Hit the finishing stake after all 14 wickets to win.']]);
  hud.log(`Croquet: ${players.length} player${players.length === 1 ? '' : 's'}, nine wickets, ${ftIn(LAWN.len)} lawn`);
  { const c = cameraFor(START, 0); stage.goTo({ pos: c.pos.toArray(), target: c.tgt.toArray() }, { instant: true }); }
  clock.after(0.2, () => beginStroke(true));

  return {
    id: 'croquet', get state() { return s; }, get phase() { return phase; }, world: () => world,
    tick(sec) { for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60); stage.stepAnim(1 / 60); } stage.invalidate(); },
    /** Tests: pull without a finger. */
    pull(p, a = 0) { pull = p; drag = a; refresh(); },
    stroke(power, aimDeg) { if (aimDeg != null) { aim = aimDeg; replace(); } release(power, 0); },
    choose,
    dispose() { disposed = true; off(); swing(); clock.clear(); hud.banner(null); hud.map(null); S.remove(root); },
  };
}
