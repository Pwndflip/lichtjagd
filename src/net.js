// Raum über einen öffentlichen MQTT-Vermittler. Inhalte sind mit dem Raumcode verschlüsselt.
// Darüber verabreden sich die Handys zu einer direkten Verbindung (WebRTC, im selben WLAN wenige Millisekunden).
// Klappt die nicht, läuft alles weiter über den Vermittler. Doppelte Nachrichten werden aussortiert.
import mqtt from 'mqtt';
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne I und O
const ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] };
const enc = new TextEncoder(), dec = new TextDecoder();
const test = new URLSearchParams(location.search).get('broker');
const brokers = test && ['localhost', '127.0.0.1'].includes(location.hostname) ? [test, test] : BROKERS;
export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);

function dial(url) {
  return new Promise((ok, no) => {
    const c = mqtt.connect(url, { connectTimeout: 7000, reconnectPeriod: 0, keepalive: 20, clean: true, clientId: 'lj' + Math.random().toString(36).slice(2, 14) });
    const t = setTimeout(() => { c.end(true); no(new Error('timeout')); }, 8000);
    c.once('connect', () => { clearTimeout(t); c.options.reconnectPeriod = 1200; ok(c); });
    c.once('error', (e) => { clearTimeout(t); c.end(true); no(e); });
  });
}
export class Net {
  constructor(me) { this.me = me; this.seen = new Set(); this.on = () => {}; this.status = () => {}; this.rx = Promise.resolve(); this.tx = Promise.resolve(); this.n = 0; this.sid = Math.random().toString(36).slice(2, 8); this.peers = {}; }
  static async create(me) {
    const net = new Net(me); let err;
    for (const i of Math.random() < 0.5 ? [0, 1] : [1, 0]) {
      try {
        net.c = await dial(brokers[i]);
        const r = crypto.getRandomValues(new Uint8Array(5));
        net.code = [...r].map((x, j) => ABC[j ? x % 24 : (x % 12) * 2 + i]).join('');
        await net._join(); return net;
      } catch (e) { err = e; }
    }
    throw err;
  }
  static async join(me, code) {
    const net = new Net(me); net.code = code;
    net.c = await dial(brokers[ABC.indexOf(code[0]) % 2]); await net._join(); return net;
  }
  async _join() {
    const base = await crypto.subtle.importKey('raw', enc.encode(this.code), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const kdf = (salt) => ({ name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: enc.encode('lichtjagd-1-' + salt) });
    const t = new Uint8Array(await crypto.subtle.deriveBits(kdf('topic'), base, 96));
    this.key = await crypto.subtle.deriveKey(kdf('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    this.topic = 'lichtjagd/' + [...t].map((x) => x.toString(16).padStart(2, '0')).join('');
    this.c.on('message', (_, buf) => { this.rx = this.rx.then(() => this._in(buf)).catch(() => {}); });
    this.c.on('error', () => {});
    this.c.on('connect', () => this.status(true)); this.c.on('close', () => this.status(false));
    await this.c.subscribeAsync(this.topic, { qos: 1 });
  }
  async _in(buf) {
    const b = new Uint8Array(buf);
    const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, this.key, b.slice(12))));
    this._got(m);
  }
  _got(m, direct) {
    if (!m || m.from === this.me || typeof m.from !== 'string') return;
    if (!direct) this._meet(m);
    if (this.seen.has(m.k)) return;
    this.seen.add(m.k); if (this.seen.size > 600) this.seen = new Set([...this.seen].slice(-300));
    if (m.to && m.to !== this.me) return;
    if (m.t === 'rtc') return this._signal(m);
    this.on(m);
  }
  send(t, d = {}, qos = 1, only = false) { // only: nur direkt, nie über den Vermittler
    const m = { ...d, t, from: this.me, x: this.sid, k: this.me + (++this.n) + Date.now().toString(36) }, now = Date.now();
    let all = true; const raw = JSON.stringify(m);
    for (const [id, p] of Object.entries(this.peers)) {
      if (now - p.at > 12000 && p.dc?.readyState !== 'open') { this._drop(id); delete this.peers[id]; continue; }
      if (m.to && m.to !== id) continue;
      if (p.dc?.readyState === 'open' && t !== 'rtc') try { p.dc.send(raw); continue; } catch {} all = false;
    }
    // Laufende Meldungen brauchen den Umweg nicht, wenn alle direkt verbunden sind. Alle 3 s trotzdem einmal, damit Neue uns sehen.
    if (only) return;
    if (!qos && all && Object.keys(this.peers).length && now - (this.slow || 0) < 3000) return; if (!qos) this.slow = now;
    this.tx = this.tx.then(async () => {
      if (!this.c.connected && !qos) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const e = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(raw)));
      const o = new Uint8Array(12 + e.length); o.set(iv); o.set(e, 12); this.c.publish(this.topic, o, { qos });
    }).catch(() => {});
  }
  clip(id) { return this.peers[id]?.clip; }
  direct(id) { return this.peers[id]?.dc?.readyState === 'open'; }
  _meet(m) { // jemand meldet sich über den Vermittler: direkte Leitung aufbauen
    let p = this.peers[m.from]; if (m.t === 'bye' || m.t === 'closed') { this._drop(m.from); delete this.peers[m.from]; return; }
    if (p && m.x && p.x && p.x !== m.x) { this._drop(m.from); p = null; }
    p ||= this.peers[m.from] = { tries: 0, next: 0 }; p.x = m.x; p.at = Date.now();
    if (typeof RTCPeerConnection === 'undefined' || p.pc || m.t === 'rtc' || this.me > m.from || p.tries > 4 || Date.now() < p.next) return;
    p.tries++; this._offer(m.from, p).catch(() => this._drop(m.from));
  }
  _drop(id) { const p = this.peers[id]; if (!p) return; clearTimeout(p.to); try { p.pc?.close(); } catch {} p.pc = p.dc = p.clip = null; p.next = Date.now() + 4000 * (p.tries || 1); }
  _pc(id, p) {
    const pc = p.pc = new RTCPeerConnection(ICE); clearTimeout(p.to); p.to = setTimeout(() => { if (p.pc === pc && p.dc?.readyState !== 'open') this._drop(id); }, 12000);
    pc.onconnectionstatechange = () => { if (p.pc === pc && ['failed', 'closed'].includes(pc.connectionState)) this._drop(id); }; return pc;
  }
  _wire(id, p, dc) {
    p.dc = dc; dc.onopen = () => { clearTimeout(p.to); p.tries = 0; };
    dc.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.from === id) { p.at = Date.now(); this._got(m, true); } } catch (x) { console.warn(x); } };
    dc.onclose = () => { if (p.dc === dc) this._drop(id); };
  }
  _film(id, p, dc) { dc.binaryType = 'arraybuffer'; p.clip = dc; dc.onmessage = (e) => { if (e.data instanceof ArrayBuffer) this.onclip?.(id, e.data); }; }
  async _sdp(pc) { if (pc.iceGatheringState !== 'complete') await new Promise((r) => { const t = setTimeout(r, 1500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); return { type: pc.localDescription.type, sdp: pc.localDescription.sdp }; }
  async _offer(id, p) {
    const pc = this._pc(id, p); this._wire(id, p, pc.createDataChannel('spiel', { ordered: false })); this._film(id, p, pc.createDataChannel('clip'));
    await pc.setLocalDescription(await pc.createOffer()); this.send('rtc', { to: id, d: await this._sdp(pc) });
  }
  async _signal(m) {
    const p = this.peers[m.from] ||= { tries: 0, next: 0, at: Date.now(), x: m.x };
    try {
      if (m.d?.type === 'offer') {
        this._drop(m.from); const pc = this._pc(m.from, p); pc.ondatachannel = (e) => (e.channel.label === 'clip' ? this._film(m.from, p, e.channel) : this._wire(m.from, p, e.channel));
        await pc.setRemoteDescription(m.d); await pc.setLocalDescription(await pc.createAnswer()); this.send('rtc', { to: m.from, d: await this._sdp(pc) });
      } else if (m.d?.type === 'answer' && p.pc?.signalingState === 'have-local-offer') await p.pc.setRemoteDescription(m.d);
    } catch (e) { console.warn('direkt', e?.message); this._drop(m.from); }
  }
  close() { for (const id of Object.keys(this.peers)) setTimeout(() => this._drop(id), 200); this.tx.then(() => setTimeout(() => this.c.end(), 150)); this.on = () => {}; this.status = () => {}; }
}
