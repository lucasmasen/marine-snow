// The title screen is a chart of Monterey Bay drawn from the same soundings the dives use.
import { metresPerDegLat, metresPerDegLon } from './bathy.js';
import { metres } from './hud.js';
import { SPECIES } from './species.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const CONTOURS = [20, 50, 100, 200, 500, 1000, 1500, 2000, 2500, 3000];
// Water colour by depth, as on a bathymetric chart: pale on the shelf, bluer the deeper it goes. [metres, r, g, b]
const TINTS = [[0, 233, 244, 246], [50, 221, 238, 244], [200, 205, 229, 240], [500, 190, 217, 233], [1000, 176, 206, 226], [2000, 160, 193, 218], [3200, 146, 182, 210]];
const SEA_RELIEF = 3;       // how many times steeper than life the seabed is lit, so that the canyon shows at this scale
const PLACES = [['Santa Cruz', 36.974, -122.030, 'left'], ['Moss Landing', 36.804, -121.787, 'left'], ['Monterey', 36.600, -121.894, 'right']];
const SEAS = [['Monterey Bay', -121.945, 36.872, 25, 0, 7], ['Monterey Canyon', -122.165, 36.742, 19, -0.3, 5]];      // name, lon, lat, size, slant, letter spacing
const CENTRE = { lon: -122.175, lat: 36.725 };

export class Chart {
  constructor(root, grid, { sites, book, onDive, onQuick, onLogbook }) {
    Object.assign(this, { root, grid, sites, book, onDive, onQuick, onLogbook });
    this.selected = sites[sites.length - 1];
    root.innerHTML = '';
    this.map = el('div', 'map');
    this.canvas = el('canvas');
    this.canvas.setAttribute('aria-label', 'Chart of Monterey Bay and Monterey Canyon with four dive sites');
    this.map.append(this.canvas);
    this.marks = sites.map((s) => {
      const m = el('div', 'site-mark');
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', `${s.name}, ${metres(s.targetDepth)} metres`);
      b.addEventListener('click', () => this.select(s));
      const tag = el('div', 'tag');
      tag.append(el('span', 'name', s.name), el('small', '', `${metres(s.targetDepth)} m`));
      m.append(b, el('div', 'bar'), tag);
      this.map.append(m);
      return m;
    });
    const car = el('div', 'cartouche');
    car.append(el('h1', '', 'Marine Snow'));
    car.append(el('p', 'sub', 'Four dives in a three-person submersible. The seabed is NOAA’s survey of Monterey Canyon, the water behaves like sea water, and the animals are ones scientists have recorded off this coast.'));
    this.brief = el('div', 'brief');
    car.append(this.brief);
    const foot = el('div', 'chart-foot');
    this.logBtn = el('button');
    this.logBtn.type = 'button';
    this.logBtn.addEventListener('click', () => this.onLogbook());
    // shown only where there is no mouse or keyboard to fly with (see the stylesheet)
    foot.append(el('p', 'touch-note', 'The quick dive is made for a thumb. The full dive is flown from a keyboard: open this page on a computer for that one.'));
    foot.append(this.logBtn, el('div', 'credit', 'Soundings in metres, from NOAA National Centers for Environmental Information. Not to be used for navigation.'));
    car.append(foot);
    root.append(car, this.map);
    this._resize = () => { clearTimeout(this._rt); this._rt = setTimeout(() => { if (!this.root.hidden) this.draw(); }, 160); };
    window.addEventListener('resize', this._resize);
  }

  show() { this.root.hidden = false; this.refresh(); this.draw(); }
  hide() { this.root.hidden = true; }

  refresh() {
    const total = Object.keys(SPECIES).length, have = Object.keys(this.book.species).length;
    this.logBtn.textContent = `Logbook: ${have} of ${total} photographed`;
    this.sites.forEach((s, i) => {
      this.marks[i].classList.toggle('sel', s === this.selected);
      this.marks[i].classList.toggle('done', this.book.dives.some((d) => d.site === s.id && d.complete));
    });
    this.fillBrief();
  }

  select(site) { this.selected = site; this.refresh(); }

