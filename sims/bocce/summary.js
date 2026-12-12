// The card at the end of a bocce frame and at the end of the match: who took it, by how much, the score and who throws the
// pallino next. Pure: it reads the match state (rules.js) and returns words and numbers for hud.summary.

export const TEAMS = [{ name: 'Red', hex: '#d8261c' }, { name: 'Green', hex: '#1d8a4a' }];

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pts = n => `+${n} ${n === 1 ? 'pt' : 'pts'}`;

/**
 * m: the match just after a frame was scored (phase 'frameEnd', or 'over' when that frame won the match).
 * players: [{ name, look }] in seat order (the looks give the winners' portraits).
 * Returns { kind: 'frame' | 'level' | 'match', kicker, title, sub, accent, art, ribbon, rows, foot }.
 */
export function frameSummary(m, players) {
  const L = m.last, single = m.mode === 2, over = m.phase === 'over' && m.winner !== null;
  const ids = t => m.players.filter(p => p.team === t).map(p => p.id);
  const names = t => ids(t).map(id => m.players[id].name).join(' & ');
  const side = t => (single ? m.players[t].name : `${TEAMS[t].name} team`);
  const art = t => ids(t).filter(id => players[id] && players[id].look).map(id => ({ look: players[id].look, name: m.players[id].name }));
  const rows = TEAMS.map((t, i) => ({ name: side(i), color: t.hex, value: m.score[i],
    note: [single ? '' : names(i), L && L.winner === i && L.points ? `${pts(L.points)} this frame` : ''].filter(Boolean).join(' · ') }));
  // who throws the pallino from the other end: the frame's winner (the same team after a level frame), team-mates taking turns
  const starter = L.winner === null ? m.starter : L.winner, mates = ids(starter), thrower = m.players[mates[m.starts[starter] % mates.length]];
  const next = `${single ? thrower.name : `${TEAMS[starter].name} team (${thrower.name})`} throws the pallino${L.winner === null ? ' again' : ''} from the other end.`;

  if (over) {
    const w = m.winner;
    return { kind: 'match', kicker: 'Match won', title: `${side(w)} wins the match!`,
      sub: `${single ? '' : `${names(w)} · `}Final score ${m.score[w]} to ${m.score[1 - w]} after ${count(m.frame, 'frame')}`,
      accent: TEAMS[w].hex, art: art(w), ribbon: single ? 'Match winner' : 'Match winners', rows,
      foot: `Frame ${L.frame}: ${pts(L.points)} to finish it · first to ${m.target}` };
  }
  if (L.winner === null) {
    // closest is Infinity for a side with no ball in play (null once the state has been through JSON on its way between phones)
    const none = !L.closest || L.closest.every(c => c == null || c === Infinity);
    return { kind: 'level', kicker: `Frame ${L.frame} complete`, title: 'Level frame: no score', sub: `${none ? 'No ball stayed in play' : 'The closest balls were level'}, so nobody scores. The same side keeps the pallino.`,
      accent: TEAMS[m.starter].hex, art: [], ribbon: '', rows, foot: `${next} First to ${m.target} wins.` };
  }
  const w = L.winner;
  return { kind: 'frame', kicker: `Frame ${L.frame} complete`, title: `${side(w)} wins the frame! ${pts(L.points)}`,
    sub: `${single ? '' : `${names(w)} · `}${count(L.points, 'ball')} closest to the pallino`,
    accent: TEAMS[w].hex, art: art(w), ribbon: single ? 'Frame winner' : 'Team winners', rows, foot: `${next} First to ${m.target} wins.` };
}
