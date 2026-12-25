// Seabed surface textures, generated at load. No image files: mud and rock are built from noise (texdata.js).
import * as THREE from '../vendor/three.module.js';
import { seabedData, byte } from './texdata.js';

function finish(data, size) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// The five textures the seabed is drawn with, made here and now.
export function buildSeabedTextures(size = 512) {
  const d = seabedData(size), out = {};
  for (const k in d) out[k] = finish(d[k].data, d[k].size);
  return out;
}

// What stands in for each texture until it is made: one flat colour (mud, rock, a level surface).
const FLAT = { sedA: [85, 80, 62, 255], sedN: [128, 128, 255, 255], sedW: [128, 128, 255, 126], rockA: [70, 66, 58, 255], rockN: [128, 128, 255, 255] };

// The same five, made on a second thread while the rest of the page loads: they are several seconds of arithmetic,
// most of the wait before the first frame, and a dive from the surface does not see the seabed for a long time.
// Returns the textures at once, flat-coloured, and `ready`, which is kept when the real pixels are in them. A
// dive that begins on the seabed waits for it; one that begins at the surface does not. If the thread cannot be
// started (an old browser, a page opened from a file), fails, or has not answered after `wait` ms, the work is
// done here instead, as it always was.
// upload(texture): asked for each as it is filled, a moment apart, so the card takes them one at a time and at a
// time of this file's choosing, not all at once in whichever frame first looks at the seabed.
export function seabedTexturesLater(size = 512, upload = null, wait = 30000) {
  const textures = {};
  for (const k in FLAT) { const px = new Uint8Array(16); for (let i = 0; i < 16; i++) px[i] = FLAT[k][i % 4]; textures[k] = finish(px, 2); }
  const fill = (d, done) => {
    const keys = Object.keys(d);
    const next = () => {
      const k = keys.shift();
      if (!k) { done(textures); return; }
      const t = textures[k];
      t.dispose();      // the card's copy is the flat one, at the flat one's size: it is let go, and made again from these
      t.image = { data: d[k].data, width: d[k].size, height: d[k].size };
      t.needsUpdate = true;
      if (upload) { try { upload(t); } catch (err) { /* it will be taken when it is first drawn */ } }
      if (upload && keys.length) setTimeout(next, 60); else next();
    };
    next();
  };
  const ready = new Promise((resolve) => {
    let worker = null, timer = null, settled = false;
    const settle = (d) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (worker) worker.terminate();
      fill(d || seabedData(size), resolve);
    };
    const here = () => settle(null);
    try { worker = new Worker(new URL('./texworker.js', import.meta.url), { type: 'module' }); } catch (err) { here(); return; }
    worker.onmessage = (e) => settle(e.data);
    worker.onerror = here; worker.onmessageerror = here;
    timer = setTimeout(here, wait);      // a thread that never answers must not leave a dive waiting for its seabed
    worker.postMessage(size);
  });
  return { textures, ready };
}

// Soft round sprite for glows and bubbles.
export function glowTexture(size = 64) {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size * 2 - 1, y = (j + 0.5) / size * 2 - 1;
    const r = Math.min(1, Math.hypot(x, y));
    const a = Math.pow(1 - r, 2.2);
    const o = (j * size + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = byte(a);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
