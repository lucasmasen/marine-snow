// What the quick dive puts on the glass: how deep, how far to go, what this is, and the print that
// comes out of the camera. One thumb's worth of interface: nothing here needs a keyboard, and nothing
// but the buttons takes a touch away from the water behind it.
import { SPECIES } from './species.js';
import { zoneAt } from './drop.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const num = (v) => Math.round(v).toLocaleString('en-US');

// A depth gauge's digits as wheels, the way a mechanical counter turns. For a depth in metres, where each
// wheel stands, units first (3.5 = half way from 3 to 4). The units wheel turns all the time; each wheel
// above it stands still until the units wheel goes from 9 round to 0, and goes round with it. So 199.5 m
// reads half way from 199 to 200 on every wheel at once, and 200 reads 200.
export function wheels(depth, places = 4) {
  const out = [], d = Math.max(0, depth);
  for (let k = 0; k < places; k++) {
    const m = Math.pow(10, k);
    out.push((Math.floor(d / m) % 10) + Math.max(0, (d % m) - (m - 1)));
  }
  return out;
}

const SPARKS = 170;      // the most sparks on the glass at once
// One spark, drawn once and stamped for each: a point of blue-white light with a soft blue round it.
function sparkDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(215,246,255,1)');
  f.addColorStop(0.1, 'rgba(150,225,255,0.85)');
  f.addColorStop(0.28, 'rgba(60,150,255,0.26)');
  f.addColorStop(1, 'rgba(20,80,255,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return c;
}

// Hand the dive on: the phone's own share sheet where there is one, else the line and the address on the
// clipboard. Returns what to tell the person ('' when the share sheet has already told them).
export const shareLine = (sum) => `Marine Snow: ${num(sum.depth)} m down in Monterey Canyon, ${sum.caught} of ${sum.met} photographed.`;
async function pass(sum) {
  const url = location.origin + location.pathname, text = shareLine(sum);
  if (navigator.share) {
    try { await navigator.share({ title: 'Marine Snow', text, url }); return ''; } catch (err) {
      if (err && err.name === 'AbortError') return '';      // the person shut the sheet: that is an answer
    }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); return 'Copied'; } catch (err) { return 'Could not share from here'; }
}

export class DropUi {
  // on: { pause(), next(site), again(), chart(), logbook() }
  constructor(root, on = {}) {
    this.root = root; this.on = on;
    root.innerHTML = '';
    const top = el('div', 'q-top');
    this.gauge = el('div', 'q-depth');
    this.gauge.setAttribute('role', 'img');
    this.cols = [];
    for (let k = 3; k >= 0; k--) {
      const win = el('span', 'q-wheel'), strip = el('span', 'q-strip');
      strip.textContent = '01234567890';
      win.append(strip);
      this.cols[k] = { win, strip };
      this.gauge.append(win);
      if (k === 3) { this.comma = el('span', 'q-comma', ','); this.gauge.append(this.comma); }
    }
    this.gauge.append(el('span', 'q-unit', 'm'));
    this.zone = el('div', 'q-zone');
    top.append(this.gauge, this.zone);

    const side = el('div', 'q-side');
    this.count = el('button', 'q-count');
    this.count.type = 'button';
    this.count.addEventListener('click', () => on.logbook && on.logbook());
    this.pauseBtn = el('button', 'q-pause');
    this.pauseBtn.type = 'button';
    this.pauseBtn.setAttribute('aria-label', 'Pause');
    this.pauseBtn.append(el('i'), el('i'));
    this.pauseBtn.addEventListener('click', () => on.pause && on.pause());
    side.append(this.count, this.pauseBtn);

    this.rail = el('div', 'q-rail');
    this.here = el('i', 'q-here');
    this.cardEl = el('div', 'q-card');
    this.cap = el('div', 'q-cap');
    this.cap.setAttribute('aria-live', 'polite');
    this.hint = el('div', 'q-hint');
    this.endEl = el('div', 'q-end');
    this.endEl.hidden = true;
    // what a thumb leaves on the glass: the ring of the shutter, and in the dark the sparks it stirs up
    this.wakeEl = el('canvas', 'q-wake');
    this.wakeEl.setAttribute('aria-hidden', 'true');
    this.wakeEl.hidden = true;
    root.append(this.wakeEl, top, side, this.rail, this.cardEl, this.cap, this.hint, this.endEl);
    this.shown = -1; this.cardT = 0; this.hintText = ''; this.capHint = '';
    this.sparks = []; this.rings = []; this.wakeOn = false;
    const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
    this.mouse = mq('(hover: hover) and (pointer: fine)');
    this.calm = mq('(prefers-reduced-motion: reduce)');
  }

