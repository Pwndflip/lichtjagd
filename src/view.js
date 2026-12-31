// Spiel und Scan laufen immer quer. Steht das iPhone-Bild hochkant (Drehsperre), wird alles um 90° gedreht:
// oben ist dann die rechte Handykante, das Handy liegt also mit der Oberseite nach links in der Hand.
export const view = {
  rot: false, W: innerWidth, H: innerHeight, up: 0, // up: wie oft das Bild für die Erkennung noch gedreht werden muss
  set(on) {
    this.rot = on && innerHeight > innerWidth; this.W = this.rot ? innerHeight : innerWidth; this.H = this.rot ? innerWidth : innerHeight;
    const g = document.getElementById('game'); g.classList.toggle('rot', this.rot); g.style.setProperty('--w', this.W + 'px'); g.style.setProperty('--h', this.H + 'px');
  },
  dims(v) { return this.rot ? [v.videoHeight, v.videoWidth] : [v.videoWidth, v.videoHeight]; },
  video(v, zoom) { v.style.transform = this.rot ? `translate(-50%,-50%) rotate(-90deg) scale(${zoom.toFixed(3)})` : `scale(${zoom.toFixed(3)})`; },
  // Kamerabild so zeichnen, wie es der Spieler sieht. flat: ohne Drehung (Handy wird doch hochkant gehalten)
  draw(ctx, v, w, h, flat) {
    if (!this.rot || flat) return ctx.drawImage(v, 0, 0, w, h);
    ctx.save(); ctx.translate(0, h); ctx.rotate(-Math.PI / 2); ctx.drawImage(v, 0, 0, h, w); ctx.restore();
  },
  // Schwerkraft sagt, ob das Handy trotz gedrehter Anzeige aufrecht gehalten wird
  tilt: null,
  get flat() { return this.rot && (this.tilt === 'hoch' || (this.tilt == null && this.guess)); }, guess: false,
};
addEventListener('devicemotion', (e) => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const x = Math.abs(a.x), y = Math.abs(a.y); if (x > 6 && x > y * 1.4) view.tilt = 'quer'; else if (y > 6 && y > x * 1.4) view.tilt = 'hoch'; });
