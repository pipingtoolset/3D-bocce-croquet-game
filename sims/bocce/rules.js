// Bocce match rules: the in-ball / out-ball turn engine, frame scoring, ends and the race to 11.
// Pure logic with no drawing: the 3D game (sims/bocce/game.js) tells it where the balls came to rest and it says who throws next.
//
// A match is two teams. 1v1: one player a side with four balls each. 2v2: two players a side with two balls each
// (players 0 and 2 against players 1 and 3). A frame:
//   1. The starting team throws the pallino, then its first ball.
//   2. After every throw the team whose ball lies closest to the pallino is IN; the other team is OUT and throws next,
//      and keeps throwing until it gets a ball closer or runs out. Then the other team throws what it has left.
//   3. Only the IN team scores: a point for each of its balls closer than the other team's closest.
//   4. Play moves to the other end and the team that won the frame throws the pallino.

export const TARGET = 11;
export const BALLS_PER_TEAM = 4;
const TIE = 0.002; // two balls within 2 mm of the same distance are level

/** @typedef {{x:number,z:number,dead?:boolean}} P */

export function newMatch({ mode = 2, names = [], target = TARGET } = {}) {
  const n = mode === 4 ? 4 : 2;
  const players = Array.from({ length: n }, (_, i) => ({ id: i, name: names[i] || `Player ${i + 1}`, team: i % 2 }));
  const s = { mode: n, perPlayer: BALLS_PER_TEAM / (n / 2), players, score: [0, 0], target, frame: 0, end: 1, starter: 0, starts: [0, 0],
    phase: 'pallino', pallinoTeam: 0, firstPlayer: 0, turn: { team: 0, player: 0 }, pallino: null, balls: [], thrown: players.map(() => 0),
    lastThrower: [null, null], inTeam: null, last: null, winner: null };
  return startFrame(s, 0);
}
const teamPlayers = (s, team) => s.players.filter(p => p.team === team).map(p => p.id);
export const ballsLeft = (s, team) => teamPlayers(s, team).reduce((a, id) => a + (s.perPlayer - s.thrown[id]), 0);

function startFrame(s, starter) {
  const tp = teamPlayers(s, starter);
  s.frame += 1; s.end = 1 - s.end; s.starter = starter; s.pallinoTeam = starter;
  s.firstPlayer = tp[s.starts[starter] % tp.length]; s.starts[starter] += 1;   // team-mates take turns to start a frame
  s.phase = 'pallino'; s.pallino = null; s.balls = []; s.thrown = s.players.map(() => 0); s.lastThrower = [null, null]; s.inTeam = null;
  s.turn = { team: starter, player: s.firstPlayer };
  return s;
}
/** Who throws next for a team: the team-mate who did not throw last, while they still have a ball. */
function nextPlayer(s, team) {
  const can = teamPlayers(s, team).filter(id => s.thrown[id] < s.perPlayer);
  return can.find(id => id !== s.lastThrower[team]) ?? can[0] ?? null;
}

/** The pallino has stopped. valid = it lies in the legal zone. A bad pallino goes to the other team; the first ball stays with the starter. */
export function pallinoThrown(s, pos, valid) {
  if (s.phase !== 'pallino') throw new Error('not waiting for the pallino');
  if (!valid) {
    s.pallinoTeam = 1 - s.pallinoTeam;
    s.turn = { team: s.pallinoTeam, player: s.pallinoTeam === s.starter ? s.firstPlayer : teamPlayers(s, s.pallinoTeam)[0] };
    return s;
  }
  s.pallino = { x: pos.x, z: pos.z }; s.phase = 'ball'; s.turn = { team: s.starter, player: s.firstPlayer };
  return s;
}

/** Closest ball of each team to the pallino (centre to centre), Infinity for a team with none down. */
export function closest(s) {
  const c = [Infinity, Infinity];
  // a dead ball (out of the court) is never closest and never scores
  for (const b of s.balls) { const d = b.dead ? Infinity : Math.hypot(b.x - s.pallino.x, b.z - s.pallino.z); b.d = d; if (d < c[b.team]) c[b.team] = d; }
  return c;
}

/**
 * A ball has been thrown and everything has stopped. pallino: where the pallino lies now; rest: where every ball lies,
 * the earlier balls in order and the new ball last.
 * @param {P} pallino @param {P[]} rest
 */
export function ballThrown(s, pallino, rest) {
  if (s.phase !== 'ball') throw new Error('not waiting for a ball');
  if (rest.length !== s.balls.length + 1) throw new Error('rest must list every earlier ball and the new one');
  const { team, player } = s.turn;
  s.balls.push({ team, player, x: 0, z: 0, d: 0 });
  rest.forEach((p, i) => { s.balls[i].x = p.x; s.balls[i].z = p.z; if (p.dead) s.balls[i].dead = true; });
  s.pallino = { x: pallino.x, z: pallino.z };
  s.thrown[player] += 1; s.lastThrower[team] = player;
  const c = closest(s), none = c[0] === Infinity && c[1] === Infinity, level = none || Math.abs(c[0] - c[1]) <= TIE;
  s.inTeam = level ? null : (c[0] < c[1] ? 0 : 1);
  // the OUT team throws; with the balls level, the team that just threw goes again; with no ball in play at all, the other team
  const want = none ? 1 - team : s.inTeam === null ? team : 1 - s.inTeam, other = 1 - want;
  const next = ballsLeft(s, want) > 0 ? want : ballsLeft(s, other) > 0 ? other : null;
  if (next === null) return endFrame(s, c);
  s.turn = { team: next, player: nextPlayer(s, next) };
  return s;
}

function endFrame(s, c) {
  const winner = s.inTeam;
  let points = 0;
  if (winner !== null) points = s.balls.filter(b => b.team === winner && b.d < c[1 - winner] - TIE).length;
  if (winner !== null) s.score[winner] += points;
  s.last = { frame: s.frame, winner, points, closest: c };
  s.phase = 'frameEnd'; s.turn = null;
  if (winner !== null && s.score[winner] >= s.target) { s.phase = 'over'; s.winner = winner; }
  return s;
}

/** After the frame is scored: change ends; the team that won the frame throws the pallino (the same team again after a level frame). */
export function nextFrame(s) {
  if (s.phase !== 'frameEnd') throw new Error('frame not finished');
  return startFrame(s, s.last.winner === null ? s.starter : s.last.winner);
}
