// Online-room backend for the two-phone games. All logic lives in handle(),
// which takes a tiny store adapter so tests can run it in memory.
import { webcrypto as crypto } from 'node:crypto';   // not a global on every Node runtime Netlify may pick
import { getStore } from '@netlify/blobs';
import { cleanCourt } from '../../sims/common/courts.js';   // the courts each game can be played on (bundled in)

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_BODY = 16 * 1024;
const MAX_EVENT_BYTES = 8000;
const MAX_EVENTS = 3000;
const RETRIES = 4;
const SEAT_RULES = { bocce: [2, 4], croquet: [2, 3, 4] };

class HttpError extends Error {
  constructor(status, error, message, extra) {
    super(message);
    this.status = status;
    this.error = error;
    this.extra = extra;
  }
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function fail(status, error, message, extra) {
  throw new HttpError(status, error, message, extra);
}

function normCode(v) {
  return typeof v === 'string' ? v.trim().toUpperCase() : '';
}

function cleanName(v, seat) {
  // eslint-disable-next-line no-control-regex
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim() : '';
  return s ? s.slice(0, 14).trim() || `Player ${seat + 1}` : `Player ${seat + 1}`;
}

function cleanLook(v) {
  return typeof v === 'string' && /^[a-z]{2,12}$/.test(v) ? v : 'polo';
}

function publicRoom(r) {
  return {
    code: r.code,
    game: r.game,
    court: cleanCourt(r.game, r.court),
    seats: r.seats,
    started: r.started,
    createdAt: r.createdAt,
    players: r.players.map((p) => ({ seat: p.seat, name: p.name, look: p.look })),
  };
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

function isPlainObject(o) {
  return o !== null && typeof o === 'object' && !Array.isArray(o);
}

/** Read a live room; expired rooms are removed and reported missing. */
async function load(store, code, now) {
  if (!/^[A-Z0-9]{5}$/.test(code)) return null;
  const rec = await store.read(code);
  if (!rec) return null;
  if (now - rec.room.createdAt >= TTL_MS) {
    await store.remove(code);
    return null;
  }
  return rec;
}

/** Read-modify-write with retry on a lost race. mutate(room) returns the response payload. */
async function update(store, code, now, mutate) {
  for (let i = 0; i < RETRIES; i++) {
    const rec = await load(store, code, now);
    if (!rec) fail(404, 'no-room', 'That room does not exist or has expired.');
    const room = structuredClone(rec.room);
    const out = mutate(room);
    if (out.noWrite || (await store.write(code, room, rec.etag))) return out.body(room);
  }
  return fail(409, 'busy', 'The room is busy. Please try again.');
}

async function createRoom(body, store, now) {
  const game = body.game;
  const rules = SEAT_RULES[game];
  if (!rules) fail(400, 'bad-game', 'Game must be bocce or croquet.');
  const seats = body.seats;
  if (!rules.includes(seats)) fail(400, 'bad-seats', `${game} needs ${rules.join(', ')} players.`);
  for (let i = 0; i < 20; i++) {
    const code = newCode();
    const token = crypto.randomUUID();
    const room = {
      code,
      game,
      court: cleanCourt(game, body.court),   // an unknown or missing court (an older phone) gets the game's first court
      seats,
      started: false,
      createdAt: now,
      players: [{ seat: 0, name: cleanName(body.name, 0), look: cleanLook(body.look), token }],
      events: [],
    };
    // etag null = create only; false means the code is taken (or expired-but-present: check).
    if (await store.write(code, room, null)) {
      return json(201, { code, seat: 0, token, room: publicRoom(room) });
    }
    const existing = await store.read(code);
    if (existing && now - existing.room.createdAt >= TTL_MS) await store.remove(code);
  }
  return fail(503, 'busy', 'Could not allocate a room code. Please try again.');
}

async function joinRoom(body, store, now) {
  const code = normCode(body.code);
  let token = '';
  let seat = -1;
  const res = await update(store, code, now, (room) => {
    if (room.started) fail(409, 'started', 'That match has already started.');
    const taken = new Set(room.players.map((p) => p.seat));
    for (let s = 0; s < room.seats; s++) {
      if (!taken.has(s)) {
        seat = s;
        break;
      }
    }
    if (seat < 0) fail(409, 'full', 'That room is full.');
    token = crypto.randomUUID();
    room.players.push({ seat, name: cleanName(body.name, seat), look: cleanLook(body.look), token });
    room.players.sort((a, b) => a.seat - b.seat);
    return { body: (r) => ({ code, seat, token, room: publicRoom(r) }) };
  });
  return json(200, res);
}

async function startRoom(body, store, now) {
  const code = normCode(body.code);
  const res = await update(store, code, now, (room) => {
    const host = room.players.find((p) => p.seat === 0);
    if (!host || typeof body.token !== 'string' || host.token !== body.token) {
      fail(403, 'not-host', 'Only the host can start the match.');
    }
    if (room.started) return { noWrite: true, body: (r) => ({ room: publicRoom(r) }) };
    if (room.game === 'bocce') {
      if (room.players.length < room.seats) fail(409, 'not-ready', 'Bocce needs every seat filled.');
    } else {
      if (room.players.length < 2) fail(409, 'not-ready', 'Croquet needs at least 2 players.');
      room.seats = room.players.length;
    }
    room.started = true;
    return { body: (r) => ({ room: publicRoom(r) }) };
  });
  return json(200, res);
}

async function sendEvent(body, store, now) {
  const code = normCode(body.code);
  const ev = body.event;
  if (!isPlainObject(ev)) fail(400, 'bad-event', 'Event must be an object.');
  if (new TextEncoder().encode(JSON.stringify(ev)).length > MAX_EVENT_BYTES) {
    fail(413, 'too-big', 'That event is too large.');
  }
  if (!Number.isInteger(body.seq) || body.seq < 0) fail(400, 'bad-request', 'seq must be a non-negative integer.');
  // Only the moves the games know. A stroke or a throw must carry its aim, its power and the lie it left.
  if (!['stroke', 'throw', 'rematch', 'left'].includes(ev.t)) fail(400, 'bad-event', 'Unknown kind of event.');
  if (ev.id !== undefined && (typeof ev.id !== 'string' || ev.id.length > 48)) fail(400, 'bad-event', 'Bad event id.');
  if (ev.t === 'stroke' || ev.t === 'throw') {
    if (!Number.isFinite(ev.a) || !Number.isFinite(ev.p) || ev.p < 0 || ev.p > 1 || !isPlainObject(ev.after)) fail(400, 'bad-event', 'A move needs its aim, power and result.');
    if (ev.l !== undefined && (!Number.isFinite(ev.l) || ev.l < 0 || ev.l > 1)) fail(400, 'bad-event', 'Loft runs from 0 to 1.');
  }
  const res = await update(store, code, now, (room) => {
    const me = typeof body.token === 'string' ? room.players.find((p) => p.token === body.token) : null;
    if (!me) fail(403, 'bad-token', 'Your seat in this room could not be verified.');
    if (!room.started) fail(409, 'not-started', 'The match has not started yet.');
    // The same event sent twice (the first reply was lost on the way back) is answered, not stored again.
    if (ev.id) {
      const at = room.events.findIndex((e) => e.id === ev.id && e.seat === me.seat);
      if (at >= 0) return { noWrite: true, body: (r) => ({ seq: at, total: r.events.length, repeat: true }) };
    }
    // Walking out is true whatever this phone had seen of the room, so it is never refused as out of date.
    if (ev.t !== 'left' && body.seq !== room.events.length) {
      fail(409, 'stale', 'Your view is out of date.', { total: room.events.length });
    }
    if (room.events.length >= MAX_EVENTS) fail(409, 'room-full-of-events', 'This match has reached its event limit.');
    // seat, by and at are the server's word, whatever the phone sent
    room.events.push({ ...ev, ...(ev.t === 'stroke' || ev.t === 'throw' ? { by: me.seat } : {}), seat: me.seat, at: now });
    return { body: (r) => ({ seq: r.events.length - 1, total: r.events.length }) };
  });
  return json(200, res);
}

/** Before the match starts a player can give the seat back; the host leaving closes the room. */
async function leaveRoom(body, store, now) {
  const code = normCode(body.code);
  const rec = await load(store, code, now);
  if (!rec) return json(200, { left: true });
  const me = typeof body.token === 'string' ? rec.room.players.find((p) => p.token === body.token) : null;
  if (!me) fail(403, 'bad-token', 'Your seat in this room could not be verified.');
  if (rec.room.started) return json(200, { left: false });
  if (me.seat === 0) { await store.remove(code); return json(200, { left: true, closed: true }); }
  await update(store, code, now, (room) => {
    if (room.started) return { noWrite: true, body: () => ({}) };
    room.players = room.players.filter((p) => p.token !== body.token);
    return { body: () => ({}) };
  });
  return json(200, { left: true });
}

async function poll(url, store, now) {
  const code = normCode(url.searchParams.get('code'));
  const sinceRaw = Number(url.searchParams.get('since') ?? 0);
  const since = Number.isInteger(sinceRaw) && sinceRaw > 0 ? sinceRaw : 0;
  const rec = await load(store, code, now);
  if (!rec) fail(404, 'no-room', 'That room does not exist or has expired.');
  const { events } = rec.room;
  return json(200, { room: publicRoom(rec.room), events: events.slice(since), total: events.length });
}

export async function handle(request, store, now = Date.now()) {
  try {
    const url = new URL(request.url);
    if (request.method === 'GET') return await poll(url, store, now);
    if (request.method !== 'POST') {
      throw new HttpError(405, 'method-not-allowed', 'Use GET or POST.');
    }
    const text = await request.text();
    if (text.length > MAX_BODY || new TextEncoder().encode(text).length > MAX_BODY) {
      throw new HttpError(413, 'too-big', 'Request body is too large.');
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new HttpError(400, 'bad-request', 'Body must be valid JSON.');
    }
    if (!isPlainObject(body)) throw new HttpError(400, 'bad-request', 'Body must be a JSON object.');
    switch (body.op) {
      case 'create': return await createRoom(body, store, now);
      case 'join': return await joinRoom(body, store, now);
      case 'start': return await startRoom(body, store, now);
      case 'event': return await sendEvent(body, store, now);
      case 'leave': return await leaveRoom(body, store, now);
      default: throw new HttpError(400, 'bad-request', 'Unknown op.');
    }
  } catch (err) {
    if (err instanceof HttpError) {
      return json(err.status, { error: err.error, message: err.message, ...(err.extra || {}) });
    }
    return json(500, { error: 'server-error', message: 'Something went wrong on the server.' });
  }
}

function blobsAdapter() {
  const store = getStore({ name: 'rooms', consistency: 'strong' });
  return {
    async read(code) {
      const r = await store.getWithMetadata(code, { type: 'json' });
      // some stores (the local emulator) give no etag: '' then means "write without a condition"
      return r ? { room: r.data, etag: r.etag || '' } : null;
    },
    async write(code, room, etag) {
      const res = await store.setJSON(code, room, etag === null ? { onlyIfNew: true } : etag ? { onlyIfMatch: etag } : {});
      return !res || res.modified !== false;
    },
    async remove(code) {
      await store.delete(code);
    },
  };
}

export default async (req) => handle(req, blobsAdapter());

export const config = { path: '/api/room' };
