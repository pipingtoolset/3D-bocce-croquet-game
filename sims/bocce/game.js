// Bocce in 3D: a full match on one court, each player on their own phone or all sharing one. The rules live in rules.js and the ball
// physics in court.js; this file draws the court, takes the throw from the player's finger and runs the frame.
import { THREE, mat, mesh, grassTexture } from '../../lib/stage.js';
import { Figure } from '../../lib/figure.js';
import { ftIn, mph } from '../../lib/units.js';
import { AimLine, ballMesh, stand, V3, clamp, lerp, ease, heading, headingOf, Clock, label } from '../common/kit.js';
import * as rules from './rules.js';
import { COURT, R, PALLINO_R, MASS, PALLINO_MASS, makeWorld, throwBall, releasePoint, reach, speedFor, pallinoValid } from './court.js';

export const TEAMS = [{ name: 'Red', hex: '#d8261c' }, { name: 'Green', hex: '#1d8a4a' }];
const AIM_MAX = 24, STAND_BACK = 0.95, BX = 0.18, FOOT = 0.11;

// ---- the thrower's body: an underhand pendulum roll (pull 0..1) ----
function joints(o) {
  const tip = o.tip, knee = o.knee;
  return { pelvis: [0.7 * tip, 0, 0], spine: [0.1 * tip, 0, 0], chest: [0.2 * tip, o.twist || 0, 0], neck: [-0.55 * tip, 0, 0], head: [0, 0, 0],
    shoulderR: [o.arm + tip - 5, 5, 0], elbowR: [o.elbow, 0, 0], wristR: [0, 0, 0],
    shoulderL: [o.armL + tip, 10, 0], elbowL: [o.elbowL == null ? 22 : o.elbowL, 0, 0], wristL: [0, 0, 0],
    hipL: [0, 0, 0], hipR: [0, 0, 0], kneeL: [knee, 0, 0], kneeR: [knee, 0, 0], ankleL: [0, 0, 0], ankleR: [0, 0, 0] };
}
const stride = s => 0.3 + 0.3 * s;
const topPose = s => ({ z: -0.03 * s, y: 0.93 - 0.03 * s, tip: 6 + 18 * s, arm: 14 - 84 * Math.pow(s, 0.8), elbow: 26 - 21 * Math.min(1, s * 3), knee: 10 + 12 * s, armL: 4 + 14 * s, twist: -6 * s, step: 0 });
const relPose = s => ({ z: 0.5 * stride(s), y: 0.78 - 0.14 * s, tip: 34 + 16 * s, arm: 12, elbow: 6, knee: 45 + 45 * s, armL: -12 - 16 * s, twist: 8 * s, elbowL: 30, step: 1 });
const thruPose = s => ({ z: 0.66 * stride(s), y: 0.82 - 0.14 * s, tip: 28 + 16 * s, arm: 52 + 34 * s, elbow: 16, knee: 28 + 30 * s, armL: -18 - 14 * s, twist: 12 * s, elbowL: 30, step: 1 });
const endPose = s => ({ z: 0.7 * stride(s), y: 0.9, tip: 10, arm: 24, elbow: 24, knee: 14, armL: -4, twist: 4, elbowL: 24, step: 1 });
const mixPose = (a, b, u) => { const o = {}; for (const k in a) o[k] = lerp(a[k] ?? b[k], b[k] ?? a[k], u); return o; };

/**
 * net: null to play on this device, or { mine: [seat, ...], send(event) } when the other players are on their own phones.
 */
