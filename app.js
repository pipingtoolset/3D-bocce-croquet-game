// Sportifacts 3D: backyard bocce and croquet. This file is the shell: the set-up screen, the on-court HUD (kept small so
// the 3D view fills the phone), the drawers for everything secondary, and the finger gesture that plays a stroke.
import { Stage } from './lib/stage.js';
import { LOOKS, LOOK_ORDER } from './lib/figure.js';
import { createBocce, TEAMS } from './sims/bocce/game.js';
import { createCroquet } from './sims/croquet/game.js';
import { COLORS } from './sims/croquet/course.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

export const CREDITS = { author: 'Matthew Norris', contributors: ['Coop Da Scoop', 'MegaWattMatt'] };
const GAMES = {
  bocce: { name: 'Bocce', blurb: 'Roll closest to the pallino. In-ball, out-ball turns, first to 11.', counts: [2, 4], countLabel: n => (n === 2 ? '1 v 1' : '2 v 2') },
  croquet: { name: 'Croquet', blurb: 'Nine wickets on a graded lawn. Roquets, bonus strokes, first to the stake.', counts: [1, 2, 3, 4], countLabel: n => `${n} player${n === 1 ? '' : 's'}` },
};
const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4'];
const setup = Object.assign({ game: 'bocce', count: { bocce: 2, croquet: 2 }, players: DEFAULT_NAMES.map((name, i) => ({ name, look: LOOK_ORDER[i % LOOK_ORDER.length] })) }, store.get('sf.setup', {}));
if (!GAMES[setup.game]) setup.game = 'bocce';
// stored set-ups may be from an older version: repair anything missing or unknown
setup.count = { bocce: 2, croquet: 2, ...(setup.count && typeof setup.count === 'object' ? setup.count : {}) };
for (const id of Object.keys(GAMES)) if (!GAMES[id].counts.includes(setup.count[id])) setup.count[id] = 2;
setup.players = DEFAULT_NAMES.map((name, i) => { const p = Array.isArray(setup.players) ? setup.players[i] : null; return { name: p && typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 14) : name, look: p && LOOKS[p.look] ? p.look : LOOK_ORDER[i % LOOK_ORDER.length] }; });

const home = $('#home'), play = $('#play'), host = $('#stage');
let stage = null, game = null;

