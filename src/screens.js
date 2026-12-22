// Pause, the end-of-dive report and the logbook.
import { SPECIES } from './species.js';
import { SITES } from './sites.js';
import { metres } from './hud.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (label, cls, fn) => { const b = el('button', `btn ${cls || ''}`.trim(), label); b.type = 'button'; b.addEventListener('click', fn); return b; };
const KEYS = [
  ['W S', 'forward and back'], ['A D', 'turn'], ['Q E', 'slide sideways'], ['R F', 'up and down (Space and Shift also work)'],
  ['H', 'hold this depth'], ['[ ]', 'pump the trim tank: lighter, heavier'], ['V', 'vent the ballast tanks to dive'], ['B', 'blow the tanks (above 40 m only)'],
  ['G', 'drop a weight'], ['L', 'lamps: off, floods, floods and spot'], ['P', 'photograph what is in the brackets'], ['N', 'sonar range'], ['O', 'sonar on and off'],
  ['C', 'outside camera'], ['T', 'run the clock faster'], ['M', 'sound on and off'], ['Esc', 'pause'],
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

  pause({ site, depth, settings, onResume, onEnd, onChart, onSetting }) {
    const s = this.mount('pause', false);
    s.append(el('h1', '', 'Paused'));
    s.append(el('p', 'lede', `${site.name}, ${metres(depth)} metres down. The sub holds still while you read.`));
    const keys = el('div', 'keys');
    for (const [k, text] of KEYS) { const d = el('div'); d.append(el('kbd', '', k), document.createTextNode(text)); keys.append(d); }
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
        cards.append(speciesCard(p.id, p.thumb, `${metres(p.depth)} m`, r.newKinds.includes(p.id)));
      }
      s.append(cards);
    } else s.append(el('p', 'lede', 'No photographs this time. Put an animal in the middle of the window, wait for the brackets, and press P.'));
    const row = el('div', 'row-btns');
    const back = btn('Back to the chart', '', onChart);
    row.append(back, btn('Dive here again', 'quiet', onAgain));
    s.append(row);
    back.focus({ preventScroll: true }); this.root.scrollTop = 0;
  }

  logbook(book, { onClose }) {
    const s = this.mount('logbook', true);
    const ids = Object.keys(SPECIES), have = ids.filter((id) => book.species[id]);
    s.append(el('h1', '', 'Logbook'));
    s.append(el('p', 'lede', `${have.length} of ${ids.length} photographed. ${book.dives.length} dive${book.dives.length === 1 ? '' : 's'} logged on this computer.`));
    const cards = el('div', 'cards');
    for (const id of [...have, ...ids.filter((i) => !book.species[i])]) {
      const e = book.species[id];
      if (e) { const site = SITES.find((x) => x.id === e.site); cards.append(speciesCard(id, e.thumb, `${metres(e.depth)} m, ${site ? site.name.toLowerCase() : ''}`, false)); }
      else {
        const sp = SPECIES[id], c = el('div', 'card unseen');
        c.append(el('div', 'blank', 'not yet photographed'), el('h3', '', sp.name), el('div', 'latin', sp.latin), el('p', '', `Look for it: ${sp.home}.`));
        cards.append(c);
      }
    }
    s.append(cards);
    const row = el('div', 'row-btns');
    const close = btn('Back to the chart', '', onClose);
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
function drawProfile(cv, r) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const L = 54, R = 12, T = 10, B = 24, log = r.log;
  const tMax = Math.max(60, r.duration), dMax = Math.max(50, r.maxDepth * 1.08);
  const X = (t) => L + (t / tMax) * (w - L - R), Y = (d) => T + (d / dMax) * (h - T - B);
  g.font = '10px "Tight Marks", "B612 Mono", ui-monospace, Menlo, monospace';
  g.fillStyle = '#4b5f67'; g.strokeStyle = 'rgba(35, 50, 58, 0.18)'; g.lineWidth = 1;
  const stepD = dMax > 2000 ? 1000 : dMax > 800 ? 500 : dMax > 300 ? 200 : 50;
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let d = 0; d <= dMax; d += stepD) { g.beginPath(); g.moveTo(L, Y(d) + 0.5); g.lineTo(w - R, Y(d) + 0.5); g.stroke(); g.fillText(`${metres(d)} m`, L - 8, Y(d)); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  const stepT = tMax > 7200 ? 1800 : tMax > 2400 ? 600 : tMax > 600 ? 300 : 60;
  for (let t = 0; t <= tMax; t += stepT) {
    g.textAlign = X(t) > w - R - 18 ? 'right' : 'center';      // the last label would run off the edge
    g.fillText(`${Math.round(t / 60)} min`, g.textAlign === 'right' ? w - R : X(t), h - B + 8);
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
}
