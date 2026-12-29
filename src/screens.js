// Pause, the end-of-dive report and the logbook.
import { SPECIES, whereToLook, shownDepth } from './species.js';
import { SITES } from './sites.js';
import { metres } from './hud.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (label, cls, fn) => { const b = el('button', `btn ${cls || ''}`.trim(), label); b.type = 'button'; b.addEventListener('click', fn); return b; };
const KEYS = [
  ['W S', 'forward and back'], ['A D', 'turn'], ['Q E', 'slide sideways'], ['R F', 'up and down (Space and Shift also work)'],
  ['H', 'hold this depth'], ['[ ]', 'pump the trim tank: lighter, heavier'], ['V', 'vent the ballast tanks to dive'], ['B', 'blow the tanks (above 40 m only)'],
  ['G', 'drop a weight'], ['L', 'lamps: off, floods, floods and spot'], ['P', 'photograph what is in the brackets'], ['N', 'sonar range'], ['O', 'sonar on and off'],
  ['C', 'outside camera'], ['T', 'change how fast the clock runs'], ['M', 'sound on and off'], ['Esc', 'pause'],
];

// the quick dive: one thumb, or a couple of keys
const QUICK_KEYS = [
  ['Swipe up', 'fall to the next animal (Space, or the scroll wheel)'], ['Tap', 'photograph the animal in front of you, or one going past (a click, or P at a stop)'],
  ['Drag', 'look around'], ['M', 'sound on and off'], ['Esc', 'pause'],
];

export class Screens {
  constructor(root) { this.root = root; this.open = null; }

  close() { this.root.hidden = true; this.root.className = ''; this.root.innerHTML = ''; this.open = null; }
  mount(kind, paper) {
    this.root.innerHTML = ''; this.root.hidden = false; this.root.className = paper ? 'paper' : ''; this.open = kind;
    const sheet = el('div', 'sheet');
    this.root.append(sheet);
    this.root.scrollTop = 0;
    return sheet;
  }

  pause({ site, depth, settings, quick, onResume, onEnd, onChart, onSetting }) {
    const s = this.mount('pause', false);
    s.append(el('h1', '', 'Paused'));
    s.append(el('p', 'lede', `${site.name}, ${metres(depth)} metres down. The sub holds still while you read.`));
    const keys = el('div', 'keys');
    for (const [k, text] of quick ? QUICK_KEYS : KEYS) { const d = el('div'); d.append(el('kbd', '', k), document.createTextNode(text)); keys.append(d); }
    s.append(keys);
    const opts = el('div', 'opts');
    const q = el('label', '', 'Picture quality ');
    const sel = el('select');
    for (const [v, t] of [['auto', 'Automatic'], ['full', 'Sharpest'], ['half', 'Fastest']]) { const o = el('option', '', t); o.value = v; if (settings.quality === v) o.selected = true; sel.append(o); }
    sel.addEventListener('change', () => onSetting('quality', sel.value));
    q.append(sel);
    const snd = el('label');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !settings.muted;
    cb.addEventListener('change', () => onSetting('muted', !cb.checked));
    snd.append(cb, document.createTextNode('Sound'));
    opts.append(q, snd);
    s.append(opts);
    const row = el('div', 'row-btns');
    const resume = btn('Back to the dive', '', onResume);
    row.append(resume, btn('End the dive here', 'quiet', onEnd), btn('Leave for the chart', 'quiet', onChart));
    s.append(row);
    resume.focus({ preventScroll: true });
  }

