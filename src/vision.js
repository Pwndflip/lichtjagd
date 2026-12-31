// Verbindung zwischen Spiel und Bilderkennung. Bevorzugt ein Worker, sonst im Hauptthread.
import { view } from './view.js';
export const vision = {
  ready: false, busy: false, ms: 120, _p: null, _w: null, _core: null, _n: 0, _cb: new Map(),
  load() { return this._p ||= this._load().catch((e) => { this._p = null; throw e; }); },
  async _load() {
    const base = new URL('./', location.href.split('#')[0].split('?')[0]).href; this.log = [];
    const ways = [['worker', 'CPU'], ['main', 'CPU'], ['main', 'GPU']]; // der erste Weg, der den Probelauf besteht
    for (const [where, delegate] of ways) {
      try {
        if (where === 'worker') {
          if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('kein Worker');
          this._w = new Worker(base + 'worker.js');
          this._w.onmessage = ({ data }) => { const c = this._cb.get(data.id); this._cb.delete(data.id); data.err ? c[1](new Error(data.err)) : c[0](data.res); };
          this._w.onerror = (e) => { for (const c of this._cb.values()) c[1](new Error(e.message || 'Worker')); this._cb.clear(); };
          await this._call('load', { base, delegate });
        } else { this._core = await import('./core.js'); await this._core.load({ base, delegate }); }
        this.mode = where + ' ' + delegate; this.ready = true; return;
      } catch (e) { this.log.push(where[0] + delegate[0] + ': ' + String(e?.message || e).slice(0, 60)); console.warn('Weg', where, delegate, 'geht nicht:', e?.message || e); this._w?.terminate(); this._w = null; this._cb.clear(); }
    }
    throw new Error(this.log.join(' / '));
  },
  _call(op, arg, tr = []) { return new Promise((a, b) => { this._cb.set(++this._n, [a, b]); this._w.postMessage({ id: this._n, op, arg }, tr); }); },
  // Ganzes Kamerabild festhalten (genau im Moment des Schusses)
  async grab(video) {
    const flat = view.flat, [vw, vh] = flat ? [video.videoWidth, video.videoHeight] : view.dims(video); if (!vw) return null;
    const k = Math.min(1, 1280 / Math.max(vw, vh)), w = Math.round(vw * k), h = Math.round(vh * k), focal = 0.8 * Math.max(w, h);
    // Umweg über ein Canvas, weil Safari Kamerabilder nicht immer direkt umwandelt
    const c = this._w ? (this._c ||= document.createElement('canvas')) : document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    view.draw(c.getContext('2d'), video, w, h, flat);
    return { img: this._w ? await createImageBitmap(c) : c, w, h, focal, size: Math.min(w, h), flat };
  },
  async analyze(frame, points, all, full, track, zoom = 1, deep = false) {
    this.busy = true;
    try {
      if (frame.flat) points = points.map(([x, y]) => [-y * view.side, x * view.side]);
      const arg = { ...frame, points, all, full, track, zoom, deep };
      const r = this._w ? await this._call('analyze', arg, [frame.img]) : this._core.analyze(arg);
      this.ms = this.ms * 0.8 + r.ms * 0.2; return r;
    } finally { this.busy = false; }
  },
};

const err = (name) => Object.assign(new Error(name), { name });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// iPhone-Regeln: nie zwei Kameraanfragen gleichzeitig (die zweite schaltet die erste stumm),
// nur bei sichtbarem Video starten, und prüfen ob wirklich Bilder ankommen.
export const camera = {
  stream: null, _p: null, _run: 0,
  live() { const t = this.stream?.getVideoTracks()[0]; return !!t && t.readyState === 'live' && !t.muted; },
  start(video) { return this._p ||= this._start(video).finally(() => { this._p = null; }); },
  async _start(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw err('NoApi');
    document.activeElement?.blur?.();
    for (let i = 0; i < 2; i++) {
      if (!this.live()) {
        this._off(video); const run = this._run;
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
        if (run !== this._run) { s.getTracks().forEach((t) => t.stop()); throw err('Stopped'); }
        this.stream = s;
      }
      if (video.srcObject !== this.stream) video.srcObject = this.stream;
      video.muted = true; video.playsInline = true;
      const run = this._run; Promise.resolve(video.play()).catch(() => {});
      const t0 = video.currentTime; // kommen Bilder an?
      for (let w = 0; w < 35; w++) { if (run !== this._run) throw err('Stopped'); if (video.videoWidth && video.currentTime !== t0) return; if (video.paused && w % 8 === 7) video.play().catch(() => {}); await sleep(100); }
      if (video.videoWidth && !video.paused && this.live() && video.readyState >= 3) return;
      this._off(video);
    }
    throw err('NoFrames');
  },
  _off(video) { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; if (video?.srcObject) video.srcObject = null; },
  stop(video) { this._run++; this._off(video); },
};
