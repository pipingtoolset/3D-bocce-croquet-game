// Browser client for the online rooms (/api/room). No dependencies.

const URL_PATH = '/api/room';
const SEAT_KEY = 'sf.room';

/**
 * @typedef {{ seat: number, name: string, look: string }} RoomPlayer
 * @typedef {{ code: string, game: string, court: string, seats: number, started: boolean, createdAt: number, players: RoomPlayer[] }} Room
 * @typedef {Record<string, any>} GameEvent
 */

/**
 * @param {string} method
 * @param {string} url
 * @param {object} [body]
 * @returns {Promise<any>}
 */
async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw Object.assign(new Error('Network problem. Check your connection.'), { code: 'network', status: 0 });
  }
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  if (!res.ok) {
    const err = Object.assign(new Error((data && data.message) || `Request failed (${res.status})`), {
      code: (data && data.error) || 'http-error',
      status: res.status,
    });
    if (data && typeof data.total === 'number') err.total = data.total;
    throw err;
  }
  return data;
}

export const api = {
  /** @param {{game: string, court?: string, seats: number, name?: string, look?: string}} o */
  create: (o) => request('POST', URL_PATH, { op: 'create', ...o }),
  /** @param {{code: string, name?: string, look?: string}} o */
  join: (o) => request('POST', URL_PATH, { op: 'join', ...o }),
  /** @param {{code: string, token: string}} o */
  start: (o) => request('POST', URL_PATH, { op: 'start', ...o }),
  /** @param {{code: string, token: string, seq: number, event: GameEvent}} o */
  send: (o) => request('POST', URL_PATH, { op: 'event', ...o }),
  /** @param {string} code @param {number} since */
  /** @param {{code: string, token: string}} o */
  leave: (o) => request('POST', URL_PATH, { op: 'leave', ...o }),
  poll: (code, since) =>
    request('GET', `${URL_PATH}?code=${encodeURIComponent(code)}&since=${since}`),
};

export class RoomSession {
  /**
   * @param {{ code: string, seat: number, token: string,
   *   onRoom?: (room: Room) => void,
   *   onEvents?: (events: GameEvent[], firstIndex: number) => void,
   *   onError?: (err: Error) => void }} o
   */
  constructor(o) {
    this.code = o.code;
    this.seat = o.seat;
    this.token = o.token;
    this.onRoom = o.onRoom || (() => {});
    this.onEvents = o.onEvents || (() => {});
    this.onError = o.onError || (() => {});
    this._total = 0;
    this._room = null;
    this._roomJson = '';
    this._timer = null;
    this._running = false;
    this._polling = false;
    this._failed = false;
    this._sent = new Set(); this._landed = new Set();
    this._queue = Promise.resolve();
  }

  get total() { return this._total; }
  get room() { return this._room; }

  start() {
    if (this._running) return;
    this._running = true;
    this._tick();
  }

  stop() {
    this._running = false;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
  }

  _schedule() {
    if (!this._running) return;
    if (this._timer) clearTimeout(this._timer);
    const hidden = typeof document !== 'undefined' && document.hidden;
    let ms = hidden ? 4000 : 1200;
    if (this._failed) ms = 5000;
    this._timer = setTimeout(() => this._tick(), ms);
  }

  async _tick() {
    this._timer = null;
    if (!this._running) return;
    await this._pollOnce();
    this._schedule();
  }

  /** One poll, never overlapping another. Errors go to onError. */
  async _pollOnce() {
    if (this._polling) return;
    this._polling = true;
    const since = this._total;
    try {
      const data = await api.poll(this.code, since);
      this._failed = false;
      if (!this._running) return;
      this._apply(data, since);
    } catch (err) {
      this._failed = true;   // any failure slows the polling down until one succeeds
      if (err.code === 'no-room') this.stop();   // the room is gone: nothing more to ask for
      this.onError(err);
    } finally {
      this._polling = false;
    }
  }

  /** @param {{room: any, events: any[], total: number}} data @param {number} since the index the request asked from */
  _apply(data, since) {
    const json = JSON.stringify(data.room);
    if (json !== this._roomJson) {
      this._roomJson = json;
      this._room = data.room;
      this.onRoom(data.room);
    }
    // a send may have moved _total on while this poll was in the air: take only what is still new
    const skip = this._total - since;
    if (skip < 0) return;
    const fresh = [];
    let firstIndex = this._total;
    data.events.slice(skip).forEach((ev, i) => {
      const idx = since + skip + i;
      if (ev && ev.id && this._sent.has(ev.id) && ev.seat === this.seat) { this._landed.add(ev.id); return; }   // this phone's own move
      if (!fresh.length) firstIndex = idx;
      fresh.push(ev);
    });
    this._total = Math.max(this._total, since + data.events.length);
    if (fresh.length) this.onEvents(fresh, firstIndex);
  }

  /**
   * Send an event. Serialised with other sends. Each event carries an id, so sending the same event object again
   * (after a reply was lost) is safe: the server stores it once and this phone never sees its own move come back.
   * @param {GameEvent} event
   * @returns {Promise<{seq: number, total: number}>}
   */
  send(event) {
    if (!event.id) event.id = `${this.seat}-${Date.now().toString(36)}-${(this._n = (this._n || 0) + 1)}`;
    this._sent.add(event.id);
    const run = async () => {
      if (this._landed.has(event.id)) return { seq: -1, total: this._total };
      const seq = this._total;
      try {
        const res = await api.send({ code: this.code, token: this.token, seq, event });
        if (res.seq === this._total) this._total = res.seq + 1;   // otherwise the next poll fills the gap and skips this id
        return res;
      } catch (err) {
        if (err.code === 'stale') {
          await this._pollOnce();
          if (this._landed.has(event.id)) return { seq: -1, total: this._total };   // it had landed after all
        }
        throw err;
      }
    };
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }
}


/** @param {{code: string, seat: number, token: string}} s */
export function saveSeat({ code, seat, token }) {
  try {
    localStorage.setItem(SEAT_KEY, JSON.stringify({ code, seat, token }));
  } catch (e) { /* storage unavailable */ }
}

/** @returns {{code: string, seat: number, token: string} | null} */
export function loadSeat() {
  try {
    const s = JSON.parse(localStorage.getItem(SEAT_KEY) || 'null');
    if (s && typeof s.code === 'string' && Number.isInteger(s.seat) && typeof s.token === 'string') return s;
  } catch (e) { /* ignore */ }
  return null;
}

export function clearSeat() {
  try {
    localStorage.removeItem(SEAT_KEY);
  } catch (e) { /* ignore */ }
}

/** @param {string} code */
export function inviteLink(code) {
  return `${location.origin}${location.pathname}?join=${code}`;
}
