// Every sound is synthesised: there are no audio files. What you hear is what a pilot hears
// inside the sphere: fans, thruster whine carried through the frame, the sonar, the hull settling.
import { soundSpeedAt } from './ocean.js';

// The numbers behind every hiss, rumble and echo: two seconds of noise, and a 3.2 second tail for anything that
// should sound as if it is in water.
export function hiss(rate) {
  const n = Math.floor(rate * 2), ch = new Float32Array(n);
  let b0 = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.015 * w; ch[i] = w * 0.35 + b0 * 4.2; }
  return ch;
}
export function tail(rate) {
  const n = Math.floor(rate * 3.2), d = new Float32Array(n), fade = (i) => Math.pow(Math.max(0, 1 - i / n), 3.2);
  // the fade is worked out every 64th sample and drawn straight between: it has no corner the ear could find
  for (let i = 0; i < n; i += 64) {
    const a = fade(i), b = fade(i + 64), m = Math.min(64, n - i);
    for (let k = 0; k < m; k++) d[i + k] = (Math.random() * 2 - 1) * (a + ((b - a) * k) / 64);
  }
  return d;
}

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.pingT = 0; this.creakT = 6; this.ready = false; this.waking = false; }

  // Make the sound engine while the page is still loading. A browser will not let it be heard until the player
  // has touched the page, but it lets it be made, stopped, before that: and making it is slow (opening the sound
  // device alone held the picture still for a sixth of a second on a slowed processor, on the very swipe that
  // starts the dive). start(), from that first touch, then only has to set it running.
  prepare() { if (!this.ctx) { try { this.build(); } catch (err) { this.ctx = null; this.ready = false; } } }

  // One-off sounds are only set going while the clock they are timed by is running, or about to be. A phone's
  // browser makes the sound engine stopped, its clock at nought, until a finger has lifted; everything timed in
  // the meantime would be played at once, on top of itself, the moment it started.
  get live() { return this.ready && (this.ctx.state === 'running' || this.waking); }
  wake() {
    this.waking = true;
    clearTimeout(this.wakeT);
    this.wakeT = setTimeout(() => { this.waking = false; }, 400);
    const p = this.ctx.state !== 'running' && !this.held ? this.ctx.resume() : null;
    if (p && p.then) p.then(() => { this.waking = false; }, () => { this.waking = false; });
  }

  // Must be called from a click or key press: browsers will not start audio otherwise.
  start() {
    if (!this.ctx) { try { this.build(); } catch (err) { this.ctx = null; this.ready = false; return; } }
    // (a phone that took a call leaves it 'interrupted', not 'suspended': anything but running is woken)
    if (this.ctx && this.ctx.state !== 'running' && !this.held) this.wake();
  }

  build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // two seconds of noise, looped, feeds everything that hisses or rumbles
    const noise = hiss(ctx.sampleRate), buf = ctx.createBuffer(1, noise.length, ctx.sampleRate);
    buf.getChannelData(0).set(noise);
    this.noise = buf;

    // a long tail for anything that should sound like it is in water
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.2), ctx.sampleRate);
    for (let c = 0; c < 2; c++) ir.getChannelData(c).set(tail(ctx.sampleRate));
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
  // Held while the game is paused or on the chart, let go when a dive begins. Letting go of an engine that has
  // run before sets it running again, and says so (wake). One that has never run, its clock still at nought, is
  // only asked to: on a page nobody has touched yet the browser will not start it, and to say it was about to
  // run let a dive that goes under by itself set its rush and bubbles going on the stopped clock, to be played
  // at the first touch, seconds late.
  suspend(on) {
    this.held = on;
    if (!this.ctx) return;
    if (on) this.ctx.suspend();
    else if (this.ctx.currentTime > 0) this.wake();
    else { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  }

  tone(freq, dur, gain, { type = 'sine', to = freq, wet = 0, attack = 0.005, when = 0 } = {}) {
    if (!this.live) return;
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

  burst(freq, q, dur, gain, { type = 'bandpass', wet = 0, when = 0, to = freq, attack = 0.004 } = {}) {
    if (!this.live) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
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
  // The quick dive. A fall: water rushing past the sphere, rising as the sub gathers way, pitched where a
  // phone's small speaker can still give it. A stop: one soft note. The seabed: a few notes going up.
  rush(dur, k = 1) { this.burst(320, 0.8, dur, 0.16 * k, { to: 1500, attack: dur * 0.35 }); this.tone(150, dur, 0.05 * k, { to: 70, attack: dur * 0.3 }); }
  settle(n = 0) { const f = 392 * Math.pow(2, -(n % 7) / 12); this.tone(f, 0.7, 0.045, { wet: 0.6 }); this.tone(f * 2, 0.5, 0.02, { wet: 0.7, when: 0.03 }); }
  snap(step = 0, bright = false) { const f = 523.25 * Math.pow(2, step / 12); this.tone(f, 0.5, 0.06, { wet: 0.5, when: 0.16 }); this.tone(f * 1.5, 0.8, 0.035, { wet: 0.7, when: 0.26 }); if (bright) this.tone(f * 2, 1.0, 0.03, { wet: 0.8, when: 0.38 }); }
  glow(n = 0) { this.tone(520 + 60 * (n % 5), 0.9, 0.05, { wet: 0.8 }); this.tone(1040 + 120 * (n % 5), 1.2, 0.02, { wet: 0.9, when: 0.05 }); }
  arrive(n = 0) { [0, 4, 7, 12].slice(0, 2 + Math.min(2, n)).forEach((st, i) => this.tone(392 * Math.pow(2, st / 12), 0.9, 0.05, { wet: 0.6, when: 0.3 + i * 0.14 })); }
  chime() { this.tone(660, 0.5, 0.05, { wet: 0.5 }); this.tone(990, 0.7, 0.04, { wet: 0.6, when: 0.12 }); }
  shutter() { this.burst(3800, 1.2, 0.05, 0.16); this.burst(2400, 1, 0.06, 0.1, { when: 0.09 }); this.tone(2400, 1.0, 0.012, { to: 7800, when: 0.12 }); }
  clunk() { this.tone(120, 0.5, 0.5, { to: 38, wet: 0.5 }); this.burst(900, 0.8, 0.09, 0.3, { wet: 0.4 }); this.burst(240, 2, 0.7, 0.12, { when: 0.12, wet: 0.7 }); }
  // A giant is heard as it comes up. The blue whale's call is a note of about 16 Hz, too low to hear, so what is played
  // is its overtones; a sperm whale clicks, about twice a second.
  giant(id) {
    if (id === 'blue') for (const [f, v] of [[48, 0.3], [96, 0.2], [192, 0.1], [240, 0.06]]) this.tone(f * 1.04, 2.4, v, { to: f * 0.96, wet: 0.7 });
    else if (id === 'sperm') for (let i = 0; i < 5; i++) this.burst(3200, 1.2, 0.03, 0.3, { when: i * 0.48, wet: 0.6 });
    // (a jelly has no voice, and what a beaked whale says is too high for us)
  }
  // (what is heard is the microphone on the outside of the hull)
  // One click of a sperm whale in the dark, near: 0 far off .. 1 at the glass. Two knocks close together, as its great nose
  // makes them; far off only the top of it is heard, and close by it is felt.
  click(near) {
    const g = 0.25 + 1.8 * near;
    for (const [w, k] of [[0, 1], [0.007, 0.5]]) { this.burst(3400, 0.9, 0.022, g * k, { when: w, wet: 0.9 - 0.5 * near }); this.burst(1300, 1.4, 0.03, g * 0.7 * k, { when: w, wet: 0.5 }); }
    if (near > 0.25) this.tone(130, 0.12, 0.6 * near, { to: 55, wet: 0.2 });
  }
  // an animal lights up close by: a small bell note, higher the nearer it is
  kindle(d = 3) { if (!this.live || this.ctx.currentTime < (this.nextChime || 0)) return; this.nextChime = this.ctx.currentTime + 0.14; const n = [0, 3, 5, 7, 10, 12, 15][Math.max(0, Math.min(6, Math.round(6 - d * 1.5)))]; this.tone(392 * Math.pow(2, n / 12), 1.1, 0.018, { wet: 0.9, attack: 0.04 }); }
  // Something swims by close to the glass: the water it pushes, swelling till it is nearest (`lead` s from now), falling away
  // behind it, and going from the one ear to the other with it. k: how big it is and how near, 0 .. 1; side: which side it
  // comes from. The bigger it is the lower, and with more under it.
  brush(k, side, lead = 0.45) {
    if (!this.live) return;
    const ctx = this.ctx, t = ctx.currentTime, end = lead + 0.35 + 0.5 * k, top = 1500 - 750 * k;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(top * 0.35, t); f.frequency.exponentialRampToValueAtTime(top, t + lead); f.frequency.exponentialRampToValueAtTime(top * 0.22, t + end);
    const g = ctx.createGain(), v = 0.2 + 0.22 * k;
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(v, t + lead); g.gain.exponentialRampToValueAtTime(0.0008, t + end);
    src.connect(f).connect(g);
    let out = g;
    if (ctx.createStereoPanner) { out = ctx.createStereoPanner(); out.pan.setValueAtTime(0.85 * side, t); out.pan.linearRampToValueAtTime(-0.85 * side, t + end); g.connect(out); }
    out.connect(this.master); const w = ctx.createGain(); w.gain.value = 0.35; out.connect(w).connect(this.verb);
    src.start(t, Math.random()); src.stop(t + end + 0.05);
    if (k > 0.5) this.tone(110, 0.8, 0.13 * k, { to: 42, attack: 0.16, when: Math.max(0, lead - 0.12), wet: 0.3 });
  }
  // An animal of the seabed takes fright (startle.js): a kick of a tail, the patter of a crab's feet.
  fright(way) {
    if (way === 'dart') { this.burst(420, 0.7, 0.34, 0.42, { type: 'lowpass', to: 110, attack: 0.02, wet: 0.35, when: 0.14 }); this.tone(130, 0.3, 0.2, { to: 48, attack: 0.02, when: 0.14, wet: 0.3 }); for (let i = 1; i < 4; i++) this.burst(700 - 120 * i, 0.9, 0.12, 0.16 / i, { when: 0.14 + i * 0.13, wet: 0.4, attack: 0.03 }); }
    else if (way === 'scuttle') for (let i = 0; i < 13; i++) this.burst(2300 + 900 * Math.random(), 3, 0.018, 0.12 * (1 - i / 15), { when: 0.16 + i * 0.075 + Math.random() * 0.03, wet: 0.35 });
    else if (way === 'hide') for (let i = 0; i < 6; i++) this.tone(900 - 70 * i, 0.09, 0.03, { to: 420, when: 0.16 + i * 0.045, wet: 0.5 });
    else if (way === 'row') for (let i = 0; i < 4; i++) this.burst(900, 1.2, 0.16, 0.05, { when: 0.2 + i * 0.45, wet: 0.4, attack: 0.06 });
  }
  // A shoal goes by: many small tails, a patter of them all across.
  flurry() { for (let i = 0; i < 9; i++) this.burst(1500 + 1900 * Math.random(), 1.6, 0.18, 0.2 + 0.14 * Math.sin((i / 8) * Math.PI), { when: i * 0.11 + Math.random() * 0.06, wet: 0.5, attack: 0.04, to: 900 }); }
  // The sub falls in beside something huge: the rush of the water drops away.
  linger() { this.tone(92, 1.9, 0.2, { to: 58, attack: 0.25, wet: 0.7 }); this.burst(260, 0.7, 1.6, 0.12, { type: 'lowpass', to: 90, attack: 0.1, wet: 0.5 }); }
  swash() { this.burst(210, 0.6, 2.2, 0.3, { type: 'lowpass', to: 70, attack: 0.5, wet: 0.3 }); this.creak(); }      // water thrown by a tail, and the hull's answer
  thud(strength = 1) { this.tone(70, 0.6, Math.min(0.8, 0.3 * strength), { to: 28, wet: 0.4 }); this.burst(180, 0.7, 0.3, Math.min(0.5, 0.2 * strength), { type: 'lowpass' }); }
  switch() { this.burst(3000, 2, 0.025, 0.12); }
  // (not before the sound is running: the sub may go under before the page has been touched, and set going on a
  // stopped clock the bubbles played at the first touch instead, seconds after the tanks were empty)
  vent() { if (!this.live) return; const g = this.bubble.g.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.3, t + 0.25); g.setTargetAtTime(0, t + 4.5, 2.2); }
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