  // A thumb moved on the glass at (x, y), by (dx, dy) since last time. seen: how much of the light it stirs up
  // shows, 0 to 1 (none in daylight). The water answers with sparks that drift a moment and go out.
  stir(x, y, dx, dy, seen) {
    if (this.calm || !(seen > 0.03)) return;
    const n = Math.min(5, 1 + Math.floor(Math.hypot(dx, dy) / 8));
    for (let i = 0; i < n && this.sparks.length < SPARKS; i++) {
      const a = Math.random() * 6.283, v = 6 + Math.random() * 30, back = Math.random();
      this.sparks.push({
        x: x - dx * back + (Math.random() - 0.5) * 14, y: y - dy * back + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * v + dx * 2.2, vy: Math.sin(a) * v + dy * 2.2,
        t: 0, life: 0.5 + Math.random() * 1.2, r: 1 + Math.random() * Math.random() * 2.8, k: seen * (0.6 + 0.4 * Math.random()), ph: Math.random() * 6.283,
      });
    }
  }
  // Something is heard clicking out in the dark at (nx, ny), in the window's -1..1: the word, where it comes from, and
  // larger the nearer it is (0..1).
  heard(nx, ny, near) {
    const e = el('span', 'q-heard', 'click');
    e.setAttribute('aria-hidden', 'true');
    e.style.left = `${(50 + Math.max(-0.5, Math.min(0.5, nx)) * 50).toFixed(1)}%`; e.style.top = `${(50 - Math.max(-0.45, Math.min(0.5, ny)) * 50).toFixed(1)}%`;
    e.style.setProperty('--near', near.toFixed(2)); e.addEventListener('animationend', () => e.remove());
    this.root.append(e);
  }
  // The word off the glass at once: when the lamps show what it was, and when the glass is put away.
  hush() { for (const e of this.root.querySelectorAll('.q-heard')) e.remove(); }
  // A tap at (x, y): the shutter's ring.
  ring(x, y) { if (this.rings.length < 4) this.rings.push({ x, y, t: 0 }); }