// ---------------------------------------------------------------- set-up screen
function renderHome() {
  const g = GAMES[setup.game], n = setup.count[setup.game], first = LOOKS[setup.players[0].look] || LOOKS[LOOK_ORDER[0]];
  // the page is rebuilt on every choice: keep the reader's place and the keyboard focus
  const y = window.scrollY, focusAt = [...home.querySelectorAll('button,input')].indexOf(document.activeElement);
  home.textContent = '';
  const hero = el('section', 'hero');
  const copy = el('div', 'hero-copy');
  copy.append(el('p', 'eyebrow', 'Backyard games in 3D'));
  const h1 = el('h1'); h1.append('Bocce & croquet.', el('br'), 'Pass the phone.'); copy.append(h1);
  copy.append(el('p', 'lede', 'Two full lawn games for up to four players on one phone: pull back, aim, let go.'));
  const pic = el('img', 'hero-pic'); pic.src = `art/players/${first.id}-hero.webp`; pic.alt = `${setup.players[0].name}'s player`; pic.width = 600; pic.height = 800;
  hero.append(copy, pic); home.append(hero);

  const gs = el('section', 'block'); gs.append(el('h2', null, 'Choose a game'));
  const grid = el('div', 'games'); grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Choose a game');
  for (const id of Object.keys(GAMES)) {
    const b = el('button', 'game'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(id === setup.game));
    b.append(el('b', null, GAMES[id].name), el('span', null, GAMES[id].blurb));
    b.onclick = () => { setup.game = id; save(); renderHome(); };
    grid.append(b);
  }
  gs.append(grid); home.append(gs);

  const ps = el('section', 'block'); ps.append(el('h2', null, 'Players'));
  const seg = el('div', 'seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'How many players');
  for (const c of g.counts) { const b = el('button', null, g.countLabel(c)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(c === n)); b.onclick = () => { setup.count[setup.game] = c; save(); renderHome(); }; seg.append(b); }
  ps.append(seg);
  const list = el('div', 'players');
  for (let i = 0; i < n; i++) {
    const p = setup.players[i], row = el('div', 'player');
    const color = setup.game === 'bocce' ? TEAMS[i % 2] : COLORS[i];
    const dot = el('span', 'dot'); dot.style.background = color.hex; dot.title = color.name;
    const name = el('input'); name.type = 'text'; name.maxLength = 14; name.value = p.name; name.setAttribute('aria-label', `Player ${i + 1} name`); name.autocomplete = 'off';
    name.oninput = () => { p.name = name.value.trim() || DEFAULT_NAMES[i]; save(); };
    const tag = el('span', 'side', setup.game === 'bocce' ? (n === 4 ? `${color.name} team` : color.name) : color.name);
    const looks = el('div', 'looks'); looks.setAttribute('role', 'radiogroup'); looks.setAttribute('aria-label', `Player ${i + 1} character`);
    for (const id of LOOK_ORDER) {
      const b = el('button', 'look'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(id === p.look)); b.setAttribute('aria-label', LOOKS[id].name);
      const im = el('img'); im.src = `art/players/${id}-card.webp`; im.alt = ''; im.width = 420; im.height = 560; im.loading = 'lazy'; b.append(im);
      b.onclick = () => { p.look = id; save(); renderHome(); };
      looks.append(b);
    }
    const top = el('div', 'player-top'); top.append(dot, name, tag);
    row.append(top, looks); list.append(row);
  }
  ps.append(list); home.append(ps);

  const foot = el('footer', 'credits');
  foot.append(el('span', null, `Created by ${CREDITS.author}. Contributors: ${CREDITS.contributors.join(', ')}.`));
  home.append(foot);

  const go = el('div', 'go'); const b = el('button', 'cta', `Play ${g.name.toLowerCase()}`); b.type = 'button'; b.onclick = start; go.append(b); home.append(go);
  window.scrollTo(0, y);
  if (focusAt >= 0) { const f = home.querySelectorAll('button,input')[focusAt]; if (f) f.focus({ preventScroll: true }); }
}
function save() { store.set('sf.setup', setup); }

// ---------------------------------------------------------------- the on-court HUD
const ui = { turn: $('#turn'), score: $('#score'), hint: $('#hint'), toast: $('#toast'), actions: $('#actions'), power: $('#power'), powerFill: $('#power i'), powerText: $('#power span'),
  banner: $('#banner'), drawer: $('#drawer'), drawerBody: $('#drawer-body'), more: $('#btn-more'), map: $('#map'), mapBtn: $('#btn-map') };
const data = { howTo: [], stats: [], log: [], mapDraw: null, mapOn: false };
let toastTimer = 0, holdTimer = 0;

const hud = {
  turn(t) { ui.turn.hidden = !t; if (!t) return; ui.turn.textContent = ''; const d = el('span', 'dot'); d.style.background = t.color; ui.turn.append(d, el('b', null, t.name), el('span', null, t.detail)); },
  score(items, sub) {
    ui.score.textContent = '';
    for (const it of items) { const c = el('span', 'chip'); c.style.setProperty('--c', it.color); c.append(el('i'), el('span', 'chip-name', it.name), el('b', null, String(it.value))); if (it.sub) c.append(el('small', null, it.sub)); ui.score.append(c); }
    ui.score.title = sub || '';
    data.sub = sub || '';
  },
  hint(text) { ui.hint.textContent = text || ''; ui.hint.hidden = !text; },
  toast(text) { ui.toast.textContent = text; ui.toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 3400); },
  log(text) { data.log.unshift(text); if (data.log.length > 60) data.log.pop(); if (drawerOpen === 'log') openDrawer('log'); },
  stats(sections) { data.stats = sections; if (drawerOpen === 'scores') openDrawer('scores'); },
  howTo(list) { data.howTo = list; },
  map(draw) { data.mapDraw = draw; ui.mapBtn.hidden = !draw; if (!draw) { data.mapOn = false; ui.map.hidden = true; ui.mapBtn.setAttribute('aria-pressed', 'false'); } else if (data.mapOn) paintMap(); },
  actions(list) {
    clearInterval(holdTimer);   // a held button may be about to disappear
    if (list.some(a => a.primary)) closeDrawer();   // a choice is waiting: do not leave it hidden behind the drawer
    ui.actions.textContent = '';
    for (const a of list) {
      const b = el('button', a.primary ? 'act primary' : 'act', a.label); b.type = 'button'; if (a.aria) b.setAttribute('aria-label', a.aria);
      if (a.hold) { // press and hold to keep turning
        let n = 0; const stop = () => { clearInterval(holdTimer); n = 0; };
        b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); a.hold(n++); holdTimer = setInterval(() => a.hold(n++), 70); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
        b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.hold(0); } });
      } else b.onclick = a.onClick;
      ui.actions.append(b);
    }
  },
  power(p) { ui.power.hidden = !p; if (!p) return; ui.powerFill.style.width = `${Math.round(p.value * 100)}%`; ui.powerText.textContent = p.text; },
  banner(b) {
    ui.banner.hidden = !b; ui.banner.textContent = ''; if (!b) return;
    closeDrawer();
    const box = el('div', 'banner-box'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', b.title);
    box.append(el('h2', null, b.title)); for (const l of b.lines || []) box.append(el('p', null, l));
    const row = el('div', 'banner-actions'); for (const a of b.actions || []) { const btn = el('button', a.primary ? 'cta' : 'act', a.label); btn.type = 'button'; btn.onclick = a.onClick; row.append(btn); }
    box.append(row); ui.banner.append(box); const f = $('button', box); if (f) f.focus({ preventScroll: true });
  },
  /** The stroke gesture on the 3D view: press, pull down for power, slide sideways to steer, let go. Returns a function that removes it. */
  swing(h) {
    let on = null, keyPower = 0;
    // keyboard: Down and Up set the power, Enter or Space plays the stroke, Escape cancels
    const key = e => {
      if (!h.enabled() || drawerOpen || !ui.banner.hidden || (e.target instanceof HTMLElement && e.target.closest('button,input'))) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { keyPower = Math.min(1, Math.max(0, keyPower + (e.key === 'ArrowDown' ? 0.05 : -0.05))); h.onPull(keyPower, 0); e.preventDefault(); }
      else if ((e.key === 'Enter' || e.key === ' ') && keyPower >= 0.06) { const p = keyPower; keyPower = 0; h.onRelease(p, 0); e.preventDefault(); }
      else if (e.key === 'Escape' && keyPower) { keyPower = 0; h.onCancel(); }
    };
    document.addEventListener('keydown', key);
    const down = e => { if (on || drawerOpen || !h.enabled() || (e.pointerType === 'mouse' && e.button !== 0)) return; keyPower = 0; on = { id: e.pointerId, x: e.clientX, y: e.clientY, p: 0, a: 0 }; try { host.setPointerCapture(e.pointerId); } catch { /* not capturable */ } e.preventDefault(); };
    const move = e => {
      if (!on || e.pointerId !== on.id) return;
      const span = Math.min(280, host.clientHeight * 0.36);
      on.p = Math.min(1, Math.max(0, (e.clientY - on.y) / span)); on.a = Math.max(-22, Math.min(22, (e.clientX - on.x) / host.clientWidth * 60));
      h.onPull(on.p, on.a); e.preventDefault();
    };
    const up = e => { if (!on || e.pointerId !== on.id) return; const o = on; on = null; try { host.releasePointerCapture(e.pointerId); } catch { /* already released */ } if (e.type === 'pointerup' && o.p >= 0.06) h.onRelease(o.p, o.a); else h.onCancel(); };
    host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
    return () => { document.removeEventListener('keydown', key); host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up); };
  },
};

