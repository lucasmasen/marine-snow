// The instruments: water-column strip, radio log, objectives, sonar, depth, systems.
import * as ocean from './ocean.js';
import { SUB, netBuoyancyKg, depthOf } from './subphysics.js';
import { Sonar } from './sonar.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const fmt1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const metres = (v) => fmt0.format(Math.round(v));
// Two lines of the display say two things each, and each thing is given here as a part of its own. They were
// written as one string with a run of spaces between the two, and a web page closes a run of spaces up to
// one: under the camera brackets it read '4.6 m P to photograph', and under the depth '117 m time x16'.
// Under the brackets: how far off the thing is, the key that photographs it, and what the key does.
export const aimLine = (d) => ({ range: `${d.toFixed(1)} m`, key: 'P', does: 'to photograph' });
// Under the depth: where the target lies (bearing, then range) and how fast the clock is running, each as a
// label and its values. A clock at its ordinary rate is not mentioned.
export const wayLine = (waypoint, warp) => [
  ...(waypoint ? [['target', `${String(Math.round(waypoint.bearingTrue)).padStart(3, '0')}°`, `${metres(waypoint.range)} m`]] : []),
  ...(warp > 1 ? [['time', `x${warp}`]] : []),
];
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const LIGHTS = ['off', 'floods', 'floods and spot'];
const CARDINAL = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

