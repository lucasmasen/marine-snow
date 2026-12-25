// The seabed's textures, made on a second thread: see texdata.js and textures.js (seabedTexturesLater).
import { seabedData } from './texdata.js';

self.onmessage = (e) => {
  const d = seabedData(e.data);
  self.postMessage(d, Object.values(d).map((t) => t.data.buffer));      // handed over, not copied
};