  report(r, { onChart, onAgain }) {
    const s = this.mount('report', true);
    s.append(el('h1', '', r.site.name));
    const how = r.entry.surfaced ? 'Back on the surface.' : (r.endDepth > 5 ? `You ended the dive ${metres(r.endDepth)} metres down.` : 'You ended the dive at the surface.');
    s.append(el('p', 'lede', `${how} ${r.entry.complete ? 'Every task done.' : `${r.tasks.filter((t) => t.done).length} of ${r.tasks.length} tasks done.`}`));
    // which ones: a count alone leaves the pilot guessing what the next dive is for
    const list = el('ul', 'checks');
    for (const t of r.tasks) {
      const li = el('li', t.done ? 'done' : '');
      li.append(el('span', 'state', t.done ? 'Done: ' : 'Not done: '), document.createTextNode(t.text));
      list.append(li);
    }
    s.append(list);
    const stats = el('div', 'stats');
    const mins = Math.round(r.duration / 60), h = Math.floor(mins / 60), m = mins % 60;      // round first: never '1 h 60 min'
    const stat = (v, label) => { const d = el('div'); d.append(el('b', '', v), document.createTextNode(label)); stats.append(d); };
    stat(`${metres(r.maxDepth)} m`, 'deepest point');
    stat(h ? `${h} h ${m} min` : r.duration < 59.5 ? `${Math.round(r.duration)} s` : `${m} min`, 'in the water');
    stat(`${metres(r.distance)} m`, 'flown over the seabed');
    stat(`${r.batteryUsed.toFixed(1)} kWh`, 'battery used');
    s.append(stats);

    const cv = el('canvas', 'profile');
    cv.setAttribute('aria-label', 'Depth against time for this dive');
    s.append(cv);
    requestAnimationFrame(() => drawProfile(cv, r));

    const got = r.photos.filter((p) => p.id);
    if (got.length) {
      s.append(el('h2', '', r.newKinds.length ? `${r.newKinds.length} new in your logbook` : 'Photographs'));
      const cards = el('div', 'cards'), seen = new Set();
      const order = [...got].sort((a, b) => (r.newKinds.includes(b.id) ? 1 : 0) - (r.newKinds.includes(a.id) ? 1 : 0));
      for (const p of order) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        cards.append(speciesCard(p.id, p.thumb, `${metres(p.seenAt ?? p.depth)} m`, r.newKinds.includes(p.id)));
      }
      s.append(cards);
    } else s.append(el('p', 'lede', 'No photographs this time. Put an animal in the middle of the window, wait for the brackets, and press P.'));
    const row = el('div', 'row-btns');
    const back = btn('Back to the chart', '', onChart);
    row.append(back, btn('Dive here again', 'quiet', onAgain));
    s.append(row);
    back.focus({ preventScroll: true }); this.root.scrollTop = 0;
  }

  // back: what the way out is called, when the logbook was opened from somewhere other than the chart. It is
  // then also put at the top, where a thumb finds it without going down every card.
  logbook(book, { onClose, back }) {
    const s = this.mount('logbook', true);
    const ids = Object.keys(SPECIES), have = ids.filter((id) => book.species[id]);
    if (back) s.append(btn(back, 'quiet book-back', onClose));
    s.append(el('h1', '', 'Logbook'));
    const dives = book.dives.length ? ` ${book.dives.length} full dive${book.dives.length === 1 ? '' : 's'} logged on this device.` : '';
    s.append(el('p', 'lede', `${have.length} of ${ids.length} photographed.${dives}`));
    const cards = el('div', 'cards');
    for (const id of [...have, ...ids.filter((i) => !book.species[i])]) {
      const e = book.species[id];
      if (e) {
        const site = SITES.find((x) => x.id === e.site), where = site ? site.name.toLowerCase() : '';
        cards.append(speciesCard(id, e.thumb, shownDepth(id, e.depth) === null ? where : `${metres(e.depth)} m, ${where}`, false));
      }
      else {
        const sp = SPECIES[id], c = el('div', 'card unseen');
        c.append(el('div', 'blank', 'not yet photographed'), el('h3', '', sp.name), el('div', 'latin', sp.latin), el('p', '', `Look for it: ${whereToLook(id)}`));
        cards.append(c);
      }
    }
    s.append(cards);
    const row = el('div', 'row-btns');
    const close = btn(back || 'Back to the chart', '', onClose);
    row.append(close);
    s.append(row);
    close.focus({ preventScroll: true }); this.root.scrollTop = 0;
  }
}

function speciesCard(id, thumb, where, isNew) {
  const sp = SPECIES[id], c = el('div', 'card');
  if (thumb) { const img = el('img'); img.src = thumb; img.alt = `Photograph of ${sp.name}`; img.loading = 'lazy'; c.append(img); }
  else c.append(el('div', 'blank', 'no picture kept'));
  c.append(el('h3', '', sp.name), el('div', 'latin', sp.latin));
  c.append(el('div', 'tagline', isNew ? `new, ${where}` : where));
  c.append(el('p', '', sp.fact));
  return c;
}

