// Nine-wicket croquet rules: strokes, wicket and stake bonuses, the roquet with its croquet and continuation strokes,
// deadness, and the finish. Pure logic: the 3D game (sims/croquet/game.js) plays a stroke through the physics and hands
// the events here in the order they happened.
//
// A turn starts with one stroke.
//   Running your next wicket in order, the right way: one bonus stroke (two wickets in one stroke: two).
//   Hitting the turning stake in order: one bonus stroke.
//   Roquet (your ball hits another ball you are not dead on): two bonus strokes, the croquet stroke and the continuation.
//     You are then dead on that ball until you run your next wicket (or your turn ends).
// Bonus strokes replace what was left, they do not pile up. First ball to hit the finishing stake after every wicket wins.
import { SEQ, COLORS } from './course.js';

export function newMatch({ names = [], count = names.length || 2 } = {}) {
  const n = Math.min(4, Math.max(1, count));
  return { players: Array.from({ length: n }, (_, i) => ({ id: i, name: names[i] || COLORS[i].name, color: COLORS[i].name, next: 0, inPlay: false, finished: false })),
    turn: 0, strokes: 1, dead: [], phase: 'stroke', pending: null, croquetShot: false, croquetBall: null, winner: null, turns: 1, strokesPlayed: 0,
    doubles: n === 4, round: 1, winSide: null };
}
// Doubles (4 players): Blue and Black against Red and Yellow. A side wins when both its balls are home; a ball that gets
// home first is out of play and its player's turns are skipped.
export const SIDES = [[0, 2], [1, 3]];
export const sideOf = (s, id) => (s.doubles ? id % 2 : null);
export const sideName = (s, side) => SIDES[side].map(i => COLORS[i].name).join(' & ');
/** Wickets-run table, best first (stable by id): sides in doubles, players otherwise. */
export function standings(s) {
  const rows = s.doubles
    ? SIDES.map((ids, side) => ({ side, ids: [...ids], name: sideName(s, side), wickets: ids.reduce((a, i) => a + wicketsRun(s.players[i]), 0), home: ids.filter(i => s.players[i].finished).length }))
    : s.players.map(p => ({ side: null, ids: [p.id], name: p.name, wickets: wicketsRun(p), home: p.finished ? 1 : 0 }));
  return rows.map((r, i) => ({ r, i })).sort((a, b) => b.r.wickets - a.r.wickets || a.i - b.i).map(x => x.r);
}
export const target = (s, id = s.turn) => SEQ[s.players[id].next] || null;
/** "Wicket 3", "Turning stake", "Finishing stake". */
export function targetName(s, id = s.turn) {
  const t = target(s, id), i = s.players[id].next;
  if (!t) return 'Finished';
  if (t.type === 'stake') return t.post === 'turn' ? 'Turning stake' : 'Finishing stake';
  return `Wicket ${i < 7 ? i + 1 : i}`;   // 1 to 7 going out, 8 to 14 coming home
}
export const wicketsRun = p => SEQ.slice(0, p.next).filter(t => t.type === 'wicket').length;

/**
 * Score one stroke. events: the physics events in order (gate runs already netted, see netGateRuns): 
 *   { type: 'gate', ball, gate, dir }, { type: 'post', ball, post }, { type: 'hit', a, b }  (ball ids are player ids).
 * Returns what happened, for the HUD.
 */
export function resolveStroke(s, events) {
  if (s.phase !== 'stroke') throw new Error('not waiting for a stroke');
  const me = s.turn, out = { wickets: 0, stake: null, roquet: null, others: [], finished: [], outOfPlay: [], turnOver: false, earned: 0 };
  // In a croquet stroke the two balls start in contact, so touching that ball again is not a new roquet.
  const croqueted = s.croquetShot ? s.croquetBall : null;
  s.strokesPlayed += 1; s.croquetShot = false; s.croquetBall = null;
  for (const e of events) {
    if (e.type === 'gate' || e.type === 'post') {
      const q = s.players[e.ball], t = q && SEQ[q.next]; if (!q || !t || q.finished) continue;
      const ok = e.type === 'gate' ? (t.type === 'wicket' && t.gate === e.gate && t.dir === e.dir) : (t.type === 'stake' && t.post === e.post);
      if (!ok) continue;
      if (q.id === me && out.roquet !== null) continue;   // after a roquet the striker's ball is in hand: nothing it does later in the stroke counts
      q.next += 1;
      if (q.next >= SEQ.length) {
        q.finished = true; out.finished.push(q.id);
        if (!s.doubles) { if (s.winner === null) s.winner = q.id; }
        else if (s.winner === null) {
          const side = sideOf(s, q.id);
          if (SIDES[side].every(i => s.players[i].finished)) { s.winSide = side; s.winner = q.id; }
          else out.outOfPlay.push(q.id);
        }
      }
      if (q.id === me) {
        if (e.type === 'gate') { out.wickets += 1; s.dead = []; }      // running the wicket clears deadness on every ball
        else out.stake = t.post;
      } else out.others.push(q.id);
    } else if (e.type === 'hit') {
      if (s.players[me].finished) continue;   // the striker's ball is home and gone: it can't roquet
      const other = e.a === me ? e.b : e.b === me ? e.a : null;
      if (other === null || other === croqueted || out.roquet !== null || s.dead.includes(other) || s.players[other].finished) continue;
      out.roquet = other; s.dead.push(other);
    }
  }
  if (s.winner !== null) { s.phase = 'over'; out.turnOver = true; out.outOfPlay = []; return out; }
  if (s.players[me].finished) { endTurn(s); out.turnOver = true; return out; }   // doubles: striker's ball is home first, turn ends at once
  out.earned = out.roquet !== null ? 2 : Math.min(2, out.wickets + (out.stake === 'turn' ? 1 : 0));
  s.strokes -= 1;
  if (out.earned > 0) s.strokes = out.earned;
  if (out.roquet !== null) { s.phase = 'croquet'; s.pending = { ball: out.roquet }; return out; }
  if (s.strokes <= 0) { endTurn(s); out.turnOver = true; }
  return out;
}

/** After a roquet: 'croquet' = place your ball against the one you hit and play both; 'mallet' = place it a mallet head away and play the continuation only. */
export function chooseCroquet(s, option) {
  if (s.phase !== 'croquet') throw new Error('no roquet to take');
  s.phase = 'stroke';
  const ball = s.pending.ball; s.pending = null;
  if (option === 'mallet') { s.strokes = 1; s.croquetShot = false; s.croquetBall = null; } else { s.strokes = 2; s.croquetShot = true; s.croquetBall = ball; }
  return ball;
}

export function endTurn(s) {
  let k = s.turn;
  for (let i = 0; i < s.players.length; i++) { k = (k + 1) % s.players.length; if (!s.players[k].finished) break; }
  if (k <= s.turn) s.round = (s.round ?? 1) + 1;   // the order wrapped
  s.turn = k; s.strokes = 1; s.dead = []; s.phase = 'stroke'; s.pending = null; s.croquetShot = false; s.croquetBall = null; s.turns += 1;
  return s;
}
