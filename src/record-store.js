// Nahrávky se průběžně ukládají do IndexedDB (jen v tomto prohlížeči),
// aby se neztratily při obnovení stránky. localStorage na ně nestačí (limit ~5 MB).

const DB = 'signaly-recordings';
const STORE = 'recordings';

function open() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

export const store = {
  async all() {
    try {
      const list = await tx('readonly', (s) => s.getAll());
      return (list || []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (e) { console.warn(e); return []; }
  },
  async put(rec) { try { await tx('readwrite', (s) => s.put(rec)); return true; } catch (e) { console.warn(e); return false; } },
  async remove(id) { try { await tx('readwrite', (s) => s.delete(id)); } catch (e) { console.warn(e); } },
  async clear() { try { await tx('readwrite', (s) => s.clear()); } catch (e) { console.warn(e); } },
};