// Depth against time, the way a dive is always drawn: surface at the top.
// What the depth chart covers. A dive from the surface is drawn from the surface down. One that began near the
// bottom and stayed there would be a flat line along the foot of a tall empty chart, so it is drawn close up:
// only the band of water the sub worked in, with room underneath for the seabed it flew over.
export function profileScale(r) {
  const log = r.log || [], floor = r.floor || [];
  let lo = r.endDepth;
  const hi = Math.max(r.maxDepth, r.endDepth);
  for (let i = 1; i < log.length; i += 2) lo = Math.min(lo, log[i]);
  const whole = !log.length || log[1] < 20 || hi < 50 || lo < hi * 0.5;
  let top = 0, bottom = Math.max(50, hi * 1.08);
  if (!whole) {
    let ground = hi;
    for (const f of floor) if (f > ground) ground = f;
    // fly out over a cliff and the seabed drops away: it does not get to squash the sub's own track flat
    ground = Math.min(ground, hi + Math.max(30, (hi - lo) * 1.5));
    const pad = Math.max(3, (ground - lo) * 0.12);
    top = lo - pad; bottom = ground + pad;
    const short = 20 - (bottom - top);            // a sub holding still is not put under a microscope
    if (short > 0) { top -= short / 2; bottom += short / 2; }
    top = Math.max(0, top);
  }
  const raw = (bottom - top) / 4, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return { top, bottom, whole, step: (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p };
}

function drawProfile(cv, r) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const L = 54, R = 12, T = 10, B = 24, log = r.log, floor = r.floor || [], sc = profileScale(r);
  const tMax = Math.max(60, r.duration);
  const X = (t) => L + (t / tMax) * (w - L - R), Y = (d) => T + ((d - sc.top) / (sc.bottom - sc.top)) * (h - T - B);
  g.font = '10px "Tight Marks", "B612 Mono", ui-monospace, Menlo, monospace';
  g.fillStyle = '#4b5f67'; g.strokeStyle = 'rgba(35, 50, 58, 0.18)'; g.lineWidth = 1;
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let d = Math.ceil(sc.top / sc.step) * sc.step; d <= sc.bottom; d += sc.step) {
    const y = Math.round(Y(d)) + 0.5;
    g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke(); g.fillText(`${metres(d)} m`, L - 8, y);
  }
  g.textAlign = 'center'; g.textBaseline = 'top';
  const stepT = tMax > 7200 ? 1800 : tMax > 2400 ? 600 : tMax > 600 ? 300 : 60;
  for (let t = 0; t <= tMax; t += stepT) {
    g.textAlign = X(t) > w - R - 18 ? 'right' : 'center';      // the last label would run off the edge
    g.fillText(`${Math.round(t / 60)} min`, g.textAlign === 'right' ? w - R : X(t), h - B + 8);
  }
  g.save();
  g.beginPath(); g.rect(L, T, w - L - R, h - T - B); g.clip();      // what runs off the chart is cut at its edge
  // the seabed under the sub, as it was each time the log was written: the ground the track was flown over
  let gx = 0, gy = 0, g0 = -1;
  g.beginPath();
  for (let i = 0; i < floor.length; i++) {
    if (!(floor[i] >= 0)) continue;
    gx = X(log[i * 2]); gy = Y(floor[i]);
    if (g0 < 0) { g0 = gx; g.moveTo(gx, gy); } else g.lineTo(gx, gy);
  }
  if (g0 >= 0) {
    g.lineTo(X(r.duration), gy);
    g.strokeStyle = 'rgba(35, 50, 58, 0.55)'; g.lineWidth = 1; g.lineJoin = 'round'; g.stroke();
    g.lineTo(X(r.duration), h); g.lineTo(g0, h); g.closePath();
    g.fillStyle = 'rgba(35, 50, 58, 0.11)'; g.fill();
    if (h - B - gy > 15) { g.fillStyle = '#4b5f67'; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText('seabed', X(r.duration) - 6, gy + 4); }
  }
  g.beginPath();
  // A dive that began near the bottom has no descent to draw: the line starts where the dive did.
  if (!log.length || log[1] < 20) g.moveTo(X(0), Y(0)); else g.moveTo(X(log[0]), Y(log[1]));
  for (let i = 0; i < log.length; i += 2) g.lineTo(X(log[i]), Y(log[i + 1]));
  g.lineTo(X(r.duration), Y(r.endDepth));                       // the log is kept every few seconds: close the gap to the end
  g.strokeStyle = '#a8287f'; g.lineWidth = 2; g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = '#a8287f';
  for (const p of r.photos) { if (!p.id) continue; g.beginPath(); g.arc(X(p.t), Y(p.depth), 3, 0, 6.3); g.fill(); }
  g.restore();
}
