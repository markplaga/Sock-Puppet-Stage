// Rooms for a shared show. Every device in a room sends its puppet's pose a dozen times a second and
// hears everyone else's, through free public MQTT relays (no account, nothing of ours to run). It talks to
// two relays at once and keeps the newest message from each player, so the show carries on if one is down.
// Only puppet poses, puppet choices and first names travel; anyone who guesses a room code could watch.

export const RELAYS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
const TOPIC_ROOT = 'sockpuppetstage/v1/';
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';   // no I, L or O, so codes read clearly

export function newRoomCode() {
  let s = '';
  const r = crypto.getRandomValues(new Uint32Array(4));
  for (const x of r) s += CODE_LETTERS[x % CODE_LETTERS.length];
  return s;
}
export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z]/g, '').replace(/[ILO]/g, '').slice(0, 4);
}
export function newId() {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return (r[0].toString(36) + r[1].toString(36)).slice(0, 10);
}

// ------------------------------------------------------------------ a small MQTT 3.1.1 client over WebSocket (QoS 0)
const enc = new TextEncoder(), dec = new TextDecoder();
function str(s) { const b = enc.encode(s); const o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
function packet(type, body) {
  const len = body.length, lb = [];
  let x = len;
  do { let d = x % 128; x = Math.floor(x / 128); if (x > 0) d |= 128; lb.push(d); } while (x > 0);
  const o = new Uint8Array(1 + lb.length + len);
  o[0] = type; o.set(lb, 1); o.set(body, 1 + lb.length);
  return o;
}
const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

export class MqttLink {
  // opts: { url, topic, will, onMessage(text), onState(state), WebSocketImpl }
  constructor(opts) {
    this.o = opts; this.ws = null; this.state = 'idle'; this.buf = new Uint8Array(0);
    this.ping = 0; this.retry = 0; this.closed = false; this.pid = 1;
    this.connect();
  }
  setState(s) { if (this.state !== s) { this.state = s; this.o.onState && this.o.onState(s); } }
  connect() {
    if (this.closed) return;
    const WS = this.o.WebSocketImpl || WebSocket;
    let ws;
    try { ws = new WS(this.o.url, 'mqtt'); } catch (e) { this.later(); return; }
    this.ws = ws; ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0);
    this.setState('connecting');
    const timeout = setTimeout(() => { try { ws.close(); } catch (e) { /* */ } }, 9000);
    ws.onopen = () => {
      const cid = 'sps' + Math.random().toString(36).slice(2, 12);
      const flags = 0x02 | (this.o.will ? 0x04 : 0);           // clean session, last will at QoS 0
      const vh = cat(str('MQTT'), new Uint8Array([4, flags, 0, 30]));
      const pl = this.o.will ? cat(str(cid), str(this.o.topic), str(this.o.will)) : str(cid);
      ws.send(packet(0x10, cat(vh, pl)));
    };
    ws.onmessage = (ev) => {
      const d = new Uint8Array(ev.data instanceof ArrayBuffer ? ev.data : ev.data.buffer || ev.data);
      this.buf = this.buf.length ? cat(this.buf, d) : d;
      this.drain(timeout);
    };
    ws.onclose = () => { clearTimeout(timeout); clearInterval(this.ping); this.ws = null; this.setState('down'); this.later(); };
    ws.onerror = () => { /* onclose follows */ };
  }
  later() {
    if (this.closed) return;
    const wait = Math.min(15000, 1000 * Math.pow(1.8, this.retry++)) * (0.7 + Math.random() * 0.6);
    setTimeout(() => this.connect(), wait);
  }
  drain(timeout) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let mul = 1, len = 0, i = 1, d;
      do { if (i >= b.length) return; d = b[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128 && i < 5);
      if (b.length < i + len) return;
      const type = b[0] >> 4, body = b.subarray(i, i + len);
      this.buf = b.subarray(i + len);
      if (type === 2) {                                          // CONNACK
        clearTimeout(timeout);
        if (body[1] !== 0) { this.ws.close(); return; }
        this.retry = 0; this.setState('up');
        this.ws.send(packet(0x82, cat(new Uint8Array([0, 1]), str(this.o.topic), new Uint8Array([0]))));
        clearInterval(this.ping);
        this.ping = setInterval(() => { if (this.ws && this.ws.readyState === 1) this.ws.send(new Uint8Array([0xC0, 0])); }, 20000);
      } else if (type === 3) {                                   // PUBLISH
        const tl = (body[0] << 8) | body[1];
        const qos = (b[0] >> 1) & 3;
        const start = 2 + tl + (qos ? 2 : 0);
        try { this.o.onMessage(dec.decode(body.subarray(start))); } catch (e) { console.warn(e); }
      }
    }
  }
  publish(text) {
    if (!this.ws || this.state !== 'up' || this.ws.readyState !== 1) return false;
    if (this.ws.bufferedAmount > 64000) return false;           // a slow link drops poses rather than lagging
    this.ws.send(packet(0x30, cat(str(this.o.topic), enc.encode(text))));
    return true;
  }
  close(lastWords) {
    this.closed = true; clearInterval(this.ping);
    if (this.ws && this.ws.readyState === 1) {
      try { if (lastWords) this.publish(lastWords); this.ws.send(new Uint8Array([0xE0, 0])); this.ws.close(); } catch (e) { /* */ }
    } else if (this.ws) { try { this.ws.close(); } catch (e) { /* */ } }
  }
}

