// Ansagen mit der eingebauten Stimme des Handys, in der Sprache, die auf diesem Handy gewählt ist.
import { T, getLang } from './i18n.js';
const synth = window.speechSynthesis; let on = true, ready = false, busy = 0; try { on = localStorage.getItem('lj-voice') !== '0'; } catch {}
const pick = () => { const l = getLang(), v = synth.getVoices().filter((x) => x.lang.replace('_', '-').toLowerCase().startsWith(l)); return v.find((x) => x.localService && /premium|enhanced|siri/i.test(x.name + x.voiceURI)) || v.find((x) => x.localService) || v[0]; };
export const said = []; // für die Tests
export const voice = {
  get on() { return on; }, set on(v) { on = v; try { localStorage.setItem('lj-voice', v ? '1' : '0'); } catch {} if (!v) synth?.cancel(); },
  // iPhones sprechen erst, nachdem einmal beim Antippen gesprochen wurde
  unlock() { if (!synth || ready) return; ready = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = getLang() === 'tr' ? 'tr-TR' : 'de-DE'; synth.speak(u); },
  // top: wichtig, unterbricht eine laufende Ansage. Alles andere fällt weg, solange gesprochen wird, damit nichts verspätet kommt.
  say(text, top) { this.read(T(text), top); },
  read(s, top) { // s: schon in der gewählten Sprache
    if (!on) return; const now = performance.now(); if (!top && now < busy) return; said.push(s); if (!synth) return;
    const all = synth.getVoices(), v = pick(); if (all.length && !v) return; // keine passende Stimme: lieber still als mit falscher Aussprache
    const u = new SpeechSynthesisUtterance(s); u.lang = getLang() === 'tr' ? 'tr-TR' : 'de-DE'; if (v) u.voice = v; u.rate = 1.12; u.volume = 1; const cut = synth.speaking && now < busy; busy = now + 500 + s.length * 70; if (cut) { synth.cancel(); setTimeout(() => synth.speak(u), 60); } else synth.speak(u);
  },
};
