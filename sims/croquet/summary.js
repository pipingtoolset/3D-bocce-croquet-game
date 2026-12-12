// The card at the end of a croquet round (every player has had a turn): who leads and by how many wickets, each player's or
// side's wickets, and when the lead is level, whose ball is closest to its next target. Pure: it reads the match state
// (rules.js) and the balls' spots and returns words and numbers for hud.summary; the plan on the card is drawn by game.js.
import * as rules from './rules.js';
import { COLORS, STAKES, WICKETS } from './course.js';
import { ftIn } from '../../lib/units.js';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A dot for a side in doubles: both its colours, half and half. */
export const sideColor = ids => (ids.length > 1 ? `linear-gradient(90deg,${COLORS[ids[0]].hex} 50%,${COLORS[ids[1]].hex} 50%)` : COLORS[ids[0]].hex);
/** Where a player's next target stands on the lawn (null when they are home). */
export function targetSpot(s, id) {
  const t = rules.target(s, id); if (!t) return null;
  return t.type === 'stake' ? STAKES[t.post] : WICKETS.find(w => w.id === t.gate);
}
/** How far a player's ball lies from its next target, metres (null when home or not on the lawn). */
export function toTarget(s, id, balls) {
  const b = balls.find(o => o.id === id), p = targetSpot(s, id);
  return b && p && !s.players[id].finished ? Math.hypot(p.x - b.x, p.z - b.z) : null;
}
/** "Wicket 5", "the turning stake", "Home". */
const nextName = (s, id) => { if (s.players[id].finished) return 'Home'; const n = rules.targetName(s, id); return n.startsWith('Wicket') ? n : `the ${n.toLowerCase()}`; };

/**
 * s: the match just after the turn that completed a round (s.round has gone up by one). balls: [{ id, x, z }] on the lawn.
 * Returns { kicker, title, sub, accent, rows, foot, level, leader }.
 */
export function roundSummary(s, balls) {
  const doubles = !!s.doubles, P = id => s.players[id], wk = id => rules.wicketsRun(P(id));
  // the standings, by wickets run (in doubles a side's two balls together); the rules' order breaks ties
  const st = rules.standings(s).map((e, i) => ({ ...e, total: e.ids.reduce((a, id) => a + wk(id), 0), i })).sort((a, b) => b.total - a.total || a.i - b.i);
  const lead = st.length > 1 ? st[0].total - st[1].total : 0, top = st[0];
  const line = (e, side = false) => {   // "Brad & Coop: wickets 5 & 4", side: "Blue & Black (Brad & Coop): wickets 5 & 4"; "Brad home · Coop 4 wickets"
    const names = e.ids.map(id => P(id).name).join(' & ');
    if (e.ids.some(id => P(id).finished)) return `${side ? `${e.name}: ` : ''}${e.ids.map(id => (P(id).finished ? `${P(id).name} home` : `${P(id).name} ${count(wk(id), 'wicket')}`)).join(' · ')}`;
    return `${side ? `${e.name} (${names})` : names}: wickets ${e.ids.map(wk).join(' & ')}`;
  };
  const rows = st.map(e => doubles
    ? { name: e.name, color: sideColor(e.ids), value: e.total, note: line(e) }
    : { name: P(e.ids[0]).name, color: COLORS[e.ids[0]].hex, value: e.total, note: P(e.ids[0]).finished ? 'Home' : `Next: ${rules.targetName(s, e.ids[0])}` });
  const out = { kicker: `Round ${Math.max(1, (s.round ?? 2) - 1)} complete`, rows, level: lead === 0, leader: lead > 0 ? top.ids : [],
    foot: doubles ? 'A side wins when both its balls have hit the finishing stake.' : 'All 14 wickets and both stakes to win.' };
  if (lead > 0) {
    const who = doubles ? top.name : P(top.ids[0]).name;
    return { ...out, title: `${who} ${doubles ? 'lead' : 'leads'} by ${count(lead, 'wicket')}`, accent: COLORS[top.ids[0]].hex,
      sub: doubles ? line(top, true) : `${count(top.total, 'wicket')} run · next: ${nextName(s, top.ids[0])}` };
  }
  // level at the top: whose ball (on the level sides) lies closest to its next target
  const tied = st.filter(e => e.total === top.total).flatMap(e => e.ids);
  const near = tied.map(id => ({ id, d: toTarget(s, id, balls) })).filter(o => o.d !== null).sort((a, b) => a.d - b.d)[0];
  return { ...out, title: 'Level on wickets', accent: near ? COLORS[near.id].hex : undefined,
    sub: near ? `${P(near.id).name} is closest to the next target: ${ftIn(near.d)} from ${nextName(s, near.id)}` : 'Nobody is ahead.' };
}