// ---- drawers: everything secondary is one tap away and hidden until asked for ----
let drawerOpen = null;
function openDrawer(kind) {
  drawerOpen = kind; ui.drawer.hidden = false; ui.drawerBody.textContent = '';
  ui.more.setAttribute('aria-expanded', 'true');
  for (const b of document.querySelectorAll('[data-drawer]')) b.setAttribute('aria-selected', String(b.dataset.drawer === kind));
  if (kind === 'how') { const ol = el('ol', 'how'); for (const [a, b] of data.howTo) { const li = el('li'); li.append(el('b', null, a + ' '), b); ol.append(li); } ui.drawerBody.append(ol); ui.drawerBody.append(el('p', 'muted', 'With a keyboard: Down and Up set the power, Enter plays the stroke.')); ui.drawerBody.append(el('p', 'credits', `Created by ${CREDITS.author}. Contributors: ${CREDITS.contributors.join(', ')}.`)); }
  if (kind === 'scores') {
    if (data.sub) ui.drawerBody.append(el('p', 'muted', data.sub));
    for (const s of data.stats) { ui.drawerBody.append(el('h3', null, s.title)); const t = el('div', 'rows'); for (const r of s.rows) { const row = el('div', 'row'); const d = el('span', 'dot'); d.style.background = r.color; row.append(d, el('b', null, r.name)); for (const c of r.cells) if (c) row.append(el('span', null, c)); t.append(row); } ui.drawerBody.append(t); }
  }
  if (kind === 'log') { if (!data.log.length) ui.drawerBody.append(el('p', 'muted', 'Nothing yet.')); const ul = el('ul', 'log'); for (const l of data.log) ul.append(el('li', null, l)); ui.drawerBody.append(ul); }
}
function closeDrawer() { drawerOpen = null; ui.drawer.hidden = true; ui.more.setAttribute('aria-expanded', 'false'); }
for (const b of document.querySelectorAll('[data-drawer]')) b.onclick = () => openDrawer(b.dataset.drawer);
ui.more.onclick = () => (drawerOpen ? closeDrawer() : openDrawer('scores'));
$('#drawer-close').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawerOpen) closeDrawer(); });
function paintMap() { const c = ui.map, r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; c.width = w * r; c.height = h * r; const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); if (data.mapDraw) data.mapDraw(g, w, h); }
ui.mapBtn.onclick = () => { data.mapOn = !data.mapOn; ui.map.hidden = !data.mapOn; ui.mapBtn.setAttribute('aria-pressed', String(data.mapOn)); if (data.mapOn) paintMap(); };
$('#btn-quit').onclick = () => { if (!game || game.phase === 'over' || confirm('Leave this match?')) quit(); };