  fillBrief() {
    const s = this.selected, b = this.brief;
    b.innerHTML = '';
    b.append(el('div', 'kicker', s.kicker.toLowerCase()));
    b.append(el('h2', '', s.name));
    b.append(el('div', 'where', `${metres(s.targetDepth)} m, ${s.region}`));
    b.append(el('p', '', s.brief));
    const go = el('div', 'go');
    const mins = Math.round(s.targetDepth / 40);
    if (this.onQuick) {
      const fast = el('button', 'btn', 'Quick dive');
      fast.type = 'button';
      fast.append(el('small', '', 'About a minute. Fall from animal to animal and photograph them.'));
      fast.addEventListener('click', () => this.onQuick(s));
      go.append(fast);
    }
    const full = el('button', 'btn quiet keys-only', 'Dive from the surface');
    full.type = 'button';
    // (a player who has asked for less motion runs the clock by hand: main.js startDive)
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    full.append(el('small', '', calm ? `The whole dive, flown from the keyboard: about ${mins} minutes to the seabed, or a couple with the clock run fast (T).`
      : `The whole dive, flown from the keyboard. The clock runs fast through the open water: about two minutes to the seabed, not ${mins}.`));
    full.addEventListener('click', () => this.onDive(s, false));
    const quick = el('button', 'btn quiet keys-only', 'Start near the bottom');
    quick.type = 'button';
    quick.append(el('small', '', 'Skip the descent and begin just above the seabed.'));
    quick.addEventListener('click', () => this.onDive(s, true));
    go.append(full, quick);
    b.append(go);
  }

  // Work out which part of the survey fills the window, keeping distances true in both directions.
  frame(w, h) {
    const g = this.grid, mLat = metresPerDegLat(CENTRE.lat), mLon = metresPerDegLon(CENTRE.lat);
    const spanLon = g.lonE - g.lonW, spanLat = g.latN - g.latS;
    let dLon = spanLon, dLat = (dLon * mLon * h) / (w * mLat);
    if (dLat > spanLat) { dLat = spanLat; dLon = (dLat * mLat * w) / (h * mLon); }
    const lonW = Math.min(g.lonE - dLon, Math.max(g.lonW, CENTRE.lon - dLon / 2));
    const latN = Math.max(g.latS + dLat, Math.min(g.latN, CENTRE.lat + dLat / 2));
    this.view = { lonW, latN, dLon, dLat, w, h, mPerPx: (dLon * mLon) / w };
  }
  toXY(lon, lat) { const v = this.view; return [((lon - v.lonW) / v.dLon) * v.w, ((v.latN - lat) / v.dLat) * v.h]; }

