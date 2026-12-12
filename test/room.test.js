import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../netlify/functions/room.mjs';

function memStore() {
  const m = new Map();
  let n = 0;
  return {
    m,
    hooks: { beforeWrite: null },
    async read(code) {
      const r = m.get(code);
      return r ? { room: structuredClone(r.room), etag: r.etag } : null;
    },
    async write(code, room, etag) {
      if (this.hooks.beforeWrite) { const h = this.hooks.beforeWrite; this.hooks.beforeWrite = null; await h(); }
      const cur = m.get(code);
      if (etag === null ? cur : !cur || cur.etag !== etag) return false;
      m.set(code, { room: structuredClone(room), etag: `e${++n}` });
      return true;
    },
    async remove(code) { m.delete(code); },
  };
}

const post = (body) => new Request('http://x/api/room', { method: 'POST', body: JSON.stringify(body) });
const get = (qs) => new Request(`http://x/api/room?${qs}`);
async function call(store, req, now) {
  const res = await handle(req, store, now);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  return { status: res.status, body: await res.json() };
}

async function started(store, game = 'bocce', seats = 2, now = Date.now()) {
  const c = await call(store, post({ op: 'create', game, seats, name: 'Ann' }), now);
  const j = await call(store, post({ op: 'join', code: c.body.code, name: 'Bob' }), now);
  await call(store, post({ op: 'start', code: c.body.code, token: c.body.token }), now);
  return { code: c.body.code, host: c.body.token, guest: j.body.token };
}

test('create returns code, seat 0, token and public room', async () => {
  const s = memStore();
  const r = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: '  Ann\u0007 ', look: 'Bad!' }), 5);
  assert.equal(r.status, 201);
  assert.match(r.body.code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
  assert.equal(r.body.seat, 0);
  assert.ok(r.body.token);
  assert.deepEqual(r.body.room.players, [{ seat: 0, name: 'Ann', look: 'polo' }]);
  assert.equal(r.body.room.createdAt, 5);
});

test('validates game and seats; default and clamped names', async () => {
  const s = memStore();
  assert.equal((await call(s, post({ op: 'create', game: 'chess', seats: 2 }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'bocce', seats: 3 }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 5 }))).status, 400);
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 3 }))).status, 201);
  const r = await call(s, post({ op: 'create', game: 'bocce', seats: 4, name: 'x'.repeat(40), look: 'mallet' }));
  assert.equal(r.body.room.players[0].name.length, 14);
  assert.equal(r.body.room.players[0].look, 'mallet');
  const d = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: '   ' }));
  assert.equal(d.body.room.players[0].name, 'Player 1');
});

test('bad requests', async () => {
  const s = memStore();
  assert.equal((await call(s, post({ op: 'nope' }))).body.error, 'bad-request');
  assert.equal((await handle(new Request('http://x/api/room', { method: 'POST', body: 'zz' }), s)).status, 400);
  assert.equal((await handle(new Request('http://x/api/room', { method: 'DELETE' }), s)).status, 405);
  const big = await handle(new Request('http://x/api/room', { method: 'POST', body: 'a'.repeat(17000) }), s);
  assert.equal(big.status, 413);
});

test('join takes lowest free seat, then full, then started', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: c.body.code, name: 'Bob' }));
  assert.equal(j.status, 200);
  assert.equal(j.body.seat, 1);
  assert.equal(j.body.room.players.length, 2);
  const f = await call(s, post({ op: 'join', code: c.body.code }));
  assert.equal(f.status, 409);
  assert.equal(f.body.error, 'full');
  assert.equal((await call(s, post({ op: 'join', code: 'ZZZZZ' }))).body.error, 'no-room');
  await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  const st = await call(s, post({ op: 'join', code: c.body.code }));
  assert.equal(st.body.error, 'started');
});

test('start is host only; bocce needs all seats; idempotent', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const nr = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(nr.status, 409);
  assert.equal(nr.body.error, 'not-ready');
  const j = await call(s, post({ op: 'join', code: c.body.code }));
  const nh = await call(s, post({ op: 'start', code: c.body.code, token: j.body.token }));
  assert.equal(nh.status, 403);
  assert.equal(nh.body.error, 'not-host');
  const ok = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(ok.body.room.started, true);
  const again = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(again.status, 200);
});

