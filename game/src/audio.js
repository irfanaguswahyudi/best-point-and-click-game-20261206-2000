// audio.js — WebAudio synth only. No audio files, no network.
// One job: wind, bell, clicks and a small music-box motif.
export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windGain = null;
    this.windOn = false;
    this.scene = null;
    this.humOsc = null;
    this.humGain = null;
    this.crackleTimer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.startWind();
      // A scene may have been set before the context existed — apply it now.
      const s = this.scene;
      this.scene = null;
      if (s) this.setScene(s, this._flags || {});
      return true;
    } catch (e) {
      return false;
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.ctx.suspend();
    if (!m && this.ctx) this.ctx.resume();
  }

  // Looping filtered noise = storm wind.
  startWind() {
    if (this.windOn || !this.ctx) return;
    this.windOn = true;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.value = 0.045;
    this.windGain = g;
    src.connect(filt).connect(g).connect(this.ctx.destination);
    src.start();
    // Slow swell so the wind breathes.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = this.ctx.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(g.gain);
    lfo.start();
  }

  // Scene soundscape. shore: full storm wind. study: soft wind + fire
  // crackle. lamp: wind + a low hum once the crank is oiled.
  // Idempotent — only reconfigures when the scene or the hum changes.
  setScene(scene, flags = {}) {
    const hum = scene === "lamp" && !!flags.crankOiled;
    this._flags = flags;
    if (this.scene === scene && this.humOn === hum) return;
    this.scene = scene;
    this.humOn = hum;
    if (!this.ctx) return; // configured on first ensure(); applied then
    const windLevel = scene === "shore" ? 0.045 : scene === "study" ? 0.018 : 0.03;
    if (this.windGain) this.windGain.gain.setTargetAtTime(windLevel, this.ctx.currentTime, 0.5);
    if (hum) this.startHum();
    else this.stopHum();
    if (scene === "study") this.startCrackle();
    else this.stopCrackle();
  }

  // Low mains hum of the great lens mechanism.
  startHum() {
    if (this.humOsc || !this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = 55;
    const g = this.ctx.createGain();
    g.gain.value = 0.035;
    o.connect(g).connect(this.ctx.destination);
    o.start();
    this.humOsc = o;
    this.humGain = g;
  }

  stopHum() {
    if (!this.humOsc) return;
    try { this.humOsc.stop(); } catch (e) { /* already stopped */ }
    this.humOsc = null;
    this.humGain = null;
  }

  // Random fire pops while in the study.
  startCrackle() {
    if (this.crackleTimer || !this.ctx) return;
    this.crackleTimer = setInterval(() => {
      if (this.muted || !this.ctx) return;
      this.tone(1200 + Math.random() * 1800, 0.03, "square", 0.012);
    }, 450);
  }

  stopCrackle() {
    if (!this.crackleTimer) return;
    clearInterval(this.crackleTimer);
    this.crackleTimer = null;
  }

  tone(freq, dur, type = "sine", vol = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  click() { this.tone(880, 0.07, "triangle", 0.08); }
  talk() { this.tone(520, 0.09, "sine", 0.07); this.tone(660, 0.09, "sine", 0.05, 0.06); }
  unlock() { this.tone(392, 0.12, "triangle", 0.1); this.tone(587, 0.18, "triangle", 0.1, 0.09); }
  chime() { this.tone(1046, 0.35, "sine", 0.09); this.tone(1318, 0.4, "sine", 0.06, 0.08); }
  bell() {
    // Ship's bell: two strikes.
    this.tone(784, 1.1, "sine", 0.14);
    this.tone(1175, 0.9, "sine", 0.05);
    this.tone(784, 1.1, "sine", 0.12, 0.5);
  }
  // Little music-box motif on scene change / ending.
  motif() {
    const notes = [523, 659, 784, 1046, 784, 659];
    notes.forEach((n, i) => this.tone(n, 0.5, "sine", 0.07, i * 0.16));
  }

  ratchet() {
    // Crank clicks: three short teeth.
    this.tone(300, 0.04, "square", 0.07);
    this.tone(380, 0.04, "square", 0.07, 0.05);
    this.tone(460, 0.05, "square", 0.07, 0.1);
  }

  play(name) {
    if (!this.ensure()) return;
    if (name === "bell") this.bell();
    else if (name === "unlock") this.unlock();
    else if (name === "chime") this.chime();
    else if (name === "talk") this.talk();
    else if (name === "motif") this.motif();
    else if (name === "ratchet") this.ratchet();
    else this.click();
  }
}