  // Once a tick: move and draw what is on the glass. Nothing is drawn, and the canvas is not touched, while
  // there is nothing on it.
  wake(dt) {
    const c = this.wakeEl, stay = this.stay;
    if (!this.sparks.length && !this.rings.length && !stay) {
      // nothing on the glass: the sheet is taken out of the page, so it is not laid over every frame of the dive
      if (this.wakeOn) { this.wakeOn = false; c.hidden = true; }
      return;
    }
    const g = c.getContext('2d');
    if (!g) { this.sparks.length = 0; this.rings.length = 0; return; }
    // Soft dots and a thin ring that lasts under half a second: one drawn pixel to a page pixel is all they need,
    // a quarter (on some phones a ninth) of the pixels to clear and lay over the picture each frame. The size is
    // the window's: asking the sheet for its own would make the page lay itself out again every frame.
    const cw = window.innerWidth, ch = window.innerHeight;
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    if (!this.wakeOn) { this.wakeOn = true; c.hidden = false; }
    g.globalCompositeOperation = 'lighter';
    const slow = Math.exp(-2.6 * dt), dot = this.dot || (this.dot = sparkDot());
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.t += dt;
      if (p.t >= p.life) { this.sparks.splice(i, 1); continue; }
      p.vx *= slow; p.vy *= slow; p.x += p.vx * dt; p.y += p.vy * dt;
      // each one flares as it is stirred and dies away, with a flicker of its own
      const u = p.t / p.life, a = p.k * Math.min(1, p.t * 14) * (1 - u) * (1 - u) * (0.7 + 0.3 * Math.sin(p.ph + p.t * 23));
      const size = p.r * 9;
      g.globalAlpha = Math.min(1, a);
      g.drawImage(dot, p.x - size / 2, p.y - size / 2, size, size);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (stay) {
      g.lineWidth = 5; g.strokeStyle = 'rgba(234,250,246,0.2)'; g.beginPath(); g.arc(stay.x, stay.y, 52, 0, 6.283); g.stroke();
      if (stay.left > 0) { g.strokeStyle = 'rgba(245,184,90,0.95)'; g.lineCap = 'round'; g.beginPath(); g.arc(stay.x, stay.y, 52, -1.571, -1.571 + 6.283 * stay.left); g.stroke(); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const u = r.t / 0.42;
      if (u >= 1) { this.rings.splice(i, 1); continue; }
      const out = 1 - (1 - u) * (1 - u) * (1 - u);
      g.strokeStyle = `rgba(234,250,246,${(0.75 * (1 - u) * (1 - u)).toFixed(3)})`;
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(r.x, r.y, this.calm ? 26 : 12 + 40 * out, 0, 6.283); g.stroke();
    }
  }

  // The time left beside a giant, as a ring round the thumb that is holding on: x, y, and how much is left (1..0).
  // (waiting: held for one that is not there yet. The ring is there at once, and empty)
  linger(x, y, left, waiting) { this.stay = left > 0 || waiting ? { x, y, left } : null; }

  // (the end card is left as it is: hidden with everything else while the dive is paused, it has to be there
  // again when the pause is over. begin() clears it for the next dive.)
  show(on) { this.root.hidden = !on; this.hush(); }

  // A dive begins: lay the meetings out down the rail.
  begin(run) {
    this.endEl.hidden = true; this.endEl.innerHTML = '';
    this.root.classList.remove('ended');
    this.cardEl.className = 'q-card'; this.cardEl.innerHTML = '';
    this.sparks.length = 0; this.rings.length = 0;
    this.setCount(Object.keys(run.book.species).length, Object.keys(SPECIES).length, false);
    this.mark(run);
    this.frame(run, 0);
  }

  setCount(n, of, pop) {
    this.count.textContent = '';
    const b = el('b', '', String(n));
    this.count.append(b, document.createTextNode(` of ${of}`));
    this.count.setAttribute('aria-label', `Logbook: ${n} of ${of} photographed`);
    if (pop) { this.count.classList.remove('pop'); void this.count.offsetWidth; this.count.classList.add('pop'); }
  }

  // The rail: one mark for each meeting, set down by its depth; filled once it is photographed.
  mark(run) {
    this.rail.innerHTML = '';
    this.rail.append(this.here);
    const floor = Math.max(1, run.floor);
    run.stops.forEach((st, i) => {
      const m = el('i', `q-mark${i <= run.i ? ' past' : ''}${st.shot ? ' shot' : ''}${i === run.i ? ' now' : ''}${st.kind === 'floor' || st.kind === 'close' ? ' bed' : ''}`);
      m.style.top = `${(Math.min(1, st.depth / floor) * 100).toFixed(2)}%`;
      this.rail.append(m);
    });
  }

  // Once a tick: the gauge, the zone, where the sub is on the rail, and the prompt for an idle thumb.
  frame(run, dt) {
    // the wheels turn with the fall, and come to rest on a whole metre when the sub does
    const real = run.depth, rest = Math.round(real);
    this.disp = run.mode === 'fall' || this.disp === undefined || Math.abs(rest - this.disp) > 3 ? real : this.disp + (rest - this.disp) * Math.min(1, dt * 12);
    const d = this.disp, w = wheels(d);
    for (let k = 0; k < 4; k++) {
      const c = this.cols[k];
      c.strip.style.transform = `translateY(${(-w[k] * 100 / 11).toFixed(3)}%)`;
      c.win.classList.toggle('lead', k > 0 && d < Math.pow(10, k) - 0.5);
    }
    this.comma.classList.toggle('lead', d < 999.5);
    if (Math.round(d) !== this.shown) { this.shown = Math.round(d); this.gauge.setAttribute('aria-label', `${num(d)} metres down`); }
    const zone = zoneAt(d);
    // (a new one is called where it is written, by the gauge: the middle of the glass is for the animals)
    if (this.zone.textContent !== zone) { this.zone.textContent = zone; this.zone.classList.remove('new'); void this.zone.offsetWidth; this.zone.classList.add('new'); }
    this.here.style.top = `${(Math.min(1, d / Math.max(1, run.floor)) * 100).toFixed(2)}%`;
    this.root.classList.toggle('falling', run.mode === 'fall');
    // the prompt comes back when the thumb has been still a while
    const now = run.i < 0 || (run.stop && run.stop.kind === 'glow' && !run.pokes) || (run.teach && run.i < 3);
    const want = run.mode === 'hold' && !run.ended && (now ? run.idle > 0.5 : run.idle > 4.5) && !run.calling ? this.capHint : this.words(run.lure);
    if (want !== this.hintText) { this.hintText = want; this.hint.textContent = ''; if (want) { this.hint.append(el('i', /swipe|space/.test(want) ? 'q-up' : 'q-tap'), document.createTextNode(want)); } this.hint.classList.toggle('on', !!want); }
    if (this.cardT > 0) { this.cardT -= dt; if (this.cardT <= 0) this.cardEl.classList.add('gone'); }
    this.wake(dt);
  }

  // What the sub has stopped at. hint: what a thumb can do here, said in the words for this device.
  caption({ title, sub, text, hint, fresh }) {
    if (this.passing) { this.passing = false; this.cardT = Math.min(this.cardT, 0.5); }
    this.cap.innerHTML = '';
    this.cap.classList.remove('in'); void this.cap.offsetWidth; this.cap.classList.add('in');
    if (fresh) this.cap.append(el('div', 'q-fresh', 'Not in your logbook yet'));
    if (title) this.cap.append(el('h2', '', title));
    if (sub) this.cap.append(el('div', 'q-latin', sub));
    if (text) this.cap.append(el('p', '', text));
    this.capHint = this.words(hint);
  }
  words(hint) {
    if (!hint || !this.mouse) return hint || '';
    return hint.replace('swipe up', 'press space').replace('swipe again', 'press space again').replace('tap the dark', 'click the dark').replace('tap', 'click').replace('sweep the fish aside', 'drag across the fish');
  }

  leave() { this.cap.classList.remove('in'); this.cardEl.classList.add('gone'); this.cardT = 0; }
  unname() { this.cap.classList.remove('in'); }      // (the site's name comes off the glass; a card that is up stays)

  miss(text) {
    this.cardEl.innerHTML = '';
    this.cardEl.className = 'q-card miss';
    this.cardEl.append(el('p', '', text));
    void this.cardEl.offsetWidth; this.cardEl.classList.add('in');
    this.cardT = 1.3;
  }

  // The print from the still camera.
  // passing: taken as it went by in a fall. That one is small and up by the count, out of the way of what comes next,
  // and there is no time to read about it: the logbook has the words.
  card({ thumb, title, latin, fact, fresh, note, logged, of, passing, stay = false }) {
    const c = this.cardEl;
    c.innerHTML = '';
    c.className = `q-card${fresh ? ' fresh' : ''}${passing ? ' passing' : ''}${passing && note ? ' noted' : ''}`;
    this.passing = !!passing && !stay;      // (stay: taken in the last moment of a fall, and not to be cut short by what is said at the bottom)
    c.style.setProperty('--tilt', `${(Math.random() * 5 - 2.5).toFixed(1)}deg`);
    if (thumb) { const img = el('img'); img.src = thumb; img.alt = `Photograph: ${title}`; c.append(img); }
    c.append(el('div', 'q-stamp', passing && note ? note : fresh ? 'New in your logbook' : note || 'Photographed'), el('h3', '', title), el('div', 'q-latin', latin));
    void c.offsetWidth; c.classList.add('in');
    this.cardT = passing ? 1.6 : fresh ? 3.4 : 2.2;
    this.setCount(logged, of, fresh);
    if (passing) return;
    // the fact is the reward for the picture: it goes under the name, where the thumb is not
    this.cap.innerHTML = '';
    this.cap.classList.remove('in'); void this.cap.offsetWidth; this.cap.classList.add('in');
    this.cap.append(el('h2', '', title), el('div', 'q-latin', latin));
    if (fact) this.cap.append(el('p', '', fact));
    this.capHint = this.words('swipe up to go on');
  }

  // The dive is over: what was seen, and the next one.
  end(sum) {
    this.leave(); this.hush();
    this.root.classList.add('ended');
    const e = this.endEl;
    e.innerHTML = '';
    const sheet = el('div', 'q-sheet');
    // a dive ended from the pause sheet part-way down did not get to the seabed, and is not said to have
    const kicker = !sum.reached ? `Ended at ${num(sum.depth)} m` : sum.met > 1 && sum.caught === sum.met ? 'On the seabed, and nothing missed' : 'On the seabed';
    sheet.append(el('div', 'q-kicker', kicker), el('h2', '', sum.site.name));
    const stats = el('div', 'q-stats');
    const stat = (n, label) => { const s = el('div', 'q-stat'); s.append(el('b', '', n), el('span', '', label)); stats.append(s); };
    stat(`${num(sum.depth)} m`, 'deep');
    stat(`${sum.caught}/${sum.met}`, 'photographed');
    stat(String(sum.fresh.length), sum.fresh.length === 1 ? 'new kind' : 'new kinds');
    sheet.append(stats);
    if (sum.passed) sheet.append(el('p', 'q-passed', `And ${sum.passed} photographed going past`));
    if (sum.photos.length) {
      const strip = el('div', 'q-strip-row');
      for (const p of sum.photos) {
        const f = el('figure'), img = el('img');
        img.src = p.thumb; img.alt = SPECIES[p.id].name;
        f.append(img, el('figcaption', '', SPECIES[p.id].name));
        strip.append(f);
      }
      sheet.append(strip);
    } else sheet.append(el('p', 'q-none', `No photographs this time. ${this.mouse ? 'Click' : 'Tap'} an animal, at a stop or as it goes past, and the camera takes it.`));
    const bar = el('div', 'q-book');
    const fill = el('i'); fill.style.width = `${Math.round((sum.logged / sum.of) * 100)}%`;
    bar.append(fill);
    const bookLine = el('button', 'q-bookline', `${sum.logged} of ${sum.of} in your logbook`);
    bookLine.type = 'button';
    bookLine.addEventListener('click', () => this.on.logbook && this.on.logbook());
    // the dive can be passed on: the page's own address and one plain line about it, nothing about the person
    const share = el('button', 'q-bookline q-share', 'Share this dive');
    share.type = 'button';
    share.addEventListener('click', async () => {
      const said = await pass(sum);
      if (said) { share.textContent = said; setTimeout(() => { share.textContent = 'Share this dive'; }, 2200); }
    });
    const lines = el('div', 'q-lines');
    lines.append(bookLine, share);
    sheet.append(bar, lines);
    // What is offered first is the next dive down the canyon; after a dive that was ended part-way, this one again.
    const onward = `Dive ${sum.next.name.replace(/^The /, 'the ')}`, toNext = () => this.on.next && this.on.next(sum.next), toSame = () => this.on.again && this.on.again();
    const go = el('button', 'q-go');
    go.type = 'button';
    if (sum.reached) go.append(el('span', '', onward), el('small', '', `${num(sum.next.targetDepth)} m`));
    else go.append(el('span', '', 'This dive again'), el('small', '', `${num(sum.site.targetDepth)} m`));
    go.addEventListener('click', sum.reached ? toNext : toSame);
    const row = el('div', 'q-row');
    const again = el('button', 'q-quiet', sum.reached ? 'This dive again' : onward), chart = el('button', 'q-quiet', this.mouse ? 'Chart and full dive' : 'The chart');      // (where there are keys to fly it with, the chart is also the way to the full dive, and says so)
    again.type = chart.type = 'button';
    again.addEventListener('click', sum.reached ? toSame : toNext);
    chart.addEventListener('click', () => this.on.chart && this.on.chart());
    row.append(again, chart);
    sheet.append(go, row);
    e.append(sheet);
    e.hidden = false;
    void sheet.offsetWidth; sheet.classList.add('in');
    this.hint.classList.remove('on'); this.hintText = '';
    // The way on takes the keyboard, but not at once: Space is what brought the sub down here, and one press too
    // many, made before the card was seen, would have pressed the button and skipped what the dive came to.
    clearTimeout(this.focusT);
    this.focusT = setTimeout(() => { if (!e.hidden && e.contains(go)) go.focus({ preventScroll: true }); }, 700);
  }
}