// ---------------------------------------------------------------- start and stop a match
function start() {
  const n = setup.count[setup.game], players = setup.players.slice(0, n).map(p => ({ name: p.name, look: p.look }));
  home.hidden = true; play.hidden = false; document.documentElement.classList.add('playing'); window.scrollTo(0, 0);
  if (!stage) stage = new Stage(host, { onDemand: true, label: '3D view of the game. Pull down on it to play a stroke.' });
  stage.show(); stage.resize();
  data.log = []; data.stats = []; hud.banner(null); hud.map(null); closeDrawer(); ui.toast.hidden = true;
  game = setup.game === 'bocce' ? createBocce({ stage, hud, players, mode: n, onExit: quit }) : createCroquet({ stage, hud, players, onExit: quit });
  window.__game = game;
  if (location.hash !== '#play') history.pushState(null, '', '#play');
}
function quit() {
  if (game) { game.dispose(); game = null; window.__game = null; }
  hud.actions([]); hud.power(null); hud.hint(''); hud.turn(null); closeDrawer();
  play.hidden = true; home.hidden = false; document.documentElement.classList.remove('playing');
  if (location.hash === '#play') history.replaceState(null, '', location.pathname + location.search);
  renderHome();
}
window.addEventListener('popstate', () => {
  if (!game || location.hash === '#play') return;
  // the Back button or a back swipe in the middle of a match: ask first, as the close button does
  if (game.phase === 'over' || confirm('Leave this match?')) quit(); else history.pushState(null, '', '#play');
});
if (location.hash === '#play') history.replaceState(null, '', location.pathname + location.search);
renderHome();