export function createBocce({ stage, hud, players, mode = players.length >= 4 ? 4 : 2, onExit, net = null }) {
  const S = stage.scene, clock = new Clock(), root = new THREE.Group(); S.add(root);
  let m = rules.newMatch({ mode, names: players.map(p => p.name) });
  let world = makeWorld();
  let phase = 'idle';            // aim | throw | roll | pause | walk | wait | over
  /** @type {any[]} */ const queue = [];
  let shot = null, playing = null;
  const mine = (pl = m.turn ? m.turn.player : -1) => !net || net.mine.includes(pl);
  let aim = 0, nudge = 0, pull = 0, drag = 0, anim = null, held = null, camMode = 'behind', disposed = false;
  const reachAt = Array.from({ length: 21 }, (_, i) => reach(i / 20));
  const reachFor = p => { const f = clamp(p, 0, 1) * 20, i = Math.min(19, Math.floor(f)); return lerp(reachAt[i], reachAt[i + 1], f - i); };

  // ---- the court ----
  stage.controls.enabled = false;
  stage.scene.fog.near = 40; stage.scene.fog.far = 260;
  const yard = mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: (() => { const t = grassTexture('#4f8c3a', '#4a8636', 8, 0.07); t.repeat.set(30, 30); return t; })(), roughness: 1 }), { cast: false, receive: true });
  yard.rotation.x = -Math.PI / 2; yard.position.set(0, -0.004, COURT.len / 2); root.add(yard);
  const turf = mesh(new THREE.PlaneGeometry(COURT.half * 2, COURT.len), new THREE.MeshStandardMaterial({ map: (() => { const t = grassTexture('#69a845', '#5f9e3e', 10, 0.05); t.repeat.set(1, 4); return t; })(), roughness: 0.95 }), { cast: false, receive: true });
  turf.rotation.x = -Math.PI / 2; turf.position.set(0, 0, COURT.len / 2); root.add(turf);
  const wood = mat(0x8a6a45, { rough: 0.8 });
  for (const sx of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(0.09, COURT.board, COURT.len + 0.18), wood, { receive: true }); b.position.set(sx * (COURT.half + 0.045), COURT.board / 2, COURT.len / 2); root.add(b); }
  for (const z of [-0.045, COURT.len + 0.045]) { const b = mesh(new THREE.BoxGeometry(COURT.half * 2 + 0.18, COURT.board, 0.09), wood, { receive: true }); b.position.set(0, COURT.board / 2, z); root.add(b); }
  const lineM = new THREE.MeshBasicMaterial({ color: 0xf4f4ee, transparent: true, opacity: 0.85 });
  for (const [z, w] of [[COURT.foul, 0.05], [COURT.len - COURT.foul, 0.05], [COURT.len / 2, 0.035]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(COURT.half * 2, w), lineM); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.006, z); root.add(l); }

  const aimLine = new AimLine(root);
  const pallinoM = ballMesh(PALLINO_R, '#ffd23c'); pallinoM.visible = false; root.add(pallinoM);
  const inTag = label('IN', { size: 0.26 }); inTag.visible = false; root.add(inTag);
  /** @type {{mesh: THREE.Mesh, body: any, team: number}[]} */ let balls = [];
  let pallinoB = null;
  const figs = players.map(p => { const f = new Figure({ look: p.look }); f.root.visible = false; root.add(f.root); return f; });
  const dirNow = () => (m.end === 0 ? 1 : -1);

  // ---- camera ----
  const cam = { pos: V3(), tgt: V3() };
  function behind(a = 0) {
    const d = dirNow(), rp = releasePoint(d, 0), u = heading(a);
    const narrow = stage.camera.aspect < 0.8, back = narrow ? 5.2 : 3.8, up = narrow ? 3.0 : 2.3, side = narrow ? 0.95 : 1.5;
    // over the thrower's shoulder and a step to one side, so the body does not hide the line of the throw
    cam.pos.set(rp.x - d * side, up, rp.z - d * (back + STAND_BACK));
    cam.tgt.set(u.x * d * 2.5, 0.2, rp.z + d * 6.5);
    if (camMode === 'high') { cam.pos.set(0, 11, rp.z - d * 3); cam.tgt.set(0, 0, COURT.len / 2 + d * 1.5); }
  }
  function watch(p) { // look at the head from a little short of it
    const d = dirNow(); cam.pos.set(p.x + 1.3, 2.3, p.z - d * 4.2); cam.tgt.set(p.x, 0.05, p.z);
    if (camMode === 'high') { cam.pos.set(p.x, 7.5, p.z - d * 2.2); }
  }
  const glide = (dur = 0.9) => stage.goTo({ pos: cam.pos.toArray(), target: cam.tgt.toArray() }, { dur });

  // ---- the thrower ----
  function pose(o, a) {
    const pl = m.turn ? m.turn.player : 0, f = figs[pl], d = dirNow(), rp = releasePoint(d, 0);
    const yaw = (d > 0 ? 0 : 180) + a * 1;   // aim is measured the same way from either end (see court.releasePoint)
    const s = o.step || 0, L = stride(pull || 0.5);
    stand(f, { x: rp.x, z: rp.z - d * STAND_BACK, yaw, pelvis: [BX, o.y, o.z], joints: joints(o),
      feet: { L: [BX + FOOT, L * s, Math.sin(Math.PI * s) * 0.05], R: [BX - FOOT, 0, 0] } });
    if (held) { const w = f.j.wristR.getWorldPosition(V3()), q = f.j.wristR.getWorldQuaternion(new THREE.Quaternion()); held.position.copy(V3(0, -0.085, 0.045).applyQuaternion(q).add(w)); }
    stage.shadowFocus(V3(rp.x, 0, rp.z + d * 2), 7);
  }
  function showThrower() {
    figs.forEach((f, i) => { f.root.visible = !!m.turn && i === m.turn.player; f.setGrip('R', 0.5); });
  }

  // ---- HUD ----
  const teamLabel = t => (m.mode === 2 ? m.players[t].name : `${TEAMS[t].name} team`);
  function gap(b) { return Math.max(0, Math.hypot(b.body.x - pallinoB.x, b.body.z - pallinoB.z) - R - PALLINO_R); }
  function paint() {
    hud.score(TEAMS.map((t, i) => ({ name: m.mode === 2 ? m.players[i].name : t.name, color: t.hex, value: m.score[i], sub: m.phase === 'ball' || m.phase === 'pallino' ? `${rules.ballsLeft(m, i)} left` : '' })), `Frame ${m.frame} · first to ${m.target}`);
    if (!m.turn) hud.turn(null);
    if (m.turn) {
      const p = m.players[m.turn.player], t = TEAMS[p.team];
      const what = m.phase === 'pallino' ? 'Throw the pallino' : m.inTeam === null ? 'Your throw' : m.inTeam === p.team ? 'IN · throw again' : 'OUT · get inside';
      hud.turn({ name: net && mine(p.id) ? `${p.name} (you)` : p.name, color: t.hex, detail: what });
    }
    const rows = m.players.map(p => ({ name: p.name, color: TEAMS[p.team].hex, cells: [m.mode === 4 ? TEAMS[p.team].name : '', `${m.perPlayer - m.thrown[p.id]} of ${m.perPlayer} balls left`] }));
    const lie = balls.length && pallinoB ? balls.map((b, i) => ({ i, team: b.team, d: gap(b) })).sort((a, b) => a.d - b.d).map((b, k) => ({ name: `${k + 1}. ${TEAMS[b.team].name}`, color: TEAMS[b.team].hex, cells: [ftIn(b.d)] })) : [];
    hud.stats([{ title: 'Players', rows }, ...(lie.length ? [{ title: 'Closest to the pallino', rows: lie }] : [])]);
  }
  function actions() {
    hud.actions(phase === 'aim' ? [{ label: '◀', hold: () => { nudge = clamp(nudge + 0.6, -AIM_MAX, AIM_MAX); refresh(); }, aria: 'Aim left' },
      { label: camMode === 'behind' ? 'High view' : 'Low view', onClick: () => { camMode = camMode === 'behind' ? 'high' : 'behind'; behind(aim + nudge); glide(0.6); actions(); } },
      { label: '▶', hold: () => { nudge = clamp(nudge - 0.6, -AIM_MAX, AIM_MAX); refresh(); }, aria: 'Aim right' }] : []);
  }

  // ---- a turn ----
  function refresh() {
    if (phase !== 'aim') return;
    const d = dirNow(), a = clamp(aim + nudge + drag, -AIM_MAX, AIM_MAX), rp = releasePoint(d, a);
    pose(topPose(pull), a);
    aimLine.set(rp.x, rp.z, rp.ux, rp.uz, Math.max(1.2, reachFor(pull > 0 ? pull : 0.5)), () => 0, pull > 0);
    hud.power(pull > 0 ? { value: pull, text: `${mph(speedFor(pull))} · about ${ftIn(reachFor(pull))}` } : null);
    stage.invalidate();
  }
  function beginTurn() {
    if (disposed) return;
    phase = 'aim'; pull = 0; drag = 0; nudge = 0; anim = null;
    const d = dirNow(), rp = releasePoint(d, 0);
    aim = m.phase === 'ball' && pallinoB ? clamp(headingOf((pallinoB.x - rp.x) * d, (pallinoB.z - rp.z) * d), -AIM_MAX, AIM_MAX) : 0;
    // the ball waiting in the hand
    const isPal = m.phase === 'pallino';
    held = isPal ? pallinoM : ballMesh(R, TEAMS[m.turn.team].hex);
    held.visible = true; if (!isPal) root.add(held);
    showThrower(); paint(); actions();
    behind(aim); glide(0.9);
    hud.hint(isPal ? 'Pull down and let go to throw the pallino past the centre line' : 'Pull down to set the power, slide to aim, let go to throw');
    refresh();
    if (!mine() || queue.length) { // their throw, on their own phone (or throws from the room still to show)
      phase = 'wait'; aimLine.hide(); hud.power(null); hud.actions([]); hud.hint(`Waiting for ${m.players[m.turn.player].name} to throw`); pump(); return;
    }
    if (net) hud.attention('Your turn');
  }
  function release(power, aimDelta) {
    if (phase !== 'aim') return;
    drag = aimDelta; const a = clamp(aim + nudge + drag, -AIM_MAX, AIM_MAX), s = clamp(power, 0.05, 1);
    phase = 'throw'; pull = s; aimLine.hide(); hud.power(null); hud.actions([]); hud.hint('');
    anim = { t: 0, a, s, done: false };
  }
  function letGo(a, s) {
    const d = dirNow(), isPal = m.phase === 'pallino';
    world.events.length = 0; shot = { t: 'throw', by: m.turn.player, a, p: s };
    const body = isPal ? (pallinoB = world.add('pallino', 0, 0, PALLINO_R, PALLINO_MASS)) : world.add(`b${balls.length}`, 0, 0, R, MASS);
    const v = throwBall(world, body, d, a, s);
    const from = held.position.clone(), entry = { mesh: held, body, team: isPal ? -1 : m.turn.team, from, blend: 0, speed: v };
    if (isPal) pallinoB.entry = entry; else balls.push(entry);
    held = null; phase = 'roll'; rolling = entry; rollT = 0;
    hud.log(`${m.players[m.turn.player].name} ${isPal ? 'threw the pallino' : 'threw'} at ${mph(v)}`);
  }
  let rolling = null, rollT = 0;
  function syncMeshes() {
    const all = [...balls, ...(pallinoB && pallinoB.entry ? [pallinoB.entry] : [])];
    for (const e of all) {
      const b = e.body, p = V3(b.x, b.y + b.r, b.z);
      if (e.blend < 1) { e.blend = Math.min(1, e.blend + 0.12); p.lerp(e.from, 1 - ease(e.blend)); }
      e.mesh.position.copy(p);
    }
  }
  /** A throw made on this phone goes to the others with the lie it left. */
  const report = (line, toast) => { if (net) net.send({ ...shot, line, toast, after: snap() }); };
  function settled() {
    if (playing) { // someone else's throw, shown here: take their result as it stands
      const ev = playing; playing = null; applySnap(ev.after); hud.log(ev.line); hud.toast(ev.toast); paint();
      if (pallinoB) { watch(pallinoB); glide(0.8); }
      phase = 'pause'; clock.after(1.6, resume); return;
    }
    const isPal = m.phase === 'pallino', who = m.players[m.turn.player];
    if (isPal) {
      const ok = pallinoValid(pallinoB, dirNow());
      if (!ok) {
        hud.toast('Pallino out of the zone. The other team throws it.');
        hud.log('Pallino short or long: thrown again by the other team');
        world.balls = world.balls.filter(b => b !== pallinoB); pallinoB = null; pallinoM.visible = false;
        rules.pallinoThrown(m, { x: 0, z: 0 }, false);
        report('Pallino short or long: thrown again by the other team', 'Pallino out of the zone. The other team throws it.');
        phase = 'pause'; clock.after(1.3, beginTurn); return;
      }
      rules.pallinoThrown(m, { x: pallinoB.x, z: pallinoB.z }, true);
      const along = dirNow() > 0 ? pallinoB.z - COURT.foul : COURT.len - COURT.foul - pallinoB.z;
      hud.toast(`Pallino set ${ftIn(along)} out`); report(`${who.name} set the pallino ${ftIn(along)} out`, `Pallino set ${ftIn(along)} out`);
      phase = 'pause'; clock.after(0.9, beginTurn); return;
    }
    const before = m.inTeam, team = m.turn.team, mine = balls[balls.length - 1];
    rules.ballThrown(m, { x: pallinoB.x, z: pallinoB.z }, balls.map(b => ({ x: b.body.x, z: b.body.z })));
    const best = balls.slice().sort((a, b) => gap(a) - gap(b))[0];
    inTag.visible = m.inTeam !== null; if (m.inTeam !== null) { inTag.position.set(best.body.x, 0.36, best.body.z); inTag.userData.set('IN', TEAMS[best.team].hex, '#ffffff'); }
    const hits = world.events.filter(e => e.type === 'hit').length;
    const line = `${who.name}: ${ftIn(gap(mine))} from the pallino${hits ? ' after a knock' : ''}`;
    hud.log(line);
    let msg = line + '. ';
    if (m.phase === 'ball') msg += m.inTeam === null ? 'Level: throw again.' : `${teamLabel(m.inTeam)} ${m.inTeam === team ? (before === team ? 'keeps' : 'takes') : 'still has'} the point.`;
    hud.toast(msg); report(line, msg);
    watch(pallinoB); glide(0.8); paint();
    phase = 'pause';
    if (m.phase === 'ball') clock.after(2.0, beginTurn); else clock.after(2.0, frameOver);
  }
  function frameOver() {
    if (disposed || phase === 'walk' || (m.phase !== 'frameEnd' && m.phase !== 'over')) return;
    const L = m.last, over = m.phase === 'over';
    const title = L.winner === null ? 'Level frame: no score' : `${teamLabel(L.winner)} scores ${L.points}`;
    hud.log(`Frame ${L.frame}: ${title}`);
    paint();
    if (over) {
      phase = 'over'; hud.turn(null);
      hud.banner({ title: `${teamLabel(m.winner)} wins!`, lines: [`${m.score[m.winner]} to ${m.score[1 - m.winner]} after ${m.frame} frames`],
        actions: [{ label: 'Rematch', primary: true, onClick: () => { rematch(); if (net) net.send({ t: 'rematch' }); } }, { label: net ? 'Leave' : 'Change game', onClick: onExit }] });
      pump();   // a rematch may already be waiting from another phone
      return;
    }
    hud.banner({ title, lines: [`${m.players.length === 2 ? m.players[0].name : TEAMS[0].name} ${m.score[0]}  ·  ${m.players.length === 2 ? m.players[1].name : TEAMS[1].name} ${m.score[1]}`, L.winner === null ? 'Same team throws the pallino from the other end.' : `${teamLabel(L.winner)} throws the pallino from the other end.`],
      actions: net ? [] : [{ label: 'Walk to the other end', primary: true, onClick: walk }] });
    if (net) clock.after(3.5, walk);   // everyone is on their own phone: the walk needs nobody's tap
  }
  function clearBalls() {
    for (const b of balls) { root.remove(b.mesh); b.mesh.geometry.dispose(); }
    balls = []; pallinoB = null; pallinoM.visible = false; inTag.visible = false; world = makeWorld();
  }
  function walk() {
    if (disposed || m.phase !== 'frameEnd') return;
    hud.banner(null); phase = 'walk'; figs.forEach(f => { f.root.visible = false; });
    rules.nextFrame(m); clearBalls(); paint();
    hud.toast('Walking to the other end');
    behind(0); glide(2.4);
    clock.after(2.5, beginTurn);
  }
  function rematch() { hud.banner(null); clock.clear(); queue.length = 0; playing = null; anim = null; if (held && held !== pallinoM) root.remove(held); held = null; clearBalls(); m = rules.newMatch({ mode, names: players.map(p => p.name) }); hud.log('New match'); behind(0); glide(1.2); clock.after(1.2, beginTurn); }

  // ---- playing with people on other phones: every throw travels as its aim, its power and the lie it left ----
  const snap = () => ({ m: JSON.parse(JSON.stringify(m)), balls: balls.map(b => ({ x: b.body.x, z: b.body.z, team: b.team })), pallino: pallinoB ? { x: pallinoB.x, z: pallinoB.z } : null });
  function applySnap(o) {
    if (held && held !== pallinoM) root.remove(held);
    held = null; clearBalls(); m = JSON.parse(JSON.stringify(o.m));
    if (o.pallino) { pallinoB = world.add('pallino', o.pallino.x, o.pallino.z, PALLINO_R, PALLINO_MASS); pallinoB.entry = { mesh: pallinoM, body: pallinoB, team: -1, from: V3(), blend: 1 }; pallinoM.visible = true; }
    o.balls.forEach((b, i) => { const me = ballMesh(R, TEAMS[b.team].hex); root.add(me); balls.push({ mesh: me, body: world.add(`b${i}`, b.x, b.z, R, MASS), team: b.team, from: V3(), blend: 1 }); });
    syncMeshes();
    if (m.inTeam !== null && balls.length && pallinoB) { const best = balls.slice().sort((a, b) => gap(a) - gap(b))[0]; inTag.visible = true; inTag.position.set(best.body.x, 0.36, best.body.z); inTag.userData.set('IN', TEAMS[best.team].hex, '#ffffff'); }
    stage.invalidate();
  }
  /** After a result arrives: the next throw, or the end of the frame. */
  function resume() { if (m.phase === 'ball' || m.phase === 'pallino') beginTurn(); else { phase = 'pause'; frameOver(); } }
  /** Throws arriving from the room. One at a time they are shown as they were thrown; a backlog is skipped to its last lie. */
  function pump() {
    if (disposed || !queue.length || playing || (phase !== 'wait' && phase !== 'over')) return;
    if (queue.length > 1 || queue[0].t !== 'throw') {
      const all = queue.splice(0), reset = all.map(e => e.t).lastIndexOf('rematch'), last = all.filter((e, i) => i > reset && e.t === 'throw').pop();
      if (reset < 0 && !last) return;
      hud.banner(null); clock.clear();
      if (reset >= 0) { if (held && held !== pallinoM) root.remove(held); held = null; clearBalls(); m = rules.newMatch({ mode, names: players.map(p => p.name) }); hud.log('New match'); }
      if (last) { applySnap(last.after); hud.log(last.line); }
      figs.forEach(f => { f.root.visible = false; }); paint(); behind(0); glide(0.8); resume(); return;
    }
    const ev = queue.shift();
    if (!m.turn || ev.by !== m.turn.player) { applySnap(ev.after); hud.log(ev.line); paint(); resume(); return; }   // out of step: take their lie
    playing = ev; hud.hint(`${m.players[ev.by].name} throws`);
    phase = 'throw'; pull = ev.p; anim = { t: 0, a: ev.a, s: ev.p, done: false };
  }

  // ---- the frame loop ----
  function frame(dt) {
    if (disposed) return;
    clock.tick(dt);
    if (phase === 'throw' && anim) {
      anim.t += dt; const { s, a } = anim, T1 = 0.26, T2 = 0.3, T3 = 0.5;
      let o;
      if (anim.t < T1) o = mixPose(topPose(s), relPose(s), ease(anim.t / T1) ** 1.3);
      else { if (!anim.done) { anim.done = true; pose(relPose(s), a); letGo(a, s); } o = anim.t < T1 + T2 ? mixPose(relPose(s), thruPose(s), ease((anim.t - T1) / T2)) : mixPose(thruPose(s), endPose(s), ease(clamp((anim.t - T1 - T2) / T3, 0, 1))); }
      pose(o, a); stage.invalidate();
      if (anim.t > T1 + T2 + T3) anim = null;
    } else if (phase === 'roll' && anim) { // the follow-through carries on while the ball is away
      anim.t += dt; const { s, a } = anim, T1 = 0.26, T2 = 0.3, T3 = 0.5;
      pose(anim.t < T1 + T2 ? mixPose(relPose(s), thruPose(s), ease(clamp((anim.t - T1) / T2, 0, 1))) : mixPose(thruPose(s), endPose(s), ease(clamp((anim.t - T1 - T2) / T3, 0, 1))), a);
      if (anim.t > T1 + T2 + T3) anim = null;
    }
    if (phase === 'roll') {
      let n = Math.max(1, Math.round(dt / world.dt)); while (n-- > 0 && world.moving) world.step();
      syncMeshes(); rollT += dt;
      const b = rolling.body, d = dirNow();
      // the camera goes with the ball, a few paces behind it
      const back = camMode === 'high' ? 2 : 4.4, up = camMode === 'high' ? 8 : 2.1;
      stage.place(V3(b.x * 0.5, up, b.z - d * back), V3(b.x, 0.1, b.z + d * 1.2), 1 - Math.pow(0.02, dt));
      stage.shadowFocus(V3(b.x, 0, b.z), 7); stage.invalidate();
      if (!world.moving || rollT > 25) { world.halt(); syncMeshes(); rolling = null; settled(); }
    }
  }
  const off = stage.onFrame(frame);
  const swing = hud.swing({
    enabled: () => phase === 'aim',
    onPull(p, a) { pull = p; drag = a; refresh(); },
    onRelease(p, a) { release(p, a); },
    onCancel() { pull = 0; drag = 0; refresh(); },
  });
  hud.howTo([['Pull down', 'anywhere on the court to swing the ball back. The further you pull, the harder the throw.'],
    ['Slide sideways', 'while you pull to steer, or tap the arrows to turn the aim.'],
    ['Let go', 'to throw. Closest ball to the yellow pallino is IN; the other side throws until it gets inside.'],
    ['Scoring', 'When all eight balls are down, the IN side scores a point for each ball closer than the other side\'s best. First to 11.']]);
  hud.log(`Bocce: ${mode === 4 ? 'two against two, two balls each' : 'one against one, four balls each'}`);
  behind(0); stage.goTo({ pos: cam.pos.toArray(), target: cam.tgt.toArray() }, { instant: true });
  clock.after(0.2, beginTurn);

  return {
    id: 'bocce', get state() { return m; }, get phase() { return phase; }, world: () => world,
    /** Tests: run the game clock and physics forward without waiting for frames. */
    tick(sec) { for (let t = 0; t < sec; t += 1 / 60) { frame(1 / 60); stage.stepAnim(1 / 60); } stage.invalidate(); },
    /** Tests: pull without a finger. */
    pull(p, a = 0) { pull = p; drag = a; refresh(); },
    /** Tests: throw without a finger. */
    throw(power, aimDelta = 0) { release(power, aimDelta); },
    next() { if (m.phase === 'frameEnd' && phase !== 'walk') walk(); },
    snapshot: snap,
    /** Throws made on other phones, in order. */
    remote(events) {
      queue.push(...events);
      // the room is ahead of this phone (it rejoined, or fell out of step): stop waiting for a throw here and take the room's
      if (phase === 'aim') { aimLine.hide(); hud.power(null); hud.actions([]); phase = 'wait'; }
      pump();
    },
    dispose() { disposed = true; off(); swing(); clock.clear(); hud.banner(null); S.remove(root); },
  };
}
