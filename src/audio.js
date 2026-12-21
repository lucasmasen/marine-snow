// Every sound is synthesised: there are no audio files. What you hear is what a pilot hears
// inside the sphere: fans, thruster whine carried through the frame, the sonar, the hull settling.
import { soundSpeedAt } from './ocean.js';

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.pingT = 0; this.creakT = 6; this.ready = false; }

  // Must be called from a click or key press: browsers will not start audio otherwise.
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // two seconds of noise, looped, feeds everything that hisses or rumbles
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), ch = buf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.015 * w; ch[i] = w * 0.35 + b0 * 4.2; }
    this.noise = buf;

    // a long tail for anything that should sound like it is in water
    const ir = ctx.createBuffer(2, ctx.sampleRate * 3.2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    this.verb.connect(wet).connect(this.master);

    const loop = (type, freq, q, gain) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(f).connect(g).connect(this.master); src.start();
      return { f, g };
    };
    this.room = loop('lowpass', 90, 0.4, 0.5);          // the hull's own rumble
    this.fan = loop('bandpass', 2300, 0.7, 0.012);      // life-support fans
    this.wash = loop('bandpass', 420, 0.5, 0);          // water moving past the hull
    this.bubble = loop('bandpass', 700, 3, 0);          // ballast venting

    const whine = (f0) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(f).connect(g).connect(this.master); o.start();
      return { o, f, g, f0 };
    };
    this.thr = [whine(58), whine(73), whine(47)];        // main, vertical, lateral
    this.ready = true;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  suspend(on) { if (this.ctx) { if (on) this.ctx.suspend(); else this.ctx.resume(); } }

  tone(freq, dur, gain, { type = 'sine', to = freq, wet = 0, attack = 0.005, when = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.verb); }
    o.start(t); o.stop(t + dur + 0.05);
  }

  burst(freq, q, dur, gain, { type = 'bandpass', wet = 0, when = 0, to = freq } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g); g.connect(this.master);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.verb); }
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  // Sonar: a chirp out, and its echo back after the real two-way travel time in sea water.
  ping(rangeM, c = 1500) {
    this.tone(6200, 0.09, 0.05, { to: 6900, wet: 0.5 });
    if (rangeM < 400) this.tone(6500, 0.16, 0.022 * Math.max(0.25, 1 - rangeM / 200), { wet: 0.9, when: (2 * rangeM) / c });
  }
  radio(voice) { if (voice) { this.burst(1900, 5, 0.07, 0.05); this.tone(1320, 0.07, 0.035, { type: 'square', when: 0.07 }); } else this.tone(880, 0.18, 0.018, { wet: 0.4 }); }
  chime() { this.tone(660, 0.5, 0.05, { wet: 0.5 }); this.tone(990, 0.7, 0.04, { wet: 0.6, when: 0.12 }); }
  shutter() { this.burst(3800, 1.2, 0.05, 0.16); this.burst(2400, 1, 0.06, 0.1, { when: 0.09 }); this.tone(2400, 1.0, 0.012, { to: 7800, when: 0.12 }); }
  clunk() { this.tone(120, 0.5, 0.5, { to: 38, wet: 0.5 }); this.burst(900, 0.8, 0.09, 0.3, { wet: 0.4 }); this.burst(240, 2, 0.7, 0.12, { when: 0.12, wet: 0.7 }); }
  thud(strength = 1) { this.tone(70, 0.6, Math.min(0.8, 0.3 * strength), { to: 28, wet: 0.4 }); this.burst(180, 0.7, 0.3, Math.min(0.5, 0.2 * strength), { type: 'lowpass' }); }
  switch() { this.burst(3000, 2, 0.025, 0.12); }
  vent() { if (!this.ready) return; const g = this.bubble.g.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.3, t + 0.25); g.setTargetAtTime(0, t + 4.5, 2.2); }
  creak() {
    const f = 140 + Math.random() * 260, n = 2 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) this.tone(f * (1 + i * 0.07), 0.12 + Math.random() * 0.1, 0.05, { type: 'triangle', to: f * 0.82, wet: 0.5, when: i * (0.05 + Math.random() * 0.04) });
  }

  // Once a frame. st: { thrF, thrV, thrS, thrY, speed, vy, depth, sonarOn, sonarNearest, powered, lights, dt }
  update(st) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, k = 0.08;
    const set = (v, x) => { if (Number.isFinite(x)) v.setTargetAtTime(x, t, k); };   // one bad number must never stop the game
    const drive = [Math.min(1, Math.abs(st.thrF) + Math.abs(st.thrY) * 0.7), Math.abs(st.thrV), Math.abs(st.thrS)];
    this.thr.forEach((h, i) => {
      const a = st.powered ? drive[i] : 0;
      set(h.g.gain, a * 0.06);
      set(h.o.frequency, h.f0 * (1 + a * 1.5));
      set(h.f.frequency, 260 + a * 1300);
    });
    set(this.wash.g.gain, Math.min(0.2, st.speed * 0.1 + Math.abs(st.vy) * 0.07));
    set(this.wash.f.frequency, 300 + st.speed * 420);
    set(this.fan.g.gain, st.powered ? 0.012 : 0.002);
    set(this.room.g.gain, 0.36 + Math.min(0.3, st.depth / 9000));
    // a bubbling wobble while the tanks vent
    this.bubble.f.frequency.setTargetAtTime(760 + 320 * Math.sin(t * 23) + 160 * Math.sin(t * 7.1), t, 0.02);

    if (st.sonarOn && st.powered) {
      this.pingT -= st.dt;
      if (this.pingT <= 0) { this.pingT = 2.6; this.ping(Math.min(st.sonarNearest, 500), soundSpeedAt(st.depth)); }
    }
    // the hull takes up the load as the pressure changes
    this.creakT -= st.dt * (0.25 + Math.min(4, Math.abs(st.vy) * 6));
    if (this.creakT <= 0 && st.depth > 30) { this.creakT = 5 + Math.random() * 9; this.creak(); }
  }
}
