// Your own textures on the web: kept in this browser (IndexedDB, files as blobs). The Mac app keeps them in
// Documents/vibe_mockup_studio/Textures instead. Clearing the browser's site data removes them.
const DB = 'paramock', ST = 'textures';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(ST, mode), q = fn(t.objectStore(ST)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
export const listTextures = () => tx('readonly', (s) => s.getAll()).then((r) => r || []).catch(() => []);
export const saveTexture = (entry, files) => tx('readwrite', (s) => s.put({ id: entry.id, entry, files }));
export const deleteTexture = (id) => tx('readwrite', (s) => s.delete(id));
// an entry the studio can use: each file as an object URL (texURL in core.js reads these)
export const withUrls = ({ entry, files }) => ({ ...entry, urls: Object.fromEntries(Object.entries(files).map(([k, b]) => [k, URL.createObjectURL(b)])) });