test('croquet start trims seats to players joined, needs 2', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'croquet', seats: 4 }));
  assert.equal((await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }))).body.error, 'not-ready');
  await call(s, post({ op: 'join', code: c.body.code }));
  const ok = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  assert.equal(ok.body.room.seats, 2);
  assert.equal(ok.body.room.started, true);
});

test('events: seq acceptance, stale, server-set seat and at, since slicing', async () => {
  const s = memStore();
  const T = Date.now();
  const { code, host, guest } = await started(s, 'bocce', 2, T);
  const e0 = await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'throw', a: 1, p: 0.5, after: {}, by: 1, seat: 1, at: 1 } }), T + 5000);
  assert.deepEqual(e0.body, { seq: 0, total: 1 });
  const stale = await call(s, post({ op: 'event', code, token: guest, seq: 0, event: { t: 'rematch' } }), T + 5001);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error, 'stale');
  assert.equal(stale.body.total, 1);
  await call(s, post({ op: 'event', code, token: guest, seq: 1, event: { t: 'rematch' } }), T + 6000);
  const all = await call(s, get(`code=${code.toLowerCase()}&since=0`));
  assert.equal(all.body.total, 2);
  assert.deepEqual(all.body.events, [{ t: 'throw', a: 1, p: 0.5, after: {}, by: 0, seat: 0, at: T + 5000 }, { t: 'rematch', seat: 1, at: T + 6000 }]);
  const tail = await call(s, get(`code=${code}&since=1`));
  assert.deepEqual(tail.body.events, [{ t: 'rematch', seat: 1, at: T + 6000 }]);
  assert.equal((await call(s, get(`code=${code}&since=2`))).body.events.length, 0);
  assert.equal((await call(s, get('code=NOPE1&since=0'))).status, 404);
});

test('event rejections: bad token, not started, oversize, non-object, cap', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const early = await call(s, post({ op: 'event', code: c.body.code, token: c.body.token, seq: 0, event: { t: 'rematch' } }));
  assert.equal(early.body.error, 'not-started');
  const { code, host } = await started(s);
  assert.equal((await call(s, post({ op: 'event', code, token: 'nope', seq: 0, event: { t: 'rematch' } }))).body.error, 'bad-token');
  const big = await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'rematch', d: 'x'.repeat(8000) } }));
  assert.equal(big.status, 413);
  assert.equal(big.body.error, 'too-big');
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, event: [1] }))).status, 400);
  const rec = s.m.get(code);
  rec.room.events = Array.from({ length: 3000 }, () => ({}));
  const cap = await call(s, post({ op: 'event', code, token: host, seq: 3000, event: { t: 'rematch' } }));
  assert.equal(cap.body.error, 'room-full-of-events');
});

test('tokens never appear except the caller own from create/join', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: c.body.code }));
  const st = await call(s, post({ op: 'start', code: c.body.code, token: c.body.token }));
  const ev = await call(s, post({ op: 'event', code: c.body.code, token: c.body.token, seq: 0, event: { t: 'rematch' } }));
  const gt = await call(s, get(`code=${c.body.code}`));
  for (const r of [st, ev, gt]) {
    const txt = JSON.stringify(r.body);
    assert.ok(!txt.includes(c.body.token) && !txt.includes(j.body.token));
  }
  assert.ok(!JSON.stringify(c.body.room).includes(c.body.token));
  assert.ok(!JSON.stringify(j.body.room).includes(j.body.token));
  assert.ok(!JSON.stringify(j.body.room).includes(c.body.token));
});

test('rooms expire after 24 hours and are removed', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }), 1000);
  const day = 24 * 60 * 60 * 1000;
  assert.equal((await call(s, get(`code=${c.body.code}`), 1000 + day - 1)).status, 200);
  const gone = await call(s, get(`code=${c.body.code}`), 1000 + day);
  assert.equal(gone.status, 404);
  assert.equal(s.m.has(c.body.code), false);
});

test('codes are case-insensitive and trimmed', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 2 }));
  const j = await call(s, post({ op: 'join', code: ` ${c.body.code.toLowerCase()} ` }));
  assert.equal(j.status, 200);
  assert.equal(j.body.code, c.body.code);
});

test('a lost race is retried and no join is lost', async () => {
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'bocce', seats: 4 }));
  // Another joiner sneaks in between our read and write.
  s.hooks.beforeWrite = async () => {
    await handle(post({ op: 'join', code: c.body.code, name: 'Rival' }), s);
  };
  const j = await call(s, post({ op: 'join', code: c.body.code, name: 'Me' }));
  assert.equal(j.status, 200);
  assert.equal(j.body.seat, 2);
  assert.equal(j.body.room.players.length, 3);
});

