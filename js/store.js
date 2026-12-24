'use strict';
// Local storage that outlives the tab: the gallery of scenes, the stickers and small settings,
// in the browser's IndexedDB (private to this site, works offline). Every call is best effort: if
// the browser refuses storage (private mode, quota), the app keeps working for this visit.

const Store = (() => {
  const STORES = ['kv', 'gallery', 'stickers'];
  const dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('chemistrylab', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('gallery')) db.createObjectStore('gallery', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('stickers')) db.createObjectStore('stickers', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  });
  const req = (q) => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function tx(store, mode, fn) {
    const db = await dbp;
    if (!db || !STORES.includes(store)) return null;
    try {
      const t = db.transaction(store, mode);
      const out = await fn(t.objectStore(store));
      await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
      return out;
    } catch (e) { console.warn('storage', e); return null; }
  }
  return {
    ready: dbp.then((d) => !!d),
    get: (store, id) => tx(store, 'readonly', (s) => req(s.get(id))),
    all: async (store) => (await tx(store, 'readonly', (s) => req(s.getAll()))) || [],
    put: (store, obj) => tx(store, 'readwrite', (s) => req(s.put(obj))),
    del: (store, id) => tx(store, 'readwrite', (s) => req(s.delete(id))),
    clear: (store) => tx(store, 'readwrite', (s) => req(s.clear())),
    kv: {
      get: (k) => tx('kv', 'readonly', (s) => req(s.get(k))),
      set: (k, v) => tx('kv', 'readwrite', (s) => req(s.put(v, k))),
    },
  };
})();
