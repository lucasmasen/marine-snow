// Forward-looking imaging sonar. Each beam is marched over the same height function the sub
// collides with, so what the display shows is what is really out there: slopes facing the sub
// echo brightly, and anything standing proud of the bottom throws an acoustic shadow behind it.
const SECTOR = (130 * Math.PI) / 180;
const BEAMS = 104, BINS = 128;
export const SONAR_RANGES = [30, 75, 150];
const TAN_DOWN = Math.tan((-38 * Math.PI) / 180);

export class Sonar {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rangeIndex = 1;
    this.buf = new Float32Array(BEAMS * BINS);
    this.next = 0;
    this.seed = 1;
    this.lut = null; this.img = null; this.w = 0; this.h = 0;
    this.nearest = Infinity;      // range of the closest strong echo, for the ping
    this.palette = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      const t = i / 255, a = Math.pow(t, 0.8);
      this.palette[i * 4] = 6 + 215 * Math.pow(a, 2.4);
      this.palette[i * 4 + 1] = 16 + 239 * Math.pow(a, 1.15);
      this.palette[i * 4 + 2] = 22 + 208 * Math.pow(a, 1.35);
      this.palette[i * 4 + 3] = 150 + 105 * a;
    }
  }

  get range() { return SONAR_RANGES[this.rangeIndex]; }
  cycleRange() { this.rangeIndex = (this.rangeIndex + 1) % SONAR_RANGES.length; this.buf.fill(0); return this.range; }

  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  // Refresh a few beams. sub: physics state; heightAt(x, z): top of whatever is there.
  update(sub, heightAt, beamsThisFrame = 13) {
    const R = this.range, dr = R / BINS, y0 = sub.y + 0.35;
    for (let n = 0; n < beamsThisFrame; n++) {
      const b = this.next;
      this.next = (this.next + 1) % BEAMS;
      const az = sub.yaw + (b / (BEAMS - 1) - 0.5) * SECTOR;
      const sx = Math.sin(az), sz = -Math.cos(az);
      let horizon = TAN_DOWN, o = b * BINS;
      for (let i = 0; i < BINS; i++) {
        const r = (i + 0.5) * dr;
        const h = heightAt(sub.x + sx * r, sub.z + sz * r);
        const t = (h - y0) / r;
        let v = 0.012 + 0.03 * this.rnd() * this.rnd();        // the water itself
        if (t > horizon) {
          const facing = ((t - horizon) * r) / dr;             // ~ sine of the grazing angle
          v += Math.min(1, facing * 0.62 + 0.03) * (0.5 + 0.75 * this.rnd());
          horizon = t;
        }
        this.buf[o + i] = this.buf[o + i] * 0.35 + v * 0.65;
      }
    }
    if (this.next < beamsThisFrame) {
      // once a sweep: how far is the nearest solid echo ahead?
      let near = Infinity;
      for (let b = BEAMS * 0.3 | 0; b < BEAMS * 0.7; b++) for (let i = 2; i < BINS; i++) if (this.buf[b * BINS + i] > 0.3) { near = Math.min(near, (i + 0.5) * dr); break; }
      this.nearest = near;
    }
  }

  layout() {
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (w === this.w && h === this.h && this.lut) return;
    c.width = w; c.height = h; this.w = w; this.h = h; this.dpr = dpr;
    const pad = 14 * dpr;
    this.cx = w / 2; this.cy = h - pad;
    this.rad = Math.min(h - pad * 2.1, (w / 2 - pad * 2.1) / Math.sin(SECTOR / 2));
    this.lut = new Int32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - this.cx, dy = this.cy - (y + 0.5);
      const r = Math.hypot(dx, dy) / this.rad, a = Math.atan2(dx, dy);
      let v = -1;
      if (r < 1 && r > 0.02 && Math.abs(a) < SECTOR / 2) {
        const b = Math.min(BEAMS - 1, Math.round((a / SECTOR + 0.5) * (BEAMS - 1)));
        v = b * BINS + Math.min(BINS - 1, Math.floor(r * BINS));
      }
      this.lut[y * w + x] = v;
    }
    this.img = this.ctx.createImageData(w, h);
  }

  // waypoint: { bearing (rad, relative to the bow, + to starboard), range (m) } or null
  draw(waypoint, on = true) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;      // panel hidden
    this.layout();
    if (!(this.rad > 8)) return;
    const { ctx, w, h, lut, img, palette, buf, dpr } = this;
    const d = img.data;
    for (let i = 0; i < lut.length; i++) {
      const k = lut[i], o = i * 4;
      if (k < 0 || !on) { d[o + 3] = 0; continue; }
      const p = Math.min(255, (buf[k] * 255) | 0) * 4;
      d[o] = palette[p]; d[o + 1] = palette[p + 1]; d[o + 2] = palette[p + 2]; d[o + 3] = palette[p + 3];
    }
    ctx.putImageData(img, 0, 0);
    const R = this.range, half = SECTOR / 2;
    ctx.lineWidth = dpr;
    ctx.strokeStyle = 'rgba(150, 232, 220, 0.34)';
    ctx.fillStyle = 'rgba(170, 236, 226, 0.75)';
    ctx.font = `${10 * dpr}px "B612 Mono", ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let k = 1; k <= 3; k++) {
      const rr = (this.rad * k) / 3;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, rr, -Math.PI / 2 - half, -Math.PI / 2 + half);
      ctx.stroke();
      // on a small fan the three range figures would sit on top of each other: keep the outer one
      if (this.rad > 78 * dpr || k === 3) ctx.fillText(String(Math.round((R * k) / 3)), this.cx + Math.sin(half) * rr + 4 * dpr, this.cy - Math.cos(half) * rr);
    }
    ctx.beginPath();
    for (const a of [-half, -half / 2, 0, half / 2, half]) { ctx.moveTo(this.cx, this.cy); ctx.lineTo(this.cx + Math.sin(a) * this.rad, this.cy - Math.cos(a) * this.rad); }
    ctx.stroke();
    if (!on) {
      ctx.textAlign = 'center';
      ctx.fillText('sonar off', this.cx, this.cy - this.rad * 0.5);
      return;
    }
    if (waypoint) {
      const a = Math.max(-half, Math.min(half, waypoint.bearing)), inFan = Math.abs(waypoint.bearing) <= half && waypoint.range <= R;
      const rr = inFan ? (waypoint.range / R) * this.rad : this.rad + 5 * dpr;
      const x = this.cx + Math.sin(a) * rr, y = this.cy - Math.cos(a) * rr, s = 5 * dpr;
      ctx.strokeStyle = '#ffb347'; ctx.fillStyle = '#ffb347'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      if (inFan) { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.stroke(); }
      else {
        // off the display: a tick on the rim pointing the way to turn
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.8, s * 0.5); ctx.lineTo(-s * 0.8, s * 0.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }
}