  draw() {
    const cw = this.map.clientWidth, ch = this.map.clientHeight;
    if (!cw || !ch) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / (cw * ch)));
    const w = Math.round(cw * scale), h = Math.round(ch * scale);
    const c = this.canvas;
    c.width = w; c.height = h;
    this.frame(cw, ch);
    const v = this.view, g = this.grid, ctx = c.getContext('2d');

    // 1. depth at every pixel
    const E = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const lat = v.latN - ((y + 0.5) / h) * v.dLat;
      for (let x = 0; x < w; x++) E[y * w + x] = g.sampleLinear(v.lonW + ((x + 0.5) / w) * v.dLon, lat);
    }
    // 2. tints, relief, contours
    const img = ctx.createImageData(w, h), D = img.data;
    const band = (e) => { if (e >= 0) return -1; let b = 0; while (b < CONTOURS.length && -e > CONTOURS[b]) b++; return b; };
    const cell = v.mPerPx / scale;
    // the seabed's slope is read across about one cell of the survey, so its squares do not show in the shading
    const reach = Math.max(1, Math.round((this.grid.dLat * metresPerDegLat(CENTRE.lat)) / cell));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, e = E[i], o = i * 4;
      const ex = E[y * w + Math.min(w - 1, x + 1)], ey = E[Math.min(h - 1, y + 1) * w + x];
      let r, gr, b;
      if (e >= 0) {
        // light from the north-west, as on any shaded chart
        const sh = Math.max(-1, Math.min(1, ((ex - e) + (ey - e)) / cell * 2.2));
        r = 241 + sh * 20; gr = 229 + sh * 20; b = 190 + sh * 22;
      } else {
        let t = 1; while (t < TINTS.length - 1 && -e > TINTS[t][0]) t++;
        const A = TINTS[t - 1], Z = TINTS[t], f = Math.min(1, (-e - A[0]) / (Z[0] - A[0]));
        r = A[1] + (Z[1] - A[1]) * f; gr = A[2] + (Z[2] - A[2]) * f; b = A[3] + (Z[3] - A[3]) * f;
        // The same light on the seabed, worked out properly: the sun 45 degrees up in the north-west, and how
        // squarely each slope faces it. A slope turned away goes to blue-grey shade, one turned toward it to white.
        const xl = Math.max(0, x - reach), xr = Math.min(w - 1, x + reach), yu = Math.max(0, y - reach), yd = Math.min(h - 1, y + reach);
        const gE = ((E[y * w + xr] - E[y * w + xl]) / ((xr - xl) * cell)) * SEA_RELIEF;      // rise to the east
        const gS = ((E[yd * w + x] - E[yu * w + x]) / ((yd - yu) * cell)) * SEA_RELIEF;      // rise to the south
        const lit = Math.max(0, (0.5 * gE + 0.5 * gS + 0.7071) / Math.sqrt(gE * gE + gS * gS + 1)) / 0.7071 - 1;
        if (lit < 0) { const k = -lit * 0.62; r += (58 - r) * k; gr += (92 - gr) * k; b += (128 - b) * k; }
        else { const k = (lit / 0.4142) * 0.6; r += (255 - r) * k; gr += (255 - gr) * k; b += (255 - b) * k; }
      }
      const b0 = band(e), b1 = band(ex), b2 = band(ey);
      if (b0 !== b1 || b0 !== b2) {
        const lo = Math.min(b0, b1 === b0 ? b2 : b1), coast = lo < 0;
        const level = coast ? 0 : CONTOURS[Math.max(0, Math.min(b0, b1, b2))];
        const k = coast ? 0.9 : level % 1000 === 0 ? 0.62 : 0.32;
        const cr = coast ? 35 : 40, cg = coast ? 50 : 84, cb = coast ? 58 : 122;
        r += (cr - r) * k; gr += (cg - gr) * k; b += (cb - b) * k;
      }
      D[o] = r; D[o + 1] = gr; D[o + 2] = b; D[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // 3. Lay out everything that carries words before any of it is drawn, so that nothing is printed over
    // anything else. `taken` holds the boxes already spoken for, as [x0, y0, x1, y1].
    const taken = [];
    const free = (q) => !taken.some((t) => q[0] < t[2] && q[2] > t[0] && q[1] < t[3] && q[3] > t[1]);
    const SERIF = '"Libre Caslon Text", Georgia, serif', MONO = '10px "B612 Mono", ui-monospace, Menlo, monospace';
    const PLACE = '12px "B612", "Avenir Next", sans-serif';

    // dive-site marks come first: they are where they are
    const spots = this.sites.map((s) => this.toXY(s.lon, s.lat));
    for (const [x, y] of spots) taken.push([x - 19, y - 19, x + 19, y + 19]);
    // towns: the name goes on its usual side, or the other if that is taken; a dot alone if neither is clear
    ctx.font = PLACE;
    const towns = [];
    for (const [name, lat, lon, side] of PLACES) {
      const [x, y] = this.toXY(lon, lat);
      if (y < 12 || y > ch - 12 || x < 4 || x > cw - 4) continue;
      const wd = ctx.measureText(name).width;
      const box = (sd) => (sd === 'left' ? [x - 11 - wd, y - 8, x + 5, y + 8] : [x - 5, y - 8, x + 11 + wd, y + 8]);
      const fits = (q) => q[0] >= 2 && q[2] <= cw - 2 && free(q);
      const other = side === 'left' ? 'right' : 'left', at = fits(box(side)) ? side : fits(box(other)) ? other : null;
      towns.push([name, x, y, at]);
      taken.push(at ? box(at) : [x - 5, y - 5, x + 5, y + 5]);
    }
    // dive-site labels: to the right of the mark, or to the left if the right is taken or off the chart
    this.sites.forEach((s, i) => {
      const [x, y] = spots[i], m = this.marks[i], tag = m.querySelector('.tag');
      m.style.left = `${x}px`; m.style.top = `${y}px`;
      const tw = tag.offsetWidth, th = tag.offsetHeight;
      const right = [x + 20, y - 12, x + 26 + tw, y - 6 + th], left = [x - 26 - tw, y - 12, x - 20, y - 6 + th];
      const offRight = right[2] > cw - 6, goLeft = (offRight || !free(right)) && (offRight || (left[0] >= 6 && free(left)));
      m.classList.toggle('left', goLeft);
      taken.push(goLeft ? left : right);
    });
    // names on the water run at a slant, so each takes a row of small boxes along its length. One that does
    // not fit is slid along its own line, then set smaller, then left off.
    const seas = [];
    for (const [text, lon, lat, size0, rot, spacing0] of SEAS) {
      const [x0, y0] = this.toXY(lon, lat), ux = Math.cos(rot), uy = Math.sin(rot);
      place: for (const k of [1, 0.82, 0.66]) {
        const size = size0 * k, spacing = spacing0 * k;
        ctx.save();
        ctx.font = `italic ${size}px ${SERIF}`;
        if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
        const half = ctx.measureText(text).width / 2 + 4, r = size * 0.62, reach = half * ux + r + 4;
        ctx.restore();
        for (const slide of [0, -18, 18, -36, 36]) {
          const x = Math.max(reach, Math.min(cw - reach, x0 + ux * slide)), y = y0 + uy * (x - x0) / ux, boxes = [];
          for (let t = -half; t <= half; t += r) boxes.push([x + ux * t - r, y + uy * t - r, x + ux * t + r, y + uy * t + r]);
          if (!boxes.every((q) => q[0] >= 0 && q[2] <= cw && q[1] >= 0 && q[3] <= ch && free(q))) continue;
          taken.push(...boxes); seas.push([text, x, y, size, rot, spacing]);
          break place;
        }
      }
    }
    // scale bar
    const km = v.mPerPx > 80 ? 10 : 5, len = (km * 1000) / v.mPerPx, sx = cw - 28 - len, sy = ch - 30;
    taken.push([sx - 8, sy - 24, sx + len + 8, sy + 8]);

    // 4. graticule every six minutes of arc. Longitudes are named along the foot, latitudes down both sides.
    ctx.strokeStyle = 'rgba(35, 50, 58, 0.16)'; ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(35, 50, 58, 0.7)';
    ctx.font = MONO;
    ctx.textBaseline = 'bottom';
    const dm = (deg, pos, neg) => { const a = Math.abs(deg) + 1e-9, d = Math.floor(a), m = Math.round((a - d) * 60); return `${d}°${String(m).padStart(2, '0')}′${deg >= 0 ? pos : neg}`; };
    const label = (text, x, y, align) => {
      const wd = ctx.measureText(text).width, x0 = align === 'right' ? x - wd : x, q = [x0 - 3, y - 13, x0 + wd + 3, y + 1];
      if (q[0] < 0 || q[2] > cw || !free(q)) return;
      ctx.textAlign = align; ctx.fillText(text, x, y); taken.push(q);
    };
    ctx.beginPath();
    for (let lon = Math.ceil(v.lonW * 10) / 10; lon < v.lonW + v.dLon; lon += 0.1) {
      const [x] = this.toXY(lon, 0);
      const lx = Math.round(x) + 0.5;
      ctx.moveTo(lx, 0);
      if (lx > sx - 8 && lx < sx + len + 8) { ctx.lineTo(lx, sy - 24); ctx.moveTo(lx, sy + 8); }      // not through the scale bar
      ctx.lineTo(lx, ch);
      label(dm(lon, 'E', 'W'), x + 4, ch - 5, 'left');
    }
    for (let lat = Math.ceil((v.latN - v.dLat) * 10) / 10; lat < v.latN; lat += 0.1) {
      const [, y] = this.toXY(0, lat);
      ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(cw, Math.round(y) + 0.5);
      if (y < 16) continue;
      label(dm(lat, 'N', 'S'), cw - 8, y - 3, 'right');
      label(dm(lat, 'N', 'S'), 8, y - 3, 'left');
    }
    ctx.stroke();

    // 5. soundings, on a loose grid. One that would land on a name or a mark moves to the nearest clear water.
    ctx.font = `italic 11px ${SERIF}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(35, 50, 58, 0.8)';
    const step = 92, TRY = [[0, 0], [-26, 0], [26, 0], [0, -22], [0, 22], [-30, -20], [30, 20], [30, -20], [-30, 20]];
    for (let yy = step * 0.6, row = 0; yy < ch - 26; yy += step, row++) for (let xx = step * (row % 2 ? 0.5 : 1); xx < cw - 30; xx += step) {
      for (const [ox, oy] of TRY) {
        const px = xx + ox, py = yy + oy;
        if (px < 16 || px > cw - 16 || py < 12 || py > ch - 12) continue;
        const e = E[Math.min(h - 1, Math.round(py * scale)) * w + Math.min(w - 1, Math.round(px * scale))];
        if (e >= -3) continue;
        const text = metres(-e), hw = ctx.measureText(text).width / 2 + 5, q = [px - hw, py - 9, px + hw, py + 9];
        if (q[0] < 4 || q[2] > cw - 4 || !free(q)) continue;
        ctx.fillText(text, px, py); taken.push(q);
        break;
      }
    }

    // 6. names: water in italics, places on land upright
    for (const [text, x, y, size, rot, spacing] of seas) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.font = `italic ${size}px ${SERIF}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
      ctx.fillStyle = 'rgba(24, 54, 84, 0.86)';
      ctx.textAlign = 'center';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
    ctx.font = PLACE;
    for (const [name, x, y, side] of towns) {
      ctx.fillStyle = '#23323a';
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.3); ctx.fill();
      if (!side) continue;
      ctx.textAlign = side === 'left' ? 'right' : 'left';
      ctx.fillText(name, x + (side === 'left' ? -8 : 8), y);
    }

    // 7. scale bar
    ctx.strokeStyle = '#23323a'; ctx.fillStyle = '#23323a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy); ctx.lineTo(sx + len, sy); ctx.lineTo(sx + len, sy - 5); ctx.moveTo(sx + len / 2, sy); ctx.lineTo(sx + len / 2, sy - 4); ctx.stroke();
    ctx.font = MONO; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(`${km} km`, sx + len / 2, sy - 7);
  }
}