// ------------------------------------------------------------------ a room: who is here, and their puppets' poses
// Messages (JSON): {t:'hi', i, q, nm, pz, p2, j, r}  presence: name, puppet, left-hand puppet ('' for one puppet), joined-at, role ('play' or 'tv')
//                  {t:'s', i, q, m, f, x, y, n, h, b} pose: mouth, facing, x, y, nod (all -1..1 or 0..1), hand on;
//                     b = [m, f, x, y, n, h] for the left-hand puppet when there are two
//                  {t:'who', i}  ask everyone to say hi now;  {t:'bye', i}  leaving
export class Room {
  constructor({ code, me, relays = RELAYS, WebSocketImpl, onChange, onPose, onLink }) {
    this.code = code; this.me = me; this.peers = new Map(); this.seq = 0; this.last = new Map();
    this.onChange = onChange || (() => {}); this.onPose = onPose || (() => {}); this.onLink = onLink || (() => {});
    const topic = TOPIC_ROOT + code;
    const will = JSON.stringify({ t: 'bye', i: me.id });
    this.links = [];
    for (const url of relays) this.links.push(new MqttLink({ url, topic, will, WebSocketImpl,
      onMessage: (txt) => this.receive(txt),
      onState: (s) => { if (s === 'up') { this.hello(); this.send({ t: 'who', i: me.id }); } this.onLink(this.linkState()); } }));
    this.helloTimer = setInterval(() => this.hello(), 2000);
    this.sweepTimer = setInterval(() => this.sweep(), 1000);
  }
  linkState() { return this.links.some((l) => l.state === 'up') ? 'up' : 'down'; }
  send(obj) {
    obj.q = ++this.seq;
    const txt = JSON.stringify(obj);
    let ok = false;
    for (const l of this.links) ok = l.publish(txt) || ok;
    return ok;
  }
  hello() {
    const m = this.me;
    this.send({ t: 'hi', i: m.id, nm: m.name || '', pz: m.puppet, p2: m.puppet2 || '', j: m.joined, r: m.role });
  }
  pose(p, p2) {
    const msg = { t: 's', i: this.me.id, m: +p.m.toFixed(3), f: +p.f.toFixed(3), x: +p.x.toFixed(3), y: +p.y.toFixed(3), n: +p.n.toFixed(3), h: p.h ? 1 : 0 };
    if (p2) msg.b = [+p2.m.toFixed(3), +p2.f.toFixed(3), +p2.x.toFixed(3), +p2.y.toFixed(3), +p2.n.toFixed(3), p2.h ? 1 : 0];
    this.send(msg);
  }
  receive(txt) {
    let msg; try { msg = JSON.parse(txt); } catch (e) { return; }
    if (!msg || typeof msg.i !== 'string' || msg.i === this.me.id) return;
    if (msg.t === 'who') { this.hello(); return; }
    if (msg.t === 'bye') { if (this.peers.delete(msg.i)) this.onChange(); return; }
    // the same message arrives once per relay: keep only newer ones
    if (typeof msg.q === 'number') {
      const prev = this.last.get(msg.i) || 0;
      if (msg.q <= prev && prev - msg.q < 100000) return;
      this.last.set(msg.i, msg.q);
    }
    let p = this.peers.get(msg.i);
    if (msg.t === 'hi') {
      const info = { id: msg.i, name: String(msg.nm || '').slice(0, 24), puppet: String(msg.pz || ''), puppet2: msg.p2 ? String(msg.p2).slice(0, 24) : null, joined: +msg.j || 0, role: msg.r === 'tv' ? 'tv' : 'play' };
      const changed = !p || p.name !== info.name || p.puppet !== info.puppet || p.puppet2 !== info.puppet2 || p.role !== info.role || p.joined !== info.joined;
      p = Object.assign(p || {}, info, { seen: performance.now() });
      this.peers.set(msg.i, p);
      if (changed) this.onChange();
    } else if (msg.t === 's') {
      if (!p) { this.send({ t: 'who', i: this.me.id }); return; }
      p.seen = performance.now();
      const n = (v, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
      const b = Array.isArray(msg.b) && msg.b.length >= 6 ? msg.b : null;
      this.onPose(msg.i, { m: n(msg.m, 0, 1), f: n(msg.f, -1, 1), x: n(msg.x, -1, 1), y: n(msg.y, -1, 1), n: n(msg.n, -0.4, 0.4), h: !!msg.h },
        b && { m: n(b[0], 0, 1), f: n(b[1], -1, 1), x: n(b[2], -1, 1), y: n(b[3], -1, 1), n: n(b[4], -0.4, 0.4), h: !!b[5] });
    }
  }
  sweep() {
    const now = performance.now();
    let gone = false;
    for (const [id, p] of this.peers) if (now - p.seen > 7000) { this.peers.delete(id); gone = true; }
    if (gone) this.onChange();
  }
  leave() {
    clearInterval(this.helloTimer); clearInterval(this.sweepTimer);
    const bye = JSON.stringify({ t: 'bye', i: this.me.id, q: ++this.seq });
    for (const l of this.links) l.close(bye);
    this.peers.clear();
  }
}