// The rate of climb, as a depth gauge works it out: how far the depth has changed over the last
// moment, not the speed this instant. Afloat, the hull bobs a hand's width about every four seconds,
// for minutes on end, and a reading of the instant swung from "down 6" to "up 6" for as long as the
// sub sat there. Taken over one whole bob it reads 0. Once the hull is under there is no bob, and
// the moment is kept short, so a landing is read as it happens.
const BOB = 4.24;            // seconds the floating hull takes to bob once, tanks full of air
export class ClimbGauge {
  constructor() { this.t = []; this.y = []; this.rate = 0; }
  // t: the sub's own clock, seconds. y: its height, metres (surface 0, up positive). Returns metres a minute.
  read(t, y) {
    const n = this.t.length;
    // a new dive, or the sub was set down somewhere else: nothing before now counts
    if (n && (t < this.t[n - 1] || Math.abs(y - this.y[n - 1]) > 5)) { this.t.length = 0; this.y.length = 0; }
    if (!this.t.length || t > this.t[this.t.length - 1]) { this.t.push(t); this.y.push(y); }
    const afloat = Math.min(1, Math.max(0, (3.5 + y) / 1.9));      // 1 while the top of the hull is out of the water, 0 from 3.5 m down
    const span = 0.5 + (BOB - 0.5) * afloat;
    while (this.t.length > 2 && this.t[1] <= t - span) { this.t.shift(); this.y.shift(); }
    // before there is a whole moment to look back over, the sub is taken to have been at rest
    this.rate = ((y - this.y[0]) / Math.max(span, t - this.t[0])) * 60;
    return this.rate;
  }
}

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = '';
    root.append(el('div', 'hud-shade'), el('div', 'hud-top'));

    this.column = el('div', 'column');
    this.strip = el('canvas');
    this.here = el('div', 'here');
    this.column.append(this.strip, this.here);
    root.append(this.column);

    this.log = el('div', 'log');
    this.log.setAttribute('aria-live', 'polite');
    root.append(this.log);

    this.tasks = el('div', 'tasks');
    root.append(this.tasks);

    this.aim = el('div', 'aim', '<i></i><i></i><i></i><i></i><span></span>');
    this.aimText = this.aim.querySelector('span');
    root.append(this.aim);

    this.toastEl = el('div', 'toast');
    root.append(this.toastEl);

    this.hint = el('div', 'hint');
    root.append(this.hint);

    const con = el('div', 'console');
    const sonarBox = el('div', 'sonar');
    this.sonarCanvas = el('canvas');
    this.sonarCap = el('div', 'cap');
    sonarBox.append(this.sonarCanvas, this.sonarCap);
    this.sonar = new Sonar(this.sonarCanvas);

    const primary = el('div', 'primary');
    this.tape = el('canvas', 'tape');
    this.way = el('div', 'way');
    const depth = el('div', 'depth', '<span class="num"></span><span class="unit">m</span>');
    this.depthNum = depth.querySelector('.num');
    const trio = el('div', 'trio',
      '<div><span class="num" data-k="alt"></span><span class="label">above the bottom</span></div>'
      + '<div><span class="num" data-k="rate"></span><span class="label">metres a minute</span></div>'
      + '<div><span class="num" data-k="speed"></span><span class="label">knots</span></div>');
    this.altNum = trio.querySelector('[data-k=alt]');
    this.rateNum = trio.querySelector('[data-k=rate]');
    this.speedNum = trio.querySelector('[data-k=speed]');
    primary.append(this.tape, depth, trio, this.way);

    const sys = el('div', 'systems');
    const row = (label, inner) => { const r = el('div', 'row', `<span>${label}</span><span class="val">${inner}</span>`); sys.append(r); return r.querySelector('.val'); };
    this.batt = row('battery', '<span class="meter"><i></i></span><span data-k="t"></span>');
    this.ball = row('trim tank', '<span class="meter"><i></i></span><span data-k="t"></span>');
    this.buoy = row('buoyancy', '<span data-k="t"></span>');
    this.wts = row('drop weights', '<span class="pips"><i></i><i></i><i class="gap"></i><i></i><i></i></span><span data-k="t"></span>');
    this.lamp = row('lamps', '<span data-k="t"></span>');
    this.hold = row('depth hold', '<span data-k="t"></span>');
    this.hull = row('hull', '<span data-k="t"></span>');
    this.sea = row('outside', '<span data-k="t"></span>');
    this.air = row('life support', '<span data-k="t"></span>');
    con.append(sonarBox, primary, sys);
    root.append(con);

    this.maxDepth = 1000;
    this.lines = [];
    this.slow = 0;
    this.toastT = 0;
    this.climb = new ClimbGauge();
  }

  show(v) { this.root.hidden = !v; }

  // Draw the water column for this site: sunlight on a log scale, from the surface to the seabed.
  setSite(site, seabedDepth) {
    this.maxDepth = Math.max(120, seabedDepth);
    this.column.querySelectorAll('.zone').forEach((n) => n.remove());
    const marks = [[0, 'sunlight']];
    if (this.maxDepth > 260) marks.push([200, 'twilight']);
    if (this.maxDepth > 1150) marks.push([1000, 'midnight']);
    for (const [d, name] of marks) {
      const z = el('div', 'zone', `<b>${metres(d)}</b>${name}`);
      z.style.top = `${(d / this.maxDepth) * 100}%`;
      this.column.append(z);
    }
    const f = el('div', 'zone floor', `<b>${metres(seabedDepth)}</b>seabed`);
    f.style.top = '100%';
    this.column.append(f);
    this.drawStrip();
    this.log.innerHTML = ''; this.lines.length = 0;
    this.setAim(null); this.setHint(null);
    this.toastEl.classList.remove('on');
  }

  drawStrip() {
    const c = this.strip, h = Math.max(50, Math.round(c.clientHeight * 2)), w = 24;
    c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), e = [0, 0, 0];
    for (let y = 0; y < h; y++) {
      const d = (y / (h - 1)) * this.maxDepth;
      ocean.downwellingAt(d, e);
      const peak = Math.max(e[0], e[1], e[2], 1e-30);
      // twelve decades of light, compressed so the eye can follow it down
      const lum = Math.max(0, 1 + Math.log10(peak / 80) / 12);
      const k = Math.pow(lum, 1.6) * 235;
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        img.data[o] = 2 + (e[0] / peak) * k * 0.9;
        img.data[o + 1] = 7 + (e[1] / peak) * k;
        img.data[o + 2] = 9 + (e[2] / peak) * k;
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  say(who, text) {
    const p = el('p', who ? '' : 'note');
    if (who) { const b = el('b'); b.textContent = who; p.append(b); }
    p.append(document.createTextNode(text));
    this.log.append(p);
    requestAnimationFrame(() => p.classList.add('on'));
    this.lines.push({ p, t: who ? 13 : 17 });
    while (this.lines.length > 3) this.lines.shift().p.remove();
    this.lines.forEach((l, i) => l.p.classList.toggle('old', i < this.lines.length - 1));
  }

  setTasks(site, tasks, tally) {
    const key = JSON.stringify([site.id, tasks, tally]);
    if (key === this._tasksKey) return;
    this._tasksKey = key;
    this.tasks.innerHTML = '';
    const h = el('h2'); h.textContent = site.name;
    const w = el('div', 'where'); w.textContent = `${site.region}, ${metres(site.targetDepth)} m`;
    const ul = el('ul');
    for (const t of tasks) { const li = el('li', t.done ? 'done' : ''); li.textContent = t.text; ul.append(li); }
    const ty = el('div', 'tally'); ty.textContent = tally;
    this.tasks.append(h, w, ul, ty);
  }

  setHint(key, text) {
    const k = key ? key + text : '';
    if (k === this._hintKey) return;
    this._hintKey = k;
    this.hint.classList.toggle('on', !!key);
    if (key) { this.hint.innerHTML = ''; const kb = el('kbd'); kb.textContent = key; this.hint.append(kb, document.createTextNode(text)); }
  }

  // The name of what is in the camera brackets, and under it the line aimLine gives: each part its own element,
  // the key drawn as a key, so the style sheet can hold them apart.
  setAim(name, line) {
    const k = name ? [name, line.range, line.key, line.does].join('|') : '';
    if (k === this._aimKey) return;
    this._aimKey = k;
    this.aim.classList.toggle('on', !!name);
    if (!name) return;
    const em = el('em'), far = el('b'), kb = el('kbd');
    em.textContent = name; far.textContent = line.range; kb.textContent = line.key;
    this.aimText.innerHTML = '';
    this.aimText.append(em, far, kb, document.createTextNode(line.does));
  }

  toast({ title, latin, fact, thumb, isNew }) {
    const t = this.toastEl;
    t.innerHTML = '';
    if (thumb) { const img = el('img'); img.src = thumb; img.alt = `Photograph: ${title}`; t.append(img); }
    const n = el('div', 'new'); n.textContent = isNew ? 'New in your logbook' : 'Photographed';
    const h = el('h3'); h.textContent = title;
    const l = el('div', 'latin'); l.textContent = latin;
    t.append(n, h, l);
    if (isNew && fact) { const p = el('p'); p.textContent = fact; t.append(p); }
    t.classList.add('on');
    this.toastT = isNew ? 12 : 4;
  }

  drawTape(heading) {
    const c = this.tape, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    const span = 110, px = w / span;
    g.font = `${11 * dpr}px "B612 Mono", ui-monospace, Menlo, monospace`;
    g.textAlign = 'center'; g.textBaseline = 'top';
    const start = Math.floor((heading - span / 2) / 5) * 5;
    for (let d = start; d <= heading + span / 2; d += 5) {
      const x = (d - heading) * px + w / 2, deg = ((d % 360) + 360) % 360;
      const edge = Math.min(1, Math.min(x, w - x) / (w * 0.18));
      const major = deg % 30 === 0;
      g.fillStyle = `rgba(245, 184, 90, ${(major ? 0.95 : 0.5) * edge})`;
      g.fillRect(Math.round(x), h - (major ? 12 : 6) * dpr, dpr, (major ? 12 : 6) * dpr);
      if (major) g.fillText(CARDINAL[deg] || String(deg).padStart(3, '0'), x, 2 * dpr);
    }
    g.fillStyle = '#fff3dc';
    g.beginPath(); g.moveTo(w / 2, h - 13 * dpr); g.lineTo(w / 2 - 5 * dpr, h - 20 * dpr); g.lineTo(w / 2 + 5 * dpr, h - 20 * dpr); g.closePath(); g.fill();
  }

  // st: { sub, heightAt, waypoint: {bearing, range, bearingTrue} | null, warp }
  update(dt, st) {
    const s = st.sub, depth = depthOf(s);
    // thicken the shading behind the text when the water behind it is bright
    const veil = Math.round(Math.min(1, Math.max(0, ((st.bright || 0) - 0.24) / 0.14)) * 20) / 20;
    if (veil !== this.veil) { this.veil = veil; this.root.style.setProperty('--veil', String(veil)); }
    set(this.depthNum, fmt1.format(depth));
    this.here.style.top = `${Math.min(1, depth / this.maxDepth) * 100}%`;
    const heading = (((s.yaw * 180) / Math.PI) % 360 + 360) % 360;
    this.drawTape(heading);

    if (s.sonarOn && s.battery > 0) this.sonar.update(s, st.heightAt);
    this.slowDraw = !this.slowDraw;
    if (this.slowDraw) this.sonar.draw(st.waypoint, s.sonarOn && s.battery > 0);

    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      l.t -= dt;
      if (l.t <= 0) { l.p.classList.remove('on'); const p = l.p; setTimeout(() => p.remove(), 700); this.lines.splice(i, 1); }
    }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.classList.remove('on'); }

    const rate = this.climb.read(s.t, s.y);
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.2;
    const alt = s.altitude;
    set(this.altNum, alt > 400 ? 'over 400' : alt < 10 ? fmt1.format(Math.max(0, alt)) : metres(alt));
    this.altNum.classList.toggle('warn', alt < 1.2 && !s.grounded && s.vy < -0.3);
    set(this.rateNum, Math.abs(rate) < 0.5 ? '0' : `${rate > 0 ? 'up ' : 'down '}${fmt0.format(Math.abs(rate))}`);
    set(this.speedNum, fmt1.format(Math.hypot(s.vx, s.vz) / 0.5144));
    const wp = st.waypoint;
    const way = wayLine(wp, st.warp).map(([label, ...values]) => `<span>${label} ${values.map((v) => `<b>${v}</b>`).join(' ')}</span>`).join('');
    if (way !== this._way) this.way.innerHTML = this._way = way;
    set(this.sonarCap, s.sonarOn ? `sonar, ${this.sonar.range} m` : 'sonar');

    const b = s.battery / SUB.batteryKWh;
    this.batt.firstChild.firstChild.style.width = `${b * 100}%`;
    this.batt.firstChild.classList.toggle('low', b < 0.2);
    set(this.batt.lastChild, `${Math.round(b * 100)}%  ${fmt1.format(s.powerKW)} kW`);
    this.ball.firstChild.firstChild.style.width = `${(s.vb / SUB.vbCapacity) * 100}%`;
    set(this.ball.lastChild, `${Math.round(s.vb)} L`);
    const net = netBuoyancyKg(s);
    set(this.buoy.lastChild, s.mbt > 0.5 ? 'tanks full of air' : Math.abs(net) < 1.5 ? 'neutral' : `${fmt0.format(Math.abs(net))} kg ${net > 0 ? 'light' : 'heavy'}`);
    const pips = this.wts.firstChild.children;
    pips[0].classList.toggle('on', s.descentWeights > 0); pips[1].classList.toggle('on', s.descentWeights > 1);
    pips[3].classList.toggle('on', s.ascentWeights > 0); pips[4].classList.toggle('on', s.ascentWeights > 1);
    set(this.wts.lastChild, s.descentWeights ? 'descent, ascent' : s.ascentWeights ? 'ascent' : 'all gone');
    set(this.lamp.lastChild, s.battery > 0 ? LIGHTS[s.lights] : 'no power');
    set(this.hold.lastChild, s.hover ? `holding ${metres(-s.hoverY)} m` : 'off');
    set(this.hull.lastChild, `${Math.round(s.hull)}%`);
    this.hull.lastChild.classList.toggle('warn', s.hull < 60);
    set(this.sea.lastChild, `${fmt1.format(ocean.temperatureAt(depth))} °C  ${metres(ocean.absolutePressureBar(depth))} bar`);
    set(this.air.lastChild, `${Math.max(0, Math.floor(SUB.lifeSupportHours - s.t / 3600))} h`);
  }
}