test('events: only known moves, by is the sender, a repeat is answered not stored, leave frees a seat', async () => {
  const T = 1797000000000;
  const s = memStore();
  const c = await call(s, post({ op: 'create', game: 'croquet', seats: 4, name: 'A', look: 'polo' }), T);
  const code = c.body.code, host = c.body.token;
  const j = await call(s, post({ op: 'join', code, name: 'B', look: 'cap' }), T + 1);
  const j2 = await call(s, post({ op: 'join', code, name: 'C', look: 'cap' }), T + 2);
  // a guest gives the seat back before the start
  assert.equal((await call(s, post({ op: 'leave', code, token: j2.body.token }), T + 3)).body.left, true);
  assert.deepEqual((await call(s, get(`code=${code}&since=0`), T + 4)).body.room.players.map(p => p.name), ['A', 'B']);
  await call(s, post({ op: 'start', code, token: host }), T + 5);
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'hack' } }), T + 6)).body.error, 'bad-event');
  assert.equal((await call(s, post({ op: 'event', code, token: host, seq: 0, event: { t: 'stroke', a: 'x', p: 2 } }), T + 6)).body.error, 'bad-event');
  const mv = { t: 'stroke', id: '0-abc-1', by: 3, a: 10, p: 0.4, after: { s: {}, balls: [] } };
  const first = await call(s, post({ op: 'event', code, token: host, seq: 0, event: mv }), T + 7);
  assert.equal(first.body.seq, 0);
  // the reply was lost and the phone sends it again, now with a stale seq: answered with where it landed
  const again = await call(s, post({ op: 'event', code, token: host, seq: 0, event: mv }), T + 8);
  assert.equal(again.status, 200); assert.equal(again.body.seq, 0); assert.equal(again.body.repeat, true);
  const all = await call(s, get(`code=${code}&since=0`), T + 9);
  assert.equal(all.body.total, 1); assert.equal(all.body.events[0].by, 0); assert.equal(all.body.events[0].seat, 0);
  // another seat cannot reuse that id to hide a move
  const other = await call(s, post({ op: 'event', code, token: j.body.token, seq: 1, event: { ...mv, id: '0-abc-1' } }), T + 10);
  assert.equal(other.body.seq, 1);
  // walking out is accepted even from a phone that is behind the room
  const gone = await call(s, post({ op: 'event', code, token: j.body.token, seq: 0, event: { t: 'left', id: '1-x-1' } }), T + 10);
  assert.equal(gone.status, 200); assert.equal(gone.body.seq, 2);
  // after the start, leave changes nothing on the server (the phone sends a 'left' event instead)
  assert.equal((await call(s, post({ op: 'leave', code, token: j.body.token }), T + 11)).body.left, false);
  // the host leaving an unstarted room closes it
  const c2 = await call(s, post({ op: 'create', game: 'bocce', seats: 2, name: 'A', look: 'polo' }), T);
  await call(s, post({ op: 'leave', code: c2.body.code, token: c2.body.token }), T + 1);
  assert.equal((await call(s, get(`code=${c2.body.code}&since=0`), T + 2)).status, 404);
});

test('a room keeps the court it was made for; an unknown or missing court gets the game\'s first court', async () => {
  const s = memStore();
  const turf = await call(s, post({ op: 'create', game: 'bocce', court: 'turf', seats: 2, name: 'Ann' }));
  assert.equal(turf.body.room.court, 'turf');
  const j = await call(s, post({ op: 'join', code: turf.body.code, name: 'Bob' }));
  assert.equal(j.body.room.court, 'turf');
  const st = await call(s, post({ op: 'start', code: turf.body.code, token: turf.body.token }));
  assert.equal(st.body.room.court, 'turf');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', court: 'turf', seats: 3 }))).body.room.court, 'turf');
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', seats: 3 }))).body.room.court, 'yard');            // an older phone
  assert.equal((await call(s, post({ op: 'create', game: 'bocce', court: 'yard', seats: 2 }))).body.room.court, 'shell');  // croquet's court is not a bocce court
  assert.equal((await call(s, post({ op: 'create', game: 'croquet', court: '<b>', seats: 2 }))).body.room.court, 'yard');
});
