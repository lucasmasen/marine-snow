// Fetching the game's files: with an end to the waiting, and no more than once.

// A file from the server, given up on when nothing has come for QUIET milliseconds. A connection that stalls without
// failing (a phone going under a bridge) would otherwise keep whoever asked waiting for as long as the browser is
// willing to, which is minutes: behind "Sealing the hatch", or behind the chart being unrolled. A slow connection
// that is still sending is not given up on, however long it takes.
export const QUIET = 8000;
export async function fetchBytes(url, quiet = QUIET, fetchFn = fetch) {
  const ctl = new AbortController();
  let timer = null, gaveUp = false;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { gaveUp = true; ctl.abort(); }, quiet); };
  alive();
  try {
    const r = await fetchFn(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    alive();
    if (!r.body || !r.body.getReader) return new Uint8Array(await r.arrayBuffer());
    const reader = r.body.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); n += value.length;
      alive();
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  } catch (err) {
    // (worded so that the page reads it as the connection's fault, which it is)
    if (gaveUp) throw new Error(`the network stalled: nothing of ${url} came for ${quiet / 1000} s, and the fetch was given up`);
    throw err;
  } finally { clearTimeout(timer); }
}

// Something fetched once and kept: asked for twice while it is coming, it is fetched once; a fetch that fails is
// not kept, so the next one to want it asks again.
export function once(load) {
  let kept = null;
  return () => kept || (kept = Promise.resolve().then(load).catch((err) => { kept = null; throw err; }));
}
