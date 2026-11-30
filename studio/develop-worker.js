// Runs develop.js off the main thread (web export): the studio stays responsive while a large frame is graded.
import { develop } from './develop.js';
self.onmessage = (e) => {
  const { rgba, w, h, o, G, S0 } = e.data;
  try { const px = develop(rgba, w, h, o, G, S0); self.postMessage({ px }, [px.buffer]); }
  catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
};
