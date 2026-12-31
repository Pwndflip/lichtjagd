// Raum über einen öffentlichen MQTT-Vermittler. Inhalte sind mit dem Raumcode verschlüsselt.
import mqtt from 'mqtt';
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne I und O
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
  constructor(me) { this.me = me; this.seen = new Set(); this.on = () => {}; this.status = () => {}; this.rx = Promise.resolve(); this.tx = Promise.resolve(); this.n = 0; }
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
    if (m.from === this.me || this.seen.has(m.k)) return;
    this.seen.add(m.k); if (this.seen.size > 600) this.seen = new Set([...this.seen].slice(-300));
    if (m.to && m.to !== this.me) return;
    this.on(m);
  }
  send(t, d = {}, qos = 1) {
    const m = { ...d, t, from: this.me, k: this.me + (++this.n) + Date.now().toString(36) };
    this.tx = this.tx.then(async () => {
      if (!this.c.connected && !qos) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const e = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify(m))));
      const o = new Uint8Array(12 + e.length); o.set(iv); o.set(e, 12); this.c.publish(this.topic, o, { qos });
    }).catch(() => {});
  }
  close() { this.tx.then(() => setTimeout(() => this.c.end(), 150)); this.on = () => {}; this.status = () => {}; }
}
